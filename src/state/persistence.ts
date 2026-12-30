import { validateCircuit } from '../sim/circuit';
import type { Circuit, LabProgress, LabSettings, UserProfile } from '../sim/types';

export const PROJECT_FORMAT = 'electronics-master-lab';
export const PROJECT_VERSION = 1;
const DB_NAME = 'electronics-master-lab';
const STORE_NAME = 'projects';
const LOCAL_PROJECTS = 'eml:projects';

export interface SavedProject {
  id: string;
  name: string;
  circuit: Circuit;
  updatedAt: string;
}

export interface ProjectFile {
  format: typeof PROJECT_FORMAT;
  version: typeof PROJECT_VERSION;
  kind: 'project';
  exportedAt: string;
  project: SavedProject;
}

export const defaultProfile: UserProfile = { name: 'Lab learner', xp: 0, achievements: [], createdAt: new Date().toISOString() };
export const defaultSettings: LabSettings = { sound: false, grid: true, snap: true, simulationStep: 0.000005, theme: 'graphite', reducedMotion: false };
export const defaultProgress: LabProgress = { lessons: {}, missions: {}, assessments: {} };

export function readLocal<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) as T : fallback;
  } catch { return fallback; }
}

export function writeLocal<T>(key: string, value: T): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage can be unavailable in private mode */ }
}

const objectValue = <T,>(value: unknown): Partial<T> => value && typeof value === 'object' && !Array.isArray(value) ? value as Partial<T> : {};

export function sanitizeProfile(value: unknown): UserProfile {
  const saved = objectValue<UserProfile>(value);
  const createdAt = typeof saved.createdAt === 'string' && Number.isFinite(Date.parse(saved.createdAt)) ? saved.createdAt : new Date().toISOString();
  const stringList = (value: unknown): string[] | undefined => Array.isArray(value)
    ? [...new Set(value.filter((item): item is string => typeof item === 'string' && Boolean(item)))]
    : undefined;
  return {
    name: typeof saved.name === 'string' && saved.name.trim() ? saved.name : defaultProfile.name,
    xp: typeof saved.xp === 'number' && Number.isFinite(saved.xp) ? Math.max(0, saved.xp) : 0,
    achievements: Array.isArray(saved.achievements) ? saved.achievements.filter((item): item is string => typeof item === 'string') : [],
    createdAt,
    ...(typeof saved.credits === 'number' && Number.isFinite(saved.credits) ? { credits: Math.max(0, Math.floor(saved.credits)) } : {}),
    ...(stringList(saved.completedOrders) ? { completedOrders: stringList(saved.completedOrders)! } : {}),
    ...(stringList(saved.upgrades) ? { upgrades: stringList(saved.upgrades)! } : {}),
  };
}
export function loadProfile(): UserProfile { return sanitizeProfile(readLocal<unknown>('eml:profile', {})); }
export function saveProfile(profile: UserProfile): void { writeLocal('eml:profile', profile); }

export function sanitizeSettings(value: unknown): LabSettings {
  const saved = objectValue<LabSettings>(value);
  return {
    sound: typeof saved.sound === 'boolean' ? saved.sound : defaultSettings.sound,
    grid: typeof saved.grid === 'boolean' ? saved.grid : defaultSettings.grid,
    snap: typeof saved.snap === 'boolean' ? saved.snap : defaultSettings.snap,
    simulationStep: typeof saved.simulationStep === 'number' && Number.isFinite(saved.simulationStep) && saved.simulationStep > 0 ? saved.simulationStep : defaultSettings.simulationStep,
    theme: saved.theme === 'contrast' ? 'contrast' : 'graphite',
    reducedMotion: typeof saved.reducedMotion === 'boolean' ? saved.reducedMotion : defaultSettings.reducedMotion,
  };
}
export function loadSettings(): LabSettings { return sanitizeSettings(readLocal<unknown>('eml:settings', {})); }
export function saveSettings(settings: LabSettings): void { writeLocal('eml:settings', settings); }

export function sanitizeProgress(value: unknown): LabProgress {
  const saved = objectValue<LabProgress>(value);
  const lessons: LabProgress['lessons'] = {};
  const missionProgress: LabProgress['missions'] = {};
  const assessments: LabProgress['assessments'] = {};
  if (saved.lessons && typeof saved.lessons === 'object' && !Array.isArray(saved.lessons)) {
    for (const [id, value] of Object.entries(saved.lessons)) {
      const item = objectValue<LabProgress['lessons'][string]>(value);
      lessons[id] = {
        completed: item.completed === true,
        quizCorrect: item.quizCorrect === true,
        experimentDone: item.experimentDone === true,
        demoRan: item.demoRan === true,
        measurementCorrect: item.measurementCorrect === true,
        ...(typeof item.measurementValue === 'number' && Number.isFinite(item.measurementValue) ? { measurementValue: item.measurementValue } : {}),
      };
    }
  }
  if (saved.missions && typeof saved.missions === 'object' && !Array.isArray(saved.missions)) {
    for (const [id, value] of Object.entries(saved.missions)) {
      const item = objectValue<LabProgress['missions'][string]>(value);
      missionProgress[id] = {
        solved: item.solved === true,
        attempts: typeof item.attempts === 'number' && Number.isFinite(item.attempts) ? Math.max(0, Math.floor(item.attempts)) : 0,
        ...(typeof item.lastAttempt === 'string' ? { lastAttempt: item.lastAttempt } : {}),
        ...(typeof item.diagnosisScore === 'number' && Number.isFinite(item.diagnosisScore) ? { diagnosisScore: Math.max(0, Math.min(100, item.diagnosisScore)) } : {}),
        ...(typeof item.diagnosisPassed === 'boolean' ? { diagnosisPassed: item.diagnosisPassed } : {}),
        ...(typeof item.verificationPassed === 'boolean' ? { verificationPassed: item.verificationPassed } : {}),
      };
    }
  }
  if (saved.assessments && typeof saved.assessments === 'object' && !Array.isArray(saved.assessments)) {
    for (const [id, score] of Object.entries(saved.assessments)) {
      if (typeof score === 'number' && Number.isFinite(score)) assessments[id] = Math.max(0, score);
    }
  }
  return { lessons, missions: missionProgress, assessments };
}
export function loadProgress(): LabProgress { return sanitizeProgress(readLocal<unknown>('eml:progress', {})); }
export function saveProgress(progress: LabProgress): void { writeLocal('eml:progress', progress); }

