import { useMemo, useSyncExternalStore } from 'react';
import { measureVoltage } from '../sim/measurements';
import { simulateCircuit } from '../sim/solver';
import type { SimulationResult } from '../sim/types';
import { BENCH_SOURCE_ID, compileBoard, type CompileOptions, type PcbCompiled } from './compile';
import { DEFAULT_BENCH_SUPPLY, clampLimit, clampVolts, isSupplyTerminal, type BenchStatus, type BenchSupplyState, type BenchTerminals } from './benchSupply';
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
  // A cable can only stay on a terminal that the new board still has. Otherwise it is unplugged, so no stale pad is used.
  const keep = (element: string | null) => (isSupplyTerminal(next, element) ? element : null);
  if (bench.terminals.plus !== keep(bench.terminals.plus) || bench.terminals.minus !== keep(bench.terminals.minus)) {
    bench = { ...bench, terminals: { plus: keep(bench.terminals.plus), minus: keep(bench.terminals.minus) } };
  }
  try { storageOrUndefined()?.setItem(PCB_STORAGE_KEY, JSON.stringify(next)); } catch { /* Storage may be disabled; the board still works in memory. */ }
  refreshPowerSnapshot();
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
 * Whether the board's own 5 V supply (J1) is switched on. The bench keeps it on. The mission flow sets it from the
 * learner's supply switch. Not saved here: the mission store saves it with the mission run. The J1 switch has no
 * effect while a bench cable is plugged into the board (see `compileBoard`).
 */
let supplyConnected = true;

/**
 * The bench power supply: settings and cable terminals. Session state only. It is not saved, so a reload starts with
 * the output off and the cables unplugged. That is the safe state (see `docs/PCB_POWER_SUPPLY.md`).
 */
let bench: BenchSupplyState = { ...DEFAULT_BENCH_SUPPLY, terminals: { plus: null, minus: null } };
const benchListeners = new Set<() => void>();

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
let powerSnapshot: PowerState = { supplyConnected: false, charge };

/**
 * Recomputes the energised state from the board, the J1 switch and the bench, then applies the charge rule when that
 * state changes. The energised state is the compiled circuit's own decision, so readings and the circuit always agree.
 */
function refreshPowerSnapshot(): void {
  const energised = solvePcbBoard(getPcbBoard(), { supplyConnected, bench }).compiled.supplyConnected;
  if (energised !== powerSnapshot.supplyConnected) {
    charge = chargeAfterSupply(energised, charge);
  }
  if (powerSnapshot.supplyConnected !== energised || powerSnapshot.charge !== charge) {
    powerSnapshot = { supplyConnected: energised, charge };
  }
}

/** Whether the board is energised: by the bench supply, or by the J1 switch when no bench cable is plugged in. */
export function getPcbSupplyConnected(): boolean {
  refreshPowerSnapshot();
  return powerSnapshot.supplyConnected;
}

export function getPcbPowerState(): PowerState {
  refreshPowerSnapshot();
  return powerSnapshot;
}

/**
 * Connects or disconnects the board's own 5 V supply switch (J1). Connecting charges any storage on the board.
 * Disconnecting keeps the charge until the learner discharges it. The setting is kept while a bench cable is plugged in, but the J1 header source is then left out of the circuit (see `compileBoard`).
 */
export function setPcbSupplyConnected(connected: boolean): void {
  if (supplyConnected === connected) return;
  supplyConnected = connected;
  refreshPowerSnapshot();
  listeners.forEach((listener) => listener());
}

/** The J1 header switch itself. It is not the energised state: with bench cables plugged the board is powered by the bench. */
export function getPcbSupplySwitch(): boolean {
  return supplyConnected;
}

export function usePcbSupplySwitch(): boolean {
  return useSyncExternalStore(subscribe, () => supplyConnected, () => supplyConnected);
}

export function getPcbBench(): BenchSupplyState {
  return bench;
}

function notifyBench(): void {
  benchListeners.forEach((listener) => listener());
  refreshPowerSnapshot();
  listeners.forEach((listener) => listener());
}

/** Changes the bench supply's settings. Voltage and limit are clamped to the model's range by the caller. */
export function setPcbBench(update: Partial<Pick<BenchSupplyState, 'volts' | 'limitAmps' | 'outputOn'>>): void {
  const next = {
    ...bench,
    ...update,
    ...(update.volts !== undefined ? { volts: clampVolts(update.volts) } : {}),
    ...(update.limitAmps !== undefined ? { limitAmps: clampLimit(update.limitAmps) } : {}),
  };
  if (next.volts === bench.volts && next.limitAmps === bench.limitAmps && next.outputOn === bench.outputOn) return;
  bench = next;
  notifyBench();
}

/**
 * Plugs a supply cable into a PCB terminal, or unplugs it (null). A terminal that is not a supply pad is refused here,
 * so the cable is never shown as connected to a place the supply cannot use.
 */
export function setPcbBenchTerminal(which: keyof BenchTerminals, element: string | null): { ok: boolean; message: string } {
  if (element !== null && !isSupplyTerminal(getPcbBoard(), element)) {
    return { ok: false, message: 'A supply cable can only go to a supply header pad (J1) or a test point.' };
  }
  if (bench.terminals[which] === element) return { ok: true, message: '' };
  bench = { ...bench, terminals: { ...bench.terminals, [which]: element } };
  notifyBench();
  return { ok: true, message: element ? `${which === 'plus' ? 'Red (+)' : 'Black (−)'} cable connected to ${element}.` : `${which === 'plus' ? 'Red (+)' : 'Black (−)'} cable disconnected.` };
}

