import { describe, expect, it } from 'vitest';
import { PROJECT_MAP } from '../data/projects';
import { simulateCircuit } from './solver';
import { estimateCutoff, frequencyResponseFromAc, logarithmicFrequencies } from './frequency';

describe('frequency response analysis', () => {
  it('generates logarithmically spaced sweep frequencies', () => {
    const frequencies = logarithmicFrequencies(10, 10000, 4);
    expect(frequencies).toHaveLength(4);
    expect(frequencies[0]).toBeCloseTo(10, 8);
    expect(frequencies[1]).toBeCloseTo(100, 8);
    expect(frequencies[2]).toBeCloseTo(1000, 8);
    expect(frequencies[3]).toBeCloseTo(10000, 8);
  });

  it('interpolates a cutoff between logarithmic sweep samples', () => {
    const cutoff = estimateCutoff([
      { frequency: 100, magnitude: 1, magnitudeDb: 0, phase: 0 },
      { frequency: 1000, magnitude: 0.5, magnitudeDb: 20 * Math.log10(0.5), phase: 0 },
    ]);
    expect(cutoff).toBeCloseTo(Math.sqrt(100 * 1000), 6);
  });

  it('derives the RC cutoff and phase from actual complex AC results', () => {
    const circuit = PROJECT_MAP['low-pass-filter'].circuit;
    const cutoff = 1 / (2 * Math.PI * 1000 * 1e-6);
    const result = simulateCircuit(circuit, { analysis: 'ac', frequencies: [cutoff] });
    const response = frequencyResponseFromAc(circuit, result, { componentId: 'V1', pin: '+' }, { componentId: 'C1', pin: '1' });
    expect(response).toHaveLength(1);
    expect(response[0].magnitude).toBeCloseTo(Math.SQRT1_2, 3);
    expect(response[0].magnitudeDb).toBeCloseTo(-3.0103, 2);
    expect(response[0].phase).toBeCloseTo(-45, 2);
    expect(estimateCutoff(response)).toBeCloseTo(cutoff, 3);
  });
});
