import { netOfElement, type Connectivity } from './connectivity';
import { FAULT_KIND_INFO, type ElementRef, type FaultKind, type PcbFault } from './faults';
import { formatMeasurement } from './inspect';
import { createLedCard } from './samples';
import type { PcbBoard } from './model';
import type { PcbMeterMode } from './measure';

/**
 * PCB fault diagnosis and repair missions. A mission is data: a fixed sample board, one hidden fault,
 * the symptom the customer reports, the measurements that test the board, the correct diagnosis and
 * repair, and the verification that the board behaves as designed again. Every value a mission
 * checks is produced by the board solver. The expected values below are analytical and were checked
 * against the solver in `missions.test.ts`.
 *
 * Stages follow the workshop process: A receive, B inspect, C and D measure and identify, E repair,
 * F verify. The stage moves forward only when the matching action succeeds. Nothing is random, so a
 * mission is reproducible: the same board, the same fault and the same expected values every time.
 */

export type LearningMode = 'beginner' | 'independent' | 'assessment';
export type MissionStage = 'receive' | 'inspect' | 'diagnose' | 'repair' | 'verify' | 'complete';

export const LEARNING_MODES: { id: LearningMode; label: string; summary: string; hintsPerMission: number | null }[] = [
  { id: 'beginner', label: 'Beginner', summary: 'Explains each instrument, safe use and the process, with hints on request. The answer stays hidden until you finish.', hintsPerMission: null },
  { id: 'independent', label: 'Independent practice', summary: 'The assignment and the equipment only. No hints. The answer appears when the mission is complete.', hintsPerMission: 0 },
  { id: 'assessment', label: 'Assessment', summary: 'Minimal help: one hint for the whole mission. The score and the explanation appear only after the repair is verified.', hintsPerMission: 1 },
];

export const STAGE_ORDER: MissionStage[] = ['receive', 'inspect', 'diagnose', 'repair', 'verify', 'complete'];
export const STAGE_LABEL: Record<MissionStage, string> = {
  receive: 'A · Receive the board',
  inspect: 'B · Inspect the board',
  diagnose: 'C–D · Measure and identify',
  repair: 'E · Repair',
  verify: 'F · Verify recovery',
  complete: 'Complete',
};

/** One short explanation per meter function. Beginner mode shows these next to the meter. */
export const METER_GUIDE: Record<PcbMeterMode, string> = {
  dcv: 'Measures the voltage between two points. Keep the supply connected to read live voltages. Compare two nets, such as a node and GND.',
  resistance: 'Measures resistance. The meter applies its own test voltage, so the supply must be disconnected first.',
  continuity: 'Reads 0 Ω when both points are on the same copper net. Use it only on an unpowered board. An open reading means the points are on separate nets.',
  diode: 'Measures a diode’s forward drop with a small test current. Use it only on an unpowered board.',
  current: 'Measures current through one part. Put the probes on the two pads of that part, so the meter is in series with it. Never place it across a supply or a live node.',
};

export type AreaId = 'supply' | 'series' | 'led' | 'link' | 'test-points' | 'return';

export interface InspectionArea { id: AreaId; label: string; elements: string[] }

export type Expectation =
  | { kind: 'value'; value: number; tolerance: number }
  | { kind: 'open' }
  | { kind: 'connected' };

export interface MissionCheck {
  id: string;
  label: string;
  phase: 'diagnostic' | 'verification';
  mode: PcbMeterMode;
  a: string;
  b: string;
  expect: Expectation;
  /** A diagnostic check whose expected value is the symptom. Two matching symptom readings support a diagnosis. */
  symptom: boolean;
}

export interface MissionDef {
  id: string;
  title: string;
  summary: string;
  boardName: string;
  assignment: {
    identification: string;
    description: string;
    reportedProblem: string;
    symptoms: string[];
    operatingConditions: string[];
    tools: string[];
    safety: string[];
    objectives: string[];
    designData: string[];
    expectedOutcome: string;
  };
  safetyChecklist: string[];
  /** The hidden fault. It is never shown in the assignment, the workspace or the element details. */
  fault: PcbFault;
  correct: { kind: FaultKind; elementId: string };
  inspectionAreas: InspectionArea[];
  checks: MissionCheck[];
  readingBudget: number;
  hints: Partial<Record<MissionStage, string[]>>;
  explanation: { cause: string; diagnosticPath: string[]; finalBehaviour: string };
}

