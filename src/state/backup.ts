import { APP_VERSION } from '../version';
import { cloneCircuit, validateCircuit } from '../sim/circuit';
import type { Circuit, LabProgress, LabSettings, UserProfile } from '../sim/types';
import {
  defaultProfile, defaultProgress, defaultSettings, listProjects, parseProjectFile, putProject, removeProject, saveProfile, saveProgress, saveSettings, sanitizeProfile,
  sanitizeProgress, sanitizeSettings, serializeProject, type SavedProject,
} from './persistence';

export const FULL_BACKUP_FORMAT = 'electronics-master-lab-full-backup';
export const FULL_BACKUP_VERSION = 1;

export interface FullLabBackupState {
  projects: SavedProject[];
  current: Circuit;
  currentProjectId: string | null;
  profile: UserProfile;
  settings: LabSettings;
  progress: LabProgress;
}

export interface FullLabBackup {
  format: typeof FULL_BACKUP_FORMAT;
  version: typeof FULL_BACKUP_VERSION;
  kind: 'lab-backup';
  appVersion: string;
  exportedAt: string;
  state: FullLabBackupState;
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
    },
  };
}

/** Replace local storage only after parseFullLabBackup has succeeded. */
export async function restoreFullLabBackupData(backup: FullLabBackup): Promise<void> {
  for (const project of await listProjects()) await removeProject(project.id);
  for (const project of backup.state.projects) await putProject(project);
  saveProfile(backup.state.profile);
  saveSettings(backup.state.settings);
  saveProgress(backup.state.progress);
  try {
    localStorage.setItem('eml:current', JSON.stringify(backup.state.current));
    localStorage.setItem('eml:current-project', JSON.stringify(backup.state.currentProjectId));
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
): Promise<FullLabBackup> {
  return createFullLabBackup({ projects: await listProjects(), current, currentProjectId, profile, settings, progress });
}
