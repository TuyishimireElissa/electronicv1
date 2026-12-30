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
}

const LabContext = createContext<LabContextValue | null>(null);

function restoreActiveMission(): RepairMission | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const saved = sessionStorage.getItem('eml:activeMission');
    if (!saved) return null;
    const parsed = JSON.parse(saved) as RepairMission;
    if (!parsed?.id || !parsed.fault || !parsed.circuit?.components || !parsed.healthyCircuit?.components) return null;
    const currentSaved = typeof localStorage === 'undefined' ? null : localStorage.getItem('eml:current');
    if (currentSaved) {
      const current = JSON.parse(currentSaved) as Circuit;
      if (current.id !== parsed.circuit.id || current.name !== parsed.circuit.name) return null;
    }
    return parsed;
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
  const [history, dispatch] = useReducer(historyReducer, undefined, () => initialHistory(initialCircuit()));
  const circuit = history.present;
  const [route, setRoute] = useState<Route>('workshop');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<'schematic' | 'breadboard'>('schematic');
  const [simulation, setSimulation] = useState<SimulationResult | null>(null);
  const [simulationError, setSimulationError] = useState<string | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [paused, setPaused] = useState(false);
  const [projects, setProjects] = useState<SavedProject[]>([]);
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(restoreCurrentProjectId);
  const [profile, setProfile] = useState<UserProfile>(() => loadProfile());
  const [settings, setSettings] = useState<LabSettings>(() => loadSettings());
  const [progress, setProgress] = useState<LabProgress>(() => loadProgress());
  const [activeMission, setActiveMission] = useState<RepairMission | null>(restoreActiveMission);
  const [missionId, setMissionId] = useState<string | null>(() => activeMission?.id ?? null);
  const [missionMode, setMissionMode] = useState<MissionMode>(() => {
    try { return sessionStorage.getItem('eml:missionMode') === 'career' ? 'career' : 'practice'; }
    catch { return 'practice'; }
  });
  const [probeA, setProbeA] = useState<Probe | null>(null);
  const [probeB, setProbeB] = useState<Probe | null>(null);
  const [probeTarget, setProbeTarget] = useState<'A' | 'B' | null>(null);
  const [instrumentTab, setInstrumentTab] = useState('multimeter');
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastCounter = useRef(0);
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
  const replaceCircuit = useCallback((next: Circuit, options?: { clearProject?: boolean }) => {
    if (options?.clearProject) setCurrentProjectId(null);
    const cloned = cloneCircuit(next);
    try { localStorage.setItem('eml:current', JSON.stringify(cloned)); } catch { /* storage can be unavailable */ }
    // Loading a new bench or project ends any old repair session. startMission
    // immediately establishes its own metadata after calling this function.
    setMissionId(null);
    setActiveMission(null);
    try { sessionStorage.removeItem('eml:activeMission'); } catch { /* storage can be unavailable */ }
    setSelectedId(null);
    setSelectedIds([]);
    dispatch({ type: 'replace', circuit: cloned });
  }, []);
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
    // older mission when the user changes projects and reloads quickly.
    try { localStorage.setItem('eml:current', JSON.stringify(circuit)); } catch { /* ignore */ }
  }, [circuit]);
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
    replaceCircuit(project.circuit);
    setCurrentProjectId(project.id);
    setMissionId(null);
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
    replaceCircuit(project.circuit);
    setCurrentProjectId(project.id);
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
      const backup = await currentFullLabBackup(circuit, currentProjectId, profile, settings, progress);
      downloadText(`electronics-master-lab-backup-${APP_VERSION}.json`, JSON.stringify(backup, null, 2), 'application/json');
      notify(`Full-lab backup exported (${backup.state.projects.length} saved projects).`, 'success');
    } catch (error) {
      notify(`Backup could not be exported: ${error instanceof Error ? error.message : 'unknown error'}`, 'error');
    }
  }, [circuit, currentProjectId, profile, settings, progress, notify]);

  const restoreBackup = useCallback(async (text: string) => {
    // The backup operation validates everything before it can remove or
    // overwrite any existing local project.
    const backup = await restoreFullLabBackup(text);
    setProjects(await listProjects());
    setProfile(backup.state.profile);
    setSettings(backup.state.settings);
    setProgress(backup.state.progress);
    setCurrentProjectId(backup.state.currentProjectId);
    replaceCircuit(backup.state.current);
    setRoute('studio');
    notify(`Restored ${backup.state.projects.length} saved projects and the current lab.`, 'success');
  }, [notify, replaceCircuit]);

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
    setCurrentProjectId(null);
    setProjects([]);
    setProfile({ ...defaultProfile, name: 'Lab learner', achievements: [], createdAt: new Date().toISOString() });
    setSettings({ ...defaultSettings });
    setProgress({ lessons: {}, missions: {}, assessments: {} });
    setMissionId(null);
    setActiveMission(null);
    setMissionMode('practice');
    try { sessionStorage.removeItem('eml:activeMission'); sessionStorage.removeItem('eml:missionMode'); } catch { /* storage can be unavailable */ }
    setProbeA(null);
    setProbeB(null);
    setProbeTarget(null);
    setSelectedId(null);
    replaceCircuit(createDefaultCircuit());
    setRoute('workshop');
    notify('Local projects, profile, settings, and progress were reset.', 'success');
  }, [notify, replaceCircuit]);

  const startMission = useCallback((mission: RepairMission, options?: { mode?: MissionMode }) => {
    const mode = options?.mode ?? 'practice';
    replaceCircuit(mission.circuit);
    setMissionId(mission.id);
    setActiveMission(mission);
    setMissionMode(mode);
    try {
      sessionStorage.setItem('eml:activeMission', JSON.stringify(mission));
      sessionStorage.setItem('eml:missionMode', mode);
    } catch { /* storage can be unavailable */ }
    setCurrentProjectId(null);
    setRoute('repairs');
    notify(`Opened ${mission.device}: ${mission.title}.`, 'info');
  }, [notify, replaceCircuit]);

  const changeMissionMode = useCallback((mode: MissionMode) => {
    setMissionMode(mode);
    try { sessionStorage.setItem('eml:missionMode', mode); } catch { /* storage can be unavailable */ }
  }, []);
  const exitMission = useCallback(() => {
    setMissionId(null);
    setActiveMission(null);
    try { sessionStorage.removeItem('eml:activeMission'); } catch { /* storage can be unavailable */ }
  }, []);

  const value = useMemo<LabContextValue>(() => ({
    route, navigate: setRoute, circuit, updateCircuit, replaceCircuit, undo, redo,
    canUndo: history.past.length > 0, canRedo: history.future.length > 0,
    selectedId, selectedIds, selectComponent, selectComponents, viewMode, setViewMode,
    simulation, simulationError, simulating, paused,
    runSimulation, pauseSimulation, resetSimulation: runSimulation,
    projects, currentProjectId, refreshProjects, saveCurrentProject, loadProject, deleteProject, importProjectText, exportCurrentProject, exportFullBackup, restoreBackup,
    profile, updateProfile, addXp, awardCareerRepair, settings, updateSettings, progress, updateLessonProgress, completeMission, recordAssessment, resetLab,
    missionId, activeMission, missionMode, setMissionMode: changeMissionMode, startMission, exitMission, probeA, probeB, setProbeA, setProbeB, probeTarget, setProbeTarget,
    instrumentTab, setInstrumentTab, toast, notify,
  }), [route, circuit, history.past.length, history.future.length, selectedId, selectedIds, selectComponent, selectComponents, viewMode, simulation, simulationError, simulating, paused, runSimulation, pauseSimulation, projects, currentProjectId, refreshProjects, saveCurrentProject, loadProject, deleteProject, importProjectText, exportCurrentProject, exportFullBackup, restoreBackup, profile, updateProfile, addXp, awardCareerRepair, settings, updateSettings, progress, updateLessonProgress, completeMission, recordAssessment, resetLab, missionId, activeMission, missionMode, changeMissionMode, startMission, exitMission, probeA, probeB, probeTarget, instrumentTab, toast, notify, updateCircuit, replaceCircuit, undo, redo]);

  return <LabContext.Provider value={value}>{children}</LabContext.Provider>;
}

export function useLab(): LabContextValue {
  const context = useContext(LabContext);
  if (!context) throw new Error('useLab must be used inside LabProvider');
  return context;
}

export function emptyCircuit(): Circuit { return createEmptyCircuit(); }