export const SCORE_WEIGHTS = {
  preparation: 10,
  inspection: 15,
  instruments: 15,
  accuracy: 15,
  diagnosis: 15,
  repair: 15,
  verification: 10,
  efficiency: 5,
} as const;

const LED_CURRENT_A = 3 / 345; // (5 V − 2 V forward) / (330 Ω + 15 Ω dynamic resistance)
const LED_NODE_V = 5 - 330 * LED_CURRENT_A; // 2.1304 V

export const LED_OPEN_TRACK_MISSION: MissionDef = {
  id: 'led-open-track',
  title: 'LED card: no light',
  summary: 'A returned LED indicator card does not light. Find the fault, repair it and prove the board works again.',
  boardName: 'LED indicator card',
  assignment: {
    identification: 'Board: LED indicator card 1.0 · Job LED-IND-0113 · Returned from field use',
    description: 'A two-layer card, 40 × 24 mm. A 5 V supply header (J1) feeds a 330 Ω series resistor (R1) and a red LED (D1). The LED cathode returns to the GND plane on the bottom layer through via V1. J1 pin 2 reaches the same plane through via V2.',
    reportedProblem: 'The LED does not light when the 5 V supply is connected.',
    symptoms: ['The LED stays dark with the supply on.', 'No burn marks, smell or heat reported.', 'The card was not dropped or modified, according to the customer.'],
    operatingConditions: ['Bench supply at 5 V DC, room temperature.', 'Only the J1 header is used. No external loads are connected.'],
    tools: ['Board meter: DC volts, resistance, continuity, diode and DC current.', 'Element inspector and trace.', 'Supply switch on J1.', 'ESD mat and wrist strap from the cabinet.'],
    safety: ['Disconnect the supply before any resistance, continuity or diode reading. The meter refuses those readings on a powered board.', 'Never place the current meter across the supply or a live node.', 'Handle the card only with an ESD strap and mat.', 'This is a simulated board. No hardware is involved.'],
    objectives: ['Inspect the board before you measure, and say what you saw.', 'Choose the instrument and mode for each check.', 'Identify the faulty element and the kind of failure, supported by readings.', 'Repair the board in the model.', 'Verify recovery with repeated readings.'],
    designData: ['Supply: 5 V DC on J1 pin 1, GND on J1 pin 2.', 'R1: 330 Ω, 5 % tolerance (designed value).', 'D1: red LED, forward voltage 2 V, dynamic resistance 15 Ω.'],
    expectedOutcome: 'The LED conducts at its designed current, about 8.7 mA, and the LED node sits at about 2.13 V with respect to GND.',
  },
  safetyChecklist: [
    'I will disconnect the supply before any resistance, continuity or diode reading.',
    'I will not place the current meter across the supply or a live node.',
    'I understand this is a simulated board. The result is not a hardware measurement.',
  ],
  fault: { id: 'F1', kind: 'open-track', trackId: 'T3', gapMm: 0.4 },
  correct: { kind: 'open-track', elementId: 'T3' },
  inspectionAreas: [
    { id: 'supply', label: 'Supply header J1', elements: ['J1:1', 'J1:2'] },
    { id: 'series', label: 'Series resistor R1', elements: ['R1:1', 'R1:2'] },
    { id: 'led', label: 'LED D1', elements: ['D1:1', 'D1:2'] },
    { id: 'link', label: 'Copper from R1 to the LED anode', elements: ['T3', 'T4'] },
    { id: 'test-points', label: 'Test points TP1 and TP2', elements: ['TP1:1', 'TP2:1'] },
    { id: 'return', label: 'LED return via V1 and the GND plane', elements: ['V1', 'V2'] },
  ],
  checks: [
    { id: 'supply-rail', label: 'Supply rail at TP1 (GND reference J1:2)', phase: 'diagnostic', mode: 'dcv', a: 'TP1:1', b: 'J1:2', expect: { kind: 'value', value: 5, tolerance: 0.05 }, symptom: false },
    { id: 'led-node', label: 'LED node TP2 to GND', phase: 'diagnostic', mode: 'dcv', a: 'TP2:1', b: 'J1:2', expect: { kind: 'value', value: 5, tolerance: 0.05 }, symptom: true },
    { id: 'anode', label: 'LED anode D1 pad 1 to GND', phase: 'diagnostic', mode: 'dcv', a: 'D1:1', b: 'J1:2', expect: { kind: 'value', value: 0, tolerance: 0.05 }, symptom: true },
    { id: 'series-current', label: 'Current through R1 (series)', phase: 'diagnostic', mode: 'current', a: 'R1:1', b: 'R1:2', expect: { kind: 'value', value: 0, tolerance: 0.0001 }, symptom: true },
    { id: 'link-continuity', label: 'Continuity TP2 to the LED anode (supply off)', phase: 'diagnostic', mode: 'continuity', a: 'TP2:1', b: 'D1:1', expect: { kind: 'open' }, symptom: true },
    { id: 'r1-resistance', label: 'Resistance of R1 (supply off)', phase: 'diagnostic', mode: 'resistance', a: 'R1:1', b: 'R1:2', expect: { kind: 'value', value: 330, tolerance: 5 }, symptom: false },
    { id: 'v-supply', label: 'Supply rail at TP1', phase: 'verification', mode: 'dcv', a: 'TP1:1', b: 'J1:2', expect: { kind: 'value', value: 5, tolerance: 0.05 }, symptom: false },
    { id: 'v-led-node', label: 'LED node TP2 to GND', phase: 'verification', mode: 'dcv', a: 'TP2:1', b: 'J1:2', expect: { kind: 'value', value: LED_NODE_V, tolerance: 0.02 }, symptom: false },
    { id: 'v-current', label: 'Current through R1 (series)', phase: 'verification', mode: 'current', a: 'R1:1', b: 'R1:2', expect: { kind: 'value', value: LED_CURRENT_A, tolerance: 0.0002 }, symptom: false },
    { id: 'v-link', label: 'Continuity TP2 to the LED anode (supply off)', phase: 'verification', mode: 'continuity', a: 'TP2:1', b: 'D1:1', expect: { kind: 'connected' }, symptom: false },
  ],
  readingBudget: 12,
  hints: {
    receive: ['Read the assignment and the safety checklist before you touch the board.'],
    inspect: ['Select each part and read its details. Looking at the copper does not show whether it conducts. Measurements do.'],
    diagnose: ['Work from the supply outward: check the voltage at each node, then use current or continuity to narrow the path. Disconnect the supply before any resistance or continuity reading.'],
    repair: ['A repair must match the kind of failure and the element it affects. A repair that does not address the board leaves it unchanged.'],
    verify: ['Repeat the readings that showed the symptom. Power the board again for voltage and current readings.'],
  },
  explanation: {
    cause: 'Track T3 was open, a 0.4 mm gap cut at its midpoint. It is the copper between the R1 output and the LED anode. With the gap, R1 had no path to the LED, so no current flowed and the LED node sat at the supply voltage.',
    diagnosticPath: [
      'The supply rail reads 5 V, so the source is healthy.',
      'The LED node reads 5 V with no current through R1. R1 is not dropping any voltage.',
      'The LED anode reads 0 V on its own net. The anode is cut off from the node.',
      'With the supply off, the continuity between the LED node and the anode is open. R1 reads 330 Ω, so the resistor is good.',
      'The fault is an open track between the R1 output and the LED anode: track T3.',
    ],
    finalBehaviour: 'After the bridge, R1 carries about 8.7 mA, the LED node sits at about 2.13 V and the LED conducts. The continuity between the node and the anode is 0 Ω.',
  },
};

