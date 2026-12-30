import { describe, expect, it } from 'vitest';
import { MISSIONS } from '../data/missions';
import {
  DEFAULT_VIEW, MICROSCOPE_EXERCISES, MISSION_EXERCISES, SAMPLE_EXERCISES,
  boardForExercise, clampView, createMicroscopeSession, defectRevealed, examineSite, isValidMicroscopeSession,
  microscopeSummary, performMicroscopeAction, siteOptics,
  type InspectionBoard, type MicroscopeAction, type MicroscopeSession, type MicroscopeView,
} from './microscope';
import {
  emptyMicroscopeStore, loadMicroscopeStore, MICROSCOPE_STORAGE_KEY, readMicroscopeRecord, recordMicroscopeProgress, saveMicroscopeStore,
} from './microscopeStorage';

function act(session: MicroscopeSession, action: MicroscopeAction): MicroscopeSession {
  const result = performMicroscopeAction(session, action);
  expect(result.ok, result.message).toBe(true);
  return result.session;
}

function view(overrides: Partial<MicroscopeView>): MicroscopeView {
  return { ...DEFAULT_VIEW, ...overrides };
}

function siteOf(board: InspectionBoard, index: number) {
  const site = board.sites[index];
  if (!site) throw new Error(`No site ${index}`);
  return site;
}

describe('microscope boards and exercises', () => {
  it('builds deterministic sample boards with explicit defects and sharp-focus windows', () => {
    const summaries = SAMPLE_EXERCISES.map((exercise) => boardForExercise(exercise.id));
    expect(summaries.map((board) => board.sites.length)).toEqual([8, 8, 8]);
    expect(summaries.map((board) => board.sites.filter((site) => site.defect).length)).toEqual([1, 3, 3]);
    for (const board of summaries) {
      expect(new Set(board.sites.map((site) => site.id)).size).toBe(board.sites.length);
      for (const site of board.sites) {
        expect(site.focusCenter).toBeGreaterThanOrEqual(0);
        expect(site.focusCenter).toBeLessThanOrEqual(100);
        expect(site.x).toBeGreaterThan(0);
        expect(site.x).toBeLessThan(1000);
        expect(site.y).toBeGreaterThan(0);
        expect(site.y).toBeLessThan(620);
      }
    }
    expect(boardForExercise('joint-survey')).toEqual(boardForExercise('joint-survey'));
  });

  it('derives a board for every repair mission, keeps fault targets, and flags electrical-only faults', () => {
    expect(MISSION_EXERCISES).toHaveLength(MISSIONS.length);
    expect(MICROSCOPE_EXERCISES).toHaveLength(SAMPLE_EXERCISES.length + MISSIONS.length);
    for (const mission of MISSIONS) {
      const board = boardForExercise(`mission:${mission.id}`);
      expect(board.sites.length).toBeGreaterThan(0);
      expect(board.sites.length).toBeLessThanOrEqual(8);
      const faultTargets = [mission.fault, ...(mission.additionalFaults ?? [])].filter((fault) => fault.componentId || fault.wireId);
      for (const fault of faultTargets) {
        const labelled = board.sites.some((site) => (fault.wireId && site.label.startsWith(`${fault.wireId} `)) || (fault.componentId && site.label.startsWith(`${mission.healthyCircuit.components.find((c) => c.id === fault.componentId)?.refdes} `)));
        expect(labelled, `${mission.id} keeps ${fault.kind} target on the board`).toBe(true);
      }
    }
  });

  it('shows a visible cold joint for the mouse-indicator broken joint and an electrical-only fault for wrong-value missions', () => {
    const mouse = boardForExercise('mission:mouse-indicator');
    expect(mouse.sites.some((site) => site.defect === 'cold-joint' && site.label.startsWith('W2 '))).toBe(true);
    const speaker = boardForExercise('mission:speaker-no-sound');
    expect(speaker.sites.some((site) => site.electrical && site.defect === null)).toBe(true);
  });

  it('rejects unknown exercises and corrupt persisted sessions', () => {
    expect(() => boardForExercise('mission:not-a-mission')).toThrow();
    expect(() => createMicroscopeSession('not-real')).toThrow();
    const session = createMicroscopeSession('joint-survey');
    expect(isValidMicroscopeSession(session)).toBe(true);
    expect(isValidMicroscopeSession({ ...session, exerciseId: 'nope' })).toBe(false);
    expect(isValidMicroscopeSession({ ...session, progress: { ...session.progress, view: { ...session.progress.view, zoom: 25 } } })).toBe(false);
    expect(isValidMicroscopeSession({ ...session, progress: { ...session.progress, labels: { 'joint-survey-99': 'cold-joint' } } })).toBe(false);
    expect(isValidMicroscopeSession({ ...session, progress: { ...session.progress, labels: { 'joint-survey-1': 'magic' } } })).toBe(false);
    expect(isValidMicroscopeSession({ ...session, progress: { ...session.progress, examined: { 'joint-survey-1': { outcome: 'inconclusive', view: session.progress.view, observation: '' } } } })).toBe(false);
  });
});

