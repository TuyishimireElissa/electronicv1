import { describe, expect, it } from 'vitest';
import { MISSION_MAP } from '../data/missions';
import { DIAGNOSTIC_CASES } from './diagnosticCases';
import type { Circuit } from '../sim/types';
import {
  BENCH_KEY, MAX_ARCHIVES, activeSession, archiveSession, discardArchive, emptyWorkspaceStore, hasEdits, loadArchiveIntoBench, loadIntoBench, loadWorkspaceStore,
  missionKey, openMissionSession, restartMissionSession, saveWorkspaceStore, sanitizeWorkspaceStore, sortedSessions, switchTo, syncActive, WORKSPACE_STORAGE_KEY,
  type WorkspaceStore,
} from './workspaceSessions';

const NOW = '2026-12-30T10:00:00.000Z';
const LATER = '2026-12-30T10:05:00.000Z';
const mouse = MISSION_MAP['mouse-indicator']!;
const speaker = MISSION_MAP['speaker-no-sound']!;
const caseOne = DIAGNOSTIC_CASES[0]!.mission;
const fallback = { circuit: mouse.healthyCircuit, projectId: null };

/** A deterministic edit: move the first component. The board differs from its baseline afterwards. */
function edited(circuit: Circuit): Circuit {
  const [first, ...rest] = circuit.components;
  return { ...circuit, components: [{ ...first!, x: first!.x + 40 }, ...rest] };
}

const benchCircuit = (name: string): Circuit => ({ ...mouse.healthyCircuit, id: `bench-${name}`, name: `Bench ${name}` });

function edit(store: WorkspaceStore, circuit: Circuit, now = LATER): WorkspaceStore {
  return syncActive(store, { circuit, probeA: null, probeB: null, projectId: null }, now);
}

