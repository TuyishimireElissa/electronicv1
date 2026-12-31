import { beforeEach, describe, expect, it } from 'vitest';
import { createDefaultCircuit } from '../data/projects';
import type { Circuit, LabProgress, LabSettings, UserProfile } from '../sim/types';
import {
  createFullLabBackup, currentFullLabBackup, FULL_BACKUP_FORMAT, FULL_BACKUP_VERSION, parseFullLabBackup, restoreFullLabBackup,
  type FullLabBackupState,
} from './backup';
import { listProjects, loadProfile, loadSettings, loadProgress, putProject, type SavedProject } from './persistence';
import { loadMicroscopeStore, saveMicroscopeStore, emptyMicroscopeStore } from '../lab/microscopeStorage';
import { loadScopeExerciseStore, emptyScopeExerciseStore } from '../lab/scopeStorage';
import { loadCableTesterStore, emptyCableTesterStore } from '../lab/cableTesterStorage';
import { loadDiagnosticCaseStore, emptyDiagnosticCaseStore, DIAGNOSTIC_CASE_STORAGE_KEY } from '../game/diagnosticCaseStorage';
import { activeSession, emptyWorkspaceStore, loadWorkspaceStore, openMissionSession, syncActive, type WorkspaceStore } from '../game/workspaceSessions';
import { MISSION_MAP } from '../data/missions';
import { createMicroscopeSession } from '../lab/microscope';

const circuit = (): Circuit => {
  const value = createDefaultCircuit();
  value.id = 'backup-circuit';
  value.name = 'Backup bench';
  return value;
};

const project = (): SavedProject => ({
  id: 'backup-project', name: 'Saved backup project', circuit: circuit(), updatedAt: '2026-01-02T03:04:05.000Z',
});

const profile: UserProfile = { name: 'Backup learner', xp: 125, achievements: ['circuit-builder'], createdAt: '2026-01-01T00:00:00.000Z' };
const settings: LabSettings = { sound: true, grid: false, snap: false, simulationStep: 0.00001, theme: 'contrast', reducedMotion: true };
const progress: LabProgress = { lessons: { 'lesson-1': { completed: true, quizCorrect: true, experimentDone: true, demoRan: true, measurementValue: 4.2, measurementCorrect: true } }, missions: { 'mission-1': { solved: true, attempts: 2, diagnosisPassed: true, verificationPassed: true } }, assessments: { final: 90 } };

function state(): FullLabBackupState {
  return { projects: [project()], current: circuit(), currentProjectId: 'backup-project', profile, settings, progress };
}

const MOUSE_MISSION = MISSION_MAP['mouse-indicator']!;

/** The mouse board with its first part moved: an unfinished repair that differs from the faulty baseline. */
function workspaceCircuit(): Circuit {
  const [first, ...rest] = MOUSE_MISSION.circuit.components;
  return { ...MOUSE_MISSION.circuit, components: [{ ...first!, x: first!.x + 40 }, ...rest] };
}

function workspaceWithEditedRepair(): WorkspaceStore {
  const opened = openMissionSession(emptyWorkspaceStore(state().current, null), MOUSE_MISSION, 'career', '2026-12-30T10:00:00.000Z');
  return syncActive(opened.store, { circuit: workspaceCircuit(), probeA: null, probeB: null, projectId: null }, '2026-12-30T10:01:00.000Z');
}

