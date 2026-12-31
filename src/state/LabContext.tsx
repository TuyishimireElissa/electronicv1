import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { cloneCircuit, createEmptyCircuit, validateCircuit } from '../sim/circuit';
import { simulateCircuit } from '../sim/solver';
import { downloadText } from '../sim/measurements';
import type { Circuit, LabProgress, LabSettings, LessonProgress, MissionProgress, Probe, RepairMission, SimulationResult, UserProfile } from '../sim/types';
import {
  defaultProfile, defaultSettings, listProjects, loadProfile, loadProgress, loadSettings, parseProjectFile, putProject, removeProject,
  resetLocalLab, saveProfile, saveProgress, saveSettings, serializeProject, type SavedProject,
} from './persistence';
import { createDefaultCircuit } from '../data/projects';
import { APP_VERSION } from '../version';
import { currentFullLabBackup, restoreFullLabBackup } from './backup';
import { MISSION_MAP } from '../data/missions';
import { caseById } from '../game/diagnosticCases';
import { useBreadboardBoard } from '../lab/breadboardStore';
import { loadBenchSource, resolveBenchCircuit, saveBenchSource, type BenchSource } from '../lab/benchSource';
import {
  BENCH_KEY, activeSession, discardArchive, emptyWorkspaceStore, isArchiveKey, loadArchiveIntoBench, loadIntoBench, loadWorkspaceStore, openMissionSession, restartMissionSession,
  saveWorkspaceStore, setActiveMode, sortedSessions, switchTo, syncActive, WORKSPACE_STORAGE_KEY, type WorkspaceSession, type WorkspaceStore,
} from '../game/workspaceSessions';

export type Route = 'workshop' | 'lab' | 'thermal' | 'studio' | 'instruments' | 'repairs' | 'academy' | 'library' | 'progress' | 'settings';
export type MissionMode = 'career' | 'practice';
type CircuitAction =
  | { type: 'update'; updater: (circuit: Circuit) => Circuit; record: boolean }
  | { type: 'replace'; circuit: Circuit }
  | { type: 'undo' } | { type: 'redo' };

interface CircuitHistory { present: Circuit; past: Circuit[]; future: Circuit[] }
const initialHistory = (circuit: Circuit): CircuitHistory => ({ present: circuit, past: [], future: [] });
function historyReducer(state: CircuitHistory, action: CircuitAction): CircuitHistory {
  if (action.type === 'replace') return initialHistory(action.circuit);
  if (action.type === 'undo') {
    if (!state.past.length) return state;
    const previous = state.past.at(-1)!;
    return { present: previous, past: state.past.slice(0, -1), future: [state.present, ...state.future] };
  }
  if (action.type === 'redo') {
    if (!state.future.length) return state;
    const next = state.future[0];
    return { present: next, past: [...state.past, state.present], future: state.future.slice(1) };
  }
  const next = action.updater(state.present);
  if (next === state.present) return state;
  if (!action.record) return { ...state, present: next, future: [] };
  return { present: next, past: [...state.past.slice(-59), state.present], future: [] };
}

