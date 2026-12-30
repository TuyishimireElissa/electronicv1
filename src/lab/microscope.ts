import { MISSIONS, MISSION_MAP } from '../data/missions';
import { missionFaults } from '../sim/repair';
import type { CircuitComponent, FaultSpec, RepairMission, Wire } from '../sim/types';

/**
 * Educational inspection-microscope model. Optical visibility is a deterministic
 * rule over pan, zoom, focus window, light mode, and intensity. It is not a
 * calibrated optical, depth-of-field, or defect-detection model.
 */

export const MICROSCOPE_WIDTH = 1000;
export const MICROSCOPE_HEIGHT = 620;
export const MICROSCOPE_LIMITS = { zoomMin: 1, zoomMax: 20, focusMin: 0, focusMax: 100, intensityMin: 0, intensityMax: 100 } as const;
export const LIGHT_MODES = ['ring', 'coaxial', 'raking'] as const;
export type LightMode = (typeof LIGHT_MODES)[number];
export const LIGHT_LABELS: Record<LightMode, string> = { ring: 'Ring light', coaxial: 'Coaxial light', raking: 'Raking (low-angle) light' };
export const DEFECT_KINDS = ['cold-joint', 'solder-bridge', 'lifted-pad', 'cracked-trace', 'tombstone', 'scorched-body', 'reversed-polarity'] as const;
export type DefectKind = (typeof DEFECT_KINDS)[number];
export type Finding = DefectKind | 'no-defect';
export const FINDINGS: Finding[] = ['no-defect', ...DEFECT_KINDS];
export const FINDING_LABELS: Record<Finding, string> = {
  'no-defect': 'No optical defect',
  'cold-joint': 'Cold / dull joint',
  'solder-bridge': 'Solder bridge',
  'lifted-pad': 'Lifted pad',
  'cracked-trace': 'Cracked trace',
  tombstone: 'Tombstoned part',
  'scorched-body': 'Scorched or open body',
  'reversed-polarity': 'Reversed polarity',
};
export type SiteKind = 'joint' | 'pad' | 'body' | 'trace';

export interface MicroscopeView {
  zoom: number;
  focus: number;
  centerX: number;
  centerY: number;
  light: LightMode;
  intensity: number;
}

export interface InspectionSite {
  id: string;
  label: string;
  kind: SiteKind;
  x: number;
  y: number;
  radius: number;
  /** Focus setting at which this site is sharp. */
  focusCenter: number;
  /** Visible defect, or null when the optical state is healthy. */
  defect: DefectKind | null;
  /** The mission fault exists but is not optically visible; measurement is required. */
  electrical: boolean;
}

export interface InspectionBoard {
  id: string;
  kind: 'sample' | 'mission';
  title: string;
  description: string;
  missionId?: string;
  sites: InspectionSite[];
}

export interface RevealRule {
  minZoom: number;
  lights: LightMode[];
  minIntensity: number;
  observation: string;
}

/** Visibility requirements. Healthy sites need 2× magnification and 25 % intensity. */
export const DEFECT_RULES: Record<DefectKind, RevealRule> = {
  'cold-joint': { minZoom: 3, lights: ['raking'], minIntensity: 35, observation: 'Dull, grainy solder fillet with a hairline crack at the pad edge.' },
  'solder-bridge': { minZoom: 2, lights: ['ring', 'coaxial'], minIntensity: 30, observation: 'A continuous solder bridge links two neighbouring pads.' },
  'lifted-pad': { minZoom: 2.5, lights: ['raking'], minIntensity: 40, observation: 'The copper pad has lifted from the substrate along one edge.' },
  'cracked-trace': { minZoom: 4, lights: ['coaxial', 'raking'], minIntensity: 45, observation: 'A narrow copper trace has an open gap with ragged edges.' },
  tombstone: { minZoom: 1.5, lights: ['ring', 'coaxial', 'raking'], minIntensity: 20, observation: 'One terminal of a two-terminal part has lifted off its pad.' },
  'scorched-body': { minZoom: 1.5, lights: ['ring', 'coaxial'], minIntensity: 25, observation: 'Brown scorch marks and a cracked component body.' },
  'reversed-polarity': { minZoom: 2, lights: ['coaxial', 'ring'], minIntensity: 30, observation: 'The polarity band sits on the opposite end from the board marking.' },
};

