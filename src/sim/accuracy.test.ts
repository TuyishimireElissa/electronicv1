import { describe, expect, it } from 'vitest';
import { buildNetlist, getNetForPin } from './circuit';
import { PROJECT_MAP } from '../data/projects';
import { makeComponent } from './library';
import { getPinVoltage, simulateCircuit } from './solver';
import type { Circuit, CircuitComponent, Probe, SimulationResult, Wire } from './types';

const component = (id: string, type: CircuitComponent['type'], params: Record<string, string | number | boolean> = {}) => makeComponent(type, id, id, 0, 0, params);
const wire = (id: string, a: [string, string], b: [string, string]): Wire => ({ id, from: { componentId: a[0], pin: a[1] }, to: { componentId: b[0], pin: b[1] } });
const circuit = (components: CircuitComponent[], wires: Wire[]): Circuit => ({ id: 'accuracy', name: 'Analytical reference', components, wires });
const ground = () => component('GND', 'ground');

function transientVoltage(result: SimulationResult, id: string, pin: string, time: number): number {
  const values = result.transient?.signals[`pin:${id}:${pin}`] ?? [];
  const times = result.transient?.times ?? [];
  let index = 0;
  for (let candidate = 1; candidate < times.length; candidate += 1) {
    if (Math.abs(times[candidate] - time) < Math.abs(times[index] - time)) index = candidate;
  }
  return values[index] ?? Number.NaN;
}

function acVoltage(result: SimulationResult, source: Circuit, probe: Probe): { magnitude: number; phase: number } {
  const netlist = buildNetlist(source);
  const net = getNetForPin(netlist, probe);
  const point = result.ac?.points[0];
  const value = net && point ? point.nodes[net] : undefined;
  if (!value) throw new Error(`Missing AC node for ${probe.componentId}.${probe.pin}`);
  return value;
}

describe('analytical simulation references', () => {
  it('matches the RC step response at one and two time constants', () => {
    const source = circuit([
      component('V1', 'pulse-source', { amplitude: 5, offset: 0, frequency: 100, duty: 90 }),
      component('R1', 'resistor', { resistance: 1000 }), component('C1', 'capacitor', { capacitance: 1e-6, esr: 0 }), ground(),
    ], [
      wire('w1', ['V1', '+'], ['R1', '1']), wire('w2', ['R1', '2'], ['C1', '1']),
      wire('w3', ['C1', '2'], ['GND', 'GND']), wire('w4', ['V1', '-'], ['GND', 'GND']),
    ]);
    const result = simulateCircuit(source, { analysis: 'tran', duration: 0.002, step: 0.00001, maxPoints: 1000 });
    const atTau = transientVoltage(result, 'C1', '1', 0.001);
    const atTwoTau = transientVoltage(result, 'C1', '1', 0.002);
    expect(atTau).toBeCloseTo(5 * (1 - Math.exp(-1)), 2);
    expect(atTwoTau).toBeCloseTo(5 * (1 - Math.exp(-2)), 2);
  });

  it('matches the RL step response at one time constant', () => {
    const source = circuit([
      component('V1', 'pulse-source', { amplitude: 5, offset: 0, frequency: 100, duty: 90 }),
      component('L1', 'inductor', { inductance: 1, resistance: 0 }), component('R1', 'resistor', { resistance: 1000 }), ground(),
    ], [
      wire('w1', ['V1', '+'], ['L1', '1']), wire('w2', ['L1', '2'], ['R1', '1']),
      wire('w3', ['R1', '2'], ['GND', 'GND']), wire('w4', ['V1', '-'], ['GND', 'GND']),
    ]);
    const result = simulateCircuit(source, { analysis: 'tran', duration: 0.002, step: 0.00001, maxPoints: 1000 });
    expect(transientVoltage(result, 'R1', '1', 0.001)).toBeCloseTo(5 * (1 - Math.exp(-1)), 2);
  });

  it('matches RC low-pass magnitude and phase at the cutoff', () => {
    const source = circuit([
      component('V1', 'ac-source', { amplitude: 1, frequency: 1000 }), component('R1', 'resistor', { resistance: 1000 }),
      component('C1', 'capacitor', { capacitance: 1e-6, esr: 0 }), ground(),
    ], [
      wire('w1', ['V1', '+'], ['R1', '1']), wire('w2', ['R1', '2'], ['C1', '1']),
      wire('w3', ['C1', '2'], ['GND', 'GND']), wire('w4', ['V1', '-'], ['GND', 'GND']),
    ]);
    const frequency = 1 / (2 * Math.PI * 1000 * 1e-6);
    const result = simulateCircuit(source, { analysis: 'ac', frequencies: [frequency] });
    const output = acVoltage(result, source, { componentId: 'C1', pin: '1' });
    expect(output.magnitude).toBeCloseTo(Math.SQRT1_2, 3);
    expect(output.phase).toBeCloseTo(-45, 2);
  });

  it('matches the series RL low-pass magnitude and phase at the corner frequency', () => {
    const source = circuit([
      component('V1', 'ac-source', { amplitude: 1, frequency: 1000 }), component('L1', 'inductor', { inductance: 0.001, resistance: 0 }),
      component('R1', 'resistor', { resistance: 1000 }), ground(),
    ], [
      wire('w1', ['V1', '+'], ['L1', '1']), wire('w2', ['L1', '2'], ['R1', '1']),
      wire('w3', ['R1', '2'], ['GND', 'GND']), wire('w4', ['V1', '-'], ['GND', 'GND']),
    ]);
    const frequency = 1000 / (2 * Math.PI * 0.001);
    const result = simulateCircuit(source, { analysis: 'ac', frequencies: [frequency] });
    const output = acVoltage(result, source, { componentId: 'R1', pin: '1' });
    expect(output.magnitude).toBeCloseTo(Math.SQRT1_2, 3);
    expect(output.phase).toBeCloseTo(-45, 2);
  });

  it('matches the inverting op-amp small-signal gain', () => {
    const source = PROJECT_MAP['opamp-inverter'].circuit;
    const result = simulateCircuit(source, { analysis: 'ac', frequencies: [1000] });
    const output = acVoltage(result, source, { componentId: 'U1', pin: 'OUT' });
    expect(output.magnitude).toBeCloseTo(1, 2);
    expect(Math.abs(output.phase)).toBeCloseTo(180, 1);
  });

  it('turns the NPN switch off when its base drive is removed', () => {
    const source = PROJECT_MAP['transistor-switch'].circuit;
    const closed = simulateCircuit(source, { analysis: 'dc' });
    const openCircuit = { ...source, components: source.components.map((item) => item.id === 'S1' ? { ...item, params: { ...item.params, closed: false } } : item) };
    const open = simulateCircuit(openCircuit, { analysis: 'dc' });
    expect(getPinVoltage(closed, source, { componentId: 'Q1', pin: 'C' })).toBeLessThan(1);
    expect(getPinVoltage(open, openCircuit, { componentId: 'Q1', pin: 'C' })).toBeCloseTo(5, 2);
  });
});