export const MISSIONS: MissionDef[] = [LED_OPEN_TRACK_MISSION];

export function missionById(id: string): MissionDef | undefined {
  return MISSIONS.find((mission) => mission.id === id);
}

/** The board the learner sees. Only the mission's fault is applied, until a valid repair removes it. */
export function buildMissionBoard(mission: MissionDef, resolvedFaultIds: readonly string[]): PcbBoard {
  const base = createLedCard();
  const active = resolvedFaultIds.includes(mission.fault.id) ? [] : [mission.fault];
  return { ...base, name: mission.boardName, faults: active };
}

// ---------------------------------------------------------------- run state

export interface MissionReading {
  id: string;
  at: string;
  phase: 'diagnostic' | 'verification';
  mode: PcbMeterMode;
  a: string;
  b: string;
  /** Copper net ids at the time of the reading. Used to match the reading to a check. */
  netA: string | null;
  netB: string | null;
  value: number | null;
  unit: string;
  /** True when the meter read an open circuit. */
  open: boolean;
  supplyConnected: boolean;
  checkId: string | null;
  matched: boolean | null;
}

export interface MissionDiagnosis {
  at: string;
  kind: FaultKind;
  elementId: string;
  correct: boolean;
  /** Symptom checks that matched the readings when the diagnosis was submitted. */
  supporting: number;
}

