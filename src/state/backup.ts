import { APP_VERSION } from '../version';
import { cloneCircuit, validateCircuit } from '../sim/circuit';
import type { Circuit, LabProgress, LabSettings, UserProfile } from '../sim/types';
import {
  defaultProfile, defaultProgress, defaultSettings, listProjects, parseProjectFile, putProject, removeProject, saveProfile, saveProgress, saveSettings, sanitizeProfile,
  sanitizeProgress, sanitizeSettings, serializeProject, type SavedProject,
} from './persistence';
import { loadMicroscopeStore, saveMicroscopeStore, type MicroscopeStore } from '../lab/microscopeStorage';
import { loadScopeExerciseStore, saveScopeExerciseStore, type ScopeExerciseStore } from '../lab/scopeStorage';
import { loadCableTesterStore, saveCableTesterStore, sanitizeCableTesterStore, type CableTesterStore } from '../lab/cableTesterStorage';
import { loadDiagnosticCaseStore, saveDiagnosticCaseStore, sanitizeDiagnosticCaseStore, type DiagnosticCaseStore } from '../game/diagnosticCaseStorage';
import { activeSession, emptyWorkspaceStore, loadWorkspaceStore, sanitizeWorkspaceStore, saveWorkspaceStore, type WorkspaceStore } from '../game/workspaceSessions';
import { createDefaultCircuit } from '../data/projects';
import { getPcbMissionStore, replacePcbMissionStore, sanitizePcbMissionStore, type PcbMissionStore } from '../pcb/missionStore';

export const FULL_BACKUP_FORMAT = 'electronics-master-lab-full-backup';
export const FULL_BACKUP_VERSION = 1;

/** Newer lab progress. Optional in backups so every version 1 backup from earlier releases still restores. */
export interface LabProgressBackup {
  microscope: MicroscopeStore;
  scopeExercises: ScopeExerciseStore;
  cableTester: CableTesterStore;
  diagnosticCases: DiagnosticCaseStore;
  /** Resumable bench, repair, and case workspaces. Older backups get one built from their saved circuit. */
  workspace: WorkspaceStore;
  /**
   * PCB fault missions: the active run, its repairs, readings, scores and the bench board kept aside. Optional, so
   * backups from earlier versions still restore, and a restore without this section leaves local mission progress as it is.
   */
  pcbMission?: PcbMissionStore;
}

export interface LabProgressFallback { current: Circuit; currentProjectId: string | null }

export interface FullLabBackupState {
  projects: SavedProject[];
  current: Circuit;
  currentProjectId: string | null;
  profile: UserProfile;
  settings: LabSettings;
  progress: LabProgress;
  labProgress?: LabProgressBackup;
}

export interface FullLabBackup {
  format: typeof FULL_BACKUP_FORMAT;
  version: typeof FULL_BACKUP_VERSION;
  kind: 'lab-backup';
  appVersion: string;
  exportedAt: string;
  state: FullLabBackupState;
}

/** Validate each newer store with the same loader the app uses at runtime, so corrupt entries are dropped, not restored. */
export function sanitizeLabProgress(value: unknown, fallback: LabProgressFallback = { current: createDefaultCircuit(), currentProjectId: null }): LabProgressBackup {
  const section = objectValue(value);
  const via = (raw: unknown) => ({ getItem: () => JSON.stringify(raw ?? null) });
  const now = new Date().toISOString();
  return {
    microscope: loadMicroscopeStore(via(section.microscope)),
    scopeExercises: loadScopeExerciseStore(via(section.scopeExercises)),
    cableTester: sanitizeCableTesterStore(section.cableTester),
    diagnosticCases: sanitizeDiagnosticCaseStore(section.diagnosticCases),
    workspace: section.workspace === undefined
      ? emptyWorkspaceStore(fallback.current, fallback.currentProjectId, now)
      : sanitizeWorkspaceStore(section.workspace, { circuit: fallback.current, projectId: fallback.currentProjectId }, now),
    ...(section.pcbMission === undefined ? {} : { pcbMission: sanitizePcbMissionStore(section.pcbMission) }),
  };
}

const objectValue = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

