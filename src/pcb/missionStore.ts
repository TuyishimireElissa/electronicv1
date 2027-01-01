import { useSyncExternalStore } from 'react';
import type { FaultKind } from './faults';
import type { PcbMeterMode } from './measure';
import { isValidPcbBoard, type PcbBoard } from './model';
import { createLedCard } from './samples';
import { getPcbBoard, resetPcbBench, setPcbBoard, setPcbProbe, setPcbSupplyConnected, solvePcbBoard } from './store';
import { netLookup, LEARNING_MODES, MISSIONS, STAGE_ORDER, acknowledgeRun, applyRepairRun, buildMissionBoard, completeIfVerified, missionById, newRun, noteInspectionRun, recordReadingRun, setSupplyRun, submitDiagnosisRun, type ActionResult, type LearningMode, type MissionDef, type MissionScore, type MissionStage, type PcbMissionRun, type ReadingInput, type MissionReading, type MissionDiagnosis, type MissionRepair, type MissionScoreCategory } from './missions';

/**
 * Saved state of the PCB fault missions. A run is saved after every action, so a reload or a visit to another
 * tab keeps the mission exactly where it was. While a mission is active, the shared board is rebuilt from the
 * run (the sample design plus the mission's fault, minus any repaired faults). The bench board is kept aside in
 * the run and restored when the learner leaves the mission, so bench edits are not lost.
 */
export const PCB_MISSION_STORAGE_KEY = 'eml:pcb-missions-v1';
export const PCB_MISSION_RECOVERY_KEY = 'eml:pcb-missions-recovery-v1';

export interface MissionHistory {
  attempts: number;
  bestScore: number | null;
  bestAt: string | null;
}

export interface PcbMissionStore {
  version: 1;
  activeId: string | null;
  runs: Record<string, PcbMissionRun>;
  history: Record<string, MissionHistory>;
}

export function emptyPcbMissionStore(): PcbMissionStore {
  return { version: 1, activeId: null, runs: {}, history: {} };
}

// ---------------------------------------------------------------- sanitising

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isTimestamp = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 40;
const isShortString = (value: unknown, max = 120): value is string => typeof value === 'string' && value.length <= max;
const STAGES = STAGE_ORDER as readonly string[];
const MODES = LEARNING_MODES.map((mode) => mode.id) as readonly string[];
const METERS: readonly string[] = ['dcv', 'resistance', 'continuity', 'diode', 'current'];
const KINDS: readonly string[] = ['open-track', 'resistive-track', 'damaged-via', 'solder-bridge', 'copper-short', 'missing-component', 'wrong-value', 'damaged-component', 'lifted-pad'];
const SCORE_IDS: readonly string[] = ['preparation', 'inspection', 'instruments', 'accuracy', 'diagnosis', 'repair', 'verification', 'efficiency'];

function sanitizeReading(value: unknown): MissionReading | undefined {
  if (!isRecord(value)) return undefined;
  if (!isShortString(value.id, 20) || !isTimestamp(value.at)) return undefined;
  if (value.phase !== 'diagnostic' && value.phase !== 'verification') return undefined;
  if (typeof value.mode !== 'string' || !METERS.includes(value.mode)) return undefined;
  if (!isShortString(value.a, 80) || !isShortString(value.b, 80)) return undefined;
  if (value.value !== null && !isFiniteNumber(value.value)) return undefined;
  if (typeof value.open !== 'boolean' || typeof value.supplyConnected !== 'boolean') return undefined;
  if (value.checkId !== null && !isShortString(value.checkId, 60)) return undefined;
  if (value.matched !== null && typeof value.matched !== 'boolean') return undefined;
  return {
    id: value.id,
    at: value.at,
    phase: value.phase,
    mode: value.mode as PcbMeterMode,
    a: value.a,
    b: value.b,
    netA: typeof value.netA === 'string' ? value.netA : null,
    netB: typeof value.netB === 'string' ? value.netB : null,
    value: value.value,
    unit: isShortString(value.unit, 8) ? value.unit : '',
    open: value.open,
    supplyConnected: value.supplyConnected,
    checkId: value.checkId,
    matched: value.matched,
  };
}