export interface MissionRepair {
  at: string;
  kind: FaultKind;
  elementId: string;
  ok: boolean;
  message: string;
}

export interface MissionScoreCategory { id: keyof typeof SCORE_WEIGHTS; label: string; points: number; weight: number; note: string }
export interface MissionScore { total: number; categories: MissionScoreCategory[] }

export interface PcbMissionRun {
  missionId: string;
  mode: LearningMode;
  attempt: number;
  status: 'active' | 'paused' | 'complete';
  stage: MissionStage;
  startedAt: string;
  updatedAt: string;
  acknowledgedAt: string | null;
  supplyConnected: boolean;
  inspected: string[];
  readings: MissionReading[];
  refusals: number;
  /** Inspection areas covered when the first electrical reading was taken. Null until then. */
  inspectionAtFirstReading: number | null;
  hintsUsed: number;
  diagnoses: MissionDiagnosis[];
  repairs: MissionRepair[];
  resolvedFaultIds: string[];
  completedAt: string | null;
  score: MissionScore | null;
  /** The bench board saved aside while the mission runs. Restored when the mission is left. */
  bench: unknown | null;
}

export interface ActionResult { run: PcbMissionRun; ok: boolean; message: string }

export function newRun(mission: MissionDef, mode: LearningMode, attempt: number, now: string, bench: unknown | null): PcbMissionRun {
  return {
    missionId: mission.id,
    mode,
    attempt,
    status: 'active',
    stage: 'receive',
    startedAt: now,
    updatedAt: now,
    acknowledgedAt: null,
    supplyConnected: true,
    inspected: [],
    readings: [],
    refusals: 0,
    inspectionAtFirstReading: null,
    hintsUsed: 0,
    diagnoses: [],
    repairs: [],
    resolvedFaultIds: [],
    completedAt: null,
    score: null,
    bench,
  };
}

const touch = (run: PcbMissionRun, now: string): PcbMissionRun => ({ ...run, updatedAt: now });

export function acknowledgeRun(mission: MissionDef, run: PcbMissionRun, confirmed: boolean, now: string): ActionResult {
  if (run.stage !== 'receive') return { run, ok: false, message: 'The assignment is already accepted.' };
  if (!confirmed) return { run, ok: false, message: 'Tick every item on the safety checklist first.' };
  return { run: { ...touch(run, now), stage: 'inspect', acknowledgedAt: now }, ok: true, message: `Assignment accepted for ${mission.title}.` };
}

export function setSupplyRun(run: PcbMissionRun, connected: boolean, now: string): ActionResult {
  if (run.stage === 'receive') return { run, ok: false, message: 'Accept the assignment first.' };
  if (run.stage === 'complete') return { run, ok: false, message: 'The mission is complete.' };
  if (run.supplyConnected === connected) return { run, ok: true, message: connected ? 'The supply is already connected.' : 'The supply is already disconnected.' };
  return { run: { ...touch(run, now), supplyConnected: connected }, ok: true, message: connected ? 'Supply connected to J1.' : 'Supply disconnected from J1. The board is unpowered.' };
}

/** Records that a learner inspected an element. Inspection areas are counted from these records. */
export function noteInspectionRun(run: PcbMissionRun, element: string, now: string): PcbMissionRun {
  if (run.inspected.includes(element) || run.stage === 'receive') return run;
  return { ...touch(run, now), inspected: [...run.inspected, element] };
}

export function inspectedAreas(mission: MissionDef, run: PcbMissionRun): InspectionArea[] {
  return mission.inspectionAreas.filter((area) => area.elements.some((element) => run.inspected.includes(element)));
}

export interface ReadingInput {
  mode: PcbMeterMode;
  a: string;
  b: string;
  /** The reading as the meter displays it. NaN means the meter refused or could not read. */
  value: number;
  unit: string;
  open: boolean;
  warning?: string;
}

/** The copper net a board element is on, for matching readings to checks. Injected so the logic stays pure. */
export type NetOf = (element: string) => string | null;

