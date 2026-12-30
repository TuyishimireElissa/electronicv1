import { describe, expect, it } from 'vitest';
import { samplingGuide } from './scope';

describe('oscilloscope sampling guide', () => {
  it('conservatively estimates finite-timestep interpolation half-widths', () => {
    const guide = samplingGuide([0, 1, 2], [0, 1, 0]);
    expect(guide.timestep).toBe(1);
    expect(guide.halfWidths).toEqual([0.5, 0.5, 0.5]);
    expect(guide.maximum).toBe(0.5);
  });

  it('handles flat signals and invalid sample arrays without inventing readings', () => {
    expect(samplingGuide([0, 1], [2, 2]).maximum).toBe(0);
    expect(samplingGuide([0], [2])).toEqual({ halfWidths: [], maximum: 0, timestep: 0 });
    expect(samplingGuide([0, 1], [2]).halfWidths).toEqual([]);
    expect(samplingGuide([0, 1], [0, Number.NaN]).maximum).toBeNaN();
  });
});
