import { describe, expect, it } from 'vitest';
import { numericalError } from './validation';

describe('numerical error reporting', () => {
  it('reports absolute and relative error against a nonzero reference', () => {
    const report = numericalError(10.2, 10, 0.5);
    expect(report.absolute).toBeCloseTo(0.2, 12);
    expect(report.relative).toBeCloseTo(0.02, 12);
    expect(report.percent).toBeCloseTo(2, 12);
    expect(report.withinTolerance).toBe(true);
  });

  it('uses absolute error for a zero reference and rejects invalid input', () => {
    expect(numericalError(0, 0, 0.001)).toMatchObject({ absolute: 0, relative: null, percent: null, withinTolerance: true });
    expect(numericalError(0.002, 0, 0.001).withinTolerance).toBe(false);
    expect(numericalError(Number.NaN, 1, 1).withinTolerance).toBe(false);
    expect(numericalError(1, 1, -1).withinTolerance).toBe(false);
  });
});
