import { breadboardToCircuit, type BreadboardState } from './breadboard';
import type { Circuit } from '../sim/types';

/**
 * Which circuit the instruments measure. The studio schematic is the default. The breadboard
 * board is the alternative. Editing controls always act on the studio schematic, so a learner
 * never mistakes a breadboard reading for an edit to the schematic.
 */
export type BenchSource = 'studio' | 'breadboard';

export const BENCH_SOURCE_KEY = 'eml:bench-source-v1';

export function parseBenchSource(value: unknown): BenchSource {
  return value === 'breadboard' ? 'breadboard' : 'studio';
}

export function loadBenchSource(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): BenchSource {
  try { return parseBenchSource(storage?.getItem(BENCH_SOURCE_KEY)); } catch { return 'studio'; }
}

export function saveBenchSource(source: BenchSource, storage: Pick<Storage, 'setItem'> | undefined = safeStorage()): void {
  try { storage?.setItem(BENCH_SOURCE_KEY, source); } catch { /* Storage may be blocked; the choice then lasts for this session only. */ }
}

/** The circuit that instruments measure for the chosen source. Studio returns the schematic itself, unchanged. */
export function resolveBenchCircuit(source: BenchSource, studio: Circuit, board: BreadboardState): Circuit {
  return source === 'breadboard' ? breadboardToCircuit(board) : studio;
}

export function benchSourceLabel(source: BenchSource): string {
  return source === 'breadboard' ? 'Breadboard board' : 'Studio schematic';
}

function safeStorage(): Storage | undefined {
  try { return typeof localStorage === 'undefined' ? undefined : localStorage; } catch { return undefined; }
}
