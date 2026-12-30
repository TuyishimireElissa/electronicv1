import { describe, expect, it } from 'vitest';
import { makeComponent } from './library';
import { buildNetlist, getPinPosition } from './circuit';
import { getComponentCurrent, getComponentVoltage, getPinVoltage, simulateCircuit } from './solver';
import type { Circuit, CircuitComponent, Wire } from './types';

function component(id: string, type: CircuitComponent['type'], params: Record<string, string | number | boolean> = {}): CircuitComponent {
  return makeComponent(type, id, id.toUpperCase(), 0, 0, params);
}
function wire(id: string, from: [string, string], to: [string, string]): Wire {
  return { id, from: { componentId: from[0], pin: from[1] }, to: { componentId: to[0], pin: to[1] } };
}
function circuit(components: CircuitComponent[], wires: Wire[]): Circuit {
  return { id: 'test', name: 'Test', components, wires };
}
function ground(id = 'GND'): CircuitComponent { return component(id, 'ground'); }

describe('MNA operating point', () => {
  it('solves Ohm’s law for a resistive load', () => {
    const c = circuit([
      component('V1', 'dc-source', { voltage: 5 }), component('R1', 'resistor', { resistance: 1000 }), ground(),
    ], [wire('w1', ['V1', '+'], ['R1', '1']), wire('w2', ['R1', '2'], ['GND', 'GND']), wire('w3', ['V1', '-'], ['GND', 'GND'])]);
    const result = simulateCircuit(c, { analysis: 'dc' });
    expect(getComponentVoltage(result, c, 'R1')).toBeCloseTo(5, 6);
    expect(getComponentCurrent(result, 'R1')).toBeCloseTo(0.005, 6);
  });

  it('regulates a nonlinear LED load at the requested current limit', () => {
    const c = circuit([
      component('V1', 'dc-source', { voltage: 5, currentLimit: 0.001 }), component('R1', 'resistor', { resistance: 330 }),
      component('D1', 'led'), ground(),
    ], [wire('w1', ['V1', '+'], ['R1', '1']), wire('w2', ['R1', '2'], ['D1', '1']), wire('w3', ['D1', '2'], ['GND', 'GND']), wire('w4', ['V1', '-'], ['GND', 'GND'])]);
    const result = simulateCircuit(c, { analysis: 'dc' });
    expect(result.currentLimitEngaged).toBe(true);
    expect(Math.abs(getComponentCurrent(result, 'V1'))).toBeCloseTo(0.001, 5);
    expect(getComponentVoltage(result, c, 'V1')).toBeGreaterThan(2);
  });

  it('solves a loaded voltage divider', () => {
    const c = circuit([
      component('V1', 'dc-source', { voltage: 10 }), component('R1', 'resistor', { resistance: 1000 }),
      component('R2', 'resistor', { resistance: 1000 }), ground(),
    ], [
      wire('w1', ['V1', '+'], ['R1', '1']), wire('w2', ['R1', '2'], ['R2', '1']),
      wire('w3', ['R2', '2'], ['GND', 'GND']), wire('w4', ['V1', '-'], ['GND', 'GND']),
    ]);
    const result = simulateCircuit(c, { analysis: 'dc' });
    const midpoint = getPinVoltage(result, c, { componentId: 'R1', pin: '2' });
    expect(midpoint).toBeCloseTo(5, 5);
  });

  it('models a silicon diode with a realistic forward drop', () => {
    const c = circuit([
      component('V1', 'dc-source', { voltage: 5 }), component('R1', 'resistor', { resistance: 1000 }),
      component('D1', 'diode'), ground(),
    ], [wire('w1', ['V1', '+'], ['R1', '1']), wire('w2', ['R1', '2'], ['D1', '1']), wire('w3', ['D1', '2'], ['GND', 'GND']), wire('w4', ['V1', '-'], ['GND', 'GND'])]);
    const result = simulateCircuit(c, { analysis: 'dc' });
    const current = getComponentCurrent(result, 'D1');
    expect(current).toBeGreaterThan(0.001);
    expect(current).toBeLessThan(0.01);
    expect(getComponentVoltage(result, c, 'D1')).toBeGreaterThan(0.6);
    expect(getComponentVoltage(result, c, 'D1')).toBeLessThan(1);
  });

  it('charges an RC circuit from a pulse source', () => {
    const c = circuit([
      component('V1', 'pulse-source', { amplitude: 5, offset: 0, frequency: 100, duty: 90 }),
      component('R1', 'resistor', { resistance: 1000 }), component('C1', 'capacitor', { capacitance: 1e-6, esr: 0 }), ground(),
    ], [wire('w1', ['V1', '+'], ['R1', '1']), wire('w2', ['R1', '2'], ['C1', '1']), wire('w3', ['C1', '2'], ['GND', 'GND']), wire('w4', ['V1', '-'], ['GND', 'GND'])]);
    const result = simulateCircuit(c, { analysis: 'tran', duration: 0.002, step: 0.00001, maxPoints: 200 });
    expect(result.transient?.times.length).toBeGreaterThan(10);
    const finalVoltage = getComponentVoltage({ ...result, operatingPoint: { ...result.operatingPoint, nodes: result.transient!.finalNodes } }, c, 'C1');
    expect(finalVoltage).toBeGreaterThan(4);
    expect(finalVoltage).toBeLessThan(5.1);
  });

  it('reports disconnected circuits without inventing a reading', () => {
    const c = circuit([component('R1', 'resistor', { resistance: 1000 }), ground()], []);
    const result = simulateCircuit(c, { analysis: 'dc' });
    expect(result.diagnostics.length).toBeGreaterThan(0);
    expect(Number.isFinite(getComponentVoltage(result, c, 'R1'))).toBe(true);
  });
});

describe('circuit utilities', () => {
  it(' rotates and locates terminals consistently', () => {
    const c = component('R1', 'resistor');
    c.rotation = 90;
    const p = getPinPosition(c, '1');
    expect(p.x).toBeCloseTo(0, 8);
    expect(p.y).toBeCloseTo(-42, 8);
    expect(buildNetlist(circuit([c, ground()], [])).netNames['0']).toBe('0');
  });
});
