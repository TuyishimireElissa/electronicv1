import { buildNetlist, getNetForPin } from './circuit';
import type { AcPoint, Circuit, Probe, SimulationResult } from './types';

export interface FrequencyResponsePoint {
  frequency: number;
  /** Linear output/input magnitude ratio. */
  magnitude: number;
  magnitudeDb: number;
  /** Output phase minus input phase, normalized to [-180, 180] degrees. */
  phase: number;
}

export function logarithmicFrequencies(start: number, stop: number, points: number): number[] {
  if (!Number.isFinite(start) || !Number.isFinite(stop) || start <= 0 || stop < start || !Number.isFinite(points) || points < 2) return [];
  const count = Math.max(2, Math.min(200, Math.floor(points)));
  const ratio = stop / start;
  return Array.from({ length: count }, (_, index) => start * ratio ** (index / (count - 1)));
}

function polar(point: AcPoint, net: string | undefined): { magnitude: number; phase: number } | undefined {
  if (!net) return undefined;
  if (net === '0') return { magnitude: 0, phase: 0 };
  const value = point.nodes[net];
  return value ? { magnitude: value.magnitude, phase: value.phase } : undefined;
}

function normalizePhase(phase: number): number {
  return ((phase + 180) % 360 + 360) % 360 - 180;
}

/** Convert complex AC node results into an output/input transfer response. */
export function frequencyResponseFromAc(
  circuit: Circuit,
  result: SimulationResult,
  input: Probe,
  output: Probe,
): FrequencyResponsePoint[] {
  const netlist = buildNetlist(circuit);
  const inputNet = getNetForPin(netlist, input);
  const outputNet = getNetForPin(netlist, output);
  if (!inputNet || !outputNet || !result.ac) return [];
  return result.ac.points.flatMap((point) => {
    const source = polar(point, inputNet);
    const load = polar(point, outputNet);
    if (!source || !load || source.magnitude < 1e-12 || !Number.isFinite(load.magnitude)) return [];
    const magnitude = load.magnitude / source.magnitude;
    if (!Number.isFinite(magnitude) || magnitude <= 0) return [];
    return [{
      frequency: point.frequency,
      magnitude,
      magnitudeDb: 20 * Math.log10(magnitude),
      phase: normalizePhase(load.phase - source.phase),
    }];
  });
}

export function estimateCutoff(points: FrequencyResponsePoint[]): number {
  const target = -20 * Math.log10(Math.SQRT2);
  let best: FrequencyResponsePoint | undefined;
  for (const point of points) {
    if (!Number.isFinite(point.magnitudeDb)) continue;
    if (!best || Math.abs(point.magnitudeDb - target) < Math.abs(best.magnitudeDb - target)) best = point;
  }
  return best?.frequency ?? Number.NaN;
}