interface ToastMessage { id: number; message: string; tone: 'info' | 'success' | 'error' }
interface LabContextValue {
  route: Route;
  navigate: (route: Route) => void;
  circuit: Circuit;
  updateCircuit: (updater: (circuit: Circuit) => Circuit, record?: boolean) => void;
  replaceCircuit: (circuit: Circuit, options?: { clearProject?: boolean }) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  selectedId: string | null;
  selectedIds: string[];
  selectComponent: (id: string | null) => void;
  selectComponents: (ids: string[]) => void;
  viewMode: 'schematic' | 'breadboard';
  setViewMode: (mode: 'schematic' | 'breadboard') => void;
  simulation: SimulationResult | null;
  /** Instrument bench: the circuit that instruments measure, its DC solution, and any solver error. Editing still uses `circuit`. */
  benchSource: BenchSource;
  setBenchSource: (source: BenchSource) => void;
  benchCircuit: Circuit;
  benchSimulation: SimulationResult | null;
  benchError: string | null;
  simulationError: string | null;
  simulating: boolean;
  paused: boolean;
  runSimulation: () => void;
  pauseSimulation: () => void;
  resetSimulation: () => void;
  projects: SavedProject[];
  currentProjectId: string | null;
  refreshProjects: () => Promise<void>;
  saveCurrentProject: (name?: string) => Promise<SavedProject>;
  loadProject: (id: string) => void;
  deleteProject: (id: string) => Promise<void>;
  importProjectText: (text: string) => SavedProject;
  exportCurrentProject: () => void;
  exportFullBackup: () => Promise<void>;
  restoreBackup: (text: string) => Promise<void>;
  profile: UserProfile;
  updateProfile: (patch: Partial<UserProfile>) => void;
  addXp: (amount: number, achievement?: string) => void;
  awardCareerRepair: (missionId: string, credits: number) => void;
  settings: LabSettings;
  updateSettings: (patch: Partial<LabSettings>) => void;
  progress: LabProgress;
  updateLessonProgress: (id: string, patch: Partial<LessonProgress>) => void;
  completeMission: (id: string, patch?: Partial<MissionProgress>) => void;
  recordAssessment: (id: string, score: number) => void;
  resetLab: () => Promise<void>;
  missionId: string | null;
  activeMission: RepairMission | null;
  missionMode: MissionMode;
  setMissionMode: (mode: MissionMode) => void;
  startMission: (mission: RepairMission, options?: { mode?: MissionMode }) => void;
  exitMission: () => void;
  probeA: Probe | null;
  probeB: Probe | null;
  setProbeA: (probe: Probe | null) => void;
  setProbeB: (probe: Probe | null) => void;
  probeTarget: 'A' | 'B' | null;
  setProbeTarget: (target: 'A' | 'B' | null) => void;
  instrumentTab: string;
  setInstrumentTab: (tab: string) => void;
  toast: ToastMessage | null;
  notify: (message: string, tone?: ToastMessage['tone']) => void;
  /** Every resumable workspace: the bench, repair and case sessions, and recovered archives. */
  workspace: { active: string; sessions: WorkspaceSession[] };
  openWorkspace: (key: string) => void;
  discardWorkspace: (key: string) => void;
  returnToBench: () => void;
  restartMission: (mission: RepairMission, options?: { mode?: MissionMode }) => { archivedKey: string | null };
}

const LabContext = createContext<LabContextValue | null>(null);

/** The mission that the previous (pre-workspace) version kept in this tab, if it is still valid. */
function legacyActiveMission(): RepairMission | null {
  try {
    const saved = sessionStorage.getItem('eml:activeMission');
    if (!saved) return null;
    const parsed = JSON.parse(saved) as RepairMission;
    const base = parsed?.id ? MISSION_MAP[parsed.id] : undefined;
    if (!base || !parsed.circuit?.components) return null;
    const variants = [base.fault, ...(base.faultVariants ?? [])];
    const fault = variants.find((candidate) => JSON.stringify(candidate) === JSON.stringify(parsed.fault)) ?? base.fault;
    return { ...base, fault, circuit: parsed.circuit };
  } catch { return null; }
}

function restoreCurrentProjectId(): string | null {
  try {
    const saved = localStorage.getItem('eml:current-project');
    if (!saved) return null;
    const parsed: unknown = JSON.parse(saved);
    return typeof parsed === 'string' ? parsed : null;
  } catch { return null; }
}

interface BootState { store: WorkspaceStore; circuit: Circuit }

/** Load the resumable workspaces. Before workspaces existed, the single saved circuit becomes the bench. */
function bootWorkspace(): BootState {
  const legacy = initialCircuit();
  const legacyProject = restoreCurrentProjectId();
  const now = new Date().toISOString();
  let stored: string | null = null;
  try { stored = localStorage.getItem(WORKSPACE_STORAGE_KEY); } catch { /* storage unavailable */ }
  let store: WorkspaceStore;
  if (stored === null) {
    const legacyMission = legacyActiveMission();
    if (legacyMission) {
      const opened = openMissionSession(emptyWorkspaceStore(createDefaultCircuit(), null, now), legacyMission, sessionStorage.getItem('eml:missionMode') === 'career' ? 'career' : 'practice', now);
      const session = { ...opened.session, circuit: cloneCircuit(legacy) };
      store = { ...opened.store, sessions: { ...opened.store.sessions, [session.key]: session } };
    } else {
      store = emptyWorkspaceStore(legacy, legacyProject, now);
    }
  } else {
    store = loadWorkspaceStore(localStorage, { circuit: legacy, projectId: legacyProject }, now);
  }
  return { store, circuit: activeSession(store).circuit };
}

