/**
 * Measurements derived from the displayed oscilloscope window. Every value is computed from
 * solver samples with linear interpolation; unmeasurable quantities are NaN, never invented.
 */

export interface ChannelMeasurements {
  vmax: number;
  vmin: number;
  /** Peak-to-peak amplitude. */
  vpp: number;
  /** Amplitude: half of peak-to-peak. */
  vamp: number;
  vmean: number;
  vrms: number;
  /** Period between successive rising mid-level crossings, seconds. */
  period: number;
  frequency: number;
  /** Fraction of time above the mid level across complete cycles, 0..1. */
  duty: number;
  /** Number of complete rising-to-rising cycles inside the window. */
  cycles: number;
}

export const NO_MEASUREMENTS: ChannelMeasurements = {
  vmax: Number.NaN, vmin: Number.NaN, vpp: Number.NaN, vamp: Number.NaN, vmean: Number.NaN, vrms: Number.NaN,
  period: Number.NaN, frequency: Number.NaN, duty: Number.NaN, cycles: 0,
};

interface Crossing { time: number; rising: boolean }

/** Flat-signal threshold: swings smaller than this are treated as no signal. */
export const MIN_SWING_V = 1e-9;

function midLevelCrossings(times: number[], values: number[], level: number): Crossing[] {
  const crossings: Crossing[] = [];
  for (let index = 1; index < values.length; index += 1) {
    const previous = values[index - 1]! - level;
    const current = values[index]! - level;
    if (!Number.isFinite(previous) || !Number.isFinite(current)) continue;
    const t0 = times[index - 1]!;
    const t1 = times[index]!;
    if (previous < 0 && current >= 0) {
      crossings.push({ time: t0 + (-previous / (current - previous || 1)) * (t1 - t0), rising: true });
    } else if (previous >= 0 && current < 0) {
      crossings.push({ time: t0 + (-previous / (current - previous || 1)) * (t1 - t0), rising: false });
    }
  }
  return crossings;
}

/** Measure one channel over the samples it is given. */
export function measureSeries(times: number[], values: number[]): ChannelMeasurements {
  const length = Math.min(times.length, values.length);
  const finite: number[] = [];
  const finiteTimes: number[] = [];
  for (let index = 0; index < length; index += 1) {
    if (Number.isFinite(values[index]) && Number.isFinite(times[index])) {
      finite.push(values[index]!);
      finiteTimes.push(times[index]!);
    }
  }
  if (finite.length < 2) return { ...NO_MEASUREMENTS };
  const vmax = Math.max(...finite);
  const vmin = Math.min(...finite);
  const vpp = vmax - vmin;
  const vmean = finite.reduce((sum, value) => sum + value, 0) / finite.length;
  const vrms = Math.sqrt(finite.reduce((sum, value) => sum + value * value, 0) / finite.length);
  const base = { vmax, vmin, vpp, vamp: vpp / 2, vmean, vrms };
  if (vpp <= MIN_SWING_V) return { ...NO_MEASUREMENTS, ...base, cycles: 0 };
  const mid = (vmax + vmin) / 2;
  const crossings = midLevelCrossings(finiteTimes, finite, mid);
  const rises = crossings.filter((crossing) => crossing.rising);
  if (rises.length < 2) return { ...NO_MEASUREMENTS, ...base, cycles: 0 };
  const first = rises[0]!.time;
  const last = rises.at(-1)!.time;
  const period = (last - first) / (rises.length - 1);
  // High time: each rising crossing starts a high interval that ends at the next crossing (always falling).
  let high = 0;
  crossings.forEach((crossing, index) => {
    if (!crossing.rising || crossing.time < first || crossing.time >= last) return;
    const end = Math.min(crossings[index + 1]?.time ?? last, last);
    high += Math.max(0, end - crossing.time);
  });
  const span = last - first;
  return {
    ...base,
    period,
    frequency: period > 0 ? 1 / period : Number.NaN,
    duty: span > 0 ? high / span : Number.NaN,
    cycles: rises.length - 1,
  };
}

/** Linear interpolation of a signal at time t, clamped to the record ends. */
export function valueAt(times: number[], values: number[], time: number): number {
  if (times.length === 0 || values.length === 0) return Number.NaN;
  if (time <= times[0]!) return values[0]!;
  if (time >= times.at(-1)!) return values.at(-1)!;
  let index = 1;
  while (index < times.length && times[index]! < time) index += 1;
  const t0 = times[index - 1]!;
  const t1 = times[index]!;
  const fraction = (time - t0) / (t1 - t0 || 1);
  return values[index - 1]! + fraction * (values[index]! - values[index - 1]!);
}

export interface TimeCursorReadout {
  /** Cursor times in seconds. */
  ta: number;
  tb: number;
  deltaTime: number;
  /** 1/ΔT in hertz. */
  frequency: number;
  va: number;
  vb: number;
  deltaVoltage: number;
}

export function timeCursorReadout(times: number[], values: number[], ta: number, tb: number): TimeCursorReadout {
  const va = valueAt(times, values, ta);
  const vb = valueAt(times, values, tb);
  const deltaTime = tb - ta;
  return {
    ta, tb, deltaTime,
    frequency: deltaTime !== 0 ? 1 / Math.abs(deltaTime) : Number.NaN,
    va, vb, deltaVoltage: vb - va,
  };
}

/** Map a horizontal cursor fraction (0 left .. 1 right) to absolute time within the window. */
export function fractionToTime(start: number, span: number, fraction: number): number {
  return start + Math.min(1, Math.max(0, fraction)) * span;
}
