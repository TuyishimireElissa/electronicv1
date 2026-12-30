import { describe, expect, it } from 'vitest';
import { makeComponent } from './library';
import { simulateCircuit } from './solver';
import type { Circuit, CircuitComponent, Wire } from './types';

const component = (id: string, type: CircuitComponent['type'], params: Record<string, string | number | boolean> = {}) => makeComponent(type, id, id, 0, 0, params);
const wire = (id: string, a: [string, string], b: [string, string]): Wire => ({ id, from: { componentId: a[0], pin: a[1] }, to: { componentId: b[0], pin: b[1] } });

function flipFlopCircuit(loadedClock = false): Circuit {
  const components = [
    component('DATA', 'pulse-source', { amplitude: 5, offset: 0, frequency: 5, duty: 50, phase: 90 }),
    component('CLK', 'pulse-source', { amplitude: 5, offset: 0, frequency: 10, duty: 50 }),
    component('U1', 'd-flipflop'),
    component('R1', 'resistor', { resistance: 1000 }), component('R2', 'resistor', { resistance: 1000 }), component('GND', 'ground'),
  ];
  const wires = [
    wire('w1', ['DATA', '+'], ['U1', 'D']), wire('w2', ['DATA', '-'], ['GND', 'GND']),
    wire('w5', ['U1', 'Q'], ['R1', '1']), wire('w6', ['R1', '2'], ['GND', 'GND']),
    wire('w7', ['U1', 'Qbar'], ['R2', '1']), wire('w8', ['R2', '2'], ['GND', 'GND']),
  ];
  if (loadedClock) {
    components.push(component('RCLK', 'resistor', { resistance: 1000 }), component('RPULL', 'resistor', { resistance: 10000 }));
    wires.push(
      wire('w3', ['CLK', '+'], ['RCLK', '1']), wire('w4', ['RCLK', '2'], ['U1', 'CLK']),
      wire('w9', ['U1', 'CLK'], ['RPULL', '1']), wire('w10', ['RPULL', '2'], ['GND', 'GND']),
      wire('w11', ['CLK', '-'], ['GND', 'GND']),
    );
  } else {
    wires.push(wire('w3', ['CLK', '+'], ['U1', 'CLK']), wire('w4', ['CLK', '-'], ['GND', 'GND']));
  }
  return { id: loadedClock ? 'dff-loaded-clock' : 'dff', name: 'DFF test', components, wires };
}

function sampledValue(times: number[], values: number[], target: number): number {
  let best = 0;
  for (let index = 1; index < times.length; index += 1) if (Math.abs(times[index] - target) < Math.abs(times[best] - target)) best = index;
  return values[best] ?? Number.NaN;
}

describe('transient digital state', () => {
  it.each([false, true])('updates Q on rising clock edges with loadedClock=%s', (loadedClock) => {
    const circuit = flipFlopCircuit(loadedClock);
    const result = simulateCircuit(circuit, { analysis: 'tran', duration: 0.22, step: 0.0005, maxPoints: 440 });
    expect(result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);
    const times = result.transient?.times ?? [];
    const q = result.transient?.signals['pin:U1:Q'] ?? [];
    const qbar = result.transient?.signals['pin:U1:Qbar'] ?? [];
    expect(sampledValue(times, q, 0.001)).toBeGreaterThan(4);
    expect(sampledValue(times, q, 0.101)).toBeLessThan(1);
    expect(sampledValue(times, q, 0.201)).toBeGreaterThan(4);
    expect(sampledValue(times, qbar, 0.001)).toBeCloseTo(5 - sampledValue(times, q, 0.001), 5);
    expect(sampledValue(times, qbar, 0.101)).toBeCloseTo(5 - sampledValue(times, q, 0.101), 5);
    expect(sampledValue(times, qbar, 0.201)).toBeCloseTo(5 - sampledValue(times, q, 0.201), 5);
  });
});
