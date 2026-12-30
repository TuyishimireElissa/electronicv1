export interface NumericalErrorReport {
  /** Absolute difference between simulated and documented values. */
  absolute: number;
  /** Relative error; null when the documented value is zero or input is invalid. */
  relative: number | null;
  /** Relative error as a percentage; null when it is not meaningful. */
  percent: number | null;
  withinTolerance: boolean;
}

/**
 * Compare a solver result with an analytical or documented reference without
 * hiding invalid values. A zero reference reports absolute error only because
 * a relative percentage would be undefined.
 */
export function numericalError(actual: number, expected: number, tolerance: number): NumericalErrorReport {
  if (!Number.isFinite(actual) || !Number.isFinite(expected) || !Number.isFinite(tolerance) || tolerance < 0) {
    return { absolute: Number.NaN, relative: null, percent: null, withinTolerance: false };
  }
  const absolute = Math.abs(actual - expected);
  const relative = expected === 0 ? null : absolute / Math.abs(expected);
  return {
    absolute,
    relative,
    percent: relative === null ? null : relative * 100,
    withinTolerance: absolute <= tolerance,
  };
}