/** Returns the bench to its safe start: output off, cables unplugged, 5.00 V and 0.100 A. */
export function resetPcbBench(): void {
  bench = { ...DEFAULT_BENCH_SUPPLY, terminals: { plus: null, minus: null } };
  notifyBench();
}

export function usePcbBench(): BenchSupplyState {
  return useSyncExternalStore((listener) => {
    benchListeners.add(listener);
    return () => { benchListeners.delete(listener); };
  }, getPcbBench, getPcbBench);
}

/**
 * Discharges the board's stored charge. Refused while the board is energised, because a supply keeps the storage charged.
 */
export function dischargePcbStorage(): { ok: boolean; message: string } {
  if (getPcbSupplyConnected()) return { ok: false, message: 'Turn off the supply or disconnect the J1 header before discharging.' };
  if (!boardHasStorage(getPcbBoard())) return { ok: true, message: 'This board has no storage to discharge.' };
  charge = 'discharged';
  refreshPowerSnapshot();
  listeners.forEach((listener) => listener());
  return { ok: true, message: 'Stored charge discharged.' };
}

/** What the bench supply shows: its status, and the measured output of the solved circuit. */
export interface BenchReadout {
  status: BenchStatus;
  message: string;
  /** Voltage across the output terminals of the solved circuit (after any current limiting). */
  volts: number;
  /** Current the supply delivers into the board, in amps (positive). */
  amps: number;
  /** True when the solver reports the current limit is engaged (constant-current mode). */
  limited: boolean;
}

export interface PcbSolution {
  compiled: PcbCompiled;
  /** Null when the solver rejected the board. Readings are then unavailable, and the reason is in `error`. */
  simulation: SimulationResult | null;
  error: string | null;
  /** The bench supply's readout, or null when no bench link was compiled. */
  bench: BenchReadout | null;
}

const solutionCache = new WeakMap<PcbBoard, Map<string, PcbSolution>>();

/**
 * Compiles and solves a board's DC operating point. Cached per board object and supply state, so an unchanged board is
 * solved once. With `supplyConnected: false` the J1 supply is left out of the circuit (see `CompileOptions`).
 */
export function solvePcbBoard(board: PcbBoard, options: CompileOptions = {}): PcbSolution {
  const supplyConnected = options.supplyConnected ?? true;
  const key = JSON.stringify({ supplyConnected, bench: options.bench ?? null });
  let byState = solutionCache.get(board);
  if (!byState) {
    byState = new Map();
    solutionCache.set(board, byState);
  }
  let solution = byState.get(key);
  if (!solution) {
    const compiled = compileBoard(board, { supplyConnected, bench: options.bench ?? null });
    try {
      const simulation = simulateCircuit(compiled.circuit, { analysis: 'dc' });
      solution = { compiled, simulation, error: null, bench: benchReadout(compiled, simulation, options.bench ?? null) };
    } catch (error) {
      solution = { compiled, simulation: null, error: error instanceof Error ? error.message : 'The board solver failed.', bench: benchReadout(compiled, null, options.bench ?? null) };
    }
    byState.set(key, solution);
  }
  return solution;
}

/**
 * The bench readout from the solved circuit. Current and voltage come from the solver's own source values, never from
 * a separate formula. Without a solved circuit the readout shows the link status and zero output.
 */
function benchReadout(compiled: PcbCompiled, simulation: SimulationResult | null, state: BenchSupplyState | null): BenchReadout | null {
  if (!compiled.bench || !state) return null;
  const link = compiled.bench;
  if (!link.attached || !simulation) {
    return { status: link.status, message: link.message, volts: 0, amps: 0, limited: false };
  }
  const probePlus = { componentId: BENCH_SOURCE_ID, pin: '+' };
  const probeMinus = { componentId: BENCH_SOURCE_ID, pin: '-' };
  const volts = measureVoltage(simulation, compiled.circuit, probePlus, probeMinus).value;
  const amps = Math.abs(simulation.operatingPoint.componentCurrents[BENCH_SOURCE_ID]?.[0] ?? 0);
  const limited = simulation.currentLimitEngaged && amps >= state.limitAmps * 0.99;
  const status: BenchStatus = link.status === 'reversed' ? 'reversed' : limited ? 'cc' : 'cv';
  const message = limited ? `Constant-current mode: the output is held at ${state.limitAmps.toFixed(2)} A, so the voltage falls below the setting.` : link.message;
  return { status, message, volts: Number.isFinite(volts) ? volts : Number.NaN, amps, limited };
}

export function usePcbPowerState(): PowerState {
  return useSyncExternalStore(subscribe, getPcbPowerState, getPcbPowerState);
}

export function usePcbSolution(): PcbSolution {
  const board = usePcbBoard();
  const state = usePcbBench();
  const headerOn = useSyncExternalStore(subscribe, () => supplyConnected, () => supplyConnected);
  return useMemo(() => solvePcbBoard(board, { supplyConnected: headerOn, bench: state }), [board, headerOn, state]);
}

export function compilePcbBoard(board: PcbBoard): PcbCompiled {
  return solvePcbBoard(board, { supplyConnected, bench }).compiled;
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
  bench = { ...DEFAULT_BENCH_SUPPLY, terminals: { plus: null, minus: null } };
  charge = 'charged';
  powerSnapshot = { supplyConnected: false, charge };
  refreshPowerSnapshot();
}