describe('microscope optics', () => {
  const board = boardForExercise('joint-survey');
  const coldJoint = siteOf(board, 5);
  const healthy = siteOf(board, 0);

  it('clamps the field of view to the board and narrows the window at high zoom', () => {
    const clamped = clampView(view({ zoom: 4, centerX: 9999, centerY: -50 }));
    expect(clamped.centerX).toBeCloseTo(1000 - 500 / 4, 6);
    expect(clamped.centerY).toBeCloseTo(620 / 2 / 4, 6);
    expect(clampView(view({ zoom: 1, centerX: 10 })).centerX).toBe(500);
    expect(siteOptics(healthy, view({ zoom: 1 })).inView).toBe(true);
    expect(siteOptics(healthy, view({ zoom: 4, centerX: 800, centerY: 310 })).inView).toBe(false);
  });

  it('reports the direction needed to bring a site into focus without revealing the defect', () => {
    const tooHigh = examineSite(board, view({ zoom: 3, centerX: coldJoint.x, centerY: coldJoint.y, focus: coldJoint.focusCenter + 30, light: 'raking', intensity: 60 }), coldJoint.id);
    expect(tooHigh).toMatchObject({ outcome: 'inconclusive', reason: 'out-of-focus' });
    expect(tooHigh.message).toMatch(/focus down/);
    const tooLow = examineSite(board, view({ zoom: 3, centerX: coldJoint.x, centerY: coldJoint.y, focus: coldJoint.focusCenter - 30, light: 'raking', intensity: 60 }), coldJoint.id);
    expect(tooLow.message).toMatch(/focus up/);
    expect(tooLow.message).not.toMatch(/cold|joint/i);
  });

  it('reveals the cold joint only with sufficient magnification, raking light, and intensity', () => {
    const base = { zoom: 3, centerX: coldJoint.x, centerY: coldJoint.y, focus: coldJoint.focusCenter, light: 'raking' as const, intensity: 60 };
    expect(examineSite(board, view(base), coldJoint.id)).toMatchObject({ outcome: 'defect-visible', reason: 'ok' });
    expect(examineSite(board, view({ ...base, zoom: 2 }), coldJoint.id)).toMatchObject({ outcome: 'inconclusive', reason: 'magnification' });
    expect(examineSite(board, view({ ...base, light: 'ring' }), coldJoint.id)).toMatchObject({ outcome: 'inconclusive', reason: 'lighting' });
    expect(examineSite(board, view({ ...base, intensity: 20 }), coldJoint.id)).toMatchObject({ outcome: 'inconclusive', reason: 'intensity' });
    expect(defectRevealed(coldJoint, view(base))).toBe(true);
    expect(defectRevealed(coldJoint, view({ ...base, light: 'ring' }))).toBe(false);
  });

  it('marks healthy joints clear only at ×2 or above with enough light', () => {
    const base = { zoom: 2, centerX: healthy.x, centerY: healthy.y, focus: healthy.focusCenter, light: 'ring' as const, intensity: 60 };
    expect(examineSite(board, view(base), healthy.id)).toMatchObject({ outcome: 'clear' });
    expect(examineSite(board, view({ ...base, zoom: 1.5 }), healthy.id)).toMatchObject({ outcome: 'inconclusive', reason: 'magnification' });
  });

  it('keeps electrical-only faults honest about optical limits', () => {
    const board2 = boardForExercise('mission:speaker-no-sound');
    const electrical = board2.sites.find((site) => site.electrical)!;
    const result = examineSite(board2, view({ zoom: 2, centerX: electrical.x, centerY: electrical.y, focus: electrical.focusCenter, intensity: 60 }), electrical.id);
    expect(result.outcome).toBe('clear');
    expect(result.message).toMatch(/electrical/i);
  });
});