describe('full-lab backup', () => {
  beforeEach(() => localStorage.clear());

  it('round-trips projects, current circuit, profile, settings, and progress', () => {
    const backup = createFullLabBackup(state());
    const parsed = parseFullLabBackup(JSON.stringify(backup));
    expect(parsed.format).toBe(FULL_BACKUP_FORMAT);
    expect(parsed.version).toBe(FULL_BACKUP_VERSION);
    expect(parsed.state.projects).toEqual(backup.state.projects);
    expect(parsed.state.current).toEqual(backup.state.current);
    expect(parsed.state.profile).toEqual(profile);
    expect(parsed.state.settings).toEqual(settings);
    expect(parsed.state.progress).toEqual(progress);
  });

  it('restores an older app release backup using the current schema', async () => {
    const backup = createFullLabBackup(state());
    const olderRelease = JSON.stringify({ ...backup, appVersion: '1.0.0' });
    await putProject({ ...project(), id: 'old-project', name: 'Must be replaced' });
    const restored = await restoreFullLabBackup(olderRelease);
    expect(restored.appVersion).toBe('1.0.0');
    expect((await listProjects()).map((item) => item.id)).toEqual(['backup-project']);
    expect(loadProfile().name).toBe('Backup learner');
    expect(loadSettings().theme).toBe('contrast');
    expect(loadProgress().assessments.final).toBe(90);
    expect(JSON.parse(localStorage.getItem('eml:current') ?? '{}').name).toBe('Backup bench');
    expect(JSON.parse(localStorage.getItem('eml:current-project') ?? 'null')).toBe('backup-project');
  });

  it('accepts older schema-1 backups that predate profile, settings, and progress sections', async () => {
    const backup = createFullLabBackup(state()) as unknown as { appVersion: string; state: Record<string, unknown> };
    backup.appVersion = '1.0.0';
    delete backup.state.profile;
    delete backup.state.settings;
    delete backup.state.progress;
    const restored = await restoreFullLabBackup(JSON.stringify(backup));
    expect(restored.state.profile.name).toBe('Lab learner');
    expect(restored.state.settings.snap).toBe(true);
    expect(restored.state.progress.assessments).toEqual({});
    expect(restored.state.current.name).toBe('Backup bench');
  });

  it('rejects a newer schema without deleting the existing lab', async () => {
    await putProject(project());
    const backup = createFullLabBackup(state());
    const future = JSON.stringify({ ...backup, version: FULL_BACKUP_VERSION + 1 });
    expect(() => parseFullLabBackup(future)).toThrow(/newer than this app supports/);
    await expect(restoreFullLabBackup(future)).rejects.toThrow(/newer than this app supports/);
    expect((await listProjects()).map((item) => item.id)).toEqual(['backup-project']);
    expect(loadProfile().name).toBe('Lab learner');
  });

  it('requires complete lab sections instead of restoring defaults over data', async () => {
    await putProject(project());
    const backup = createFullLabBackup(state()) as unknown as { state: Record<string, unknown> };
    delete backup.state.profile;
    await expect(restoreFullLabBackup(JSON.stringify(backup))).rejects.toThrow(/missing its profile data/);
    expect((await listProjects()).map((item) => item.id)).toEqual(['backup-project']);
    expect(loadProfile().name).toBe('Lab learner');
  });

  it('round-trips optional career fields without changing the backup schema', () => {
    const careerProfile: UserProfile = { ...profile, credits: 80, completedOrders: ['mouse-indicator'], upgrades: ['task-light'] };
    const backup = createFullLabBackup({ ...state(), profile: careerProfile });
    const parsed = parseFullLabBackup(JSON.stringify(backup));
    expect(parsed.version).toBe(FULL_BACKUP_VERSION);
    expect(parsed.state.profile.credits).toBe(80);
    expect(parsed.state.profile.completedOrders).toEqual(['mouse-indicator']);
    expect(parsed.state.profile.upgrades).toEqual(['task-light']);
  });

  it('validates every project before replacing existing data', async () => {
    await putProject(project());
    const backup = createFullLabBackup(state());
    const malformed = JSON.parse(JSON.stringify(backup)) as { state: { projects: unknown[] } };
    malformed.state.projects.push({ id: 'broken', name: 'Broken', circuit: { components: [], wires: [] } });
    await expect(restoreFullLabBackup(JSON.stringify(malformed))).rejects.toThrow(/project 2 is invalid/);
    expect((await listProjects()).map((item) => item.id)).toEqual(['backup-project']);
  });

  describe('newer lab progress', () => {
    const labProgress = () => ({
      microscope: { ...emptyMicroscopeStore(), activeExerciseId: 'mission:mouse-indicator', sessions: { 'mission:mouse-indicator': createMicroscopeSession('mission:mouse-indicator') } },
      scopeExercises: emptyScopeExerciseStore(),
      cableTester: { ...emptyCableTesterStore(), scenarioId: emptyCableTesterStore().scenarioId, best: {} },
      diagnosticCases: { version: 1 as const, records: { 'case-divider-open': { attempts: 1, evidence: [{ requirementId: 'meter-r2', value: 0, takenAt: '2026-12-30T10:00:00.000Z' }], diagnosis: null, verifiedAt: null, awardedAt: null } } },
      workspace: workspaceWithEditedRepair(),
    });

    it('includes diagnostic cases and microscope progress in the backup and round-trips them', () => {
      const backup = createFullLabBackup({ ...state(), labProgress: labProgress() });
      const parsed = parseFullLabBackup(JSON.stringify(backup));
      expect(parsed.state.labProgress?.diagnosticCases.records['case-divider-open'].evidence[0].value).toBe(0);
      expect(parsed.state.labProgress?.microscope.sessions['mission:mouse-indicator']).toBeDefined();
    });

    it('restores newer progress into local storage with the same validation', async () => {
      await restoreFullLabBackup(JSON.stringify(createFullLabBackup({ ...state(), labProgress: labProgress() })));
      expect(loadDiagnosticCaseStore().records['case-divider-open'].attempts).toBe(1);
      expect(loadMicroscopeStore().sessions['mission:mouse-indicator']).toBeDefined();
      expect(loadScopeExerciseStore()).toEqual(emptyScopeExerciseStore());
      expect(loadCableTesterStore()).toEqual(emptyCableTesterStore());
    });

    it('keeps an unfinished repair and the bench in the backup, and restores the active workspace', async () => {
      const backup = createFullLabBackup({ ...state(), labProgress: labProgress() });
      const parsed = parseFullLabBackup(JSON.stringify(backup));
      const workspace = parsed.state.labProgress!.workspace;
      expect(workspace.active).toBe('mission:mouse-indicator');
      expect(activeSession(workspace).circuit).toEqual(workspaceCircuit());
      expect(workspace.sessions.bench!.circuit.name).toBe('Backup bench');
      await restoreFullLabBackup(JSON.stringify(backup));
      expect(loadWorkspaceStore(localStorage, { circuit: createDefaultCircuit(), projectId: null }).active).toBe('mission:mouse-indicator');
      expect(JSON.parse(localStorage.getItem('eml:current') ?? 'null').name).toBe(workspaceCircuit().name);
    });

    it('restores an older backup without labProgress: its saved circuit becomes the bench and no repair is invented', async () => {
      const backup = createFullLabBackup(state()) as unknown as { state: Record<string, unknown> };
      delete backup.state.labProgress;
      const parsed = parseFullLabBackup(JSON.stringify(backup));
      expect(parsed.state.labProgress!.workspace.active).toBe('bench');
      expect(Object.keys(parsed.state.labProgress!.workspace.sessions)).toEqual(['bench']);
      await restoreFullLabBackup(JSON.stringify(backup));
      expect(loadWorkspaceStore(localStorage, { circuit: createDefaultCircuit(), projectId: null }).sessions.bench!.circuit.name).toBe('Backup bench');
    });

    it('a malformed workspace section recovers to a bench from the backup circuit instead of failing the restore', () => {
      const backup = JSON.parse(JSON.stringify(createFullLabBackup({ ...state(), labProgress: labProgress() }))) as { state: { labProgress: { workspace: unknown } } };
      backup.state.labProgress.workspace = { version: 2, active: 'mission:mouse-indicator', sessions: [] };
      const parsed = parseFullLabBackup(JSON.stringify(backup));
      expect(parsed.state.labProgress!.workspace.active).toBe('bench');
      expect(parsed.state.labProgress!.workspace.sessions.bench!.circuit.name).toBe('Backup bench');
    });

    it('drops a corrupt repair session from the workspace but keeps the bench and the other sessions', () => {
      const backup = JSON.parse(JSON.stringify(createFullLabBackup({ ...state(), labProgress: labProgress() }))) as { state: { labProgress: { workspace: { sessions: Record<string, { mission: { fault: unknown } }> } } } };
      backup.state.labProgress.workspace.sessions['mission:mouse-indicator']!.mission.fault = { kind: 'short', componentId: 'R9', description: 'tampered' };
      const parsed = parseFullLabBackup(JSON.stringify(backup));
      expect(parsed.state.labProgress!.workspace.sessions['mission:mouse-indicator']).toBeUndefined();
      expect(parsed.state.labProgress!.workspace.active).toBe('bench');
      expect(parsed.state.labProgress!.workspace.sessions.bench).toBeDefined();
    });

    it('restores an older backup without labProgress by resetting only the newer stores', async () => {
      saveMicroscopeStore({ ...emptyMicroscopeStore(), activeExerciseId: 'joint-survey' });
      localStorage.setItem(DIAGNOSTIC_CASE_STORAGE_KEY, JSON.stringify({ version: 1, records: { 'case-divider-open': { attempts: 3, evidence: [], diagnosis: null, verifiedAt: null, awardedAt: null } } }));
      const backup = createFullLabBackup(state()) as unknown as { state: Record<string, unknown> };
      delete backup.state.labProgress;
      await restoreFullLabBackup(JSON.stringify(backup));
      expect(loadDiagnosticCaseStore()).toEqual(emptyDiagnosticCaseStore());
      expect(loadMicroscopeStore().activeExerciseId).toBe('joint-survey');
    });

    it('rejects a labProgress section that is not an object, without touching local data', async () => {
      await putProject(project());
      const backup = JSON.parse(JSON.stringify(createFullLabBackup(state()))) as { state: Record<string, unknown> };
      backup.state.labProgress = 'corrupt';
      await expect(restoreFullLabBackup(JSON.stringify(backup))).rejects.toThrow(/invalid labProgress/);
      expect((await listProjects()).map((item) => item.id)).toEqual(['backup-project']);
    });

    it('drops corrupt entries inside labProgress instead of restoring them', () => {
      const backup = JSON.parse(JSON.stringify(createFullLabBackup({ ...state(), labProgress: labProgress() }))) as { state: { labProgress: { diagnosticCases: { records: Record<string, unknown> } } } };
      backup.state.labProgress.diagnosticCases.records['case-unknown'] = { attempts: 1, evidence: [], diagnosis: null, verifiedAt: null, awardedAt: null };
      const parsed = parseFullLabBackup(JSON.stringify(backup));
      expect(Object.keys(parsed.state.labProgress!.diagnosticCases.records)).toEqual(['case-divider-open']);
    });
  });
});

