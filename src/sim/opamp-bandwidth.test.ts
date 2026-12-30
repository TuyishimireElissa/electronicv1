import { describe, expect, it } from 'vitest';
import { getProject } from '../data/projects';
import { cloneCircuit } from './circuit';
import { frequencyResponseFromAc } from './frequency';
import { simulateCircuit } from './solver';
import type { Circuit } from './types';

function amplifier(bandwidth: number): Circuit {
  const circuit = cloneCircuit(getProject('opamp-noninverting')!.circuit);
  const opamp = circuit.components.find((component) => component.id === 'U1')!;
  opamp.params.gain = 100000;
  opamp.params.bandwidth = bandwidth;
  return circuit;
}

function analyticalResponse(frequency: number, bandwidth: number): { magnitude: number; phase: number } {
  const gain = 100000;
  const beta = 1 / 10; // R1 = 1 kΩ, R2 = 9 kΩ: noise gain = 10.
  const x = frequency / bandwidth;
  const denominator = 1 + x * x;
  // A(f) = A0 / (1 + jx).
  const aRe = gain / denominator;
  const aIm = -gain * x / denominator;
  // H = A / (1 + beta A).
  const dRe = 1 + beta * aRe;
  const dIm = beta * aIm;
  const dSquared = dRe * dRe + dIm * dIm;
  const hRe = (aRe * dRe + aIm * dIm) / dSquared;
  const hIm = (aIm * dRe - aRe * dIm) / dSquared;
  return { magnitude: Math.hypot(hRe, hIm), phase: Math.atan2(hIm, hRe) * 180 / Math.PI };
}

describe('single-pole op-amp small-signal model', () => {
  it('matches the analytical closed-loop response over frequency', () => {
    const circuit = amplifier(10);
    const frequencies = [1000, 100000, 1000000];
    const result = simulateCircuit(circuit, { analysis: 'ac', frequencies });
    const response = frequencyResponseFromAc(circuit, result, { componentId: 'VIN', pin: '+' }, { componentId: 'U1', pin: 'OUT' });
    expect(response).toHaveLength(frequencies.length);
    response.forEach((point, index) => {
      const expected = analyticalResponse(point.frequency, 10);
      expect(Math.abs(point.magnitude - expected.magnitude) / expected.magnitude).toBeLessThan(1e-6);
      const phaseError = Math.abs(point.phase - expected.phase);
      expect(phaseError).toBeLessThan(0.001);
    });
  });

  it('does not claim or introduce transient slew-rate behavior from the AC pole', () => {
    const idealCircuit = amplifier(0);
    const limitedCircuit = amplifier(10);
    const options = { analysis: 'tran' as const, duration: 0.001, step: 0.00001, maxPoints: 200 };
    const ideal = simulateCircuit(idealCircuit, options);
    const limited = simulateCircuit(limitedCircuit, options);
    const idealOutput = ideal.transient?.signals['pin:U1:OUT'] ?? [];
    const limitedOutput = limited.transient?.signals['pin:U1:OUT'] ?? [];
    expect(limitedOutput).toHaveLength(idealOutput.length);
    limitedOutput.forEach((value, index) => expect(value).toBeCloseTo(idealOutput[index], 10));
  });

  it('preserves the ideal frequency-flat model when bandwidth is zero', () => {
    const idealCircuit = amplifier(0);
    const limitedCircuit = amplifier(10);
    const frequencies = [1000, 1000000];
    const ideal = simulateCircuit(idealCircuit, { analysis: 'ac', frequencies });
    const limited = simulateCircuit(limitedCircuit, { analysis: 'ac', frequencies });
    const idealResponse = frequencyResponseFromAc(idealCircuit, ideal, { componentId: 'VIN', pin: '+' }, { componentId: 'U1', pin: 'OUT' });
    const limitedResponse = frequencyResponseFromAc(limitedCircuit, limited, { componentId: 'VIN', pin: '+' }, { componentId: 'U1', pin: 'OUT' });
    expect(idealResponse[0].magnitude).toBeCloseTo(idealResponse[1].magnitude, 8);
    expect(limitedResponse[1].magnitude).toBeLessThan(idealResponse[1].magnitude * 0.8);
  });
});