export const DEFAULT_VIEW: MicroscopeView = { zoom: 1, focus: 50, centerX: 500, centerY: 310, light: 'ring', intensity: 60 };

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function fieldHalfSize(zoom: number): { halfW: number; halfH: number } {
  return { halfW: MICROSCOPE_WIDTH / 2 / zoom, halfH: MICROSCOPE_HEIGHT / 2 / zoom };
}

/** Keep the stage center within the board so the field of view never leaves the PCB. */
export function clampView(view: MicroscopeView): MicroscopeView {
  const zoom = clamp(view.zoom, MICROSCOPE_LIMITS.zoomMin, MICROSCOPE_LIMITS.zoomMax);
  const { halfW, halfH } = fieldHalfSize(zoom);
  return {
    ...view,
    zoom,
    focus: clamp(view.focus, MICROSCOPE_LIMITS.focusMin, MICROSCOPE_LIMITS.focusMax),
    intensity: clamp(view.intensity, MICROSCOPE_LIMITS.intensityMin, MICROSCOPE_LIMITS.intensityMax),
    centerX: clamp(view.centerX, halfW, MICROSCOPE_WIDTH - halfW),
    centerY: clamp(view.centerY, halfH, MICROSCOPE_HEIGHT - halfH),
  };
}

/** Depth of field narrows at high magnification. */
export function focusTolerance(zoom: number): number {
  return zoom <= 3 ? 12 : 8;
}

export interface SiteOptics {
  inView: boolean;
  inFocus: boolean;
  focusError: number;
  /** 0 when sharp; 1–3 increasing blur for focus further outside the window. */
  blurLevel: 0 | 1 | 2 | 3;
}

export function siteOptics(site: InspectionSite, view: MicroscopeView): SiteOptics {
  const { halfW, halfH } = fieldHalfSize(view.zoom);
  const inView = Math.abs(site.x - view.centerX) <= halfW && Math.abs(site.y - view.centerY) <= halfH;
  const focusError = view.focus - site.focusCenter;
  const tolerance = focusTolerance(view.zoom);
  const inFocus = Math.abs(focusError) <= tolerance;
  const blurLevel = inFocus ? 0 : Math.min(3, 1 + Math.floor((Math.abs(focusError) - tolerance) / 6));
  return { inView, inFocus, focusError, blurLevel: blurLevel as SiteOptics['blurLevel'] };
}

/** Whether a defect is optically revealed at this view. Healthy sites are never revealed as defects. */
export function defectRevealed(site: InspectionSite, view: MicroscopeView): boolean {
  if (!site.defect) return false;
  const optics = siteOptics(site, view);
  const rule = DEFECT_RULES[site.defect];
  return optics.inView && optics.inFocus && view.zoom >= rule.minZoom && rule.lights.includes(view.light) && view.intensity >= rule.minIntensity;
}

export type ExamineOutcome = 'defect-visible' | 'clear' | 'inconclusive';
export type ExamineReason = 'ok' | 'out-of-view' | 'out-of-focus' | 'magnification' | 'lighting' | 'intensity' | 'unknown-site';

export interface Observation {
  siteId: string;
  outcome: ExamineOutcome;
  reason: ExamineReason;
  message: string;
  observation: string;
}

export function examineSite(board: InspectionBoard, rawView: MicroscopeView, siteId: string): Observation {
  const view = clampView(rawView);
  const site = board.sites.find((candidate) => candidate.id === siteId);
  const inconclusive = (reason: ExamineReason, message: string): Observation => ({ siteId, outcome: 'inconclusive', reason, message, observation: '' });
  if (!site) return inconclusive('unknown-site', 'That site is not on this board.');
  const optics = siteOptics(site, view);
  if (!optics.inView) return inconclusive('out-of-view', `Pan the stage until ${site.label} is inside the field of view.`);
  if (!optics.inFocus) return inconclusive('out-of-focus', optics.focusError > 0 ? 'Out of focus: turn the focus down.' : 'Out of focus: turn the focus up.');
  if (site.defect) {
    const rule = DEFECT_RULES[site.defect];
    if (view.zoom < rule.minZoom) return inconclusive('magnification', `Magnification ×${view.zoom.toFixed(1)} does not resolve the detail here. Increase zoom.`);
    if (!rule.lights.includes(view.light)) return inconclusive('lighting', `Surface detail is not resolved with ${LIGHT_LABELS[view.light].toLowerCase()}. Try another light mode.`);
    if (view.intensity < rule.minIntensity) return inconclusive('intensity', 'Lighting intensity is too low to show the surface. Increase intensity.');
    return { siteId, outcome: 'defect-visible', reason: 'ok', message: `Visible detail: ${rule.observation}`, observation: rule.observation };
  }
  if (view.zoom < 2) return inconclusive('magnification', `Magnification ×${view.zoom.toFixed(1)} is too low to confirm this site. Increase zoom to at least ×2.`);
  if (view.intensity < 25) return inconclusive('intensity', 'Lighting intensity is too low to confirm this site. Increase intensity.');
  const message = site.electrical
    ? 'No optical defect. The mission fault here is electrical; a microscope cannot confirm it, so measure it with the meter.'
    : 'No optical defect visible at this setting.';
  return { siteId, outcome: 'clear', reason: 'ok', message, observation: '' };
}

