import { describe, expect, it } from 'vitest';
import { makeComponent } from './library';
import { simulateCircuit } from './solver';
import { measureImpedance } from './measurements';
import type { Circuit, CircuitComponent, Wire } from './types';

const c = (id: string, type: CircuitComponent['type'], params: Record<string, string | number | boolean> = {}) => makeComponent(type, id, id.toUpperCase(), 0, 0, params);
const w = (id: string, a: [string, string], b: [string, string]): Wire => ({ id, from: { componentId: a[0], pin: a[1] }, to: { componentId: b[0], pin: b[1] } });
const rc: Circuit = { id: 'rc', name: 'RC', components: [c('V1', 'ac-source', { amplitude: 1, frequency: 159.155, offset: 0, dc: 0 }), c('R1', 'resistor', { resistance: 1000 }), c('C1', 'capacitor', { capacitance: 1e-6, esr: 0 }), c('GND', 'ground')], wires: [w('w1', ['V1', '+'], ['R1', '1']), w('w2', ['R1', '2'], ['C1', '1']), w('w3', ['C1', '2'], ['GND', 'GND']), w('w4', ['V1', '-'], ['GND', 'GND'])] };

describe('complex AC analysis', () => {
  it('matches the RC low-pass cutoff magnitude', () => {
    const result = simulateCircuit(rc, { analysis: 'ac', frequencies: [159.155] });
    const point = result.ac?.points[0];
    const net = point && Object.keys(point.nodes)[0];
    // The output is the R1/C1 junction; find it by its voltage magnitude.
    const magnitudes = point ? Object.values(point.nodes).map((node) => node.magnitude) : [];
    expect(magnitudes.some((value) => Math.abs(value - Math.SQRT1_2) < 0.03)).toBe(true);
    expect(net).toBeDefined();
  });

  it('measures capacitor impedance with an inserted AC test source', () => {
    const measurement = measureImpedance(rc, { componentId: 'C1', pin: '1' }, { componentId: 'GND', pin: 'GND' }, 1000);
    expect(measurement.value).toBeGreaterThan(100);
    expect(measurement.value).toBeLessThan(200);
    expect(measurement.capacitance).toBeGreaterThan(0.5e-6);
    expect(measurement.capacitance).toBeLessThan(1.5e-6);
  });
});
