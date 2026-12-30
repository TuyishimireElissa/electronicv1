import { CABLE_SCENARIOS, cableScenario, isValidCableTesterSession, type CableTesterSession } from './cableTester';

export const CABLE_TESTER_STORAGE_KEY = 'eml:cable-tester-v1';

export interface CableTesterStore { version: 1; scenarioId: string; sessions: Record<string, CableTesterSession>; best: Record<string, number> }

export function emptyCableTesterStore(): CableTesterStore {
  return { version: 1, scenarioId: CABLE_SCENARIOS[0]!.id, sessions: {}, best: {} };
}

/** Validate a parsed store, dropping corrupt sessions and scores rather than trusting them. */
export function sanitizeCableTesterStore(parsed: unknown): CableTesterStore {
  const fallback = emptyCableTesterStore();
  if (!parsed || typeof parsed !== 'object') return fallback;
  const value = parsed as Partial<CableTesterStore>;
  if (value.version !== 1 || typeof value.sessions !== 'object' || value.sessions === null) return fallback;
  const sessions: Record<string, CableTesterSession> = {};
  for (const [id, session] of Object.entries(value.sessions)) {
    if (isValidCableTesterSession(session) && session.scenarioId === id) sessions[id] = session;
  }
  const best: Record<string, number> = {};
  for (const [id, score] of Object.entries(value.best ?? {})) {
    if (cableScenario(id) && typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 100) best[id] = score;
  }
  const scenarioId = typeof value.scenarioId === 'string' && cableScenario(value.scenarioId) ? value.scenarioId : fallback.scenarioId;
  return { version: 1, scenarioId, sessions, best };
}

export function loadCableTesterStore(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): CableTesterStore {
  try {
    const saved = storage?.getItem(CABLE_TESTER_STORAGE_KEY);
    if (!saved) return emptyCableTesterStore();
    return sanitizeCableTesterStore(JSON.parse(saved));
  } catch {
    return emptyCableTesterStore();
  }
}

export function saveCableTesterStore(store: CableTesterStore, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  try { storage?.setItem(CABLE_TESTER_STORAGE_KEY, JSON.stringify(store)); } catch { /* The tester remains usable without storage. */ }
}