/* ───────────────────────── boards and exercises ───────────────────────── */

const SITE_GRID = { columns: 4, startX: 170, stepX: 220, startY: 170, stepY: 280, radius: 34 };

function placeSite(index: number): { x: number; y: number; radius: number } {
  const column = index % SITE_GRID.columns;
  const row = Math.floor(index / SITE_GRID.columns);
  return { x: SITE_GRID.startX + column * SITE_GRID.stepX, y: SITE_GRID.startY + row * SITE_GRID.stepY, radius: SITE_GRID.radius };
}

interface SampleSiteSpec { label: string; kind: SiteKind; focus: number; defect: DefectKind | null }

const SAMPLE_BOARDS: Record<string, { title: string; description: string; sites: SampleSiteSpec[] }> = {
  'joint-survey': {
    title: 'Sensor header joint survey',
    description: 'Eight through-hole joints on a sensor header. One joint is dull and cracked and needs low-angle light at high magnification.',
    sites: [
      { label: 'H1 pin 1', kind: 'joint', focus: 41, defect: null },
      { label: 'H1 pin 2', kind: 'joint', focus: 58, defect: null },
      { label: 'H1 pin 3', kind: 'joint', focus: 33, defect: null },
      { label: 'H1 pin 4', kind: 'joint', focus: 64, defect: null },
      { label: 'H1 pin 5', kind: 'joint', focus: 47, defect: null },
      { label: 'H1 pin 6', kind: 'joint', focus: 69, defect: 'cold-joint' },
      { label: 'H1 pin 7', kind: 'joint', focus: 38, defect: null },
      { label: 'H1 pin 8', kind: 'joint', focus: 55, defect: null },
    ],
  },
  'fine-pitch-inspection': {
    title: 'Fine-pitch, tombstone, and polarity check',
    description: 'A fine-pitch IC, a small resistor, a capacitor, and an LED. Some faults need a different light mode or more magnification.',
    sites: [
      { label: 'U2 pin 3', kind: 'pad', focus: 44, defect: 'solder-bridge' },
      { label: 'U2 pin 4', kind: 'pad', focus: 58, defect: null },
      { label: 'U2 pin 5', kind: 'pad', focus: 36, defect: null },
      { label: 'U2 pin 6', kind: 'pad', focus: 62, defect: null },
      { label: 'R4 · 1 kΩ', kind: 'body', focus: 50, defect: 'tombstone' },
      { label: 'R5 · 10 kΩ', kind: 'body', focus: 40, defect: null },
      { label: 'D3 LED', kind: 'body', focus: 66, defect: 'reversed-polarity' },
      { label: 'C4 · 100 nF', kind: 'body', focus: 30, defect: null },
    ],
  },
  'trace-body-survey': {
    title: 'Trace crack and scorched-body check',
    description: 'A narrow trace, a lifted pad, and a regulator body with heat damage. Each needs a different magnification and light.',
    sites: [
      { label: 'TP5 trace', kind: 'trace', focus: 52, defect: 'cracked-trace' },
      { label: 'U1 regulator body', kind: 'body', focus: 34, defect: 'scorched-body' },
      { label: 'J3 pad', kind: 'pad', focus: 63, defect: 'lifted-pad' },
      { label: 'R9 · 220 Ω', kind: 'body', focus: 46, defect: null },
      { label: 'R10 · 4.7 kΩ', kind: 'body', focus: 57, defect: null },
      { label: 'C7 · 10 µF', kind: 'body', focus: 39, defect: null },
      { label: 'D2 · diode', kind: 'body', focus: 67, defect: null },
      { label: 'X1 crystal', kind: 'body', focus: 28, defect: null },
    ],
  },
};