/** Whether a reading meets a check's expected value. Pure. */
export function expectationMet(expect: Expectation, reading: { value: number | null; open: boolean }): boolean {
  if (expect.kind === 'open') return reading.open;
  if (expect.kind === 'connected') return !reading.open;
  return reading.value !== null && Number.isFinite(reading.value) && Math.abs(reading.value - expect.value) <= expect.tolerance;
}

function sameNets(a: [string | null, string | null], b: [string | null, string | null]): boolean {
  if (!a[0] || !a[1] || !b[0] || !b[1]) return false;
  return (a[0] === b[0] && a[1] === b[1]) || (a[0] === b[1] && a[1] === b[0]);
}

export function recordReadingRun(mission: MissionDef, run: PcbMissionRun, input: ReadingInput, netOf: NetOf, now: string): ActionResult {
  if (run.stage === 'receive') return { run, ok: false, message: 'Accept the assignment first.' };
  if (run.stage === 'complete') return { run, ok: false, message: 'The mission is complete. Start a new attempt to measure again.' };
  if (Number.isNaN(input.value)) {
    const reason = input.warning ?? 'The meter could not read this pair of points.';
    return { run: { ...touch(run, now), refusals: run.refusals + 1 }, ok: false, message: `Reading refused: ${reason}` };
  }
  const phase: 'diagnostic' | 'verification' = run.stage === 'verify' ? 'verification' : 'diagnostic';
  const netA = netOf(input.a);
  const netB = netOf(input.b);
  let checkId: string | null = null;
  let matched: boolean | null = null;
  if (netA && netB) {
    const reading = { value: Number.isFinite(input.value) ? input.value : null, open: input.open };
    const check = mission.checks.find((candidate) => candidate.phase === phase && candidate.mode === input.mode && sameNets([netOf(candidate.a), netOf(candidate.b)], [netA, netB]));
    if (check) {
      checkId = check.id;
      matched = expectationMet(check.expect, reading);
    }
  }
  const record: MissionReading = {
    id: `R${run.readings.length + 1}`,
    at: now,
    phase,
    mode: input.mode,
    a: input.a,
    b: input.b,
    netA,
    netB,
    value: Number.isFinite(input.value) ? input.value : null,
    unit: input.unit,
    open: input.open,
    supplyConnected: run.supplyConnected,
    checkId,
    matched,
  };
  const next: PcbMissionRun = {
    ...touch(run, now),
    readings: [...run.readings, record],
    inspectionAtFirstReading: run.inspectionAtFirstReading ?? inspectedAreas(mission, run).length,
    stage: run.stage === 'inspect' ? 'diagnose' : run.stage,
  };
  return { run: next, ok: true, message: `Recorded ${record.id}: ${describeValue(input)}.` };
}

/** The log shows the same text the meter shows, so the learner sees one number, not two. */
function describeValue(input: ReadingInput): string {
  if (input.mode === 'continuity') return input.open ? 'open (no continuity)' : 'connected';
  if (input.open) return 'open circuit';
  return formatMeasurement(input.value, input.unit);
}

/** The latest reading for each check of one phase. */
export function latestByCheck(readings: readonly MissionReading[], phase: 'diagnostic' | 'verification'): Map<string, MissionReading> {
  const map = new Map<string, MissionReading>();
  for (const reading of readings) if (reading.phase === phase && reading.checkId) map.set(reading.checkId, reading);
  return map;
}

export function symptomSupport(mission: MissionDef, run: PcbMissionRun): number {
  const latest = latestByCheck(run.readings, 'diagnostic');
  return mission.checks.filter((check) => check.symptom && latest.get(check.id)?.matched === true).length;
}

export function submitDiagnosisRun(mission: MissionDef, run: PcbMissionRun, kind: FaultKind, elementId: string, now: string): ActionResult {
  if (run.stage === 'receive' || run.stage === 'inspect') return { run, ok: false, message: 'Take at least one electrical reading before you identify the fault.' };
  if (run.stage !== 'diagnose') return { run, ok: false, message: 'The fault is already identified. Continue with the repair.' };
  const correct = kind === mission.correct.kind && elementId === mission.correct.elementId;
  const supporting = symptomSupport(mission, run);
  const diagnosis: MissionDiagnosis = { at: now, kind, elementId, correct, supporting };
  const next = { ...touch(run, now), diagnoses: [...run.diagnoses, diagnosis], stage: correct ? 'repair' as const : run.stage };
  if (!correct) return { run: next, ok: false, message: 'Diagnosis not accepted: the readings do not support that fault. Review the evidence.' };
  return { run: next, ok: true, message: 'Diagnosis accepted. Repair the element that the readings point to.' };
}