function sanitizeDiagnosis(value: unknown): MissionDiagnosis | undefined {
  if (!isRecord(value) || !isTimestamp(value.at) || typeof value.kind !== 'string' || !KINDS.includes(value.kind)) return undefined;
  if (!isShortString(value.elementId, 80) || typeof value.correct !== 'boolean' || !isFiniteNumber(value.supporting)) return undefined;
  return { at: value.at, kind: value.kind as FaultKind, elementId: value.elementId, correct: value.correct, supporting: Math.max(0, Math.min(10, Math.floor(value.supporting))) };
}

function sanitizeRepair(value: unknown): MissionRepair | undefined {
  if (!isRecord(value) || !isTimestamp(value.at) || typeof value.kind !== 'string' || !KINDS.includes(value.kind)) return undefined;
  if (!isShortString(value.elementId, 80) || typeof value.ok !== 'boolean' || !isShortString(value.message, 300)) return undefined;
  return { at: value.at, kind: value.kind as FaultKind, elementId: value.elementId, ok: value.ok, message: value.message };
}

function sanitizeScore(value: unknown): MissionScore | null {
  if (!isRecord(value) || !isFiniteNumber(value.total) || !Array.isArray(value.categories)) return null;
  const categories: MissionScoreCategory[] = [];
  for (const raw of value.categories) {
    if (!isRecord(raw) || typeof raw.id !== 'string' || !SCORE_IDS.includes(raw.id)) return null;
    if (!isShortString(raw.label, 80) || !isFiniteNumber(raw.points) || !isFiniteNumber(raw.weight) || !isShortString(raw.note, 300)) return null;
    categories.push({ id: raw.id as MissionScoreCategory['id'], label: raw.label, points: raw.points, weight: raw.weight, note: raw.note });
  }
  return { total: value.total, categories };
}

/** Keeps a run only when every field it needs is well formed. A damaged run is dropped, not trusted. */
function sanitizeRun(missionId: string, value: unknown): PcbMissionRun | undefined {
  const mission = missionById(missionId);
  if (!mission || !isRecord(value)) return undefined;
  if (value.missionId !== missionId || typeof value.mode !== 'string' || !MODES.includes(value.mode)) return undefined;
  if (!isFiniteNumber(value.attempt) || value.attempt < 1 || value.attempt > 1000) return undefined;
  if (value.status !== 'active' && value.status !== 'paused' && value.status !== 'complete') return undefined;
  if (typeof value.stage !== 'string' || !STAGES.includes(value.stage)) return undefined;
  if (!isTimestamp(value.startedAt) || !isTimestamp(value.updatedAt)) return undefined;
  if (value.acknowledgedAt !== null && !isTimestamp(value.acknowledgedAt)) return undefined;
  if (typeof value.supplyConnected !== 'boolean') return undefined;
  const strings = (raw: unknown, max: number) => (Array.isArray(raw) ? raw.filter((item): item is string => isShortString(item, 80)).slice(0, max) : null);
  const inspected = strings(value.inspected, 60);
  const resolvedFaultIds = strings(value.resolvedFaultIds, 20);
  if (!inspected || !resolvedFaultIds) return undefined;
  if (!Array.isArray(value.readings) || !Array.isArray(value.diagnoses) || !Array.isArray(value.repairs)) return undefined;
  const readings = value.readings.slice(0, 500).map(sanitizeReading);
  const diagnoses = value.diagnoses.slice(0, 200).map(sanitizeDiagnosis);
  const repairs = value.repairs.slice(0, 200).map(sanitizeRepair);
  if (readings.some((item) => !item) || diagnoses.some((item) => !item) || repairs.some((item) => !item)) return undefined;
  if (!isFiniteNumber(value.refusals) || value.refusals < 0) return undefined;
  if (!isFiniteNumber(value.hintsUsed) || value.hintsUsed < 0) return undefined;
  if (value.inspectionAtFirstReading !== null && !isFiniteNumber(value.inspectionAtFirstReading)) return undefined;
  if (value.completedAt !== null && !isTimestamp(value.completedAt)) return undefined;
  const validFaults = new Set([mission.fault.id]);
  return {
    missionId,
    mode: value.mode as LearningMode,
    attempt: Math.floor(value.attempt),
    status: value.status,
    stage: value.stage as MissionStage,
    startedAt: value.startedAt,
    updatedAt: value.updatedAt,
    acknowledgedAt: value.acknowledgedAt,
    supplyConnected: value.supplyConnected,
    inspected,
    readings: readings as MissionReading[],
    refusals: Math.floor(value.refusals),
    inspectionAtFirstReading: value.inspectionAtFirstReading === null ? null : Math.floor(value.inspectionAtFirstReading as number),
    hintsUsed: Math.floor(value.hintsUsed),
    diagnoses: diagnoses as MissionDiagnosis[],
    repairs: repairs as MissionRepair[],
    resolvedFaultIds: resolvedFaultIds.filter((id) => validFaults.has(id)),
    completedAt: value.completedAt,
    score: sanitizeScore(value.score),
    bench: value.bench ?? null,
  };
}