const OPTICAL_DAMAGE: FaultSpec['kind'][] = ['open', 'short', 'failed-diode', 'failed-transistor'];

function sampleBoard(id: string): InspectionBoard {
  const spec = SAMPLE_BOARDS[id];
  if (!spec) throw new Error(`Unknown sample microscope exercise ${id}.`);
  return {
    id, kind: 'sample', title: spec.title, description: spec.description,
    sites: spec.sites.map((site, index) => ({ id: `${id}-${index + 1}`, label: site.label, kind: site.kind, ...placeSite(index), focusCenter: site.focus, defect: site.defect, electrical: false })),
  };
}

function seededFocus(seed: string): number {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return 30 + (hash % 41);
}

/** Up to eight board sites for a repair mission: fault targets first, then remaining parts and joints. */
export function missionBoard(mission: RepairMission): InspectionBoard {
  const healthy = mission.healthyCircuit;
  const components = healthy.components.filter((component) => component.type !== 'ground');
  const wires = healthy.wires;
  const candidates: Omit<InspectionSite, 'id' | 'x' | 'y' | 'radius' | 'focusCenter'>[] = [];
  const seen = new Set<string>();
  const addWire = (wire: Wire, defect: DefectKind | null, electrical: boolean) => {
    if (seen.has(`wire:${wire.id}`)) return;
    seen.add(`wire:${wire.id}`);
    candidates.push({ label: `${wire.id} joint · ${wire.from.componentId}.${wire.from.pin} → ${wire.to.componentId}.${wire.to.pin}`, kind: 'joint', defect, electrical });
  };
  const addComponent = (component: CircuitComponent, defect: DefectKind | null, electrical: boolean) => {
    if (seen.has(`component:${component.id}`)) return;
    seen.add(`component:${component.id}`);
    candidates.push({ label: `${component.refdes} · ${component.type.replace('-', ' ')}`, kind: 'body', defect, electrical });
  };
  for (const fault of missionFaults(mission)) {
    if (fault.wireId) {
      const wire = wires.find((candidate) => candidate.id === fault.wireId);
      if (wire) addWire(wire, fault.kind === 'broken-joint' ? 'cold-joint' : null, fault.kind !== 'broken-joint');
    }
    if (fault.componentId) {
      const component = components.find((candidate) => candidate.id === fault.componentId);
      if (component) {
        const optical = OPTICAL_DAMAGE.includes(fault.kind);
        addComponent(component, optical ? 'scorched-body' : null, !optical);
      }
    }
  }
  for (const component of components) addComponent(component, null, false);
  for (const wire of wires) addWire(wire, null, false);
  const selected = candidates.slice(0, 8);
  return {
    id: `mission:${mission.id}`, kind: 'mission', missionId: mission.id,
    title: `${mission.device}: ${mission.title}`,
    description: 'Visual survey of the repair-mission netlist. Electrical-only faults are flagged: a microscope cannot confirm them.',
    sites: selected.map((site, index) => ({ id: `${mission.id}-${index + 1}`, ...site, ...placeSite(index), focusCenter: seededFocus(`${mission.id}:${index}`) })),
  };
}

export interface MicroscopeExercise {
  id: string;
  title: string;
  kind: 'sample' | 'mission';
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  brief: string;
  missionId?: string;
}

export const SAMPLE_EXERCISES: MicroscopeExercise[] = [
  { id: 'joint-survey', title: 'Sensor header joint survey', kind: 'sample', difficulty: 'Beginner', brief: 'Survey eight through-hole joints. One joint needs low-angle light at high magnification.' },
  { id: 'fine-pitch-inspection', title: 'Fine-pitch, tombstone, and polarity check', kind: 'sample', difficulty: 'Intermediate', brief: 'Check a fine-pitch IC, a small two-terminal part, and an LED polarity band.' },
  { id: 'trace-body-survey', title: 'Trace crack and scorched-body check', kind: 'sample', difficulty: 'Advanced', brief: 'Find a narrow-trace crack, a lifted pad, and a damaged regulator body.' },
];

