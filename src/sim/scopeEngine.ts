import { buildNetlist } from './circuit';
import { simulateCircuit } from './solver';
import type { Circuit, Probe, SimulationResult } from './types';

/**
 * Oscilloscope acquisition, trigger, coupling and probe model.
 *
 * The instrument records its own transient run sized to the selected time/div, so a
 * 10 ms/div setting is not limited by the lab's shared 5 ms run. All voltages in the
 * model are ideal solver samples. Probe attenuation changes only the vertical range;
 * readings are scaled back to actual volts. No probe loading, bandwidth, noise or
 * calibrated instrument error is modelled.
 */

export const TIME_DIVISIONS = [1e-5, 2e-5, 5e-5, 1e-4, 2e-4, 5e-4, 1e-3, 2e-3, 5e-3, 1e-2] as const;
export const VOLT_DIVISIONS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10] as const;
export const PROBE_ATTENUATIONS = [1, 10, 100] as const;
export const SCREEN_DIVISIONS_X = 10;
export const SCREEN_DIVISIONS_Y = 8;
/** Acquisition length in divisions of time: three screens, so a trigger point can sit inside the record. */
export const RECORD_DIVISIONS = 30;
export const RECORD_POINTS = 1200;
/** Pre-trigger context shown to the left of the trigger point (two of ten divisions). */
export const PRETRIGGER_DIVISIONS = 2;

export type Coupling = 'DC' | 'AC' | 'GND';
export type Edge = 'rising' | 'falling';
export type TriggerMode = 'auto' | 'normal';
export type Attenuation = (typeof PROBE_ATTENUATIONS)[number];

export interface ChannelSettings {
  signal: string;
  coupling: Coupling;
  attenuation: Attenuation;
  voltsPerDiv: number;
  /** Vertical position in divisions; positive moves the trace up. */
  offsetDiv: number;
  enabled: boolean;
}

export interface TriggerSettings {
  source: string;
  edge: Edge;
  level: number;
  mode: TriggerMode;
}

/** Solver samples for every signal key on the same time axis. */
export interface ScopeRecord {
  times: number[];
  signals: Record<string, number[]>;
}

export type FrameStatus = 'triggered' | 'auto' | 'no-trigger' | 'no-record';

export interface ChannelFrame {
  /** Actual volts at the probe tip, after coupling (readings are in these units). */
  volts: number[];
  /** Vertical screen position in divisions from centre, including offset and probe scaling. */
  screenDiv: number[];
  /** True when any sample leaves the screen vertically. */
  overrange: boolean;
}

export interface ScopeFrame {
  status: FrameStatus;
  start: number;
  end: number;
  /** Absolute time of the trigger crossing, or null when not triggered. */
  triggerTime: number | null;
  times: number[];
  channels: ChannelFrame[];
}

export const DEFAULT_TIME_DIV = 5e-4;
export const DEFAULT_VOLT_DIV = 1;

export function windowDuration(timeDiv: number): number {
  return SCREEN_DIVISIONS_X * timeDiv;
}

export function acquisitionDuration(timeDiv: number): number {
  return RECORD_DIVISIONS * timeDiv;
}

/** Sample interval of the acquired record for a given time/div. */
export function sampleInterval(timeDiv: number): number {
  return acquisitionDuration(timeDiv) / RECORD_POINTS;
}

export function recordFromSimulation(result: SimulationResult | null | undefined): ScopeRecord | null {
  const transient = result?.transient;
  if (!transient || transient.times.length < 2) return null;
  return { times: transient.times, signals: transient.signals };
}

/** Run the solver for a scope record. Errors are returned as text, never thrown into the panel. */
export function acquireRecord(circuit: Circuit, timeDiv: number): { record: ScopeRecord | null; error: string | null } {
  try {
    const result = simulateCircuit(circuit, { analysis: 'tran', duration: acquisitionDuration(timeDiv), maxPoints: RECORD_POINTS });
    const record = recordFromSimulation(result);
    if (record) return { record, error: null };
    const errors = result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error').map((diagnostic) => diagnostic.message);
    return { record: null, error: errors.join(' ') || 'No transient samples were produced for this circuit.' };
  } catch (error) {
    return { record: null, error: error instanceof Error ? error.message : 'Acquisition failed.' };
  }
}

function finiteMean(values: number[]): number {
  let sum = 0;
  let count = 0;
  for (const value of values) if (Number.isFinite(value)) { sum += value; count += 1; }
  return count ? sum / count : 0;
}

/**
 * Coupling. AC removes the record mean (an ideal high-pass with a cutoff far below the record;
 * no RC time constant is modelled). GND shows a flat zero trace.
 */
export function coupleSeries(values: number[], coupling: Coupling): number[] {
  if (coupling === 'GND') return values.map(() => 0);
  if (coupling === 'DC') return values.slice();
  const mean = finiteMean(values);
  return values.map((value) => value - mean);
}

/** Convert actual probe-tip volts to a screen position in divisions from centre. */
export function voltsToDivisions(volts: number, channel: Pick<ChannelSettings, 'attenuation' | 'voltsPerDiv' | 'offsetDiv'>): number {
  return (volts / channel.attenuation) / channel.voltsPerDiv + channel.offsetDiv;
}

/** Inverse of voltsToDivisions, for cursor readouts. */
export function divisionsToVolts(division: number, channel: Pick<ChannelSettings, 'attenuation' | 'voltsPerDiv' | 'offsetDiv'>): number {
  return (division - channel.offsetDiv) * channel.voltsPerDiv * channel.attenuation;
}

