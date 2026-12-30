export interface SamplingGuide {
  /** Conservative voltage half-width at each displayed solver sample. */
  halfWidths: number[];
  maximum: number;
  /** Largest adjacent sample interval in seconds. */
  timestep: number;
}

/**
 * Estimate a visual interpolation guide from finite solver samples. For each
 * sample, the largest adjacent slope is multiplied by half the largest local
 * timestep. This is deliberately conservative and is NOT a calibrated
 * instrument uncertainty, a statistical confidence interval, or a solver-error
 * bound. It only helps the user see where finite sampling can smear an edge.
 */
export function samplingGuide(times: number[], values: number[]): SamplingGuide {
  if (times.length !== values.length || times.length < 2) return { halfWidths: [], maximum: 0, timestep: 0 };
  if ([...times, ...values].some((value) => !Number.isFinite(value))) return { halfWidths: values.map(() => Number.NaN), maximum: Number.NaN, timestep: 0 };
  let timestep = 0;
  const halfWidths = values.map((_, index) => {
    const slopes: number[] = [];
    const intervals: number[] = [];
    if (index > 0) {
      const interval = times[index] - times[index - 1];
      if (interval > 0 && Number.isFinite(interval)) {
        intervals.push(interval);
        slopes.push(Math.abs((values[index] - values[index - 1]) / interval));
      }
    }
    if (index < values.length - 1) {
      const interval = times[index + 1] - times[index];
      if (interval > 0 && Number.isFinite(interval)) {
        intervals.push(interval);
        slopes.push(Math.abs((values[index + 1] - values[index]) / interval));
      }
    }
    if (!intervals.length || !slopes.length) return 0;
    const localStep = Math.max(...intervals);
    timestep = Math.max(timestep, localStep);
    const slope = Math.max(...slopes);
    const halfWidth = slope * localStep / 2;
    return Number.isFinite(halfWidth) ? halfWidth : 0;
  });
  return { halfWidths, maximum: Math.max(0, ...halfWidths), timestep };
}