describe('microscope session actions', () => {
  it('validates view controls and pans without leaving the board', () => {
    let session = createMicroscopeSession('joint-survey');
    expect(performMicroscopeAction(session, { type: 'view', patch: { zoom: 25 } }).ok).toBe(false);
    expect(performMicroscopeAction(session, { type: 'view', patch: { focus: Number.NaN } }).ok).toBe(false);
    expect(performMicroscopeAction(session, { type: 'view', patch: { light: 'laser' as never } }).ok).toBe(false);
    session = act(session, { type: 'view', patch: { zoom: 4, light: 'raking', intensity: 70 } });
    session = act(session, { type: 'pan', dx: 1, dy: 1 });
    session = act(session, { type: 'pan', dx: 1, dy: 1 });
    expect(session.progress.view.centerX).toBeCloseTo(1000 - 500 / 4, 6);
    expect(session.progress.view.centerY).toBeCloseTo(620 - 620 / 8, 6);
    expect(performMicroscopeAction(session, { type: 'pan', dx: 3, dy: 0 }).ok).toBe(false);
    session = act(session, { type: 'reset-view' });
    expect(session.progress.view.zoom).toBe(1);
  });

  it('requires an examination before labelling, counts wrong labels, and records only correct ones', () => {
    const board = boardForExercise('joint-survey');
    const site = siteOf(board, 5);
    let session = createMicroscopeSession('joint-survey');
    expect(performMicroscopeAction(session, { type: 'label', siteId: site.id, finding: 'cold-joint' }).ok).toBe(false);
    session = act(session, { type: 'view', patch: { zoom: 3, light: 'raking', intensity: 60, focus: site.focusCenter } });
    session = act(session, { type: 'center', siteId: site.id });
    session = act(session, { type: 'examine', siteId: site.id });
    const wrong = performMicroscopeAction(session, { type: 'label', siteId: site.id, finding: 'solder-bridge' });
    expect(wrong.ok).toBe(false);
    expect(wrong.message).not.toMatch(/cold/i);
    session = wrong.session;
    expect(session.progress.wrongAttempts).toBe(1);
    expect(session.progress.labels[site.id]).toBeUndefined();
    session = act(session, { type: 'label', siteId: site.id, finding: 'cold-joint' });
    expect(session.progress.labels[site.id]).toBe('cold-joint');
  });

  it('captures evidence only when the site is decisively visible and completes after all labels and evidence', () => {
    const board = boardForExercise('joint-survey');
    let session = createMicroscopeSession('joint-survey');
    const expectedScoreBase = 100;
    for (const site of board.sites) {
      session = act(session, { type: 'view', patch: { zoom: 3, light: 'raking', intensity: 60, focus: site.focusCenter } });
      session = act(session, { type: 'center', siteId: site.id });
      if (site.defect) {
        const blocked = performMicroscopeAction(session, { type: 'capture', siteId: site.id });
        expect(blocked.ok, 'defect site should be visible under raking light').toBe(true);
        session = blocked.session;
      } else {
        session = act(session, { type: 'examine', siteId: site.id });
      }
      session = act(session, { type: 'label', siteId: site.id, finding: site.defect ?? 'no-defect' });
    }
    const summary = microscopeSummary(session);
    expect(summary).toMatchObject({ sites: 8, labelled: 8, defects: 1, defectsWithEvidence: 1, wrongAttempts: 0, hintsUsed: 0 });
    expect(session.progress.completed).toBe(true);
    expect(session.progress.score).toBe(expectedScoreBase);
    expect(session.progress.evidence[board.sites[5]!.id]).toMatchObject({ index: 1, outcome: 'defect-visible' });
  });

  it('does not complete a survey whose defect has no captured evidence', () => {
    const board = boardForExercise('joint-survey');
    let session = createMicroscopeSession('joint-survey');
    for (const site of board.sites) {
      session = act(session, { type: 'view', patch: { zoom: 3, light: 'raking', intensity: 60, focus: site.focusCenter } });
      session = act(session, { type: 'center', siteId: site.id });
      session = act(session, { type: 'examine', siteId: site.id });
      if (site.defect) {
        expect(performMicroscopeAction(session, { type: 'label', siteId: site.id, finding: site.defect }).ok).toBe(true);
        session = act(session, { type: 'label', siteId: site.id, finding: site.defect });
      } else {
        session = act(session, { type: 'label', siteId: site.id, finding: 'no-defect' });
      }
    }
    expect(session.progress.completed).toBe(false);
    expect(session.progress.score).toBe(0);
    expect(performMicroscopeAction(session, { type: 'hint' }).message).toMatch(/Capture evidence/);
  });

  it('subtracts wrong attempts and hints from the completion score', () => {
    const board = boardForExercise('joint-survey');
    let session = createMicroscopeSession('joint-survey');
    session = act(session, { type: 'hint' });
    for (const site of board.sites) {
      session = act(session, { type: 'view', patch: { zoom: 3, light: 'raking', intensity: 60, focus: site.focusCenter } });
      session = act(session, { type: 'center', siteId: site.id });
      session = act(session, { type: 'examine', siteId: site.id });
      if (site.defect) session = act(session, { type: 'capture', siteId: site.id });
      session = act(session, { type: 'label', siteId: site.id, finding: site.defect ?? 'no-defect' });
    }
    expect(session.progress.hintsUsed).toBe(1);
    expect(session.progress.score).toBe(95);
    expect(session.progress.completed).toBe(true);
  });
});

