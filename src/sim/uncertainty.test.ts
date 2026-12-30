import { describe, expect, it } from 'vitest';
import { makeComponent } from './library';
import { componentToleranceRange, dividerToleranceEstimate, estimateMeterUncertainty, toleranceRange } from './uncertainty';

describe('component tolerance and measurement uncertainty', () => {
  it('calculates a symmetric component tolerance range', () => {
    const range = toleranceRange(1000, 5);
    expect(range.minimum).toBeCloseTo(950, 8);
    expect(range.maximum).toBeCloseTo(1050, 8);
    expect(range.standardUncertainty).toBeCloseTo(50 / Math.sqrt(3), 8);
  });

  it('reads tolerance metadata without changing the nominal component value', () => {
    const resistor = makeComponent('resistor', 'R1', 'R1', 0, 0, { resistance: 1000, tolerance: 5 });
    const range = componentToleranceRange(resistor, 'resistance');
    expect(resistor.params.resistance).toBe(1000);
    expect(range.minimum).toBe(950);
    expect(range.maximum).toBe(1050);
  });

  it('finds divider tolerance corners and propagates independent variation', () => {
    const estimate = dividerToleranceEstimate(10, 1000, 1000, 5, 5);
    expect(estimate.nominal).toBeCloseTo(5, 8);
    expect(estimate.minimum).toBeCloseTo(10 * 950 / (1050 + 950), 8);
    expect(estimate.maximum).toBeCloseTo(10 * 1050 / (950 + 1050), 8);
    expect(estimate.expandedUncertainty).toBeGreaterThan(0);
    expect(estimate.expandedUncertainty).toBeLessThan(estimate.maximum - estimate.minimum);
  });

  it('reports a finite positive expanded uncertainty for a valid meter reading', () => {
    const result = estimateMeterUncertainty({ value: 5, unit: 'V', label: 'DC voltage' }, 20);
    expect(Number.isFinite(result.standardUncertainty)).toBe(true);
    expect(result.expandedUncertainty).toBeGreaterThan(0);
    expect(result.expandedUncertainty).toBe(2 * result.standardUncertainty);
  });
});