export const MISSION_EXERCISES: MicroscopeExercise[] = MISSIONS.map((mission) => ({
  id: `mission:${mission.id}`,
  title: `${mission.device}: ${mission.title}`,
  kind: 'mission',
  difficulty: mission.difficulty,
  brief: 'Survey the repair-mission board for visible damage. Electrical-only faults are flagged for measurement.',
  missionId: mission.id,
}));

export const MICROSCOPE_EXERCISES: MicroscopeExercise[] = [...SAMPLE_EXERCISES, ...MISSION_EXERCISES];

const boardCache = new Map<string, InspectionBoard>();

export function isMicroscopeExerciseId(id: string): boolean {
  return MICROSCOPE_EXERCISES.some((exercise) => exercise.id === id);
}

export function boardForExercise(exerciseId: string): InspectionBoard {
  const cached = boardCache.get(exerciseId);
  if (cached) return cached;
  let board: InspectionBoard;
  if (exerciseId.startsWith('mission:')) {
    const mission = MISSION_MAP[exerciseId.slice('mission:'.length)];
    if (!mission) throw new Error(`Unknown repair mission board ${exerciseId}.`);
    board = missionBoard(mission);
  } else {
    board = sampleBoard(exerciseId);
  }
  boardCache.set(exerciseId, board);
  return board;
}

/* ───────────────────────── session and actions ───────────────────────── */

export interface EvidenceRecord {
  siteId: string;
  index: number;
  view: MicroscopeView;
  outcome: 'defect-visible' | 'clear';
  observation: string;
}

export interface ExaminedSite {
  outcome: 'defect-visible' | 'clear';
  view: MicroscopeView;
  observation: string;
}

export interface MicroscopeProgress {
  version: 1;
  view: MicroscopeView;
  examined: Record<string, ExaminedSite>;
  labels: Record<string, Finding>;
  evidence: Record<string, EvidenceRecord>;
  wrongAttempts: number;
  hintsUsed: number;
  completed: boolean;
  rewardClaimed: boolean;
  score: number;
}

export interface MicroscopeSession {
  version: 1;
  exerciseId: string;
  progress: MicroscopeProgress;
}

export type MicroscopeAction =
  | { type: 'view'; patch: Partial<Pick<MicroscopeView, 'zoom' | 'focus' | 'light' | 'intensity'>> }
  | { type: 'pan'; dx: number; dy: number }
  | { type: 'center'; siteId: string }
  | { type: 'reset-view' }
  | { type: 'examine'; siteId: string }
  | { type: 'capture'; siteId: string }
  | { type: 'label'; siteId: string; finding: Finding }
  | { type: 'hint' };

export interface MicroscopeResult {
  session: MicroscopeSession;
  ok: boolean;
  message: string;
}

export function createMicroscopeSession(exerciseId: string): MicroscopeSession {
  boardForExercise(exerciseId);
  const progress: MicroscopeProgress = {
    version: 1, view: clampView({ ...DEFAULT_VIEW }), examined: {}, labels: {}, evidence: {},
    wrongAttempts: 0, hintsUsed: 0, completed: false, rewardClaimed: false, score: 0,
  };
  return { version: 1, exerciseId, progress };
}

export function microscopeSummary(session: MicroscopeSession) {
  const board = boardForExercise(session.exerciseId);
  const p = session.progress;
  const defectSites = board.sites.filter((site) => site.defect);
  return {
    sites: board.sites.length,
    labelled: board.sites.filter((site) => p.labels[site.id] !== undefined).length,
    defects: defectSites.length,
    defectsWithEvidence: defectSites.filter((site) => p.evidence[site.id] !== undefined).length,
    electricalOnly: board.sites.filter((site) => site.electrical).length,
    evidence: Object.keys(p.evidence).length,
    wrongAttempts: p.wrongAttempts,
    hintsUsed: p.hintsUsed,
  };
}

function computeScore(p: Pick<MicroscopeProgress, 'completed' | 'wrongAttempts' | 'hintsUsed'>): number {
  return p.completed ? Math.max(0, 100 - p.wrongAttempts * 4 - p.hintsUsed * 5) : 0;
}

function withProgress(session: MicroscopeSession, patch: Partial<MicroscopeProgress>): MicroscopeSession {
  const progress = { ...session.progress, ...patch };
  progress.score = computeScore(progress);
  return { ...session, progress };
}

