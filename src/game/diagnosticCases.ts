import { DIAGNOSTIC_CASE_DEFS, type DiagnosticCaseDef, type EvidenceRequirement, type MeasureSpec } from '../data/diagnosticCases';
import { PROJECT_MAP } from '../data/projects';
import { activeFaults, applyFaults, verifyMission, type RepairVerification } from '../sim/repair';
import { evaluateDiagnosis, type DiagnosisEvaluation, type DiagnosisMethod } from '../sim/diagnosis';
import { measureResistance, measureVoltage, waveformMetrics } from '../sim/measurements';
import { getPinVoltage, simulateCircuit } from '../sim/solver';
import { cloneCircuit } from '../sim/circuit';
import { clampView, examineSite, missionBoard, LIGHT_MODES, type InspectionBoard, type InspectionSite, type MicroscopeView, type LightMode } from '../lab/microscope';
import type { Circuit, Probe, RepairMission } from '../sim/types';

/** Shared transient window for scope and transient-based meter readings. */
export const CASE_SCOPE_DURATION = 0.005;
export const CASE_SCOPE_POINTS = 400;
/** Relative tolerance for "the reading equals the simulated state" checks. */
const AUTHENTICITY_TOLERANCE = 1e-6;

export interface DiagnosticCase {
  def: DiagnosticCaseDef;
  /** Repair mission loaded on the bench: `circuit` is the faulty board, `healthyCircuit` the reference. */
  mission: RepairMission;
}

/** Build a case mission from a catalogue netlist, injecting the case faults the same way the mission catalogue does. */
export function buildCaseMission(def: DiagnosticCaseDef): RepairMission {
  const project = PROJECT_MAP[def.projectId];
  if (!project) throw new Error(`Unknown case project ${def.projectId}`);
  const healthyCircuit = cloneCircuit(project.circuit);
  healthyCircuit.name = `${def.device} · known-good reference`;
  const circuit = applyFaults(healthyCircuit, def.faults);
  circuit.name = `${def.device} · ${def.title}`;
  const [fault, ...additionalFaults] = def.faults;
  const testPoints: Probe[] = def.requirements.flatMap((requirement) => {
    const spec = requirement.spec;
    if (spec.instrument === 'multimeter') return [spec.a, spec.b];
    if (spec.instrument === 'scope') return [spec.probe];
    if (spec.instrument === 'solver') return spec.b ? [spec.a, spec.b] : [spec.a];
    return [];
  }).filter((probe, index, all) => all.findIndex((other) => other.componentId === probe.componentId && other.pin === probe.pin) === index);
  return {
    id: def.id,
    device: def.device,
    title: def.title,
    difficulty: def.difficulty,
    symptom: def.symptom,
    circuit,
    healthyCircuit,
    fault,
    additionalFaults,
    faultVariants: [],
    testPoints,
    verification: def.verification,
    safetyNote: def.safetyNote,
  };
}

export const DIAGNOSTIC_CASES: DiagnosticCase[] = DIAGNOSTIC_CASE_DEFS.map((def) => ({ def, mission: buildCaseMission(def) }));
export const DIAGNOSTIC_CASE_MAP: Record<string, DiagnosticCase> = Object.fromEntries(DIAGNOSTIC_CASES.map((item) => [item.def.id, item]));

export function caseById(id: string): DiagnosticCase | undefined { return DIAGNOSTIC_CASE_MAP[id]; }

/** Cases unlock in order: the first is open, each later case needs the one before it to be paid. */
export function caseUnlocked(index: number, paidCaseIds: readonly string[]): boolean {
  if (index <= 0) return true;
  return paidCaseIds.includes(DIAGNOSTIC_CASES[index - 1].def.id);
}

/* ───────────────────────── readings from the solver ───────────────────────── */

type MeasurementSpec = Exclude<MeasureSpec, { instrument: 'microscope' }>;

/**
 * A transient that stopped early (convergence failure) covers only part of the
 * window. It must never be read as if it were complete, so this returns null.
 */
function completeTransient(circuit: Circuit) {
  const result = simulateCircuit(circuit, { analysis: 'tran', duration: CASE_SCOPE_DURATION, maxPoints: CASE_SCOPE_POINTS });
  const stopped = (result.diagnostics ?? []).some((diagnostic) => diagnostic.severity === 'error');
  return result.transient && !stopped ? result.transient : null;
}

/**
 * One reading from the solver for a circuit. The live bench, the grader, and
 * the known-good reference all call this same function, so a genuine reading
 * always reproduces exactly. Returns NaN when the circuit cannot be solved.
 */