function initialCircuit(): Circuit {
  try {
    const saved = localStorage.getItem('eml:current');
    if (saved) {
      const parsed = JSON.parse(saved) as Circuit;
      if (parsed.components && parsed.wires && !validateCircuit(parsed).some((diagnostic) => diagnostic.severity === 'error')) return parsed;
    }
  } catch { /* use the sample bench */ }
  return createDefaultCircuit();
}

export function LabProvider({ children }: { children: ReactNode }) {
  const [boot] = useState(bootWorkspace);
  const [history, dispatch] = useReducer(historyReducer, boot.circuit, initialHistory);
  const circuit = history.present;
  const [workspace, setWorkspaceState] = useState<WorkspaceStore>(boot.store);
  const workspaceRef = useRef(boot.store);
  const commitWorkspace = useCallback((next: WorkspaceStore) => {
    workspaceRef.current = next;
    setWorkspaceState(next);
  }, []);
  const activeWorkspace = activeSession(workspace);
  const [route, setRoute] = useState<Route>('workshop');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<'schematic' | 'breadboard'>('schematic');
  const [simulation, setSimulation] = useState<SimulationResult | null>(null);
  const [simulationError, setSimulationError] = useState<string | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [paused, setPaused] = useState(false);
  const [projects, setProjects] = useState<SavedProject[]>([]);
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(() => activeSession(boot.store).projectId);
  const [profile, setProfile] = useState<UserProfile>(() => loadProfile());
  const [settings, setSettings] = useState<LabSettings>(() => loadSettings());
  const [progress, setProgress] = useState<LabProgress>(() => loadProgress());
  // Mission state is derived from the active workspace session, so it cannot drift from the saved board.
  const missionId = activeWorkspace.kind === 'repair' || activeWorkspace.kind === 'case' ? activeWorkspace.missionId : null;
  const activeMission = useMemo<RepairMission | null>(() => {
    if (!missionId) return null;
    return activeWorkspace.mission ?? caseById(missionId)?.mission ?? null;
  }, [missionId, activeWorkspace.mission]);
  const missionMode: MissionMode = activeWorkspace.mode;
  const [probeA, setProbeA] = useState<Probe | null>(() => activeSession(boot.store).probeA);
  const [probeB, setProbeB] = useState<Probe | null>(() => activeSession(boot.store).probeB);
  const [probeTarget, setProbeTarget] = useState<'A' | 'B' | null>(null);
  const [instrumentTab, setInstrumentTab] = useState('multimeter');
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastCounter = useRef(0);
  const [benchSource, setBenchSourceState] = useState<BenchSource>(() => loadBenchSource());
  const breadboardBoard = useBreadboardBoard();
  const benchCircuit = useMemo(() => resolveBenchCircuit(benchSource, circuit, breadboardBoard), [benchSource, circuit, breadboardBoard]);
  const benchSolved = useMemo<{ result: SimulationResult | null; error: string | null }>(() => {
    if (benchSource === 'studio') return { result: simulation, error: simulationError };
    try { return { result: simulateCircuit(benchCircuit, { analysis: 'dc' }), error: null }; }
    catch (error) { return { result: null, error: error instanceof Error ? error.message : 'The breadboard solver could not solve this circuit.' }; }
  }, [benchSource, benchCircuit, simulation, simulationError]);
  /** Probes name components of one circuit, so they are cleared when the bench changes to another. */
  const setBenchSource = useCallback((source: BenchSource) => {
    setBenchSourceState(source);
    saveBenchSource(source);
    setProbeA(null);
    setProbeB(null);
  }, []);
  const simulationSequence = useRef(0);
  const pausedRef = useRef(false);

  const selectComponent = useCallback((id: string | null) => {
    setSelectedId(id);
    setSelectedIds(id ? [id] : []);
  }, []);
  const selectComponents = useCallback((ids: string[]) => {
    const unique = [...new Set(ids)];
    setSelectedIds(unique);
    setSelectedId(unique.at(-1) ?? null);
  }, []);

  const notify = useCallback((message: string, tone: ToastMessage['tone'] = 'info') => {
    toastCounter.current += 1;
    setToast({ id: toastCounter.current, message, tone });
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const updateCircuit = useCallback((updater: (circuit: Circuit) => Circuit, record = true) => {
    dispatch({ type: 'update', updater, record });
  }, []);
  // Live values are copied into the active session before any session switch, so nothing is lost mid-edit.
  const liveRef = useRef({ circuit, probeA, probeB, projectId: currentProjectId });
  liveRef.current = { circuit, probeA, probeB, projectId: currentProjectId };
  const withLive = useCallback((store: WorkspaceStore) => syncActive(store, liveRef.current, new Date().toISOString()), []);
  const applyActive = useCallback((next: WorkspaceStore) => {
    const session = activeSession(next);
    dispatch({ type: 'replace', circuit: session.circuit });
    setProbeA(session.probeA);
    setProbeB(session.probeB);
    setCurrentProjectId(session.projectId);
    setSelectedId(null);
    setSelectedIds([]);
  }, []);

  /** Bench action: the circuit replaces the bench. Repair and case sessions stay saved. */
  const replaceCircuit = useCallback((next: Circuit, options?: { clearProject?: boolean; projectId?: string | null }) => {
    const base = withLive(workspaceRef.current);
    const benchProject = base.sessions[BENCH_KEY]?.projectId ?? null;
    const projectId = options?.projectId !== undefined ? options.projectId : options?.clearProject ? null : benchProject;
    const nextStore = loadIntoBench(base, next, { projectId, now: new Date().toISOString() });
    commitWorkspace(nextStore);
    applyActive(nextStore);
  }, [applyActive, commitWorkspace, withLive]);
  const undo = useCallback(() => dispatch({ type: 'undo' }), []);
  const redo = useCallback(() => dispatch({ type: 'redo' }), []);

  const runSimulation = useCallback(() => {
    const sequence = ++simulationSequence.current;
    pausedRef.current = false;
    setPaused(false);
    setSimulating(true);
    setSimulationError(null);
    window.setTimeout(() => {
      if (sequence !== simulationSequence.current) return;
      try {
        const result = simulateCircuit(circuit, { analysis: 'tran', duration: 0.005, step: settings.simulationStep || 0.000005, maxPoints: 700 });
        setSimulation(result);
        const errors = result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
        setSimulationError(errors.length ? errors.map((diagnostic) => diagnostic.message).join(' ') : null);
      } catch (error) {
        setSimulation(null);
        setSimulationError(error instanceof Error ? error.message : 'Simulation failed.');
      } finally {
        if (sequence === simulationSequence.current) setSimulating(false);
      }
    }, 80);
  }, [circuit, settings.simulationStep]);

  const pauseSimulation = useCallback(() => {
    simulationSequence.current += 1;
    pausedRef.current = true;
    setPaused(true);
    setSimulating(false);
  }, []);

  useEffect(() => {
    // A circuit edit invalidates old readings immediately, including while paused.
    setSimulation(null);
    setSimulationError(null);
  }, [circuit]);

  useEffect(() => {
    if (pausedRef.current) return;
    const timeout = window.setTimeout(runSimulation, 180);
    return () => window.clearTimeout(timeout);
  }, [runSimulation]);

  useEffect(() => {
    // Persist every committed circuit immediately; a reload must not restore an
    // older board when the user changes projects and reloads quickly.
    try { localStorage.setItem('eml:current', JSON.stringify(circuit)); } catch { /* ignore */ }
    const next = syncActive(workspaceRef.current, liveRef.current, new Date().toISOString());
    if (next !== workspaceRef.current) commitWorkspace(next);
  }, [circuit, probeA, probeB, currentProjectId, commitWorkspace]);
  useEffect(() => { saveWorkspaceStore(workspace); }, [workspace]);
  useEffect(() => { saveProfile(profile); }, [profile]);
  useEffect(() => { saveSettings(settings); }, [settings]);
  useEffect(() => { saveProgress(progress); }, [progress]);
  useEffect(() => {
    try { localStorage.setItem('eml:current-project', JSON.stringify(currentProjectId)); } catch { /* storage can be unavailable */ }
  }, [currentProjectId]);

  const refreshProjects = useCallback(async () => { setProjects(await listProjects()); }, []);
  useEffect(() => { void refreshProjects(); }, [refreshProjects]);

  const saveCurrentProject = useCallback(async (name?: string) => {
    const nextName = name?.trim() || circuit.name || 'Untitled circuit';
    const saved: SavedProject = { id: currentProjectId ?? circuit.id, name: nextName, circuit: { ...cloneCircuit(circuit), name: nextName }, updatedAt: new Date().toISOString() };
    await putProject(saved);
    setCurrentProjectId(saved.id);
    updateCircuit((current) => ({ ...current, name: nextName }), false);
    setProjects(await listProjects());
    notify(`Saved “${nextName}” locally.`, 'success');
    return saved;
  }, [circuit, currentProjectId, notify, updateCircuit]);

  const loadProject = useCallback((id: string) => {
    const project = projects.find((candidate) => candidate.id === id);
    if (!project) { notify('Project not found.', 'error'); return; }
    replaceCircuit(project.circuit, { projectId: project.id });
    setRoute('studio');
    notify(`Loaded “${project.name}”.`, 'success');
  }, [notify, projects, replaceCircuit]);

  const deleteProject = useCallback(async (id: string) => {
    await removeProject(id);
    setProjects(await listProjects());
    if (currentProjectId === id) setCurrentProjectId(null);
    notify('Project deleted.', 'info');
  }, [currentProjectId, notify]);

  const importProjectText = useCallback((text: string): SavedProject => {
    const project = parseProjectFile(text);
    replaceCircuit(project.circuit, { projectId: project.id });
    void putProject(project).then(() => listProjects()).then(setProjects);
    setRoute('studio');
    notify(`Imported “${project.name}”.`, 'success');
    return project;
  }, [notify, replaceCircuit]);

  const exportCurrentProject = useCallback(() => {
    const saved: SavedProject = { id: currentProjectId ?? circuit.id, name: circuit.name, circuit, updatedAt: new Date().toISOString() };
    downloadText(`${circuit.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'circuit'}.eml.json`, JSON.stringify(serializeProject(saved), null, 2), 'application/json');
    notify('Versioned project file exported.', 'success');
  }, [circuit, currentProjectId, notify]);

  const exportFullBackup = useCallback(async () => {
    try {
      const store = withLive(workspaceRef.current);
      const backup = await currentFullLabBackup(activeSession(store).circuit, activeSession(store).projectId, profile, settings, progress, store);
      downloadText(`electronics-master-lab-backup-${APP_VERSION}.json`, JSON.stringify(backup, null, 2), 'application/json');
      notify(`Full-lab backup exported (${backup.state.projects.length} saved projects).`, 'success');
    } catch (error) {
      notify(`Backup could not be exported: ${error instanceof Error ? error.message : 'unknown error'}`, 'error');
    }
  }, [profile, settings, progress, notify, withLive]);

  const restoreBackup = useCallback(async (text: string) => {
    // The backup operation validates everything before it can remove or
    // overwrite any existing local project.
    const backup = await restoreFullLabBackup(text);
    setProjects(await listProjects());
    setProfile(backup.state.profile);
    setSettings(backup.state.settings);
    setProgress(backup.state.progress);
    // Older backups have no workspace section; their saved circuit becomes the bench.
    const restored = backup.state.labProgress?.workspace ?? emptyWorkspaceStore(backup.state.current, backup.state.currentProjectId);
    commitWorkspace(restored);
    applyActive(restored);
    setRoute('studio');
    notify(`Restored ${backup.state.projects.length} saved projects and the current lab.`, 'success');
  }, [applyActive, commitWorkspace, notify]);

  const updateProfile = useCallback((patch: Partial<UserProfile>) => setProfile((current) => ({ ...current, ...patch })), []);
  const addXp = useCallback((amount: number, achievement?: string) => {
    setProfile((current) => {
      const xp = Math.max(0, current.xp + amount);
      const unlocked = new Set(current.achievements);
      if (achievement) unlocked.add(achievement);
      if (xp >= 500) unlocked.add('circuit-builder');
      return { ...current, xp, achievements: [...unlocked] };
    });
  }, []);
  const awardCareerRepair = useCallback((missionId: string, credits: number) => {
    setProfile((current) => {
      const completedOrders = current.completedOrders ?? [];
      if (completedOrders.includes(missionId)) return current;
      return {
        ...current,
        credits: Math.max(0, (current.credits ?? 0) + Math.max(0, Math.floor(credits))),
        completedOrders: [...completedOrders, missionId],
      };
    });
  }, []);
  const updateSettings = useCallback((patch: Partial<LabSettings>) => setSettings((current) => ({ ...current, ...patch })), []);
  const updateLessonProgress = useCallback((id: string, patch: Partial<LessonProgress>) => {
    setProgress((current) => {
      const existing = current.lessons[id];
      return { ...current, lessons: { ...current.lessons, [id]: {
        ...existing, ...patch,
        completed: patch.completed ?? existing?.completed ?? false,
        quizCorrect: patch.quizCorrect ?? existing?.quizCorrect ?? false,
        experimentDone: patch.experimentDone ?? existing?.experimentDone ?? false,
        demoRan: patch.demoRan ?? existing?.demoRan ?? false,
      } } };
    });
  }, []);
  const completeMission = useCallback((id: string, patch: Partial<MissionProgress> = {}) => {
    setProgress((current) => {
      const existing = current.missions[id];
      return { ...current, missions: { ...current.missions, [id]: {
        ...existing, ...patch,
        solved: patch.solved ?? existing?.solved ?? false,
        attempts: patch.attempts ?? existing?.attempts ?? 0,
      } } };
    });
  }, []);
  const recordAssessment = useCallback((id: string, score: number) => setProgress((current) => ({ ...current, assessments: { ...current.assessments, [id]: Math.max(current.assessments[id] ?? 0, score) } })), []);
  const resetLab = useCallback(async () => {
    await resetLocalLab();
    setProjects([]);
    setProfile({ ...defaultProfile, name: 'Lab learner', achievements: [], createdAt: new Date().toISOString() });
    setSettings({ ...defaultSettings });
    setProgress({ lessons: {}, missions: {}, assessments: {} });
    setProbeTarget(null);
    const fresh = emptyWorkspaceStore(createDefaultCircuit(), null);
    commitWorkspace(fresh);
    applyActive(fresh);
    setRoute('workshop');
    notify('Local projects, profile, settings, progress, and workspaces were reset.', 'success');
  }, [applyActive, commitWorkspace, notify]);

  /** Open a repair or case board. An existing session resumes with its edits; nothing is reloaded from the faulty board. */
  const startMission = useCallback((mission: RepairMission, options?: { mode?: MissionMode }) => {
    const mode = options?.mode ?? 'practice';
    const base = withLive(workspaceRef.current);
    const opened = openMissionSession(base, mission, mode, new Date().toISOString());
    commitWorkspace(opened.store);
    if (opened.store.active !== base.active) applyActive(opened.store);
    setRoute('repairs');
    if (opened.created) notify(`Opened ${mission.device}: ${mission.title}.`, 'info');
    else if (opened.store.active !== base.active) notify(`Resumed ${mission.device}: ${mission.title}. Your saved edits are back on the board.`, 'info');
  }, [applyActive, commitWorkspace, notify, withLive]);

  /** Start the board over. Edited boards are archived in Workspaces first. The caller decides the message. */
  const restartMission = useCallback((mission: RepairMission, options?: { mode?: MissionMode }) => {
    const mode = options?.mode ?? 'practice';
    const base = withLive(workspaceRef.current);
    const restarted = restartMissionSession(base, mission, mode, new Date().toISOString());
    commitWorkspace(restarted.store);
    applyActive(restarted.store);
    setRoute('repairs');
    return { archivedKey: restarted.archivedKey };
  }, [applyActive, commitWorkspace, withLive]);

  const changeMissionMode = useCallback((mode: MissionMode) => {
    commitWorkspace(setActiveMode(withLive(workspaceRef.current), mode));
  }, [commitWorkspace, withLive]);

  /** Return to the bench. The repair stays saved and can be resumed from Workspaces. */
  const returnToBench = useCallback(() => {
    const base = withLive(workspaceRef.current);
    const next = switchTo(base, BENCH_KEY);
    if (next === base) return;
    commitWorkspace(next);
    applyActive(next);
    notify('Back on the workbench. Your repair is saved in Workspaces.', 'info');
  }, [applyActive, commitWorkspace, notify, withLive]);

  const exitMission = returnToBench;

  /** Open any saved workspace. Recovered boards load onto the bench and the previous bench is archived. */
  const openWorkspace = useCallback((key: string) => {
    const base = withLive(workspaceRef.current);
    if (base.active === key) return;
    const now = new Date().toISOString();
    if (isArchiveKey(key)) {
      const next = loadArchiveIntoBench(base, key, now);
      if (!next) return;
      commitWorkspace(next);
      applyActive(next);
      notify('Recovered board loaded to the bench. The previous bench was kept in Workspaces.', 'success');
      return;
    }
    const next = switchTo(base, key);
    if (next === base) return;
    commitWorkspace(next);
    applyActive(next);
    notify(`Switched to ${activeSession(next).title}.`, 'info');
  }, [applyActive, commitWorkspace, notify, withLive]);

  /** Remove one recovered copy. Only archives can be discarded; the active board and saved repairs are never removed here. */
  const discardWorkspace = useCallback((key: string) => {
    const base = withLive(workspaceRef.current);
    const next = discardArchive(base, key);
    if (next === base) return;
    commitWorkspace(next);
    notify('Recovered copy discarded.', 'info');
  }, [commitWorkspace, notify, withLive]);

  const workspaceView = useMemo(() => ({ active: workspace.active, sessions: sortedSessions(workspace) }), [workspace]);

  const value = useMemo<LabContextValue>(() => ({
    route, navigate: setRoute, circuit, updateCircuit, replaceCircuit, undo, redo,
    canUndo: history.past.length > 0, canRedo: history.future.length > 0,
    selectedId, selectedIds, selectComponent, selectComponents, viewMode, setViewMode,
    simulation, simulationError, simulating, paused, benchSource, setBenchSource, benchCircuit, benchSimulation: benchSolved.result, benchError: benchSolved.error,
    runSimulation, pauseSimulation, resetSimulation: runSimulation,
    projects, currentProjectId, refreshProjects, saveCurrentProject, loadProject, deleteProject, importProjectText, exportCurrentProject, exportFullBackup, restoreBackup,
    profile, updateProfile, addXp, awardCareerRepair, settings, updateSettings, progress, updateLessonProgress, completeMission, recordAssessment, resetLab,
    missionId, activeMission, missionMode, setMissionMode: changeMissionMode, startMission, exitMission, probeA, probeB, setProbeA, setProbeB, probeTarget, setProbeTarget,
    instrumentTab, setInstrumentTab, toast, notify,
    workspace: workspaceView, openWorkspace, discardWorkspace, returnToBench, restartMission,
  }), [benchSource, setBenchSource, benchCircuit, benchSolved, route, circuit, history.past.length, history.future.length, selectedId, selectedIds, selectComponent, selectComponents, viewMode, simulation, simulationError, simulating, paused, runSimulation, pauseSimulation, projects, currentProjectId, refreshProjects, saveCurrentProject, loadProject, deleteProject, importProjectText, exportCurrentProject, exportFullBackup, restoreBackup, profile, updateProfile, addXp, awardCareerRepair, settings, updateSettings, progress, updateLessonProgress, completeMission, recordAssessment, resetLab, missionId, activeMission, missionMode, changeMissionMode, startMission, exitMission, probeA, probeB, probeTarget, instrumentTab, toast, notify, updateCircuit, replaceCircuit, undo, redo, workspaceView, openWorkspace, discardWorkspace, returnToBench, restartMission]);

  return <LabContext.Provider value={value}>{children}</LabContext.Provider>;
}

export function useLab(): LabContextValue {
  const context = useContext(LabContext);
  if (!context) throw new Error('useLab must be used inside LabProvider');
  return context;
}

export function emptyCircuit(): Circuit { return createEmptyCircuit(); }
