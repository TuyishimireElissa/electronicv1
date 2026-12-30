import { describe, expect, it } from 'vitest';
import { makeComponent } from './library';
import { validateCircuit } from './circuit';
import { getComponentCurrent, simulateCircuit } from './solver';
import { measureVoltage } from './measurements';
import type { Circuit, CircuitComponent, Wire } from './types';

const component = (id: string, type: CircuitComponent['type'], params: Record<string, string | number | boolean> = {}) => makeComponent(type, id, id, 0, 0, params);
const wire = (id: string, a: [string, string], b: [string, string]): Wire => ({ id, from: { componentId: a[0], pin: a[1] }, to: { componentId: b[0], pin: b[1] } });
const circuit = (components: CircuitComponent[], wires: Wire[]): Circuit => ({ id: 'regression', name: 'Regression', components, wires });

describe('simulation regressions', () => {
  it('rejects an invalid engineering value instead of silently using a fallback', () => {
    const invalid = circuit([component('R1', 'resistor', { resistance: 'not-a-number' })], []);
    expect(validateCircuit(invalid).some((diagnostic) => diagnostic.severity === 'error')).toBe(true);
    expect(() => simulateCircuit(invalid, { analysis: 'dc' })).toThrow(/finite number/);
  });

  it('does not power a load from a disabled USB source', () => {
    const input = circuit([
      component('USB1', 'usb', { voltage: 5, enabled: false }),
      component('R1', 'resistor', { resistance: 1000 }), component('GND', 'ground'),
    ], [
      wire('w1', ['USB1', 'VBUS'], ['R1', '1']), wire('w2', ['R1', '2'], ['GND', 'GND']),
      wire('w3', ['USB1', 'GND'], ['GND', 'GND']),
    ]);
    const result = simulateCircuit(input, { analysis: 'dc' });
    expect(getComponentCurrent(result, 'R1')).toBeCloseTo(0, 6);
  });

  it('reports AC-coupled RMS without including DC offset', () => {
    const input = circuit([
      component('V1', 'ac-source', { amplitude: 1, offset: 2, dc: 2, frequency: 1000 }),
      component('R1', 'resistor', { resistance: 1000 }), component('GND', 'ground'),
    ], [
      wire('w1', ['V1', '+'], ['R1', '1']), wire('w2', ['R1', '2'], ['GND', 'GND']),
      wire('w3', ['V1', '-'], ['GND', 'GND']),
    ]);
    const result = simulateCircuit(input, { analysis: 'tran', duration: 0.002, step: 0.00001, maxPoints: 200 });
    expect(result.transient?.signals['node:0']).toEqual(result.transient?.times.map(() => 0));
    const reading = measureVoltage(result, input, { componentId: 'R1', pin: '1' }, { componentId: 'R1', pin: '2' }, 'ac');
    expect(reading.value).toBeGreaterThan(0.6);
    expect(reading.value).toBeLessThan(0.8);
  });
});