/** The elements a fault touches, as board element ids. */
export function faultElementIds(fault: PcbFault): string[] {
  const refId = (ref: ElementRef) => (ref.kind === 'pad' ? `${ref.componentId}:${ref.padNumber}` : ref.kind === 'track' ? ref.trackId : ref.kind === 'via' ? ref.viaId : ref.zoneId);
  switch (fault.kind) {
    case 'open-track': case 'resistive-track': return [fault.trackId];
    case 'damaged-via': return [fault.viaId];
    case 'solder-bridge': case 'copper-short': return [refId(fault.a), refId(fault.b)];
    case 'lifted-pad': return [`${fault.componentId}:${fault.padNumber}`];
    default: return [fault.componentId];
  }
}

/** Applies a repair. It succeeds only when the method and the element match the fault that is on the board. */
export function applyRepairRun(mission: MissionDef, run: PcbMissionRun, kind: FaultKind, elementId: string, now: string): ActionResult {
  if (run.stage !== 'repair') return { run, ok: false, message: run.stage === 'verify' || run.stage === 'complete' ? 'The repair is already done.' : 'Identify the fault before you repair it.' };
  const fault = mission.fault;
  const active = !run.resolvedFaultIds.includes(fault.id);
  const ok = active && kind === fault.kind && faultElementIds(fault).includes(elementId);
  const message = ok
    ? `Repair applied with “${FAULT_KIND_INFO[kind].repair}” on ${elementId}. The board was rebuilt without the fault.`
    : `No change: that repair does not address the fault on ${elementId}. The board is unchanged.`;
  const repair: MissionRepair = { at: now, kind, elementId, ok, message };
  const next: PcbMissionRun = {
    ...touch(run, now),
    repairs: [...run.repairs, repair],
    resolvedFaultIds: ok ? [...run.resolvedFaultIds, fault.id] : run.resolvedFaultIds,
    stage: ok ? 'verify' : run.stage,
  };
  return { run: next, ok, message };
}

export interface VerificationStatus { passed: boolean; pending: string[] }

/** Verification passes only when every verification check has a matching reading taken after the repair. */
export function verificationStatus(mission: MissionDef, run: PcbMissionRun): VerificationStatus {
  const latest = latestByCheck(run.readings, 'verification');
  const pending = mission.checks.filter((check) => check.phase === 'verification' && latest.get(check.id)?.matched !== true).map((check) => check.label);
  return { passed: pending.length === 0, pending };
}

/** Completes the mission when verification has passed. Idempotent. */
export function completeIfVerified(mission: MissionDef, run: PcbMissionRun, now: string): PcbMissionRun {
  if (run.stage !== 'verify' || !verificationStatus(mission, run).passed) return run;
  const complete: PcbMissionRun = { ...touch(run, now), stage: 'complete', status: 'complete', completedAt: now };
  return { ...complete, score: scoreRun(mission, complete) };
}

// ---------------------------------------------------------------- scoring

/**
 * Scores a finished attempt. Each category is worked out from the recorded evidence, not from the
 * answer. The rules are written out in the mission's own score panel, so the learner can see them.
 */