function isSavedProject(value: unknown): value is SavedProject {
  if (!value || typeof value !== 'object') return false;
  const project = value as Partial<SavedProject>;
  const circuit = project.circuit;
  return typeof project.id === 'string' && Boolean(project.id) && typeof project.name === 'string' && Boolean(project.name)
    && circuit !== undefined && Array.isArray(circuit.components) && Array.isArray(circuit.wires)
    && typeof project.updatedAt === 'string';
}
function fallbackProjects(): SavedProject[] {
  const saved = readLocal<unknown>(LOCAL_PROJECTS, []);
  return Array.isArray(saved) ? saved.filter(isSavedProject) : [];
}
function saveFallbackProjects(projects: SavedProject[]): void { writeLocal(LOCAL_PROJECTS, projects); }
const byNewest = (a: SavedProject, b: SavedProject) => b.updatedAt.localeCompare(a.updatedAt);

let databasePromise: Promise<IDBDatabase> | undefined;
function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise;
  databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { databasePromise = undefined; reject(new Error('IndexedDB is unavailable')); return; }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) database.createObjectStore(STORE_NAME, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { databasePromise = undefined; reject(request.error ?? new Error('Could not open project database')); };
  });
  return databasePromise;
}

async function withStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode);
    const request = action(transaction.objectStore(STORE_NAME));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Project storage request failed'));
  });
}

export async function listProjects(): Promise<SavedProject[]> {
  const fallback = fallbackProjects();
  try {
    const stored = (await withStore<SavedProject[]>('readonly', (store) => store.getAll() as IDBRequest<SavedProject[]>)).filter(isSavedProject);
    const merged = new Map<string, SavedProject>();
    for (const project of [...fallback, ...stored]) merged.set(project.id, project);
    return [...merged.values()].sort(byNewest);
  } catch { return [...fallback].sort(byNewest); }
}

export async function putProject(project: SavedProject): Promise<void> {
  const fallback = fallbackProjects().filter((candidate) => candidate.id !== project.id);
  fallback.push(project);
  saveFallbackProjects(fallback);
  try { await withStore('readwrite', (store) => store.put(project) as IDBRequest<IDBValidKey>); } catch { /* localStorage is the fallback */ }
}

export async function removeProject(id: string): Promise<void> {
  saveFallbackProjects(fallbackProjects().filter((candidate) => candidate.id !== id));
  try { await withStore('readwrite', (store) => store.delete(id) as IDBRequest<undefined>); } catch { /* localStorage is the fallback */ }
}

export function serializeProject(project: SavedProject): ProjectFile {
  return { format: PROJECT_FORMAT, version: PROJECT_VERSION, kind: 'project', exportedAt: new Date().toISOString(), project };
}

export function parseProjectFile(text: string): SavedProject {
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw new Error('This file is not valid JSON.'); }
  const file = objectValue<ProjectFile>(parsed);
  if (file.format !== PROJECT_FORMAT || file.version !== PROJECT_VERSION || file.kind !== 'project' || !file.project) {
    throw new Error(`Unsupported project file. Expected ${PROJECT_FORMAT} version ${PROJECT_VERSION}.`);
  }
  const project = file.project;
  if (!isSavedProject(project)) throw new Error('The project file is missing its circuit definition or metadata.');
  const circuit = project.circuit;
  if (!circuit) throw new Error('The project file is missing its circuit definition.');
  const errors = validateCircuit(circuit).filter((diagnostic) => diagnostic.severity === 'error');
  if (errors.length) throw new Error(errors.map((diagnostic) => diagnostic.message).join(' '));
  return { ...project, circuit: { ...circuit, id: circuit.id || project.id, name: circuit.name || project.name } };
}

async function deleteProjectDatabase(): Promise<void> {
  if (databasePromise) {
    try { (await databasePromise).close(); } catch { /* the connection was already unavailable */ }
    databasePromise = undefined;
  }
  if (typeof indexedDB === 'undefined') return;
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

/** Every local key the lab writes. Progress stores are cleared with the profile so a reset cannot leave a case marked paid. */
const LAB_STORAGE_KEYS = [
  'eml:profile', 'eml:settings', 'eml:progress', 'eml:current', 'eml:current-project', 'eml:onboarded', LOCAL_PROJECTS,
  'eml:diagnostic-cases-v1', 'eml:workspace-sessions-v1', 'eml:microscope-v1', 'eml:scope-exercises-v1', 'eml:cable-tester-v1',
];

export async function resetLocalLab(): Promise<void> {
  for (const key of LAB_STORAGE_KEYS) {
    try { localStorage.removeItem(key); } catch { /* ignore */ }
  }
  await deleteProjectDatabase();
}
