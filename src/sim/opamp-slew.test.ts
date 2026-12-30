import { describe, expect, it } from 'vitest';
import { getProject } from '../data/projects';
import { cloneCircuit } from './circuit';
import { getPinVoltage, simulateCircuit } from './solver';
import type { Circuit } from './types';

function amplifier(slewRate: number): Circuit {
  const circuit = cloneCircuit(getProject('opamp-noninverting')!.circuit);
  const input = circuit.components.find((component) => component.id === 'VIN')!;
  input.params = { ...input.params, amplitude: 1, frequency: 1, offset: 0, dc: 0 };
  const opamp = circuit.components.find((component) => component.id === 'U1')!;
  opamp.params = { ...opamp.params, slewRate };
  return circuit;
}

describe('optional op-amp transient slew-rate model', () => {
  it('limits the output ramp by slewRate × elapsed time', () => {
    const circuit = amplifier(10);
    const result = simulateCircuit(circuit, { analysis: 'tran', duration: 0.004, step: 0.001, maxPoints: 20 });
    const output = result.transient?.signals['pin:U1:OUT'] ?? [];
    expect(result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);
    expect(result.transient?.times).toEqual([0, 0.001, 0.002, 0.003, 0.004]);
    expect(output).toHaveLength(5);
    [0, 0.01, 0.02, 0.03, 0.04].forEach((expected, index) => expect(output[index]).toBeCloseTo(expected, 6));
  });

  it('keeps the default ideal transient and DC models unchanged', () => {
    const idealCircuit = amplifier(0);
    const result = simulateCircuit(idealCircuit, { analysis: 'tran', duration: 0.001, step: 0.001, maxPoints: 20 });
    const output = result.transient?.signals['pin:U1:OUT'] ?? [];
    expect(result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);
    expect(output[0]).toBeCloseTo(0, 8);
    expect(output[1]).toBeGreaterThan(0.05);
    const limitedCircuit = amplifier(10);
    const dc = simulateCircuit(limitedCircuit, { analysis: 'dc' });
    expect(getPinVoltage(dc, limitedCircuit, { componentId: 'U1', pin: 'OUT' })).toBeCloseTo(0, 8);
  });
});