function triggerSeries(record: ScopeRecord, trigger: TriggerSettings, channels: ChannelSettings[]): number[] | null {
  const source = record.signals[trigger.source];
  if (!source) return null;
  const channel = channels.find((candidate) => candidate.enabled && candidate.signal === trigger.source);
  // Triggering follows the coupled waveform when the source channel is AC coupled, as real scopes do.
  return channel && channel.coupling === 'AC' ? coupleSeries(source, 'AC') : source;
}

/** Interpolated time at which a trigger edge crosses the level between samples i-1 and i. */
function crossingTime(times: number[], values: number[], index: number, level: number): number {
  const previous = values[index - 1]!;
  const current = values[index]!;
  const fraction = (level - previous) / (current - previous || 1);
  return times[index - 1]! + fraction * (times[index]! - times[index - 1]!);
}

export function findTrigger(record: ScopeRecord, timeDiv: number, trigger: TriggerSettings, channels: ChannelSettings[]): number | null {
  const values = triggerSeries(record, trigger, channels);
  if (!values || !Number.isFinite(trigger.level)) return null;
  const { times } = record;
  const span = windowDuration(timeDiv);
  const pre = PRETRIGGER_DIVISIONS * timeDiv;
  const first = times[0]!;
  const last = times.at(-1)!;
  // The latest crossing whose full window fits inside the record wins.
  for (let index = times.length - 1; index > 0; index -= 1) {
    const previous = values[index - 1]!;
    const current = values[index]!;
    if (!Number.isFinite(previous) || !Number.isFinite(current)) continue;
    const crossed = trigger.edge === 'rising'
      ? previous < trigger.level && current >= trigger.level
      : previous > trigger.level && current <= trigger.level;
    if (!crossed) continue;
    const tc = crossingTime(times, values, index, trigger.level);
    const start = tc - pre;
    if (start >= first - 1e-12 && start + span <= last + 1e-12) return tc;
  }
  return null;
}

/**
 * Build the displayed frame. Trigger rules:
 *  - a valid edge crossing shows a window starting PRETRIGGER_DIVISIONS before the edge;
 *  - with no crossing, AUTO free-runs on the latest window and NORMAL shows nothing.
 */
export function acquireFrame(record: ScopeRecord | null, timeDiv: number, channels: ChannelSettings[], trigger: TriggerSettings): ScopeFrame {
  const empty = (status: FrameStatus, start = 0): ScopeFrame => ({
    status, start, end: start + windowDuration(timeDiv), triggerTime: null, times: [],
    channels: channels.map(() => ({ volts: [], screenDiv: [], overrange: false })),
  });
  if (!record || record.times.length < 2) return empty('no-record');
  const span = windowDuration(timeDiv);
  const first = record.times[0]!;
  const last = record.times.at(-1)!;
  const triggerTime = findTrigger(record, timeDiv, trigger, channels);
  let start: number;
  let status: FrameStatus;
  if (triggerTime !== null) {
    start = triggerTime - PRETRIGGER_DIVISIONS * timeDiv;
    status = 'triggered';
  } else if (trigger.mode === 'auto') {
    start = Math.max(first, last - span);
    status = 'auto';
  } else {
    return empty('no-trigger');
  }
  const end = start + span;
  const indices: number[] = [];
  record.times.forEach((time, index) => { if (time >= start - 1e-12 && time <= end + 1e-12) indices.push(index); });
  const times = indices.map((index) => record.times[index]!);
  const frameChannels: ChannelFrame[] = channels.map((channel) => {
    const source = record.signals[channel.signal] ?? [];
    const coupled = coupleSeries(source, channel.coupling);
    const volts = indices.map((index) => coupled[index] ?? Number.NaN);
    const screenDiv = volts.map((value) => voltsToDivisions(value, channel));
    const limit = SCREEN_DIVISIONS_Y / 2;
    const overrange = channel.enabled && screenDiv.some((value) => Number.isFinite(value) && Math.abs(value) > limit);
    return { volts, screenDiv, overrange };
  });
  return { status, start, end, triggerTime, times, channels: frameChannels };
}

/** Index of the signal key for a probe, using the netlist net that the pin belongs to. */
export function probeSignal(circuit: Circuit, probe: Probe): string | null {
  const net = buildNetlist(circuit).pinNets[`${probe.componentId}:${probe.pin}`];
  return net === undefined ? null : `node:${net}`;
}

/** Default channel sources: CH1 on the last node and CH2 on the first node, like the previous scope. */
export function defaultChannelSignals(keys: string[]): { ch1: string; ch2: string } {
  // Ground (node:0) is a flat zero trace, so it is skipped unless it is the only signal.
  const usable = keys.filter((key) => key !== 'node:0');
  const nodes = usable.filter((key) => key.startsWith('node:'));
  return {
    ch1: nodes.at(-1) ?? usable[0] ?? keys[0] ?? '',
    ch2: nodes[0] ?? usable[0] ?? keys[0] ?? '',
  };
}

export function defaultChannel(signal: string, overrides: Partial<ChannelSettings> = {}): ChannelSettings {
  return { signal, coupling: 'DC', attenuation: 1, voltsPerDiv: DEFAULT_VOLT_DIV, offsetDiv: 0, enabled: true, ...overrides };
}