/** Return -1/0/1 for semantic app versions, or null for a malformed version. */
function compareAppVersions(a: string, b: string): number | null {
  const parse = (version: string) => version.match(/^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/)?.slice(1, 4).map(Number);
  const left = parse(a);
  const right = parse(b);
  if (!left || !right) return null;
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] < right[index] ? -1 : 1;
  }
  return 0;
}

function validateCircuitForBackup(circuit: Circuit, label: string): Circuit {
  const errors = validateCircuit(circuit).filter((diagnostic) => diagnostic.severity === 'error');
  if (errors.length) throw new Error(`${label}: ${errors.map((diagnostic) => diagnostic.message).join(' ')}`);
  return cloneCircuit(circuit);
}

function normalizeProject(value: unknown, index: number): SavedProject {
  if (!value || typeof value !== 'object') throw new Error(`Backup project ${index + 1} is not an object.`);
  try {
    // Reuse the project parser so restore applies exactly the same circuit
    // validation as Circuit Studio's individual project import.
    return parseProjectFile(JSON.stringify(serializeProject(value as SavedProject)));
  } catch (error) {
    throw new Error(`Backup project ${index + 1} is invalid: ${error instanceof Error ? error.message : 'invalid project'}`);
  }
}

export function createFullLabBackup(state: FullLabBackupState): FullLabBackup {
  const projects = state.projects.map(normalizeProject);
  const ids = new Set<string>();
  for (const project of projects) {
    if (ids.has(project.id)) throw new Error(`Backup contains duplicate project id ${project.id}.`);
    ids.add(project.id);
  }
  return {
    format: FULL_BACKUP_FORMAT,
    version: FULL_BACKUP_VERSION,
    kind: 'lab-backup',
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    state: {
      projects,
      current: validateCircuitForBackup(state.current, 'Current circuit'),
      currentProjectId: state.currentProjectId,
      profile: sanitizeProfile(state.profile),
      settings: sanitizeSettings(state.settings),
      progress: sanitizeProgress(state.progress),
      labProgress: sanitizeLabProgress(state.labProgress, { current: state.current, currentProjectId: state.currentProjectId }),
    },
  };
}