describe('PCB mission progress in the full-lab backup', () => {
  // Imported here so the mission store starts from a clean state in each test.
  beforeEach(async () => {
    localStorage.clear();
    const missions = await import('../pcb/missionStore');
    missions.resetPcbMissionStoreForTests();
    const { resetPcbStoreForTests } = await import('../pcb/store');
    resetPcbStoreForTests();
  });

  it('exports the mission section with the active run, its readings and the bench board it set aside', async () => {
    const missions = await import('../pcb/missionStore');
    const { setPcbBoard } = await import('../pcb/store');
    const { createLedCard } = await import('../pcb/samples');
    setPcbBoard({ ...createLedCard(), name: 'Bench card kept aside' });
    expect(missions.startPcbMission('led-open-track', 'independent', '2026-12-30T10:00:00.000Z').ok).toBe(true);
    missions.acknowledgePcbMission(true, '2026-12-30T10:01:00.000Z');
    const backup = await currentFullLabBackup(circuit(), 'backup-project', profile, settings, progress);
    const section = backup.state.labProgress?.pcbMission;
    expect(section?.activeId).toBe('led-open-track');
    expect(section?.runs['led-open-track'].stage).toBe('inspect');
    expect((section?.runs['led-open-track'].bench as { name: string }).name).toBe('Bench card kept aside');
    const parsed = parseFullLabBackup(JSON.stringify(backup));
    expect(parsed.state.labProgress?.pcbMission).toEqual(section);
  });

  it('restores an active mission: the mission board, the stage and the bench it kept aside', async () => {
    const missions = await import('../pcb/missionStore');
    const { getPcbBoard, setPcbBoard } = await import('../pcb/store');
    const { createLedCard } = await import('../pcb/samples');
    setPcbBoard({ ...createLedCard(), name: 'Bench card kept aside' });
    missions.startPcbMission('led-open-track', 'assessment', '2026-12-30T10:00:00.000Z');
    missions.acknowledgePcbMission(true, '2026-12-30T10:01:00.000Z');
    const text = JSON.stringify(await currentFullLabBackup(circuit(), 'backup-project', profile, settings, progress));
    missions.leavePcbMission('2026-12-30T10:02:00.000Z');
    missions.resetPcbMissionStoreForTests();
    localStorage.clear();
    await restoreFullLabBackup(text);
    expect(getPcbBoard().faults).toHaveLength(1);
    expect(missions.getPcbMissionStore().activeId).toBe('led-open-track');
    expect(missions.getPcbMissionStore().runs['led-open-track'].stage).toBe('inspect');
    expect(missions.getPcbMissionStore().runs['led-open-track'].mode).toBe('assessment');
  });

  it('an older backup with no mission section keeps the local mission progress untouched', async () => {
    const missions = await import('../pcb/missionStore');
    missions.startPcbMission('led-open-track', 'independent', '2026-12-30T10:00:00.000Z');
    missions.acknowledgePcbMission(true, '2026-12-30T10:01:00.000Z');
    const backup = createFullLabBackup(state());
    const withoutMission = JSON.parse(JSON.stringify(backup)) as { state: { labProgress: Record<string, unknown> } };
    delete withoutMission.state.labProgress.pcbMission;
    await restoreFullLabBackup(JSON.stringify(withoutMission));
    expect(missions.getPcbMissionStore().runs['led-open-track'].stage).toBe('inspect');
    expect(localStorage.getItem('eml:pcb-missions-recovery-v1')).toBeNull();
  });

  it('a restore that replaces mission progress first keeps the previous missions in the recovery slot and gives back the bench', async () => {
    const missions = await import('../pcb/missionStore');
    const { getPcbBoard, setPcbBoard } = await import('../pcb/store');
    const { createLedCard } = await import('../pcb/samples');
    const restoreFrom = JSON.stringify(await currentFullLabBackup(circuit(), 'backup-project', profile, settings, progress));
    setPcbBoard({ ...createLedCard(), name: 'Bench before restore' });
    missions.startPcbMission('led-open-track', 'independent', '2026-12-30T10:00:00.000Z');
    missions.acknowledgePcbMission(true, '2026-12-30T10:01:00.000Z');
    await restoreFullLabBackup(restoreFrom);
    expect(JSON.parse(localStorage.getItem('eml:pcb-missions-recovery-v1') ?? 'null')?.store.activeId).toBe('led-open-track');
    expect(getPcbBoard().name).toBe('Bench before restore');
    expect(getPcbBoard().faults).toEqual([]);
    expect(missions.getPcbMissionStore().activeId).toBeNull();
  });

  it('a damaged mission section restores as empty progress without blocking the rest of the backup', () => {
    const backup = createFullLabBackup(state());
    const damaged = JSON.parse(JSON.stringify(backup)) as { state: { labProgress: Record<string, unknown> } };
    damaged.state.labProgress.pcbMission = { version: 1, activeId: 'nope', runs: 'broken' };
    const parsed = parseFullLabBackup(JSON.stringify(damaged));
    expect(parsed.state.labProgress?.pcbMission?.runs).toEqual({});
    expect(parsed.state.projects).toHaveLength(1);
  });
});
