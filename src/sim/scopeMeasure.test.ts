import { describe, expect, it } from 'vitest';
import { fractionToTime, measureSeries, timeCursorReadout, valueAt } from './scopeMeasure';

/** Uniform time grid with `count` samples over `duration` seconds. */
function grid(duration: number, count: number): number[] {
  return Array.from({ length: count }, (_, index) => (index * duration) / (count - 1));
}

describe('oscilloscope measurements from simulated samples', () => {
  it('reads frequency, amplitude, mean and RMS of a sine', () => {
    const times = grid(0.01, 4001); // ten cycles at 1 kHz
    const values = times.map((t) => 0.5 + 2 * Math.sin(2 * Math.PI * 1000 * t));
    const m = measureSeries(times, values);
    expect(m.frequency).toBeCloseTo(1000, 0);
    expect(m.period).toBeCloseTo(0.001, 6);
    expect(m.vmax).toBeCloseTo(2.5, 3);
    expect(m.vmin).toBeCloseTo(-1.5, 3);
    expect(m.vpp).toBeCloseTo(4, 3);
    expect(m.vamp).toBeCloseTo(2, 3);
    expect(m.vmean).toBeCloseTo(0.5, 2);
    // RMS of a sine plus DC: sqrt(mean² + amp²/2) = sqrt(0.25 + 2) = 1.5.
    expect(m.vrms).toBeCloseTo(1.5, 2);
    expect(m.duty).toBeCloseTo(0.5, 2);
    expect(m.cycles).toBe(8);
  });

  it('measures duty cycle of a square wave with exact samples', () => {
    for (const duty of [0.25, 0.5, 0.8]) {
      const perCycle = 1000;
      const cycles = 6;
      const times = grid(cycles * 0.001, cycles * perCycle + 1);
      const values = times.map((t) => ((t / 0.001) % 1 < duty ? 3.3 : 0));
      const m = measureSeries(times, values);
      expect(m.duty).toBeGreaterThan(duty - 0.01);
      expect(m.duty).toBeLessThan(duty + 0.01);
      expect(m.frequency).toBeCloseTo(1000, -1);
      expect(m.vpp).toBeCloseTo(3.3, 6);
    }
  });

  it('reports NaN, never an invented value, for flat or single-cycle signals', () => {
    const times = grid(0.01, 101);
    const flat = measureSeries(times, times.map(() => 2));
    expect(flat.vpp).toBe(0);
    expect(flat.frequency).toBeNaN();
    expect(flat.duty).toBeNaN();
    expect(flat.vmean).toBeCloseTo(2, 9);

    const oneCycle = measureSeries(grid(0.001, 201), grid(0.001, 201).map((t) => Math.sin(2 * Math.PI * 1000 * t)));
    expect(oneCycle.frequency).toBeNaN();
    expect(oneCycle.cycles).toBe(0);
  });

  it('ignores non-finite samples and reports NaN for too few samples', () => {
    expect(measureSeries([0], [1]).vmax).toBeNaN();
    const times = grid(0.005, 501); // five cycles: enough rising edges for a period
    const values = times.map((t) => Math.sin(2 * Math.PI * 1000 * t));
    values[10] = Number.NaN;
    const m = measureSeries(times, values);
    expect(Number.isFinite(m.frequency)).toBe(true);
    expect(m.frequency).toBeCloseTo(1000, 0);
  });

  it('interpolates cursor voltages and reports ΔT, 1/ΔT and ΔV', () => {
    const times = [0, 1, 2, 3];
    const values = [0, 10, 20, 30];
    const cursor = timeCursorReadout(times, values, 0.5, 2.5);
    expect(cursor.deltaTime).toBeCloseTo(2, 12);
    expect(cursor.frequency).toBeCloseTo(0.5, 12);
    expect(cursor.va).toBeCloseTo(5, 12);
    expect(cursor.vb).toBeCloseTo(25, 12);
    expect(cursor.deltaVoltage).toBeCloseTo(20, 12);
  });

  it('clamps interpolation at record ends and maps cursor fractions into the window', () => {
    expect(valueAt([0, 1], [4, 8], -5)).toBe(4);
    expect(valueAt([0, 1], [4, 8], 5)).toBe(8);
    expect(valueAt([], [], 0)).toBeNaN();
    expect(fractionToTime(0.002, 0.01, 0.5)).toBeCloseTo(0.007, 12);
    expect(fractionToTime(0, 1, -1)).toBe(0);
    expect(fractionToTime(0, 1, 2)).toBe(1);
  });
});