export function scoreRun(mission: MissionDef, run: PcbMissionRun): MissionScore {
  const diagnostic = mission.checks.filter((check) => check.phase === 'diagnostic');
  const latest = latestByCheck(run.readings, 'diagnostic');
  const recorded = run.readings.length;
  const attempts = recorded + run.refusals;
  const areas = mission.inspectionAreas.length;
  const covered = inspectedAreas(mission, run).length;

  const accurate = diagnostic.filter((check) => latest.get(check.id)?.matched === true).length;
  const accuracyPoints = (accurate / diagnostic.length) * SCORE_WEIGHTS.accuracy;

  const instrumentPoints = attempts === 0 ? 0 : (recorded / attempts) * SCORE_WEIGHTS.instruments;

  const inspectionPoints = (covered / areas) * SCORE_WEIGHTS.inspection;

  const safetyPart = run.refusals === 0 ? 5 : 2;
  const beforeMeasuring = run.inspectionAtFirstReading ?? 0;
  const preparationPoints = safetyPart + (beforeMeasuring >= 3 ? 5 : beforeMeasuring >= 1 ? 2 : 0);

  const diagnosisIndex = run.diagnoses.findIndex((diagnosis) => diagnosis.correct);
  let diagnosisPoints = 0;
  if (diagnosisIndex >= 0) {
    const base = run.diagnoses[diagnosisIndex].supporting >= 2 ? SCORE_WEIGHTS.diagnosis : 10;
    diagnosisPoints = Math.max(0, base - 3 * diagnosisIndex);
  } else {
    // Partial credit for the best wrong attempt: the right element matters more than the right kind.
    diagnosisPoints = run.diagnoses.reduce((best, diagnosis) => {
      const partial = diagnosis.elementId === mission.correct.elementId ? 4 : diagnosis.kind === mission.correct.kind ? 3 : 0;
      return Math.max(best, partial);
    }, 0);
  }

  const repairIndex = run.repairs.findIndex((repair) => repair.ok);
  const repairPoints = repairIndex >= 0 ? Math.max(5, SCORE_WEIGHTS.repair - 3 * repairIndex) : 0;

  const verifyLatest = latestByCheck(run.readings, 'verification');
  const verifyChecks = mission.checks.filter((check) => check.phase === 'verification');
  const verifiedCount = verifyChecks.filter((check) => verifyLatest.get(check.id)?.matched === true).length;
  const verificationPoints = (verifiedCount / verifyChecks.length) * SCORE_WEIGHTS.verification;

  const extra = Math.max(0, recorded - mission.readingBudget);
  const efficiencyPoints = Math.max(0, SCORE_WEIGHTS.efficiency - 0.5 * extra);

  const categories: MissionScoreCategory[] = [
    { id: 'preparation', label: 'Safety and preparation', points: preparationPoints, weight: SCORE_WEIGHTS.preparation, note: `${run.refusals === 0 ? 'No refused readings' : `${run.refusals} refused reading(s)`}; ${beforeMeasuring} of ${areas} inspection areas checked before the first reading.` },
    { id: 'inspection', label: 'Inspection quality', points: inspectionPoints, weight: SCORE_WEIGHTS.inspection, note: `${covered} of ${areas} inspection areas examined.` },
    { id: 'instruments', label: 'Instrument selection', points: instrumentPoints, weight: SCORE_WEIGHTS.instruments, note: `${recorded} valid reading(s) of ${attempts} meter attempt(s).` },
    { id: 'accuracy', label: 'Measurement accuracy', points: accuracyPoints, weight: SCORE_WEIGHTS.accuracy, note: `${accurate} of ${diagnostic.length} diagnostic checks matched the board's expected reading.` },
    { id: 'diagnosis', label: 'Diagnosis accuracy', points: diagnosisPoints, weight: SCORE_WEIGHTS.diagnosis, note: diagnosisIndex >= 0 ? `Correct on attempt ${diagnosisIndex + 1}; ${run.diagnoses[diagnosisIndex].supporting} symptom reading(s) support it.` : 'No correct diagnosis submitted.' },
    { id: 'repair', label: 'Repair correctness', points: repairPoints, weight: SCORE_WEIGHTS.repair, note: repairIndex >= 0 ? `Repair succeeded after ${repairIndex} failed attempt(s).` : 'No successful repair.' },
    { id: 'verification', label: 'Final verification', points: verificationPoints, weight: SCORE_WEIGHTS.verification, note: `${verifiedCount} of ${verifyChecks.length} verification checks matched after the repair.` },
    { id: 'efficiency', label: 'Efficient tool use', points: efficiencyPoints, weight: SCORE_WEIGHTS.efficiency, note: `${recorded} reading(s) against a budget of ${mission.readingBudget}.` },
  ];
  const total = categories.reduce((sum, category) => sum + category.points, 0);
  return { total: Math.round(total * 10) / 10, categories: categories.map((category) => ({ ...category, points: Math.round(category.points * 10) / 10 })) };
}

/** Net lookup for the board a learner sees. Connectivity does not depend on the supply, so the default is safe. */
export function netLookup(connectivity: Connectivity): NetOf {
  return (element) => netOfElement(connectivity, element) ?? null;
}