export function readMeasurement(spec: MeasurementSpec, circuit: Circuit): number {
  try {
    if (spec.instrument === 'multimeter') {
      if (spec.quantity === 'resistance') return measureResistance(circuit, spec.a, spec.b).value;
      return measureVoltage(simulateCircuit(circuit, { analysis: 'dc' }), circuit, spec.a, spec.b, 'dc').value;
    }
    if (spec.instrument === 'scope') {
      const transient = completeTransient(circuit);
      if (!transient) return Number.NaN;
      const signal = transient.signals[`pin:${spec.probe.componentId}:${spec.probe.pin}`] ?? [];
      const metrics = waveformMetrics(transient.times, signal);
      return spec.quantity === 'vpp' ? metrics.peakToPeak : metrics.maximum;
    }
    // Solver: a DC voltage between two pins, or the healthy swing of a node.
    if (spec.quantity === 'voltage') {
      const result = simulateCircuit(circuit, { analysis: 'dc' });
      return spec.b ? getPinVoltage(result, circuit, spec.a) - getPinVoltage(result, circuit, spec.b) : getPinVoltage(result, circuit, spec.a);
    }
    const transient = completeTransient(circuit);
    if (!transient) return Number.NaN;
    return waveformMetrics(transient.times, transient.signals[`pin:${spec.a.componentId}:${spec.a.pin}`] ?? []).peakToPeak;
  } catch {
    return Number.NaN;
  }
}

/* ───────────────────────── evidence records and grading ───────────────────────── */

export interface EvidenceRecord {
  requirementId: string;
  /** Logged measurement or prediction; null when none was finite. */
  value: number | null;
  /** Microscope observations keep the view and site so the grader can re-run the optics. */
  siteId?: string;
  view?: MicroscopeView;
  takenAt: string;
}

export type RequirementStatus = 'missing' | 'accepted' | 'rejected';
export interface RequirementGrade {
  requirementId: string;
  status: RequirementStatus;
  message: string;
  /** The value re-derived from the faulty board (measurements) or the healthy board (solver predictions). */
  expected: number | null;
}

/** The inspection board the microscope uses for this case: the same board the mission bench shows. */
export function caseBoard(item: DiagnosticCase): InspectionBoard {
  return missionBoard(item.mission);
}

/** The site for a wire joint or a component body. Matching is by the board label, which is generated from the netlist. */
export function siteForTarget(board: InspectionBoard, mission: RepairMission, target: { wireId: string } | { componentId: string }): InspectionSite | undefined {
  if ('wireId' in target) return board.sites.find((site) => site.label.startsWith(`${target.wireId} joint`));
  const refdes = mission.healthyCircuit.components.find((component) => component.id === target.componentId)?.refdes;
  if (!refdes) return undefined;
  return board.sites.find((site) => site.label.startsWith(`${refdes} ·`));
}

const near = (a: number, b: number) => Math.abs(a - b) <= AUTHENTICITY_TOLERANCE * Math.max(1, Math.abs(b));

export function gradeRequirement(item: DiagnosticCase, requirement: EvidenceRequirement, record: EvidenceRecord | undefined): RequirementGrade {
  const { mission } = item;
  const spec = requirement.spec;
  const base = { requirementId: requirement.id, expected: null as number | null };
  if (!record) return { ...base, status: 'missing', message: 'Not logged yet.' };
  if (spec.instrument === 'microscope') {
    const board = caseBoard(item);
    const site = siteForTarget(board, mission, spec.target);
    if (!site || !record.view || !record.siteId || record.siteId !== site.id) return { ...base, status: 'rejected', message: 'Examine the required joint or body with the microscope.' };
    const observation = examineSite(board, record.view, site.id);
    if (observation.outcome === 'defect-visible' && site.defect === spec.defect) return { ...base, status: 'accepted', message: observation.observation };
    return { ...base, status: 'rejected', message: observation.outcome === 'defect-visible' ? 'A different defect is visible here.' : observation.message };
  }
  if (record.value === null || !Number.isFinite(record.value)) return { ...base, status: 'rejected', message: 'No finite reading was logged.' };
  if (spec.instrument === 'solver') {
    const healthy = readMeasurement(spec, mission.healthyCircuit);
    const expected = Number.isFinite(healthy) ? healthy : null;
    if (expected === null) return { ...base, status: 'rejected', message: 'The known-good board cannot be solved.' };
    if (Math.abs(record.value - expected) <= spec.tolerance) return { requirementId: requirement.id, status: 'accepted', message: `Prediction within ±${spec.tolerance} ${spec.unit} of the solver.`, expected };
    return { requirementId: requirement.id, status: 'rejected', message: `Prediction is outside ±${spec.tolerance} ${spec.unit} of the known-good solver value (${expected.toFixed(3)} ${spec.unit}).`, expected };
  }
  // Measurements: the logged value must equal what the solver gives for the faulty board, and that must differ from the healthy board.
  const faulty = readMeasurement(spec, mission.circuit);
  const healthy = readMeasurement(spec, mission.healthyCircuit);
  if (!Number.isFinite(faulty) || !Number.isFinite(healthy)) return { ...base, status: 'rejected', message: 'The board cannot be solved for this reading.' };
  if (!near(record.value, faulty)) return { requirementId: requirement.id, status: 'rejected', message: `This reading does not match the faulty board. Log readings before you repair it.`, expected: faulty };
  if (Math.abs(faulty - healthy) < spec.minDelta) return { requirementId: requirement.id, status: 'rejected', message: 'This reading does not separate the fault from a healthy board.', expected: faulty };
  return { requirementId: requirement.id, status: 'accepted', message: `Confirmed: ${faulty.toFixed(3)} ${spec.unit} on the faulty board, ${healthy.toFixed(3)} ${spec.unit} when healthy.`, expected: faulty };
}