function isComplete(session: MicroscopeSession): boolean {
  const board = boardForExercise(session.exerciseId);
  const p = session.progress;
  return board.sites.every((site) => p.labels[site.id] !== undefined) && board.sites.every((site) => !site.defect || p.evidence[site.id] !== undefined);
}

export function performMicroscopeAction(session: MicroscopeSession, action: MicroscopeAction): MicroscopeResult {
  const board = boardForExercise(session.exerciseId);
  const p = session.progress;
  const fail = (message: string): MicroscopeResult => ({ session, ok: false, message });
  const succeed = (next: MicroscopeSession, message: string): MicroscopeResult => {
    const completed = isComplete(next);
    const finished = completed && !next.progress.completed ? withProgress(next, { completed: true }) : next;
    return { session: finished, ok: true, message: completed && !next.progress.completed ? `Survey complete: ${message}` : message };
  };
  const siteOf = (siteId: string) => board.sites.find((site) => site.id === siteId);

  switch (action.type) {
    case 'view': {
      const patch = action.patch;
      if (patch.zoom !== undefined && (!finite(patch.zoom) || patch.zoom < MICROSCOPE_LIMITS.zoomMin || patch.zoom > MICROSCOPE_LIMITS.zoomMax)) return fail('Zoom must be between ×1 and ×20.');
      if (patch.focus !== undefined && (!finite(patch.focus) || patch.focus < MICROSCOPE_LIMITS.focusMin || patch.focus > MICROSCOPE_LIMITS.focusMax)) return fail('Focus must be between 0 and 100.');
      if (patch.intensity !== undefined && (!finite(patch.intensity) || patch.intensity < MICROSCOPE_LIMITS.intensityMin || patch.intensity > MICROSCOPE_LIMITS.intensityMax)) return fail('Light intensity must be between 0 and 100 %.');
      if (patch.light !== undefined && !LIGHT_MODES.includes(patch.light)) return fail('Choose ring, coaxial, or raking light.');
      const view = clampView({ ...p.view, ...patch });
      return succeed(withProgress(session, { view }), 'Microscope controls updated.');
    }
    case 'pan': {
      if (!finite(action.dx) || !finite(action.dy) || Math.abs(action.dx) > 1 || Math.abs(action.dy) > 1) return fail('Pan steps must be between −1 and 1 field widths.');
      const { halfW, halfH } = fieldHalfSize(p.view.zoom);
      const view = clampView({ ...p.view, centerX: p.view.centerX + action.dx * 2 * halfW, centerY: p.view.centerY + action.dy * 2 * halfH });
      return succeed(withProgress(session, { view }), 'Stage moved.');
    }
    case 'center': {
      const site = siteOf(action.siteId);
      if (!site) return fail('That site is not on this board.');
      const view = clampView({ ...p.view, centerX: site.x, centerY: site.y });
      return succeed(withProgress(session, { view }), `Stage centred on ${site.label}. Set focus, then examine it.`);
    }
    case 'reset-view':
      return succeed(withProgress(session, { view: clampView({ ...DEFAULT_VIEW }) }), 'View reset to the full board.');
    case 'examine': {
      const site = siteOf(action.siteId);
      if (!site) return fail('That site is not on this board.');
      const observation = examineSite(board, p.view, site.id);
      if (observation.outcome === 'inconclusive') return { session, ok: false, message: observation.message };
      const examined = { ...p.examined, [site.id]: { outcome: observation.outcome, view: clampView(p.view), observation: observation.observation } };
      return succeed(withProgress(session, { examined }), `${site.label}: ${observation.message}`);
    }
    case 'capture': {
      const site = siteOf(action.siteId);
      if (!site) return fail('That site is not on this board.');
      const observation = examineSite(board, p.view, site.id);
      if (observation.outcome === 'inconclusive') return { session, ok: false, message: `Cannot capture evidence yet. ${observation.message}` };
      const existing = p.evidence[site.id];
      const index = existing?.index ?? Object.keys(p.evidence).length + 1;
      const record: EvidenceRecord = { siteId: site.id, index, view: clampView(p.view), outcome: observation.outcome, observation: observation.observation };
      const examined = { ...p.examined, [site.id]: { outcome: observation.outcome, view: clampView(p.view), observation: observation.observation } };
      return succeed(withProgress(session, { examined, evidence: { ...p.evidence, [site.id]: record } }), `Evidence frame ${index} captured for ${site.label}.`);
    }
    case 'label': {
      const site = siteOf(action.siteId);
      if (!site) return fail('That site is not on this board.');
      if (!FINDINGS.includes(action.finding)) return fail('Choose a finding from the list.');
      if (!p.examined[site.id]) return fail(`Examine ${site.label} under usable conditions before labelling it.`);
      const truth: Finding = site.defect ?? 'no-defect';
      if (action.finding !== truth) {
        return { session: withProgress(session, { wrongAttempts: p.wrongAttempts + 1 }), ok: false, message: `That label does not match the evidence for ${site.label}. Compare the recorded observation with the defect classes, or re-examine under another light.` };
      }
      return succeed(withProgress(session, { labels: { ...p.labels, [site.id]: action.finding } }), `${site.label} labelled: ${FINDING_LABELS[action.finding]}.`);
    }
    case 'hint': {
      const next = board.sites.find((site) => p.labels[site.id] === undefined);
      if (!next) {
        const missing = board.sites.find((site) => site.defect && !p.evidence[site.id]);
        const message = missing ? `Capture evidence for ${missing.label} while the defect is visible.` : 'Every site is labelled and documented.';
        return succeed(withProgress(session, { hintsUsed: p.hintsUsed + 1 }), message);
      }
      const hint = p.examined[next.id]
        ? `Compare the recorded observation for ${next.label} with the finding list; if it is unclear, re-examine under a different light.`
        : `Centre ${next.label}, bring focus into the sharp window, and examine it with the light mode suggested by the site's appearance.`;
      return succeed(withProgress(session, { hintsUsed: p.hintsUsed + 1 }), `Next: ${hint}`);
    }
    default:
      return fail('Unknown microscope action.');
  }
}