export function sanitizePcbMissionStore(value: unknown): PcbMissionStore {
  const store = emptyPcbMissionStore();
  if (!isRecord(value) || value.version !== 1) return store;
  if (isRecord(value.runs)) {
    for (const mission of MISSIONS) {
      const run = sanitizeRun(mission.id, value.runs[mission.id]);
      if (run) store.runs[mission.id] = run;
    }
  }
  if (isRecord(value.history)) {
    for (const mission of MISSIONS) {
      const raw = value.history[mission.id];
      if (!isRecord(raw) || !isFiniteNumber(raw.attempts) || raw.attempts < 0) continue;
      store.history[mission.id] = {
        attempts: Math.floor(raw.attempts),
        bestScore: isFiniteNumber(raw.bestScore) ? raw.bestScore : null,
        bestAt: isTimestamp(raw.bestAt) ? raw.bestAt : null,
      };
    }
  }
  if (typeof value.activeId === 'string' && store.runs[value.activeId]?.status === 'active') store.activeId = value.activeId;
  // Only one run is active. A stored run that claims to be active without the active reference is paused.
  for (const run of Object.values(store.runs)) if (run.status === 'active' && run.missionId !== store.activeId) run.status = 'paused';
  return store;
}

function storageOrUndefined(): Storage | undefined {
  try { return typeof localStorage === 'undefined' ? undefined : localStorage; } catch { return undefined; }
}

export function loadPcbMissionStore(storage: Pick<Storage, 'getItem'> | undefined = storageOrUndefined()): PcbMissionStore {
  try {
    const saved = storage?.getItem(PCB_MISSION_STORAGE_KEY);
    if (!saved) return emptyPcbMissionStore();
    return sanitizePcbMissionStore(JSON.parse(saved));
  } catch {
    return emptyPcbMissionStore();
  }
}

export function savePcbMissionStore(store: PcbMissionStore, storage: Pick<Storage, 'setItem'> | undefined = storageOrUndefined()): void {
  try { storage?.setItem(PCB_MISSION_STORAGE_KEY, JSON.stringify(store)); } catch { /* The mission still works in memory when storage is unavailable. */ }
}

/** Keeps the previous saved missions in a separate slot before anything overwrites them, such as a backup restore. */
export function saveMissionRecovery(store: PcbMissionStore, now: string, storage: Pick<Storage, 'setItem'> | undefined = storageOrUndefined()): void {
  if (Object.keys(store.runs).length === 0) return;
  try { storage?.setItem(PCB_MISSION_RECOVERY_KEY, JSON.stringify({ savedAt: now, store })); } catch { /* Recovery is best effort. */ }
}

// ---------------------------------------------------------------- in-memory store

let current: PcbMissionStore | null = null;
const listeners = new Set<() => void>();

function readCurrent(): PcbMissionStore {
  if (!current) current = loadPcbMissionStore();
  return current;
}