export interface DiagnosisRecord {
  faultIds: string[];
  method: DiagnosisMethod;
  reasoning: string;
  submittedAt: string;
}

export interface CaseGrade {
  requirements: RequirementGrade[];
  evidenceComplete: boolean;
  diagnosis: DiagnosisEvaluation | null;
  diagnosisPassed: boolean;
  stage: 'evidence' | 'diagnose' | 'repair' | 'award' | 'complete';
}

/** Canonical evidence list, used for the diagnosis form (fault IDs the learner may select). */
export function candidateFaultIds(mission: RepairMission): { id: string; label: string }[] {
  const components = mission.healthyCircuit.components.filter((component) => component.type !== 'ground')
    .map((component) => ({ id: `component:${component.id}`, label: `${component.refdes} · ${component.type.replace('-', ' ')}` }));
  const wires = mission.healthyCircuit.wires.map((wire) => ({ id: `wire:${wire.id}`, label: `${wire.id} · ${wire.from.componentId}.${wire.from.pin} → ${wire.to.componentId}.${wire.to.pin}` }));
  return [...components, ...wires];
}

/**
 * Grade the whole case from the stored evidence and diagnosis. Repair is passed
 * in as a fresh verification of the live bench (`verified`), so the grade cannot
 * be claimed without a solver check.
 */
export function gradeCase(item: DiagnosticCase, records: EvidenceRecord[], diagnosis: DiagnosisRecord | null, verified: boolean, awarded: boolean): CaseGrade {
  const byId = new Map(records.map((record) => [record.requirementId, record]));
  const requirements = item.def.requirements.map((requirement) => gradeRequirement(item, requirement, byId.get(requirement.id)));
  const evidenceComplete = requirements.every((grade) => grade.status === 'accepted');
  let evaluation: DiagnosisEvaluation | null = null;
  if (diagnosis && evidenceComplete) {
    const evidence = requirements.map((grade) => grade.status === 'accepted' ? byId.get(grade.requirementId)?.value ?? Number.NaN : Number.NaN);
    evaluation = evaluateDiagnosis(item.mission, { faultIds: diagnosis.faultIds, method: diagnosis.method, reasoning: diagnosis.reasoning, evidence });
  } else if (diagnosis) {
    evaluation = evaluateDiagnosis(item.mission, { faultIds: diagnosis.faultIds, method: diagnosis.method, reasoning: diagnosis.reasoning, evidence: [] });
  }
  const diagnosisPassed = Boolean(evaluation?.passed) && evidenceComplete;
  const stage: CaseGrade['stage'] = awarded ? 'complete' : !evidenceComplete ? 'evidence' : !diagnosisPassed ? 'diagnose' : !verified ? 'repair' : 'award';
  return { requirements, evidenceComplete, diagnosis: evaluation, diagnosisPassed, stage };
}

/** Repair check on the live bench. Verification always runs a fresh solve. */
export function verifyCaseRepair(item: DiagnosticCase, liveCircuit: Circuit): RepairVerification {
  return verifyMission(item.mission, liveCircuit);
}

/** Injected faults remaining on the faulty board, from the solver. Used by tests and the UI summary. */
export function caseActiveFaultCount(item: DiagnosticCase): number {
  return activeFaults(item.mission, item.mission.circuit).length;
}

export function isLightMode(value: unknown): value is LightMode {
  return typeof value === 'string' && (LIGHT_MODES as readonly string[]).includes(value);
}

export { clampView };

/** Scope capture for display: the same transient window the scope readings use. */
export function captureTrace(circuit: Circuit, probe: Probe): { times: number[]; values: number[] } {
  try {
    const transient = completeTransient(circuit);
    if (!transient) return { times: [], values: [] };
    return { times: transient.times, values: transient.signals[`pin:${probe.componentId}:${probe.pin}`] ?? [] };
  } catch {
    return { times: [], values: [] };
  }
}

/** A microscope view centred on a site, at a magnification and light that can reveal its defect. */
export function viewForSite(site: InspectionSite, zoom: number, light: LightMode, intensity: number): MicroscopeView {
  return clampView({ zoom, focus: site.focusCenter, centerX: site.x, centerY: site.y, light, intensity });
}
