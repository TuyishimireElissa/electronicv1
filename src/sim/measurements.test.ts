import { describe, expect, it } from 'vitest';
import { makeComponent } from './library';
import { cursorMeasurement, measureImpedance, waveformCsv, waveformMetrics } from './measurements';
import type { Circuit, CircuitComponent, Wire } from './types';

const component = (id: string, type: CircuitComponent['type'], params: Record<string, string | number | boolean> = {}) => makeComponent(type, id, id, 0, 0, params);
const wire = (id: string, a: [string, string], b: [string, string]): Wire => ({ id, from: { componentId: a[0], pin: a[1] }, to: { componentId: b[0], pin: b[1] } });

function singleComponentCircuit(type: CircuitComponent['type'], params: Record<string, string | number | boolean>): Circuit {
  return {
    id: `lcr-${type}`, name: 'LCR analytical reference',
    components: [component('V1', 'ac-source', { amplitude: 1, frequency: 1000 }), component('X1', type, params), component('GND', 'ground')],
    wires: [wire('w1', ['V1', '+'], ['X1', '1']), wire('w2', ['X1', '2'], ['GND', 'GND']), wire('w3', ['V1', '-'], ['GND', 'GND'])],
  };
}

describe('numerical measurement references', () => {
  it('measures analytical resistor, inductor, and capacitor impedance without mutating the circuit', () => {
    const cases: { type: CircuitComponent['type']; params: Record<string, string | number | boolean>; magnitude: number; phase: number; equivalent: number }[] = [
      { type: 'resistor', params: { resistance: 1000 }, magnitude: 1000, phase: 0, equivalent: 1000 },
      { type: 'inductor', params: { inductance: 0.01, resistance: 0 }, magnitude: 2 * Math.PI * 1000 * 0.01, phase: 90, equivalent: 0.01 },
      { type: 'capacitor', params: { capacitance: 1e-6, esr: 0 }, magnitude: 1 / (2 * Math.PI * 1000 * 1e-6), phase: -90, equivalent: 1e-6 },
    ];
    for (const test of cases) {
      const circuit = singleComponentCircuit(test.type, test.params);
      const originalComponents = circuit.components.length;
      const reading = measureImpedance(circuit, { componentId: 'X1', pin: '1' }, { componentId: 'GND', pin: 'GND' }, 1000);
      expect(reading.value).toBeCloseTo(test.magnitude, 3);
      expect(reading.phase).toBeCloseTo(test.phase, 3);
      if (test.type === 'resistor') expect(reading.resistance).toBeCloseTo(test.equivalent, 3);
      if (test.type === 'inductor') expect(reading.inductance).toBeCloseTo(test.equivalent, 6);
      if (test.type === 'capacitor') expect(reading.capacitance).toBeCloseTo(test.equivalent, 10);
      expect(circuit.components).toHaveLength(originalComponents);
      expect(circuit.components.find((item) => item.id === 'V1')?.params.enabled).not.toBe(false);
    }
  });

  it('recovers sine-wave RMS and frequency from numerical samples', () => {
    const times = Array.from({ length: 1001 }, (_, index) => index * 0.000002);
    const signal = times.map((time) => Math.sin(2 * Math.PI * 1000 * time));
    const metrics = waveformMetrics(times, signal);
    expect(metrics.rms).toBeCloseTo(Math.SQRT1_2, 3);
    expect(metrics.frequency).toBeCloseTo(1000, 1);
    expect(metrics.peakToPeak).toBeCloseTo(2, 2);
  });

  it('formats waveform exports with time and aligned channel samples', () => {
    expect(waveformCsv([0, 0.001], [
      { name: 'CH A', values: [1, 2] },
      { name: 'CH B', values: [3, 4] },
    ])).toBe('time_s,CH A,CH B\n0,1,3\n0.001,2,4');
  });

  it('interpolates cursor voltage and reciprocal time', () => {
    const result = cursorMeasurement([0, 1, 2], [0, 10, 20], 0.5, 1.5);
    expect(result.deltaTime).toBe(1);
    expect(result.deltaVoltage).toBe(10);
    expect(result.frequency).toBe(1);
  });
});
