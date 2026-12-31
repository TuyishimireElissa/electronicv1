import { useMemo, useSyncExternalStore } from 'react';
import { simulateCircuit } from '../sim/solver';
import type { SimulationResult } from '../sim/types';
import { compileBoard, type CompileOptions, type PcbCompiled } from './compile';
import { sanitizeFaults } from './faults';
import { createLedCard } from './samples';
import { isValidPcbBoard, type PcbBoard } from './model';
import { boardHasStorage, chargeAfterSupply, type ChargeState, type PowerState } from './power';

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

/**
 * Whether the board's 5 V supply (J1) is connected. The bench keeps it connected. The mission flow sets it
 * from the learner's supply switch. Not saved here: the mission store saves it with the mission run.
 */
let supplyConnected = true;

/**
 * Stored charge on the board's capacitors. The supply is not saved, so every load starts connected, and a connected
 * supply charges the board. The charge is therefore not saved either: after a reload it starts charged, which blocks
 * passive readings until the learner discharges the board. That is the safe direction for an unknown state.
 */
let charge: ChargeState = 'charged';
/**
 * The power state as one object. useSyncExternalStore needs a stable snapshot: a new object on every read would
 * re-render forever. The object is replaced only when the supply or the charge changes.
 */
let powerSnapshot: PowerState = { supplyConnected, charge };

function refreshPowerSnapshot(): void {
  if (powerSnapshot.supplyConnected !== supplyConnected || powerSnapshot.charge !== charge) {
    powerSnapshot = { supplyConnected, charge };
  }
}

export function getPcbSupplyConnected(): boolean {
  return supplyConnected;
}

export function getPcbPowerState(): PowerState {
  return powerSnapshot;
}

/**
 * Connects or disconnects the board's supply. Connecting charges any storage on the board. Disconnecting keeps
 * the charge until the learner discharges it.
 */
export function setPcbSupplyConnected(connected: boolean): void {
  if (supplyConnected === connected) return;
  supplyConnected = connected;
  charge = chargeAfterSupply(connected, charge);
  refreshPowerSnapshot();
  listeners.forEach((listener) => listener());
}

/**
 * Discharges the board's stored charge. Refused while the supply is connected, because a connected supply
 * keeps the storage charged.
 */
export function dischargePcbStorage(): { ok: boolean; message: string } {
  if (supplyConnected) return { ok: false, message: 'Disconnect the supply (J1) before discharging.' };
  if (!boardHasStorage(getPcbBoard())) return { ok: true, message: 'This board has no storage to discharge.' };
  charge = 'discharged';
  refreshPowerSnapshot();
  listeners.forEach((listener) => listener());
  return { ok: true, message: 'Stored charge discharged.' };
}

export interface PcbSolution {
  compiled: PcbCompiled;
  /** Null when the solver rejected the board. Readings are then unavailable, and the reason is in `error`. */
  simulation: SimulationResult | null;
  error: string | null;
}

const solutionCache = new WeakMap<PcbBoard, PcbSolution>();
const isolatedSolutionCache = new WeakMap<PcbBoard, PcbSolution>();

/**
 * Compiles and solves a board's DC operating point. Cached per board object, so an unchanged board is solved once.
 * With `supplyConnected: false` the supply is left out of the circuit (see `CompileOptions`).
 */
export function solvePcbBoard(board: PcbBoard, options: CompileOptions = {}): PcbSolution {
  const supplyConnected = options.supplyConnected ?? true;
  const cache = supplyConnected ? solutionCache : isolatedSolutionCache;
  let solution = cache.get(board);
  if (!solution) {
    const compiled = compileBoard(board, { supplyConnected });
    try {
      const simulation = simulateCircuit(compiled.circuit, { analysis: 'dc' });
      solution = { compiled, simulation, error: null };
    } catch (error) {
      solution = { compiled, simulation: null, error: error instanceof Error ? error.message : 'The board solver failed.' };
    }
    cache.set(board, solution);
  }
  return solution;
}

export function usePcbPowerState(): PowerState {
  return useSyncExternalStore(subscribe, getPcbPowerState, getPcbPowerState);
}

export function usePcbSolution(): PcbSolution {
  const board = usePcbBoard();
  const connected = useSyncExternalStore(subscribe, getPcbSupplyConnected, getPcbSupplyConnected);
  return useMemo(() => solvePcbBoard(board, { supplyConnected: connected }), [board, connected]);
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

/** Test-only: forget the in-memory board, probes and supply state so the next read reloads from storage. */
export function resetPcbStoreForTests(): void {
  current = null;
  probes = { a: null, b: null };
  supplyConnected = true;
  charge = 'charged';
  refreshPowerSnapshot();
}