describe('resumable workspace sessions', () => {
  it('starts on the bench and keeps a repair board separate from it', () => {
    const store = emptyWorkspaceStore(benchCircuit('sample'), null, NOW);
    const opened = openMissionSession(store, mouse, 'career', NOW);
    expect(opened.created).toBe(true);
    expect(opened.store.active).toBe(missionKey(mouse.id));
    expect(opened.store.sessions[BENCH_KEY]!.circuit.name).toBe('Bench sample');
    expect(activeSession(opened.store).kind).toBe('repair');
  });

  it('keeps unsaved edits when switching to another board and back', () => {
    let store = openMissionSession(emptyWorkspaceStore(benchCircuit('a'), null, NOW), mouse, 'practice', NOW).store;
    const repaired = edited(mouse.circuit);
    store = edit(store, repaired);
    // Switch away: the bench resumes with its own circuit, and the repair is still stored.
    store = switchTo(store, BENCH_KEY);
    expect(activeSession(store).circuit.name).toBe('Bench a');
    expect(store.sessions[missionKey(mouse.id)]!.circuit).toEqual(repaired);
    // Switch back through the mission board: the edits are resumed, not reloaded from the faulty board.
    const back = openMissionSession(store, mouse, 'practice', LATER);
    expect(back.created).toBe(false);
    expect(back.session.circuit).toEqual(repaired);
  });

  it('switching between two missions never replaces either board', () => {
    let store = openMissionSession(emptyWorkspaceStore(benchCircuit('a'), null, NOW), mouse, 'career', NOW).store;
    store = edit(store, edited(mouse.circuit));
    store = openMissionSession(store, speaker, 'career', LATER).store;
    store = edit(store, edited(speaker.circuit));
    store = openMissionSession(store, mouse, 'career', LATER).store;
    expect(activeSession(store).circuit).toEqual(edited(mouse.circuit));
    expect(store.sessions[missionKey(speaker.id)]!.circuit).toEqual(edited(speaker.circuit));
  });

  it('resuming a session uses the stored, randomized fault rather than the board passed in', () => {
    const variant = { ...mouse, fault: mouse.faultVariants?.[0] ?? mouse.fault };
    let store = openMissionSession(emptyWorkspaceStore(benchCircuit('a'), null, NOW), variant, 'practice', NOW).store;
    store = switchTo(store, BENCH_KEY);
    const resumed = openMissionSession(store, mouse, 'practice', LATER).session;
    expect(resumed.mission!.fault).toEqual(variant.fault);
  });

  it('a case session holds the case board, its circuit, and no stored mission copy', () => {
    const opened = openMissionSession(emptyWorkspaceStore(benchCircuit('a'), null, NOW), caseOne, 'career', NOW);
    expect(opened.session.kind).toBe('case');
    expect(opened.session.mission).toBeNull();
    expect(hasEdits(opened.session)).toBe(false);
    const withEdit = edit(opened.store, edited(caseOne.circuit));
    expect(hasEdits(activeSession(withEdit))).toBe(true);
  });

  it('restarting a board archives the edits first and reloads the faulty board', () => {
    let store = openMissionSession(emptyWorkspaceStore(benchCircuit('a'), null, NOW), mouse, 'career', NOW).store;
    const repaired = edited(mouse.circuit);
    store = edit(store, repaired);
    const restarted = restartMissionSession(store, mouse, 'career', LATER);
    expect(restarted.archivedKey).not.toBeNull();
    expect(restarted.store.sessions[restarted.archivedKey!]!.circuit).toEqual(repaired);
    expect(restarted.store.sessions[missionKey(mouse.id)]!.circuit).toEqual(mouse.circuit);
  });

  it('restarting an untouched board archives nothing', () => {
    const store = openMissionSession(emptyWorkspaceStore(benchCircuit('a'), null, NOW), mouse, 'career', NOW).store;
    expect(restartMissionSession(store, mouse, 'career', LATER).archivedKey).toBeNull();
  });

  it('loading a new circuit onto the bench keeps the previous bench and leaves repairs alone', () => {
    let store = openMissionSession(emptyWorkspaceStore(benchCircuit('a'), null, NOW), mouse, 'career', NOW).store;
    store = edit(store, edited(mouse.circuit));
    store = loadIntoBench(store, benchCircuit('library'), { projectId: 'p1', now: LATER });
    expect(store.active).toBe(BENCH_KEY);
    expect(store.sessions[BENCH_KEY]!.circuit.name).toBe('Bench library');
    expect(store.sessions[BENCH_KEY]!.projectId).toBe('p1');
    const archives = Object.values(store.sessions).filter((session) => session.kind === 'archive');
    expect(archives).toHaveLength(1);
    expect(archives[0]!.circuit.name).toBe('Bench a');
    expect(store.sessions[missionKey(mouse.id)]!.circuit).toEqual(edited(mouse.circuit));
  });

  it('loading an identical circuit onto the bench does not create an archive', () => {
    const store = emptyWorkspaceStore(benchCircuit('a'), null, NOW);
    const next = loadIntoBench(store, benchCircuit('a'), { projectId: null, now: LATER });
    expect(Object.values(next.sessions).some((session) => session.kind === 'archive')).toBe(false);
  });

  it('archives are capped and the oldest are dropped first', () => {
    let store = emptyWorkspaceStore(benchCircuit('0'), null, NOW);
    for (let i = 1; i <= MAX_ARCHIVES + 3; i += 1) {
      const stamp = new Date(Date.parse(NOW) + i * 1000).toISOString();
      store = loadIntoBench(store, benchCircuit(String(i)), { projectId: null, now: stamp });
    }
    const archives = Object.values(store.sessions).filter((session) => session.kind === 'archive');
    expect(archives).toHaveLength(MAX_ARCHIVES);
    expect(archives.map((session) => session.circuit.name)).not.toContain('Bench 0');
  });

  it('an archive can be loaded to the bench again without being removed', () => {
    let store = emptyWorkspaceStore(benchCircuit('a'), null, NOW);
    store = loadIntoBench(store, benchCircuit('b'), { projectId: null, now: LATER });
    const archiveKey = Object.keys(store.sessions).find((key) => key.startsWith('archive:'))!;
    const recovered = loadArchiveIntoBench(store, archiveKey, LATER)!;
    expect(activeSession(recovered).circuit.name).toBe('Bench a');
    expect(recovered.sessions[archiveKey]).toBeDefined();
    expect(loadArchiveIntoBench(store, BENCH_KEY, LATER)).toBeNull();
  });

  it('lists the active session first and the rest by most recent save', () => {
    let store = openMissionSession(emptyWorkspaceStore(benchCircuit('a'), null, NOW), mouse, 'career', NOW).store;
    store = edit(store, edited(mouse.circuit), '2026-12-30T10:01:00.000Z');
    store = openMissionSession(store, speaker, 'career', '2026-12-30T10:02:00.000Z').store;
    store = switchTo(store, BENCH_KEY);
    expect(sortedSessions(store).map((session) => session.key)).toEqual([BENCH_KEY, missionKey(speaker.id), missionKey(mouse.id)]);
  });

  it('archiveSession copies a board without changing the source session', () => {
    const store = openMissionSession(emptyWorkspaceStore(benchCircuit('a'), null, NOW), mouse, 'career', NOW).store;
    const source = activeSession(store);
    const archived = archiveSession(store, source, 'Copy', LATER);
    expect(archived.store.sessions[archived.key]!.circuit).toEqual(source.circuit);
    expect(archived.store.sessions[missionKey(mouse.id)]).toBeDefined();
  });
});

