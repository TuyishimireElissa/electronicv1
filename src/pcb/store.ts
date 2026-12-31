import { useMemo, useSyncExternalStore } from 'react';
import { simulateCircuit } from '../sim/solver';
import type { SimulationResult } from '../sim/types';
import { compileBoard, type PcbCompiled } from './compile';
import { sanitizeFaults } from './faults';
import { createLedCard } from './samples';
import { isValidPcbBoard, type PcbBoard } from './model';

/**
 * The shared PCB board. The PCB workspace edits it (replacing parts, reverting faults, injecting
 * practice faults), and the instrument rack measures it through the PCB bench source. It is saved
 * in browser storage under its own key, so a reload keeps the board and its faults. Probe choices
 * are session state and are not saved.
 */
export const PCB_STORAGE_KEY = 'eml:pcb-workspace-v1';

let current: PcbBoard | null = null;
const listeners = new Set<() => void>();

function storageOrUndefined(): Storage | undefined {
  try { return typeof localStorage === 'undefined' ? undefined : localStorage; } catch { return undefined; }
}

/** Parses a saved board. Damaged entries fall back to the sample card, and faults with broken structure are dropped. */
export function parsePcbBoard(raw: string | null): PcbBoard {
  try {
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isValidPcbBoard(parsed)) return { ...parsed, faults: sanitizeFaults(parsed.faults) };
    }
  } catch { /* A damaged optional board save must not block the lab. */ }
  return createLedCard();
}

function readStorage(): PcbBoard {
  try { return parsePcbBoard(storageOrUndefined()?.getItem(PCB_STORAGE_KEY) ?? null); } catch { return createLedCard(); }
}

export function getPcbBoard(): PcbBoard {
  if (!current) current = readStorage();
  return current;
}

export type PcbUpdate = PcbBoard | ((board: PcbBoard) => PcbBoard);

export function setPcbBoard(update: PcbUpdate): void {
  const base = getPcbBoard();
  const next = typeof update === 'function' ? update(base) : update;
  if (next === base) return;
  current = next;
  try { storageOrUndefined()?.setItem(PCB_STORAGE_KEY, JSON.stringify(next)); } catch { /* Storage may be disabled; the board still works in memory. */ }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function usePcbBoard(): PcbBoard {
  return useSyncExternalStore(subscribe, getPcbBoard, getPcbBoard);
}

export interface PcbSolution {
  compiled: PcbCompiled;
  /** Null when the solver rejected the board. Readings are then unavailable, and the reason is in `error`. */
  simulation: SimulationResult | null;
  error: string | null;
}

const solutionCache = new WeakMap<PcbBoard, PcbSolution>();

/** Compiles and solves a board's DC operating point. Cached per board object, so an unchanged board is solved once. */
export function solvePcbBoard(board: PcbBoard): PcbSolution {
  let solution = solutionCache.get(board);
  if (!solution) {
    const compiled = compileBoard(board);
    try {
      const simulation = simulateCircuit(compiled.circuit, { analysis: 'dc' });
      solution = { compiled, simulation, error: null };
    } catch (error) {
      solution = { compiled, simulation: null, error: error instanceof Error ? error.message : 'The board solver failed.' };
    }
    solutionCache.set(board, solution);
  }
  return solution;
}

export function usePcbSolution(): PcbSolution {
  const board = usePcbBoard();
  return useMemo(() => solvePcbBoard(board), [board]);
}

export function compilePcbBoard(board: PcbBoard): PcbCompiled {
  return solvePcbBoard(board).compiled;
}

/** Board element ids the two meter probes touch. Session state, not saved. */
export interface PcbProbes { a: string | null; b: string | null }
let probes: PcbProbes = { a: null, b: null };
const probeListeners = new Set<() => void>();

export function getPcbProbes(): PcbProbes { return probes; }

export function setPcbProbe(which: 'a' | 'b', element: string | null): void {
  if (probes[which] === element) return;
  probes = { ...probes, [which]: element };
  probeListeners.forEach((listener) => listener());
}

export function usePcbProbes(): PcbProbes {
  return useSyncExternalStore((listener) => {
    probeListeners.add(listener);
    return () => { probeListeners.delete(listener); };
  }, getPcbProbes, getPcbProbes);
}

/** Test-only: forget the in-memory board and probes so the next read reloads from storage. */
export function resetPcbStoreForTests(): void {
  current = null;
  probes = { a: null, b: null };
}
