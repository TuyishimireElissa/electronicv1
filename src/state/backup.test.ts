import { beforeEach, describe, expect, it } from 'vitest';
import { createDefaultCircuit } from '../data/projects';
import type { Circuit, LabProgress, LabSettings, UserProfile } from '../sim/types';
import {
  createFullLabBackup, FULL_BACKUP_FORMAT, FULL_BACKUP_VERSION, parseFullLabBackup, restoreFullLabBackup,
  type FullLabBackupState,
} from './backup';
import { listProjects, loadProfile, loadSettings, loadProgress, putProject, type SavedProject } from './persistence';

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
});