export function getPcbMissionStore(): PcbMissionStore {
  return readCurrent();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function usePcbMissionStore(): PcbMissionStore {
  return useSyncExternalStore(subscribe, getPcbMissionStore, getPcbMissionStore);
}

/** Applies the active run to the shared board and supply state. Called after every change to a run. */
function syncBoard(store: PcbMissionStore): void {
  if (!store.activeId) return;
  const run = store.runs[store.activeId];
  const mission = missionById(store.activeId);
  if (!run || !mission) return;
  setPcbBoard(buildMissionBoard(mission, run.resolvedFaultIds));
  setPcbSupplyConnected(run.supplyConnected);
}

/** Makes the shared board match the saved mission. Call on mount, so a reload shows the mission board. */
export function hydratePcbMission(): void {
  syncBoard(readCurrent());
}

function commit(next: PcbMissionStore): PcbMissionStore {
  current = next;
  savePcbMissionStore(next);
  syncBoard(next);
  listeners.forEach((listener) => listener());
  return next;
}

function activeRun(store: PcbMissionStore): { mission: MissionDef; run: PcbMissionRun } | { error: string } {
  if (!store.activeId) return { error: 'No mission is active. Start a mission first.' };
  const mission = missionById(store.activeId);
  const run = store.runs[store.activeId];
  if (!mission || !run) return { error: 'The active mission could not be loaded.' };
  return { mission, run };
}

export interface MissionActionResult { ok: boolean; message: string }

function finish(store: PcbMissionStore, mission: MissionDef, result: ActionResult, now: string): MissionActionResult {
  let run = result.run;
  if (run.stage === 'verify') run = completeIfVerified(mission, run, now);
  const history = { ...store.history };
  if (run.status === 'complete' && store.runs[mission.id]?.status !== 'complete') {
    const previous = history[mission.id] ?? { attempts: 0, bestScore: null, bestAt: null };
    const total = run.score?.total ?? 0;
    history[mission.id] = {
      attempts: Math.max(previous.attempts, run.attempt),
      bestScore: previous.bestScore === null || total > previous.bestScore ? total : previous.bestScore,
      bestAt: previous.bestScore === null || total > previous.bestScore ? now : previous.bestAt,
    };
  }
  commit({ ...store, runs: { ...store.runs, [mission.id]: run }, history });
  let message = result.message;
  if (run.status === 'complete' && store.runs[mission.id]?.status !== 'complete') message = `Mission complete. Score ${run.score?.total ?? 0} / 100.`;
  return { ok: result.ok, message };
}

/** Starts a mission, resumes a paused one, or (with `newAttempt`) starts a fresh attempt after a completed one. */
export function startPcbMission(missionId: string, mode: LearningMode, now: string, options: { newAttempt?: boolean } = {}): MissionActionResult {
  const store = readCurrent();
  const mission = missionById(missionId);
  if (!mission) return { ok: false, message: 'That mission does not exist.' };
  if (store.activeId && store.activeId !== missionId) return { ok: false, message: 'Another mission is active. Leave it first; its progress is kept.' };
  const existing = store.runs[missionId];
  if (existing?.status === 'complete' && !options.newAttempt) return { ok: false, message: 'This mission is complete. Start a new attempt to repeat it.' };
  const bench = getPcbBoard();
  let run: PcbMissionRun;
  if (existing && existing.status !== 'complete' && !options.newAttempt) {
    // Resume. An active run already has its bench stashed, so the stash is kept. A paused run had its bench restored, so it is stashed again.
    run = existing.status === 'active' ? existing : { ...existing, status: 'active', updatedAt: now, bench };
  } else {
    if (existing?.status === 'complete') saveMissionRecovery({ ...store, runs: { [missionId]: existing }, history: {} }, now);
    run = newRun(mission, mode, (existing?.attempt ?? 0) + 1, now, bench);
  }
  // A mission board is powered only by its own J1 switch. The bench supply is reset, so no bench cable stays on the board.
  resetPcbBench();
  commit({ ...store, activeId: missionId, runs: { ...store.runs, [missionId]: run } });
  return { ok: true, message: run.attempt > 1 ? `Attempt ${run.attempt} started.` : `Mission started: ${mission.title}.` };
}

/** Leaves the mission: the run is saved as paused (or kept complete) and the bench board comes back. */
export function leavePcbMission(now: string): MissionActionResult {
  const store = readCurrent();
  const active = activeRun(store);
  if ('error' in active) return { ok: false, message: active.error };
  const { run } = active;
  const paused: PcbMissionRun = { ...run, status: run.status === 'complete' ? 'complete' : 'paused', updatedAt: now, bench: null };
  current = { ...store, activeId: null, runs: { ...store.runs, [run.missionId]: paused } };
  savePcbMissionStore(current);
  restoreBenchFrom(run);
  listeners.forEach((listener) => listener());
  return { ok: true, message: run.status === 'complete' ? 'Mission closed. Your completed report is saved.' : 'Mission paused. Your progress is saved and the bench board is back.' };
}

export function acknowledgePcbMission(confirmed: boolean, now: string): MissionActionResult {
  const store = readCurrent();
  const active = activeRun(store);
  if ('error' in active) return { ok: false, message: active.error };
  return finish(store, active.mission, acknowledgeRun(active.mission, active.run, confirmed, now), now);
}

export function setPcbMissionSupply(connected: boolean, now: string): MissionActionResult {
  const store = readCurrent();
  const active = activeRun(store);
  if ('error' in active) return { ok: false, message: active.error };
  return finish(store, active.mission, setSupplyRun(active.run, connected, now), now);
}

/** Records an inspected element. Not a message: inspection is silent, the inspection list shows the progress. */
export function notePcbMissionInspection(element: string, now: string): void {
  const store = readCurrent();
  const active = activeRun(store);
  if ('error' in active) return;
  const run = noteInspectionRun(active.run, element, now);
  if (run === active.run) return;
  commit({ ...store, runs: { ...store.runs, [active.mission.id]: run } });
}

export function recordPcbMissionReading(input: ReadingInput, now: string): MissionActionResult {
  const store = readCurrent();
  const active = activeRun(store);
  if ('error' in active) return { ok: false, message: active.error };
  const netOf = netLookup(solvePcbBoard(getPcbBoard()).compiled.connectivity);
  return finish(store, active.mission, recordReadingRun(active.mission, active.run, input, netOf, now), now);
}

export function submitPcbMissionDiagnosis(kind: FaultKind, elementId: string, now: string): MissionActionResult {
  const store = readCurrent();
  const active = activeRun(store);
  if ('error' in active) return { ok: false, message: active.error };
  return finish(store, active.mission, submitDiagnosisRun(active.mission, active.run, kind, elementId, now), now);
}

export function applyPcbMissionRepair(kind: FaultKind, elementId: string, now: string): MissionActionResult {
  const store = readCurrent();
  const active = activeRun(store);
  if ('error' in active) return { ok: false, message: active.error };
  return finish(store, active.mission, applyRepairRun(active.mission, active.run, kind, elementId, now), now);
}

/** Gives the hint for the current stage. Beginner has no limit, assessment has one, independent practice has none. */
export function requestPcbMissionHint(now: string): MissionActionResult & { hint?: string } {
  const store = readCurrent();
  const active = activeRun(store);
  if ('error' in active) return { ok: false, message: active.error };
  const { mission, run } = active;
  // `null` means unlimited (beginner). A missing mode gets no hints at all.
  const modeInfo = LEARNING_MODES.find((mode) => mode.id === run.mode);
  const limit = modeInfo ? modeInfo.hintsPerMission : 0;
  if (limit === 0) return { ok: false, message: 'Independent practice has no hints. Use the instruments and the process.' };
  if (limit !== null && run.hintsUsed >= limit) return { ok: false, message: 'You have used this mission’s hint.' };
  const hint = mission.hints[run.stage]?.[0];
  if (!hint) return { ok: false, message: 'No hint is needed at this stage.' };
  commit({ ...store, runs: { ...store.runs, [mission.id]: { ...run, hintsUsed: run.hintsUsed + 1, updatedAt: now } } });
  return { ok: true, message: 'Hint', hint };
}

/** Puts the bench board back from the run that is leaving the board. */
function restoreBenchFrom(run: PcbMissionRun): void {
  setPcbBoard(isValidPcbBoard(run.bench) ? run.bench : createLedCard());
  setPcbSupplyConnected(true);
  resetPcbBench();
  setPcbProbe('a', null);
  setPcbProbe('b', null);
}

/**
 * Replaces the saved missions with a restored set (a full-lab backup restore). The previous missions are kept in the
 * recovery slot first. If a mission was active, its bench board comes back before the new state is applied.
 */
export function replacePcbMissionStore(store: PcbMissionStore, now: string): void {
  const previous = readCurrent();
  saveMissionRecovery(previous, now);
  if (previous.activeId) {
    const run = previous.runs[previous.activeId];
    if (run) restoreBenchFrom(run);
  }
  current = sanitizePcbMissionStore(store);
  savePcbMissionStore(current);
  syncBoard(current);
  listeners.forEach((listener) => listener());
}

/** Test and tooling helper: forget the in-memory store so the next read reloads from storage. */
export function resetPcbMissionStoreForTests(): void {
  current = null;
}