/** Parse and fully validate before any existing local data is replaced. */
export function parseFullLabBackup(text: string): FullLabBackup {
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw new Error('This backup is not valid JSON.'); }
  const file = objectValue(parsed);
  if (file.format !== FULL_BACKUP_FORMAT || file.kind !== 'lab-backup') {
    throw new Error(`Unsupported backup format. Expected ${FULL_BACKUP_FORMAT}.`);
  }
  const version = file.version;
  if (typeof version !== 'number' || !Number.isInteger(version)) throw new Error('Backup schema version is missing or invalid.');
  if (version > FULL_BACKUP_VERSION) {
    throw new Error(`Backup schema version ${version} is newer than this app supports (version ${FULL_BACKUP_VERSION}). Update Electronics Master Lab before restoring it.`);
  }
  if (version < FULL_BACKUP_VERSION) {
    throw new Error(`Backup schema version ${version} is not supported. No migration is available for this older schema.`);
  }
  const state = objectValue(file.state);
  if (!Array.isArray(state.projects)) throw new Error('Backup is missing its saved projects.');
  if (!state.current || typeof state.current !== 'object') throw new Error('Backup is missing the current circuit.');
  if (typeof file.appVersion !== 'string' || !file.appVersion) throw new Error('Backup app version is missing or invalid.');
  const appVersionComparison = compareAppVersions(file.appVersion, APP_VERSION);
  if (appVersionComparison === null) throw new Error('Backup app version is missing or invalid.');
  // Early schema-1 backups predate the profile/settings/progress sections.
  // Only an older app release may omit them; a malformed current backup must
  // not silently erase a learner's existing data with defaults.
  const legacySections = appVersionComparison < 0;
  for (const key of ['profile', 'settings', 'progress'] as const) {
    if (!(key in state)) {
      if (!legacySections) throw new Error(`Backup is missing its ${key} data.`);
      continue;
    }
    const value = state[key];
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Backup has invalid ${key} data.`);
  }
  if (state.currentProjectId !== null && typeof state.currentProjectId !== 'string') throw new Error('Backup has an invalid current-project reference.');
  const projects = state.projects.map(normalizeProject);
  const ids = new Set<string>();
  for (const project of projects) {
    if (ids.has(project.id)) throw new Error(`Backup contains duplicate project id ${project.id}.`);
    ids.add(project.id);
  }
  const current = validateCircuitForBackup(state.current as Circuit, 'Current circuit');
  const currentProjectId = state.currentProjectId as string | null;
  return {
    format: FULL_BACKUP_FORMAT,
    version: FULL_BACKUP_VERSION,
    kind: 'lab-backup',
    appVersion: typeof file.appVersion === 'string' ? file.appVersion : 'unknown',
    exportedAt: typeof file.exportedAt === 'string' ? file.exportedAt : new Date(0).toISOString(),
    state: {
      projects,
      current,
      currentProjectId,
      profile: sanitizeProfile(state.profile ?? defaultProfile),
      settings: sanitizeSettings(state.settings ?? defaultSettings),
      progress: sanitizeProgress(state.progress ?? defaultProgress),
      labProgress: 'labProgress' in state ? sanitizeLabProgressSection(state.labProgress, { current, currentProjectId }) : sanitizeLabProgress(undefined, { current, currentProjectId }),
    },
  };
}

/** A present labProgress section must be an object; its entries are then validated one by one. */
function sanitizeLabProgressSection(value: unknown, fallback: LabProgressFallback): LabProgressBackup {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Backup has invalid labProgress data.');
  return sanitizeLabProgress(value, fallback);
}

/** Replace local storage only after parseFullLabBackup has succeeded. */
export async function restoreFullLabBackupData(backup: FullLabBackup): Promise<void> {
  for (const project of await listProjects()) await removeProject(project.id);
  for (const project of backup.state.projects) await putProject(project);
  saveProfile(backup.state.profile);
  saveSettings(backup.state.settings);
  saveProgress(backup.state.progress);
  const labProgress = backup.state.labProgress ?? sanitizeLabProgress(undefined);
  saveMicroscopeStore(labProgress.microscope);
  saveScopeExerciseStore(labProgress.scopeExercises);
  saveCableTesterStore(labProgress.cableTester);
  saveDiagnosticCaseStore(labProgress.diagnosticCases);
  saveWorkspaceStore(labProgress.workspace);
  // Only a backup that carries mission progress replaces it. The previous missions go to the recovery slot first.
  if (backup.state.labProgress?.pcbMission) replacePcbMissionStore(backup.state.labProgress.pcbMission, new Date().toISOString());
  // The saved current circuit and project are those of the active workspace session.
  const active = activeSession(labProgress.workspace);
  try {
    localStorage.setItem('eml:current', JSON.stringify(active.circuit));
    localStorage.setItem('eml:current-project', JSON.stringify(active.projectId));
  } catch { /* the in-memory restore still works when storage is unavailable */ }
}

/** Validate and restore in one operation so callers cannot skip validation. */
export async function restoreFullLabBackup(text: string): Promise<FullLabBackup> {
  const backup = parseFullLabBackup(text);
  await restoreFullLabBackupData(backup);
  return backup;
}

/** Read the newest projects from both IndexedDB and its local fallback. */
export async function currentFullLabBackup(
  current: Circuit,
  currentProjectId: string | null,
  profile: UserProfile,
  settings: LabSettings,
  progress: LabProgress,
  workspace?: WorkspaceStore,
): Promise<FullLabBackup> {
  const fallback = { current, currentProjectId };
  return createFullLabBackup({ projects: await listProjects(), current, currentProjectId, profile, settings, progress, labProgress: readLabProgress(workspace, fallback) });
}

/** Newer progress as stored locally, validated on the way in. The workspace comes from the live state when given. */
export function readLabProgress(workspace?: WorkspaceStore, fallback: LabProgressFallback = { current: createDefaultCircuit(), currentProjectId: null }): LabProgressBackup {
  return {
    microscope: loadMicroscopeStore(),
    scopeExercises: loadScopeExerciseStore(),
    cableTester: loadCableTesterStore(),
    diagnosticCases: loadDiagnosticCaseStore(),
    workspace: workspace
      ? sanitizeWorkspaceStore(workspace, { circuit: fallback.current, projectId: fallback.currentProjectId }, new Date().toISOString())
      : loadWorkspaceStore(localStorage, { circuit: fallback.current, projectId: fallback.currentProjectId }),
    pcbMission: getPcbMissionStore(),
  };
}
