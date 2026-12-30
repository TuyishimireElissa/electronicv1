import { cloneCircuit } from '../sim/circuit';
import type { Circuit, Probe, RepairMission } from '../sim/types';
import { MISSION_MAP } from '../data/missions';
import { createDefaultCircuit } from '../data/projects';
import { caseById } from './diagnosticCases';

/**
 * Resumable workspaces. Every edit is saved to the active session. Switching
 * sessions only changes which session is active, so no board is ever replaced
 * silently. Replaced bench circuits and restarted repairs are kept as archives.
 */
export const WORKSPACE_STORAGE_KEY = 'eml:workspace-sessions-v1';
export const BENCH_KEY = 'bench';
export const MAX_ARCHIVES = 8;
export const MAX_SESSIONS = 60;

export type WorkspaceKind = 'bench' | 'repair' | 'case' | 'archive';
export type WorkspaceMode = 'practice' | 'career';

export interface WorkspaceSession {
  key: string;
  kind: WorkspaceKind;
  title: string;
  /** Repair and case sessions: the mission or case id. Archives keep the id of the board they came from. */
  missionId: string | null;
  /** Repair sessions keep their own randomized copy so the same fault comes back after a reload. Cases are rebuilt from code. */
  mission: RepairMission | null;
  mode: WorkspaceMode;
  circuit: Circuit;
  probeA: Probe | null;
  probeB: Probe | null;
  projectId: string | null;
  updatedAt: string;
}

export interface WorkspaceStore {
  version: 1;
  active: string;
  sessions: Record<string, WorkspaceSession>;
}

