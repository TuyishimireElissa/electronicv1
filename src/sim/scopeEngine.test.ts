import { describe, expect, it } from 'vitest';
import {
  acquireFrame, coupleSeries, defaultChannel, defaultChannelSignals, divisionsToVolts, findTrigger, PRETRIGGER_DIVISIONS,
  RECORD_DIVISIONS, RECORD_POINTS, sampleInterval, acquisitionDuration, voltsToDivisions, type ChannelSettings, type ScopeRecord, type TriggerSettings,
} from './scopeEngine';

const TIME_DIV = 0.0005; // 0.5 ms/div: window 5 ms

/** Synthetic record: duration 30 divisions, sinusoid at 1 kHz with optional offset. */
function sineRecord(amplitude = 1, offset = 0, frequency = 1000): ScopeRecord {
  const duration = acquisitionDuration(TIME_DIV);
  const times = Array.from({ length: RECORD_POINTS + 1 }, (_, index) => (index * duration) / RECORD_POINTS);
  const values = times.map((t) => offset + amplitude * Math.sin(2 * Math.PI * frequency * t));
  return { times, signals: { 'node:OUT': values } };
}

const trigger = (overrides: Partial<TriggerSettings> = {}): TriggerSettings => ({ source: 'node:OUT', edge: 'rising', level: 0, mode: 'auto', ...overrides });
const channel = (overrides: Partial<ChannelSettings> = {}): ChannelSettings => defaultChannel('node:OUT', overrides);

describe('oscilloscope acquisition and timebase', () => {
  it('records three screens of time at the documented sample resolution', () => {
    expect(acquisitionDuration(TIME_DIV)).toBeCloseTo(RECORD_DIVISIONS * TIME_DIV, 12);
    expect(sampleInterval(TIME_DIV)).toBeCloseTo(TIME_DIV / 40, 12);
  });

  it('a long time/div acquires beyond the lab shared 5 ms run', () => {
    expect(acquisitionDuration(0.01)).toBeGreaterThan(0.005);
  });
});

describe('oscilloscope coupling, probe scaling and vertical position', () => {
  it('AC coupling removes the mean, DC keeps it and GND flattens the trace', () => {
    const values = [1, 2, 3];
    expect(coupleSeries(values, 'DC')).toEqual([1, 2, 3]);
    expect(coupleSeries(values, 'AC')).toEqual([-1, 0, 1]);
    expect(coupleSeries(values, 'GND')).toEqual([0, 0, 0]);
  });

  it('a 10x probe divides the deflection; readings convert back to actual volts', () => {
    const plain = channel({ voltsPerDiv: 0.5, attenuation: 1 });
    const probe = channel({ voltsPerDiv: 0.5, attenuation: 10 });
    expect(voltsToDivisions(5, plain)).toBeCloseTo(10, 12);
    expect(voltsToDivisions(5, probe)).toBeCloseTo(1, 12);
    expect(divisionsToVolts(voltsToDivisions(3.3, probe), probe)).toBeCloseTo(3.3, 12);
  });

  it('offset shifts the trace by divisions', () => {
    expect(voltsToDivisions(0, channel({ offsetDiv: 2 }))).toBe(2);
  });

  it('flags overrange only when a sample leaves the screen', () => {
    const record = sineRecord(1);
    const small = acquireFrame(record, TIME_DIV, [channel({ voltsPerDiv: 0.1, attenuation: 1 })], trigger());
    expect(small.channels[0]!.overrange).toBe(true);
    const probed = acquireFrame(record, TIME_DIV, [channel({ voltsPerDiv: 0.1, attenuation: 10 })], trigger());
    expect(probed.channels[0]!.overrange).toBe(false);
    // The probe changes the range only: the readings stay at the actual 1 V peak.
    expect(Math.max(...probed.channels[0]!.volts)).toBeCloseTo(1, 2);
  });
});

describe('oscilloscope edge trigger', () => {
  it('places a valid rising edge with two divisions of pre-trigger context', () => {
    const record = sineRecord(1);
    const tc = findTrigger(record, TIME_DIV, trigger(), [channel()]);
    expect(tc).not.toBeNull();
    // Sine crosses zero rising at whole millisecond multiples.
    expect(tc! / 0.001).toBeCloseTo(Math.round(tc! / 0.001), 4);
    const frame = acquireFrame(record, TIME_DIV, [channel()], trigger());
    expect(frame.status).toBe('triggered');
    expect(frame.triggerTime).toBeCloseTo(tc!, 12);
    expect(frame.start).toBeCloseTo(tc! - PRETRIGGER_DIVISIONS * TIME_DIV, 12);
    expect(frame.end - frame.start).toBeCloseTo(10 * TIME_DIV, 12);
  });

  it('falling edges trigger on the downward crossing instead', () => {
    const record = sineRecord(1);
    const tc = findTrigger(record, TIME_DIV, trigger({ edge: 'falling' }), [channel()])!;
    expect(tc / 0.001).toBeCloseTo(Math.floor(tc / 0.001) + 0.5, 4);
  });

  it('reports no trigger for a level outside the signal swing', () => {
    const record = sineRecord(1);
    expect(findTrigger(record, TIME_DIV, trigger({ level: 5 }), [channel()])).toBeNull();
    const normal = acquireFrame(record, TIME_DIV, [channel()], trigger({ level: 5, mode: 'normal' }));
    expect(normal.status).toBe('no-trigger');
    expect(normal.times).toEqual([]);
    expect(normal.channels[0]!.volts).toEqual([]);
  });

  it('AUTO free-runs on the latest window when there is no crossing', () => {
    const record = sineRecord(1);
    const auto = acquireFrame(record, TIME_DIV, [channel()], trigger({ level: 5, mode: 'auto' }));
    expect(auto.status).toBe('auto');
    expect(auto.triggerTime).toBeNull();
    expect(auto.times.length).toBeGreaterThan(100);
    expect(auto.end).toBeCloseTo(record.times.at(-1)!, 9);
  });

  it('triggers on the coupled waveform when the source channel is AC coupled', () => {
    const record = sineRecord(0.5, 2);
    // Raw signal sits between 1.5 V and 2.5 V, so a 0 V level only works after AC coupling.
    const dc = findTrigger(record, TIME_DIV, trigger({ level: 0 }), [channel({ coupling: 'DC' })]);
    const ac = findTrigger(record, TIME_DIV, trigger({ level: 0 }), [channel({ coupling: 'AC' })]);
    expect(dc).toBeNull();
    expect(ac).not.toBeNull();
  });

  it('a record too short for a full window cannot be triggered in the normal way', () => {
    const tiny: ScopeRecord = { times: [0, 1e-6], signals: { 'node:OUT': [0, 1] } };
    const frame = acquireFrame(tiny, TIME_DIV, [channel()], trigger({ mode: 'normal' }));
    expect(frame.status).toBe('no-trigger');
    expect(acquireFrame(null, TIME_DIV, [channel()], trigger()).status).toBe('no-record');
  });
});

describe('channel defaults', () => {
  it('chooses the last node for CH1 and the first node for CH2', () => {
    expect(defaultChannelSignals(['node:0', 'node:A', 'source:V1', 'node:B'])).toEqual({ ch1: 'node:B', ch2: 'node:A' });
    expect(defaultChannelSignals(['node:0', 'source:V1'])).toEqual({ ch1: 'source:V1', ch2: 'source:V1' });
    expect(defaultChannelSignals(['source:V1'])).toEqual({ ch1: 'source:V1', ch2: 'source:V1' });
  });
});