describe('workspace persistence and validation', () => {
  it('round-trips through storage with the active session intact', () => {
    const memory = new Map<string, string>();
    const storage = { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => { memory.set(key, value); } };
    let store = openMissionSession(emptyWorkspaceStore(benchCircuit('a'), null, NOW), mouse, 'career', NOW).store;
    store = edit(store, edited(mouse.circuit));
    saveWorkspaceStore(store, storage);
    const loaded = loadWorkspaceStore(storage, fallback, NOW);
    expect(loaded.active).toBe(missionKey(mouse.id));
    expect(activeSession(loaded).circuit).toEqual(edited(mouse.circuit));
    expect(activeSession(loaded).mission).toEqual(mouse);
  });

  it('drops a repair session whose stored fault is not one of the known variants', () => {
    const store = openMissionSession(emptyWorkspaceStore(benchCircuit('a'), null, NOW), mouse, 'career', NOW).store;
    const raw = JSON.parse(JSON.stringify(store));
    raw.sessions[missionKey(mouse.id)].mission.fault = { kind: 'short', componentId: 'R9', description: 'tampered' };
    const clean = sanitizeWorkspaceStore(raw, fallback, NOW);
    expect(clean.sessions[missionKey(mouse.id)]).toBeUndefined();
    expect(clean.sessions[BENCH_KEY]).toBeDefined();
  });

  it('falls back to the bench when the active key is unknown and rebuilds a missing bench', () => {
    const raw = { version: 1, active: 'mission:does-not-exist', sessions: {} };
    const clean = sanitizeWorkspaceStore(raw, { circuit: benchCircuit('legacy'), projectId: 'legacy-p' }, NOW);
    expect(clean.active).toBe(BENCH_KEY);
    expect(clean.sessions[BENCH_KEY]!.circuit.name).toBe('Bench legacy');
    expect(clean.sessions[BENCH_KEY]!.projectId).toBe('legacy-p');
  });

  it('rejects unknown versions and malformed JSON with a fresh bench instead of a crash', () => {
    expect(sanitizeWorkspaceStore({ version: 2, active: BENCH_KEY, sessions: {} }, fallback, NOW).sessions[BENCH_KEY]).toBeDefined();
    const memory = new Map<string, string>([[WORKSPACE_STORAGE_KEY, '{not json']]);
    const storage = { getItem: (key: string) => memory.get(key) ?? null };
    expect(loadWorkspaceStore(storage, fallback, NOW).active).toBe(BENCH_KEY);
  });

  it('keeps well-formed archives and drops malformed ones', () => {
    let store = loadIntoBench(emptyWorkspaceStore(benchCircuit('a'), null, NOW), benchCircuit('b'), { projectId: null, now: LATER });
    const raw = JSON.parse(JSON.stringify(store));
    raw.sessions['archive:broken'] = { kind: 'archive', circuit: 'not a circuit' };
    const clean = sanitizeWorkspaceStore(raw, fallback, NOW);
    expect(Object.keys(clean.sessions).some((key) => key === 'archive:broken')).toBe(false);
    expect(Object.values(clean.sessions).some((session) => session.kind === 'archive')).toBe(true);
  });
});

describe('discarding recovered copies', () => {
  it('removes only a recovered copy that is not active', () => {
    const base = emptyWorkspaceStore(benchCircuit('sample'), null, NOW);
    const first = archiveSession(base, base.sessions[BENCH_KEY]!, 'Earlier bench', NOW);
    const discarded = discardArchive(first.store, first.key);
    expect(discarded.sessions[first.key]).toBeUndefined();
    expect(discarded.sessions[BENCH_KEY]).toBeDefined();
  });

  it('never removes live boards, the bench, or the active archive', () => {
    const base = emptyWorkspaceStore(benchCircuit('sample'), null, NOW);
    expect(discardArchive(base, BENCH_KEY)).toBe(base);
    const archived = archiveSession(base, base.sessions[BENCH_KEY]!, 'Earlier bench', NOW);
    const onBench = { ...archived.store, active: archived.key };
    expect(discardArchive(onBench, archived.key)).toBe(onBench);
    const mission = openMissionSession(base, mouse, 'career', NOW).store;
    expect(discardArchive(mission, missionKey(mouse.id))).toBe(mission);
  });
});
