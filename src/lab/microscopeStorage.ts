import { isMicroscopeExerciseId, isValidMicroscopeSession, type MicroscopeSession } from './microscope';

export const MICROSCOPE_STORAGE_KEY = 'eml:microscope-v1';

/** Summary kept per exercise after completion; the full session is kept separately while in progress. */
export interface MicroscopeRecord {
  bestScore: number;
  completions: number;
  labelled: number;
  sites: number;
  evidence: number;
}

export interface MicroscopeStore {
  version: 1;
  activeExerciseId: string;
  sessions: Record<string, MicroscopeSession>;
  records: Record<string, MicroscopeRecord>;
}

export const DEFAULT_MICROSCOPE_EXERCISE = 'joint-survey';

export function emptyMicroscopeStore(): MicroscopeStore {
  return { version: 1, activeExerciseId: DEFAULT_MICROSCOPE_EXERCISE, sessions: {}, records: {} };
}

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const finiteNonNegative = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

function validRecord(value: unknown): value is MicroscopeRecord {
  return isRecord(value) && finiteNonNegative(value.bestScore) && value.bestScore <= 100 && finiteNonNegative(value.completions)
    && finiteNonNegative(value.labelled) && finiteNonNegative(value.sites) && finiteNonNegative(value.evidence);
}

/** Load the store, silently dropping any corrupt session or record rather than letting it replace state. */
export function loadMicroscopeStore(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): MicroscopeStore {
  try {
    const saved = storage?.getItem(MICROSCOPE_STORAGE_KEY);
    if (!saved) return emptyMicroscopeStore();
    const parsed: unknown = JSON.parse(saved);
    if (!isRecord(parsed) || parsed.version !== 1) return emptyMicroscopeStore();
    const store = emptyMicroscopeStore();
    if (typeof parsed.activeExerciseId === 'string' && isMicroscopeExerciseId(parsed.activeExerciseId)) store.activeExerciseId = parsed.activeExerciseId;
    if (isRecord(parsed.sessions)) {
      for (const [id, session] of Object.entries(parsed.sessions)) {
        if (isValidMicroscopeSession(session) && session.exerciseId === id) store.sessions[id] = session;
      }
    }
    if (isRecord(parsed.records)) {
      for (const [id, record] of Object.entries(parsed.records)) {
        if (isMicroscopeExerciseId(id) && validRecord(record)) store.records[id] = record;
      }
    }
    return store;
  } catch {
    return emptyMicroscopeStore();
  }
}

export function saveMicroscopeStore(store: MicroscopeStore, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  try { storage?.setItem(MICROSCOPE_STORAGE_KEY, JSON.stringify(store)); } catch { /* The bench remains usable without storage. */ }
}

/** Read a completed-exercise summary; used by the repair bench to show the saved inspection survey. */
export function readMicroscopeRecord(exerciseId: string, storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): MicroscopeRecord | null {
  return loadMicroscopeStore(storage).records[exerciseId] ?? null;
}

/**
 * Fold a changed session into the saved records. Completion counts once per
 * transition to completed, and the best score never decreases.
 */
export function recordMicroscopeProgress(store: MicroscopeStore, previous: MicroscopeSession | undefined, next: MicroscopeSession, summary: { labelled: number; sites: number; evidence: number }): MicroscopeStore {
  const exerciseId = next.exerciseId;
  const existing = store.records[exerciseId];
  const newlyCompleted = next.progress.completed && !(previous?.progress.completed ?? false);
  const record: MicroscopeRecord = {
    bestScore: Math.max(existing?.bestScore ?? 0, next.progress.completed ? next.progress.score : 0),
    completions: (existing?.completions ?? 0) + (newlyCompleted ? 1 : 0),
    labelled: summary.labelled,
    sites: summary.sites,
    evidence: summary.evidence,
  };
  return { ...store, records: { ...store.records, [exerciseId]: record } };
}