describe('microscope persistence', () => {
  it('counts a completion once and never lowers the best score', () => {
    const board = boardForExercise('joint-survey');
    let session = createMicroscopeSession('joint-survey');
    let store = emptyMicroscopeStore();
    const summarize = (s: MicroscopeSession) => microscopeSummary(s);
    const persist = (previous: MicroscopeSession | undefined, next: MicroscopeSession) => {
      const summary = summarize(next);
      store = recordMicroscopeProgress(store, previous, next, { labelled: summary.labelled, sites: summary.sites, evidence: summary.evidence });
    };
    for (const site of board.sites) {
      const previous = session;
      session = act(session, { type: 'view', patch: { zoom: 3, light: 'raking', intensity: 60, focus: site.focusCenter } });
      session = act(session, { type: 'center', siteId: site.id });
      session = act(session, { type: 'examine', siteId: site.id });
      if (site.defect) session = act(session, { type: 'capture', siteId: site.id });
      session = act(session, { type: 'label', siteId: site.id, finding: site.defect ?? 'no-defect' });
      persist(previous, session);
    }
    expect(store.records['joint-survey']).toMatchObject({ bestScore: 100, completions: 1, labelled: 8, sites: 8, evidence: 1 });
    persist(session, act(session, { type: 'reset-view' }));
    expect(store.records['joint-survey']?.completions).toBe(1);
  });

  it('round-trips through storage and drops corrupt entries instead of replacing the bench', () => {
    const memory = new Map<string, string>();
    const storage = { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => { memory.set(key, value); } };
    const session = createMicroscopeSession('fine-pitch-inspection');
    const store = { ...emptyMicroscopeStore(), activeExerciseId: 'fine-pitch-inspection', sessions: { 'fine-pitch-inspection': session } };
    saveMicroscopeStore(store, storage);
    expect(loadMicroscopeStore(storage).sessions['fine-pitch-inspection']).toEqual(session);
    memory.set(MICROSCOPE_STORAGE_KEY, JSON.stringify({ version: 1, activeExerciseId: 'bad', sessions: { 'joint-survey': { version: 1, exerciseId: 'fine-pitch-inspection' } }, records: { 'joint-survey': { bestScore: 999 } } }));
    const recovered = loadMicroscopeStore(storage);
    expect(recovered.activeExerciseId).toBe('joint-survey');
    expect(recovered.sessions).toEqual({});
    expect(recovered.records).toEqual({});
    memory.set(MICROSCOPE_STORAGE_KEY, '{not json');
    expect(loadMicroscopeStore(storage)).toEqual(emptyMicroscopeStore());
    expect(readMicroscopeRecord('joint-survey', storage)).toBeNull();
  });
});