/** The live state of the active session, copied into the store whenever it changes. */
export interface LiveWorkspaceState {
  circuit: Circuit;
  probeA: Probe | null;
  probeB: Probe | null;
  projectId: string | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max;

export const missionKey = (missionId: string) => `mission:${missionId}`;
export const isArchiveKey = (key: string) => key.startsWith('archive:');
const circuitSignature = (circuit: Circuit) => JSON.stringify(circuit);

export function isCircuitShape(value: unknown): value is Circuit {
  return isRecord(value) && typeof value.id === 'string' && typeof value.name === 'string'
    && Array.isArray(value.components) && Array.isArray(value.wires)
    && value.components.length <= 500 && value.wires.length <= 1000;
}

function isProbe(value: unknown): value is Probe | null {
  return value === null || (isRecord(value) && isText(value.componentId, 80) && isText(value.pin, 40) && typeof value.componentId === 'string' && typeof value.pin === 'string');
}

/** A session's faulty baseline: the stored mission for repairs, the code definition for cases. */
export function baselineCircuit(session: WorkspaceSession): Circuit | null {
  if (session.kind === 'repair') return session.mission?.circuit ?? null;
  if (session.kind === 'case' && session.missionId) return caseById(session.missionId)?.mission.circuit ?? null;
  return null;
}

/** True when the session's board differs from its faulty baseline, i.e. the learner has edited it. */
export function hasEdits(session: WorkspaceSession): boolean {
  const base = baselineCircuit(session);
  return base !== null && circuitSignature(session.circuit) !== circuitSignature(base);
}

function benchSession(circuit: Circuit, projectId: string | null, now: string): WorkspaceSession {
  return { key: BENCH_KEY, kind: 'bench', title: 'Workbench', missionId: null, mission: null, mode: 'practice', circuit: cloneCircuit(circuit), probeA: null, probeB: null, projectId, updatedAt: now };
}

export function emptyWorkspaceStore(circuit: Circuit, projectId: string | null = null, now = new Date().toISOString()): WorkspaceStore {
  return { version: 1, active: BENCH_KEY, sessions: { [BENCH_KEY]: benchSession(circuit, projectId, now) } };
}

export function activeSession(store: WorkspaceStore): WorkspaceSession {
  return store.sessions[store.active] ?? store.sessions[BENCH_KEY]!;
}

/** Copy the live circuit and probes into the active session. Returns the same store when nothing changed. */
export function syncActive(store: WorkspaceStore, live: LiveWorkspaceState, now: string): WorkspaceStore {
  const session = store.sessions[store.active];
  if (!session) return store;
  if (session.circuit === live.circuit && session.probeA === live.probeA && session.probeB === live.probeB && session.projectId === live.projectId) return store;
  const circuitChanged = session.circuit !== live.circuit;
  return {
    ...store,
    sessions: {
      ...store.sessions,
      [store.active]: { ...session, circuit: live.circuit, probeA: live.probeA, probeB: live.probeB, projectId: live.projectId, updatedAt: circuitChanged ? now : session.updatedAt },
    },
  };
}

/** Permanently remove a recovered copy. Live boards are never discarded here: they hold evidence and repairs. */
export function discardArchive(store: WorkspaceStore, key: string): WorkspaceStore {
  const session = store.sessions[key];
  if (!session || session.kind !== 'archive' || store.active === key) return store;
  const sessions = { ...store.sessions };
  delete sessions[key];
  return { ...store, sessions };
}

export function switchTo(store: WorkspaceStore, key: string): WorkspaceStore {
  if (!store.sessions[key] || store.active === key) return store;
  return { ...store, active: key };
}

export function setActiveMode(store: WorkspaceStore, mode: WorkspaceMode): WorkspaceStore {
  const session = store.sessions[store.active];
  if (!session || session.mode === mode || session.kind === 'bench' || session.kind === 'archive') return store;
  return { ...store, sessions: { ...store.sessions, [store.active]: { ...session, mode } } };
}

function uniqueArchiveKey(store: WorkspaceStore, now: string): string {
  const stamp = Date.parse(now);
  const base = `archive:${Number.isFinite(stamp) ? stamp : Date.now()}`;
  let key = base;
  for (let n = 1; store.sessions[key]; n += 1) key = `${base}-${n}`;
  return key;
}

/** Keep a copy of a session's board. The oldest archives are dropped beyond MAX_ARCHIVES. */
export function archiveSession(store: WorkspaceStore, session: WorkspaceSession, label: string, now: string): { store: WorkspaceStore; key: string } {
  const key = uniqueArchiveKey(store, now);
  const archive: WorkspaceSession = {
    key, kind: 'archive', title: label.slice(0, 160), missionId: session.missionId, mission: null, mode: session.mode,
    circuit: cloneCircuit(session.circuit), probeA: null, probeB: null, projectId: null, updatedAt: now,
  };
  const sessions: Record<string, WorkspaceSession> = { ...store.sessions, [key]: archive };
  const archives = Object.values(sessions).filter((item) => item.kind === 'archive').sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  for (const old of archives.slice(0, Math.max(0, archives.length - MAX_ARCHIVES))) delete sessions[old.key];
  return { store: { ...store, sessions }, key };
}

function newMissionSession(mission: RepairMission, mode: WorkspaceMode, now: string): WorkspaceSession {
  const isCase = Boolean(caseById(mission.id));
  return {
    key: missionKey(mission.id), kind: isCase ? 'case' : 'repair', title: isCase ? caseById(mission.id)!.def.title : `${mission.device} · ${mission.title}`,
    missionId: mission.id, mission: isCase ? null : mission, mode, circuit: cloneCircuit(mission.circuit), probeA: null, probeB: null, projectId: null, updatedAt: now,
  };
}

/** Resume the repair or case session for this mission, or create it. Existing edits are never overwritten. */
export function openMissionSession(store: WorkspaceStore, mission: RepairMission, mode: WorkspaceMode, now: string): { store: WorkspaceStore; session: WorkspaceSession; created: boolean } {
  const key = missionKey(mission.id);
  const existing = store.sessions[key];
  if (existing) {
    const session = { ...existing, mode };
    return { store: { ...store, active: key, sessions: { ...store.sessions, [key]: session } }, session, created: false };
  }
  const session = newMissionSession(mission, mode, now);
  return { store: { ...store, active: key, sessions: { ...store.sessions, [key]: session } }, session, created: true };
}

/** Start the mission over. Edits are archived first; the old board is never silently lost. */
export function restartMissionSession(store: WorkspaceStore, mission: RepairMission, mode: WorkspaceMode, now: string): { store: WorkspaceStore; archivedKey: string | null } {
  const key = missionKey(mission.id);
  const existing = store.sessions[key];
  let next = store;
  let archivedKey: string | null = null;
  if (existing && hasEdits(existing)) {
    const archived = archiveSession(next, existing, `${existing.title} · edits before reload`, now);
    next = archived.store;
    archivedKey = archived.key;
  }
  const session = newMissionSession(mission, mode, now);
  return { store: { ...next, active: key, sessions: { ...next.sessions, [key]: session } }, archivedKey };
}

/** Put a circuit on the bench. The previous bench circuit is archived when it differs. Repair sessions are untouched. */
export function loadIntoBench(store: WorkspaceStore, circuit: Circuit, options: { projectId: string | null; now: string }): WorkspaceStore {
  const incoming = cloneCircuit(circuit);
  let next: WorkspaceStore = { ...store, active: BENCH_KEY };
  const bench = next.sessions[BENCH_KEY];
  if (bench && circuitSignature(bench.circuit) !== circuitSignature(incoming)) {
    next = archiveSession(next, bench, 'Earlier bench', options.now).store;
  }
  const current = next.sessions[BENCH_KEY] ?? benchSession(incoming, options.projectId, options.now);
  return { ...next, sessions: { ...next.sessions, [BENCH_KEY]: { ...current, circuit: incoming, probeA: null, probeB: null, projectId: options.projectId, updatedAt: options.now } } };
}

/** Load an archived board onto the bench. The archive itself is kept. */
export function loadArchiveIntoBench(store: WorkspaceStore, archiveKey: string, now: string): WorkspaceStore | null {
  const archive = store.sessions[archiveKey];
  if (!archive || archive.kind !== 'archive') return null;
  return loadIntoBench(store, archive.circuit, { projectId: null, now });
}

/** Sessions for display: active first, then most recently saved. */
export function sortedSessions(store: WorkspaceStore): WorkspaceSession[] {
  return Object.values(store.sessions).sort((a, b) => {
    if (a.key === store.active) return -1;
    if (b.key === store.active) return 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

function sanitizeStoredMission(missionId: string, value: unknown): RepairMission | null {
  const base = MISSION_MAP[missionId];
  if (!base || !isRecord(value)) return null;
  const variants = [base.fault, ...(base.faultVariants ?? [])];
  const fault = variants.find((candidate) => JSON.stringify(candidate) === JSON.stringify(value.fault));
  if (!fault || !isCircuitShape(value.circuit)) return null;
  return { ...base, fault, circuit: value.circuit };
}

function sanitizeSession(key: string, raw: unknown, now: string): WorkspaceSession | null {
  if (!isRecord(raw) || key.length > 80) return null;
  const updatedAt = isText(raw.updatedAt, 40) && raw.updatedAt ? raw.updatedAt : now;
  const mode: WorkspaceMode = raw.mode === 'career' ? 'career' : 'practice';
  const probeA = isProbe(raw.probeA) ? raw.probeA : null;
  const probeB = isProbe(raw.probeB) ? raw.probeB : null;
  if (!isCircuitShape(raw.circuit)) return null;
  if (key === BENCH_KEY) {
    const projectId = typeof raw.projectId === 'string' && raw.projectId.length <= 120 ? raw.projectId : null;
    return { key, kind: 'bench', title: 'Workbench', missionId: null, mission: null, mode: 'practice', circuit: raw.circuit, probeA, probeB, projectId, updatedAt };
  }
  if (isArchiveKey(key)) {
    const title = isText(raw.title, 160) && raw.title ? raw.title : 'Recovered board';
    const missionId = typeof raw.missionId === 'string' && raw.missionId.length <= 80 ? raw.missionId : null;
    return { key, kind: 'archive', title, missionId, mission: null, mode: mode, circuit: raw.circuit, probeA: null, probeB: null, projectId: null, updatedAt };
  }
  if (key.startsWith('mission:')) {
    const missionId = key.slice('mission:'.length);
    if (caseById(missionId)) {
      return { key, kind: 'case', title: caseById(missionId)!.def.title, missionId, mission: null, mode: 'career', circuit: raw.circuit, probeA, probeB, projectId: null, updatedAt };
    }
    const mission = sanitizeStoredMission(missionId, raw.mission);
    if (!mission) return null;
    return { key, kind: 'repair', title: `${mission.device} · ${mission.title}`, missionId, mission, mode, circuit: raw.circuit, probeA, probeB, projectId: null, updatedAt };
  }
  return null;
}

/**
 * Validate stored sessions. Corrupt or unknown entries are dropped, the bench
 * is always present, and an invalid active key falls back to the bench.
 */
export function sanitizeWorkspaceStore(value: unknown, fallback: { circuit: Circuit; projectId: string | null }, now: string): WorkspaceStore {
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.sessions)) return emptyWorkspaceStore(fallback.circuit, fallback.projectId, now);
  const sessions: Record<string, WorkspaceSession> = {};
  for (const [key, raw] of Object.entries(value.sessions).slice(0, MAX_SESSIONS)) {
    const session = sanitizeSession(key, raw, now);
    if (session) sessions[key] = session;
  }
  if (!sessions[BENCH_KEY]) sessions[BENCH_KEY] = benchSession(fallback.circuit, fallback.projectId, now);
  const active = typeof value.active === 'string' && sessions[value.active] ? value.active : BENCH_KEY;
  return { version: 1, active, sessions };
}

export function loadWorkspaceStore(storage: Pick<Storage, 'getItem'> | undefined, fallback: { circuit: Circuit; projectId: string | null }, now = new Date().toISOString()): WorkspaceStore {
  try {
    const saved = storage?.getItem(WORKSPACE_STORAGE_KEY);
    if (!saved) return emptyWorkspaceStore(fallback.circuit, fallback.projectId, now);
    return sanitizeWorkspaceStore(JSON.parse(saved), fallback, now);
  } catch {
    return emptyWorkspaceStore(fallback.circuit, fallback.projectId, now);
  }
}

export function saveWorkspaceStore(store: WorkspaceStore, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  try { storage?.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(store)); } catch { /* the bench still works without storage */ }
}

export function defaultWorkspaceCircuit(): Circuit { return createDefaultCircuit(); }