/* ───────────────────────── persistence validation ───────────────────────── */

const isView = (value: unknown): value is MicroscopeView => isRecord(value)
  && finite(value.zoom) && value.zoom >= MICROSCOPE_LIMITS.zoomMin && value.zoom <= MICROSCOPE_LIMITS.zoomMax
  && finite(value.focus) && value.focus >= MICROSCOPE_LIMITS.focusMin && value.focus <= MICROSCOPE_LIMITS.focusMax
  && finite(value.centerX) && finite(value.centerY)
  && finite(value.intensity) && value.intensity >= MICROSCOPE_LIMITS.intensityMin && value.intensity <= MICROSCOPE_LIMITS.intensityMax
  && LIGHT_MODES.includes(value.light as LightMode);

/** Validate a complete persisted or imported version-1 microscope session. */
export function isValidMicroscopeSession(value: unknown): value is MicroscopeSession {
  if (!isRecord(value) || value.version !== 1 || typeof value.exerciseId !== 'string' || !isMicroscopeExerciseId(value.exerciseId) || !isRecord(value.progress)) return false;
  let board: InspectionBoard;
  try { board = boardForExercise(value.exerciseId); } catch { return false; }
  const p = value.progress;
  if (p.version !== 1 || !isView(p.view) || typeof p.completed !== 'boolean' || typeof p.rewardClaimed !== 'boolean') return false;
  if (!finite(p.wrongAttempts) || !finite(p.hintsUsed) || !finite(p.score) || p.wrongAttempts < 0 || p.hintsUsed < 0) return false;
  const siteIds = new Set(board.sites.map((site) => site.id));
  if (!isRecord(p.examined) || !Object.entries(p.examined).every(([id, entry]) => siteIds.has(id) && isRecord(entry) && (entry.outcome === 'defect-visible' || entry.outcome === 'clear') && isView(entry.view) && typeof entry.observation === 'string')) return false;
  if (!isRecord(p.labels) || !Object.entries(p.labels).every(([id, finding]) => siteIds.has(id) && FINDINGS.includes(finding as Finding))) return false;
  if (!isRecord(p.evidence) || !Object.entries(p.evidence).every(([id, entry]) => siteIds.has(id) && isRecord(entry) && entry.siteId === id && finite(entry.index) && isView(entry.view) && (entry.outcome === 'defect-visible' || entry.outcome === 'clear') && typeof entry.observation === 'string')) return false;
  return true;
}
