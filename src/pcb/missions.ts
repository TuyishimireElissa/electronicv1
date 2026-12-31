import { netOfElement, type Connectivity } from './connectivity';
import { FAULT_KIND_INFO, type ElementRef, type FaultKind, type PcbFault } from './faults';
import { FOOTPRINTS } from './footprints';
import { formatMeasurement } from './inspect';
import { createLedCard, createTransistorCard } from './samples';
import type { PcbBoard } from './model';
import { CONTINUITY_BEEP_OHMS, type PcbMeterMode } from './measure';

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

export interface InspectionArea { id: string; label: string; elements: string[] }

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
  /** The fault-free design the mission starts from. The hidden fault is added to a copy of it. */
  base: () => PcbBoard;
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
  base: createLedCard,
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


// ---------------------------------------------------------------- further LED card scenarios
// Each scenario uses the same fault-free LED card and one hidden fault from the fault engine. Expected
// values are analytical from the design, and each one is checked against the solver in the tests.

const LED_CARD_INSPECTION_AREAS: InspectionArea[] = [
  { id: 'supply', label: 'Supply header J1', elements: ['J1:1', 'J1:2'] },
  { id: 'series', label: 'Series resistor R1', elements: ['R1:1', 'R1:2'] },
  { id: 'led', label: 'LED D1', elements: ['D1:1', 'D1:2'] },
  { id: 'test-points', label: 'Test points TP1 and TP2', elements: ['TP1:1', 'TP2:1'] },
  { id: 'return', label: 'LED return via V1 and the GND plane', elements: ['V1', 'V2'] },
  { id: 'copper', label: 'Top-layer copper T1 to T4', elements: ['T1', 'T2', 'T3', 'T4'] },
];

const LED_CARD_SAFETY = [
  'Disconnect the supply before any resistance, continuity or diode reading. The meter refuses those readings on a powered board.',
  'Never place the current meter across the supply or a live node.',
  'Handle the card only with an ESD strap and mat.',
  'This is a simulated board. No hardware is involved.',
];

const LED_CARD_SAFETY_CHECKLIST = [
  'I will disconnect the supply before any resistance, continuity or diode reading.',
  'I will not place the current meter across the supply or a live node.',
  'I understand this is a simulated board. The result is not a hardware measurement.',
];

const LED_CARD_TOOLS = ['Board meter: DC volts, resistance, continuity, diode and DC current.', 'Element inspector and trace.', 'Supply switch on J1.', 'ESD mat and wrist strap from the cabinet.'];

const LED_CARD_DESIGN = ['Supply: 5 V DC on J1 pin 1, GND on J1 pin 2.', 'R1: 330 Ω, 5 % tolerance (designed value).', 'D1: red LED, forward voltage 2 V, dynamic resistance 15 Ω.'];

const LED_CARD_BASE_DESCRIPTION = 'A two-layer card, 40 × 24 mm. A 5 V supply header (J1) feeds a 330 Ω series resistor (R1) and a red LED (D1). The LED cathode returns to the GND plane on the bottom layer through via V1. J1 pin 2 reaches the same plane through via V2.';

const LED_CARD_EXPECTED_OUTCOME = 'The LED conducts at its designed current, about 8.7 mA, and the LED node sits at about 2.13 V with respect to GND.';

/** Node voltage of a shorted LED node: the 1 Ω short sets it to I × 1 Ω. */
const SHORT_CURRENT_A = 5 / 331; // 5 V through R1 (330 Ω) and the 1 Ω short
const SHORT_NODE_V = SHORT_CURRENT_A * 1;

/** R1 at 1 kΩ: the LED node is the forward drop plus the LED's dynamic resistance times the current. */
const WRONG_CURRENT_A = 3 / 1015; // (5 V − 2 V) / (1000 Ω + 15 Ω)
const WRONG_NODE_V = 2 + 15 * WRONG_CURRENT_A;

/** A 60 Ω crack in the return track, in series with R1 and the LED. */
const CRACK_OHMS = 60;
const CRACK_CURRENT_A = 3 / (330 + CRACK_OHMS + 15);
const CRACK_NODE_V = 2 + (15 + CRACK_OHMS) * CRACK_CURRENT_A;
const CRACK_RETURN_V = CRACK_OHMS * CRACK_CURRENT_A;

export const LED_COPPER_SHORT_MISSION: MissionDef = {
  id: 'led-copper-short',
  base: createLedCard,
  title: 'LED card: dark, low node',
  summary: 'A returned LED indicator card stays dark and draws more current than the design. Find the fault, repair it and prove the board works again.',
  boardName: 'LED indicator card',
  assignment: {
    identification: 'Board: LED indicator card 1.0 · Job LED-IND-0114 · Returned after transport',
    description: LED_CARD_BASE_DESCRIPTION,
    reportedProblem: 'The LED does not light when the 5 V supply is connected.',
    symptoms: ['The LED stays dark with the supply on.', 'The card was returned in a box with other boards. The customer did not repair it.'],
    operatingConditions: ['Bench supply at 5 V DC, room temperature.', 'Only the J1 header is used. No external loads are connected.'],
    tools: LED_CARD_TOOLS,
    safety: LED_CARD_SAFETY,
    objectives: ['Inspect the board before you measure, and say what you saw.', 'Choose the instrument and mode for each check.', 'Identify the faulty element and the kind of failure, supported by readings.', 'Repair the board in the model.', 'Verify recovery with repeated readings.'],
    designData: LED_CARD_DESIGN,
    expectedOutcome: LED_CARD_EXPECTED_OUTCOME,
  },
  safetyChecklist: LED_CARD_SAFETY_CHECKLIST,
  fault: { id: 'F1', kind: 'copper-short', a: { kind: 'pad', componentId: 'TP2', padNumber: '1' }, b: { kind: 'pad', componentId: 'J1', padNumber: '2' }, ohms: 1 },
  correct: { kind: 'copper-short', elementId: 'TP2:1' },
  inspectionAreas: LED_CARD_INSPECTION_AREAS,
  checks: [
    { id: 'supply-rail', label: 'Supply rail at TP1 (GND reference J1:2)', phase: 'diagnostic', mode: 'dcv', a: 'TP1:1', b: 'J1:2', expect: { kind: 'value', value: 5, tolerance: 0.05 }, symptom: false },
    { id: 'led-node', label: 'LED node TP2 to GND', phase: 'diagnostic', mode: 'dcv', a: 'TP2:1', b: 'J1:2', expect: { kind: 'value', value: SHORT_NODE_V, tolerance: 0.02 }, symptom: true },
    { id: 'series-current', label: 'Current through R1 (series)', phase: 'diagnostic', mode: 'current', a: 'R1:1', b: 'R1:2', expect: { kind: 'value', value: SHORT_CURRENT_A, tolerance: 0.0005 }, symptom: true },
    { id: 'short-continuity', label: 'Continuity TP2 to GND pin J1:2 (supply off)', phase: 'diagnostic', mode: 'continuity', a: 'TP2:1', b: 'J1:2', expect: { kind: 'connected' }, symptom: true },
    { id: 'r1-resistance', label: 'Resistance of R1 (supply off)', phase: 'diagnostic', mode: 'resistance', a: 'R1:1', b: 'R1:2', expect: { kind: 'value', value: 330, tolerance: 5 }, symptom: false },
    { id: 'v-supply', label: 'Supply rail at TP1', phase: 'verification', mode: 'dcv', a: 'TP1:1', b: 'J1:2', expect: { kind: 'value', value: 5, tolerance: 0.05 }, symptom: false },
    { id: 'v-led-node', label: 'LED node TP2 to GND', phase: 'verification', mode: 'dcv', a: 'TP2:1', b: 'J1:2', expect: { kind: 'value', value: LED_NODE_V, tolerance: 0.02 }, symptom: false },
    { id: 'v-current', label: 'Current through R1 (series)', phase: 'verification', mode: 'current', a: 'R1:1', b: 'R1:2', expect: { kind: 'value', value: LED_CURRENT_A, tolerance: 0.0002 }, symptom: false },
    { id: 'v-no-short', label: 'Continuity TP2 to GND pin J1:2 (supply off)', phase: 'verification', mode: 'continuity', a: 'TP2:1', b: 'J1:2', expect: { kind: 'open' }, symptom: false },
  ],
  readingBudget: 14,
  hints: {
    receive: ['Read the assignment and the safety checklist before you touch the board.'],
    inspect: ['A node that sits near 0 V is held low by something. Check the copper around it, not only the part.'],
    diagnose: ['Compare the node voltage and the series current with the design. Then, with the supply off, ask whether the node has a low-resistance path to another net.'],
    repair: ['Match the method to the failure. Copper that should not be there is cut. Replacing a part does not remove copper.'],
    verify: ['Repeat the node and current readings, and the continuity check that showed the path. Power the board again for voltage and current readings.'],
  },
  explanation: {
    cause: 'A stray copper strand joined the LED node test point to the GND pin. The short pulled the node to about 15 mV, so the LED stayed dark, and R1 carried about 15 mA, about 1.7 times the designed current.',
    diagnosticPath: [
      'The supply rail reads 5 V, so the source is healthy.',
      'The LED node reads about 0 V and R1 carries about 15 mA. The current is limited only by R1 and a low-resistance path.',
      'With the supply off, the node beeps to the GND pin, at about 1 Ω.',
      'R1 reads 330 Ω, so the resistor is good.',
      'The fault is a copper short between TP2 and the GND pin.',
    ],
    finalBehaviour: 'After the cut, the LED node reads about 2.13 V, R1 carries about 8.7 mA, and the continuity from TP2 to GND is open.',
  },
};

export const LED_WRONG_VALUE_MISSION: MissionDef = {
  id: 'led-wrong-value',
  base: createLedCard,
  title: 'LED card: dim glow',
  summary: 'A returned LED indicator card glows much more dimly than the sample card. Find the part that is wrong, repair it and prove the board works again.',
  boardName: 'LED indicator card',
  assignment: {
    identification: 'Board: LED indicator card 1.0 · Job LED-IND-0115 · Returned from a test rig',
    description: LED_CARD_BASE_DESCRIPTION,
    reportedProblem: 'The LED glows much more dimly than the sample card did at the factory.',
    symptoms: ['The LED is dim with the supply on.', 'The card has not been dropped or modified, according to the customer.'],
    operatingConditions: ['Bench supply at 5 V DC, room temperature.', 'Only the J1 header is used. No external loads are connected.'],
    tools: LED_CARD_TOOLS,
    safety: LED_CARD_SAFETY,
    objectives: ['Inspect the board before you measure, and say what you saw.', 'Choose the instrument and mode for each check.', 'Identify the faulty element and the kind of failure, supported by readings.', 'Repair the board in the model.', 'Verify recovery with repeated readings.'],
    designData: LED_CARD_DESIGN,
    expectedOutcome: LED_CARD_EXPECTED_OUTCOME,
  },
  safetyChecklist: LED_CARD_SAFETY_CHECKLIST,
  fault: { id: 'F1', kind: 'wrong-value', componentId: 'R1', parameter: 'resistance', value: 1000 },
  correct: { kind: 'wrong-value', elementId: 'R1:1' },
  inspectionAreas: LED_CARD_INSPECTION_AREAS,
  checks: [
    { id: 'supply-rail', label: 'Supply rail at TP1 (GND reference J1:2)', phase: 'diagnostic', mode: 'dcv', a: 'TP1:1', b: 'J1:2', expect: { kind: 'value', value: 5, tolerance: 0.05 }, symptom: false },
    { id: 'led-node', label: 'LED node TP2 to GND', phase: 'diagnostic', mode: 'dcv', a: 'TP2:1', b: 'J1:2', expect: { kind: 'value', value: WRONG_NODE_V, tolerance: 0.02 }, symptom: true },
    { id: 'series-current', label: 'Current through R1 (series)', phase: 'diagnostic', mode: 'current', a: 'R1:1', b: 'R1:2', expect: { kind: 'value', value: WRONG_CURRENT_A, tolerance: 0.0002 }, symptom: true },
    { id: 'r1-resistance', label: 'Resistance of R1 (supply off)', phase: 'diagnostic', mode: 'resistance', a: 'R1:1', b: 'R1:2', expect: { kind: 'value', value: 1000, tolerance: 5 }, symptom: true },
    { id: 'link-continuity', label: 'Continuity TP2 to the LED anode (supply off)', phase: 'diagnostic', mode: 'continuity', a: 'TP2:1', b: 'D1:1', expect: { kind: 'connected' }, symptom: false },
    { id: 'v-supply', label: 'Supply rail at TP1', phase: 'verification', mode: 'dcv', a: 'TP1:1', b: 'J1:2', expect: { kind: 'value', value: 5, tolerance: 0.05 }, symptom: false },
    { id: 'v-led-node', label: 'LED node TP2 to GND', phase: 'verification', mode: 'dcv', a: 'TP2:1', b: 'J1:2', expect: { kind: 'value', value: LED_NODE_V, tolerance: 0.02 }, symptom: false },
    { id: 'v-current', label: 'Current through R1 (series)', phase: 'verification', mode: 'current', a: 'R1:1', b: 'R1:2', expect: { kind: 'value', value: LED_CURRENT_A, tolerance: 0.0002 }, symptom: false },
    { id: 'v-r1', label: 'Resistance of R1 (supply off)', phase: 'verification', mode: 'resistance', a: 'R1:1', b: 'R1:2', expect: { kind: 'value', value: 330, tolerance: 5 }, symptom: false },
  ],
  readingBudget: 14,
  hints: {
    receive: ['Read the assignment and the safety checklist before you touch the board.'],
    inspect: ['Looking at the copper does not show whether a part has the designed value. Measure it.'],
    diagnose: ['Compare each reading with the design data. A current that is low while the copper is intact points to a part whose value differs from the design.'],
    repair: ['A repair must match the kind of failure and the element it affects. Fitting the designed value fixes a wrong-value fault.'],
    verify: ['Repeat the readings that showed the symptom. Power the board again for voltage and current readings.'],
  },
  explanation: {
    cause: 'R1 was fitted as 1 kΩ instead of the designed 330 Ω. The higher series resistance cut the current to about 3 mA, so the LED glowed dimly and the LED node sat at about 2.04 V.',
    diagnosticPath: [
      'The supply rail reads 5 V, so the source is healthy.',
      'The LED node reads about 2.04 V and R1 carries about 3 mA, far below the designed 8.7 mA.',
      'With the supply off, R1 reads 1000 Ω, not its designed 330 Ω.',
      'The continuity from the LED node to the anode is connected, so the copper is intact.',
      'The fault is a wrong value on R1.',
    ],
    finalBehaviour: 'After the replacement, R1 reads 330 Ω, carries about 8.7 mA and the LED node sits at about 2.13 V.',
  },
};

export const LED_FAILED_LED_MISSION: MissionDef = {
  id: 'led-failed-led',
  base: createLedCard,
  title: 'LED card: LED never lights',
  summary: 'A returned LED indicator card does not light, and the copper around it looks sound. Find the failed part, repair it and prove the board works again.',
  boardName: 'LED indicator card',
  assignment: {
    identification: 'Board: LED indicator card 1.0 · Job LED-IND-0116 · Returned from a school kit',
    description: LED_CARD_BASE_DESCRIPTION,
    reportedProblem: 'The LED does not light when the 5 V supply is connected.',
    symptoms: ['The LED stays dark with the supply on.', 'The card was used in a classroom kit for three weeks.'],
    operatingConditions: ['Bench supply at 5 V DC, room temperature.', 'Only the J1 header is used. No external loads are connected.'],
    tools: LED_CARD_TOOLS,
    safety: LED_CARD_SAFETY,
    objectives: ['Inspect the board before you measure, and say what you saw.', 'Choose the instrument and mode for each check.', 'Identify the faulty element and the kind of failure, supported by readings.', 'Repair the board in the model.', 'Verify recovery with repeated readings.'],
    designData: LED_CARD_DESIGN,
    expectedOutcome: LED_CARD_EXPECTED_OUTCOME,
  },
  safetyChecklist: LED_CARD_SAFETY_CHECKLIST,
  fault: { id: 'F1', kind: 'damaged-component', componentId: 'D1', mode: 'open' },
  correct: { kind: 'damaged-component', elementId: 'D1:1' },
  inspectionAreas: LED_CARD_INSPECTION_AREAS,
  checks: [
    { id: 'supply-rail', label: 'Supply rail at TP1 (GND reference J1:2)', phase: 'diagnostic', mode: 'dcv', a: 'TP1:1', b: 'J1:2', expect: { kind: 'value', value: 5, tolerance: 0.05 }, symptom: false },
    { id: 'led-node', label: 'LED node TP2 to GND', phase: 'diagnostic', mode: 'dcv', a: 'TP2:1', b: 'J1:2', expect: { kind: 'value', value: 5, tolerance: 0.05 }, symptom: true },
    { id: 'anode', label: 'LED anode D1 pad 1 to GND', phase: 'diagnostic', mode: 'dcv', a: 'D1:1', b: 'J1:2', expect: { kind: 'value', value: 5, tolerance: 0.05 }, symptom: true },
    { id: 'series-current', label: 'Current through R1 (series)', phase: 'diagnostic', mode: 'current', a: 'R1:1', b: 'R1:2', expect: { kind: 'value', value: 0, tolerance: 0.0001 }, symptom: true },
    { id: 'led-diode', label: 'Diode test across D1 (supply off)', phase: 'diagnostic', mode: 'diode', a: 'D1:1', b: 'D1:2', expect: { kind: 'open' }, symptom: true },
    { id: 'r1-resistance', label: 'Resistance of R1 (supply off)', phase: 'diagnostic', mode: 'resistance', a: 'R1:1', b: 'R1:2', expect: { kind: 'value', value: 330, tolerance: 5 }, symptom: false },
    { id: 'link-continuity', label: 'Continuity TP2 to the LED anode (supply off)', phase: 'diagnostic', mode: 'continuity', a: 'TP2:1', b: 'D1:1', expect: { kind: 'connected' }, symptom: false },
    { id: 'v-supply', label: 'Supply rail at TP1', phase: 'verification', mode: 'dcv', a: 'TP1:1', b: 'J1:2', expect: { kind: 'value', value: 5, tolerance: 0.05 }, symptom: false },
    { id: 'v-led-node', label: 'LED node TP2 to GND', phase: 'verification', mode: 'dcv', a: 'TP2:1', b: 'J1:2', expect: { kind: 'value', value: LED_NODE_V, tolerance: 0.02 }, symptom: false },
    { id: 'v-current', label: 'Current through R1 (series)', phase: 'verification', mode: 'current', a: 'R1:1', b: 'R1:2', expect: { kind: 'value', value: LED_CURRENT_A, tolerance: 0.0002 }, symptom: false },
    { id: 'v-led-diode', label: 'Diode test across D1 (supply off)', phase: 'verification', mode: 'diode', a: 'D1:1', b: 'D1:2', expect: { kind: 'value', value: 2.015, tolerance: 0.05 }, symptom: false },
  ],
  readingBudget: 14,
  hints: {
    receive: ['Read the assignment and the safety checklist before you touch the board.'],
    inspect: ['Looking at the copper does not show whether a part conducts. Measurements do.'],
    diagnose: ['Compare the anode voltage with the LED node voltage. Then test the LED itself with the supply off.'],
    repair: ['A damaged part is replaced. A track repair does not restore a part that no longer conducts.'],
    verify: ['Repeat the readings that showed the symptom. Test the LED itself again with the supply off.'],
  },
  explanation: {
    cause: 'The LED D1 had failed open. Its junction no longer conducts, so no current flows and the LED stays dark. The copper from R1 reaches the anode, so the anode and the LED node both sit at the supply voltage.',
    diagnosticPath: [
      'The supply rail reads 5 V, so the source is healthy.',
      'The LED node and the anode both read 5 V with no current through R1. The copper reaches the anode.',
      'With the supply off, R1 reads 330 Ω, and the continuity from the node to the anode is connected.',
      'Across the LED itself, the diode test reads OL: no forward conduction at the 1 mA test current.',
      'The fault is a damaged LED, D1.',
    ],
    finalBehaviour: 'After the replacement, the LED forward drop is about 2.0 V, R1 carries about 8.7 mA and the LED node sits at about 2.13 V.',
  },
};

export const LED_CRACKED_TRACK_MISSION: MissionDef = {
  id: 'led-cracked-track',
  base: createLedCard,
  title: 'LED card: weak glow',
  summary: 'A returned LED indicator card glows weakly, and its return is not at 0 V. Find the fault, repair it and prove the board works again.',
  boardName: 'LED indicator card',
  assignment: {
    identification: 'Board: LED indicator card 1.0 · Job LED-IND-0117 · Returned after assembly-line handling',
    description: LED_CARD_BASE_DESCRIPTION,
    reportedProblem: 'The LED glows weakly with the supply connected, weaker than the sample card at the factory.',
    symptoms: ['The LED is weak with the supply on.', 'The card was handled on the assembly line, according to the customer.'],
    operatingConditions: ['Bench supply at 5 V DC, room temperature.', 'Only the J1 header is used. No external loads are connected.'],
    tools: LED_CARD_TOOLS,
    safety: LED_CARD_SAFETY,
    objectives: ['Inspect the board before you measure, and say what you saw.', 'Choose the instrument and mode for each check.', 'Identify the faulty element and the kind of failure, supported by readings.', 'Repair the board in the model.', 'Verify recovery with repeated readings.'],
    designData: LED_CARD_DESIGN,
    expectedOutcome: LED_CARD_EXPECTED_OUTCOME,
  },
  safetyChecklist: LED_CARD_SAFETY_CHECKLIST,
  fault: { id: 'F1', kind: 'resistive-track', trackId: 'T5', ohms: CRACK_OHMS },
  correct: { kind: 'resistive-track', elementId: 'T5' },
  inspectionAreas: LED_CARD_INSPECTION_AREAS,
  checks: [
    { id: 'supply-rail', label: 'Supply rail at TP1 (GND reference J1:2)', phase: 'diagnostic', mode: 'dcv', a: 'TP1:1', b: 'J1:2', expect: { kind: 'value', value: 5, tolerance: 0.05 }, symptom: false },
    { id: 'led-node', label: 'LED node TP2 to GND', phase: 'diagnostic', mode: 'dcv', a: 'TP2:1', b: 'J1:2', expect: { kind: 'value', value: CRACK_NODE_V, tolerance: 0.02 }, symptom: true },
    { id: 'series-current', label: 'Current through R1 (series)', phase: 'diagnostic', mode: 'current', a: 'R1:1', b: 'R1:2', expect: { kind: 'value', value: CRACK_CURRENT_A, tolerance: 0.0002 }, symptom: true },
    { id: 'return-voltage', label: 'LED cathode D1 pad 2 to GND', phase: 'diagnostic', mode: 'dcv', a: 'D1:2', b: 'J1:2', expect: { kind: 'value', value: CRACK_RETURN_V, tolerance: 0.02 }, symptom: true },
    { id: 'return-resistance', label: 'Resistance from D1 pad 2 to via V1 (supply off)', phase: 'diagnostic', mode: 'continuity', a: 'D1:2', b: 'V1', expect: { kind: 'value', value: CRACK_OHMS, tolerance: 5 }, symptom: true },
    { id: 'link-continuity', label: 'Continuity TP2 to the LED anode (supply off)', phase: 'diagnostic', mode: 'continuity', a: 'TP2:1', b: 'D1:1', expect: { kind: 'connected' }, symptom: false },
    { id: 'v-supply', label: 'Supply rail at TP1', phase: 'verification', mode: 'dcv', a: 'TP1:1', b: 'J1:2', expect: { kind: 'value', value: 5, tolerance: 0.05 }, symptom: false },
    { id: 'v-led-node', label: 'LED node TP2 to GND', phase: 'verification', mode: 'dcv', a: 'TP2:1', b: 'J1:2', expect: { kind: 'value', value: LED_NODE_V, tolerance: 0.02 }, symptom: false },
    { id: 'v-current', label: 'Current through R1 (series)', phase: 'verification', mode: 'current', a: 'R1:1', b: 'R1:2', expect: { kind: 'value', value: LED_CURRENT_A, tolerance: 0.0002 }, symptom: false },
    { id: 'v-return', label: 'LED cathode D1 pad 2 to GND', phase: 'verification', mode: 'dcv', a: 'D1:2', b: 'J1:2', expect: { kind: 'value', value: 0, tolerance: 0.02 }, symptom: false },
    { id: 'v-return-link', label: 'Continuity D1 pad 2 to via V1 (supply off)', phase: 'verification', mode: 'continuity', a: 'D1:2', b: 'V1', expect: { kind: 'value', value: 0, tolerance: 0.5 }, symptom: false },
  ],
  readingBudget: 14,
  hints: {
    receive: ['Read the assignment and the safety checklist before you touch the board.'],
    inspect: ['Look at each node that should be at a known voltage. A reading between the design value and open is still a fault.'],
    diagnose: ['Check the LED cathode against GND. A healthy return reads 0 V. With the supply off, a finite resistance is not an open circuit, even when it does not beep.'],
    repair: ['A cracked track is repaired by bridging the weak section. Replacing a part does not restore copper.'],
    verify: ['Repeat the cathode and current readings. Test the return path again with the supply off.'],
  },
  explanation: {
    cause: 'Track T5, the LED return track from the LED cathode to via V1, was cracked. The crack added about 60 Ω in series with the LED. The current fell to about 7.4 mA and the LED node rose to about 2.56 V, so the LED glowed weakly. The track still conducted, so it was not open.',
    diagnosticPath: [
      'The supply rail reads 5 V, so the source is healthy.',
      'The LED node reads about 2.56 V and R1 carries about 7.4 mA, below the designed 8.7 mA.',
      'The LED cathode sits at about 0.44 V above GND, although via V1 is at 0 V.',
      'With the supply off, the resistance across the return track is about 60 Ω. A finite value is not an open circuit, so the meter does not beep.',
      'The fault is a cracked track on the return path: track T5.',
    ],
    finalBehaviour: 'After the bridge, the LED cathode reads 0 V, R1 carries about 8.7 mA and the LED node sits at about 2.13 V.',
  },
};

// ---------------------------------------------------------------- transistor switch card (second board)
// A different topology from the LED card: the LED current is set by base drive through an NPN, not by a direct path.
// Expected values are analytic from the design (see createTransistorCard). The base-emitter voltage comes from the
// diode equation with the library defaults (I_S = 1e-14 A, V_T = 25 mV), solved by bisection in the test.

const SWITCH_BASE_V = 0.6126; // V_BE at I_B = (5 V − V_BE) / 10 kΩ, from the diode equation
const SWITCH_BASE_A = (5 - SWITCH_BASE_V) / 10000;
const SWITCH_LED_A = 3 / (345 + 0.2 / (100 * SWITCH_BASE_A)); // 3 V over (330 Ω + 15 Ω), plus the saturation drop V_CE = 0.2·I/(β·I_B)
const SWITCH_COLLECTOR_V = 0.2 * SWITCH_LED_A / (100 * SWITCH_BASE_A);

export const TRANSISTOR_OPEN_BASE_MISSION: MissionDef = {
  id: 'transistor-open-base',
  base: createTransistorCard,
  title: 'Transistor switch: LED stays dark',
  summary: 'A transistor switch card does not light its LED. The base drive is missing. Find the fault, repair it and prove the switch works again.',
  boardName: 'Transistor switch card',
  assignment: {
    identification: 'Board: Transistor switch card 1.0 · Job SW-NPN-0207 · Returned from a test rig',
    description: 'A two-layer card, 50 × 26 mm. A 5 V supply header (J1) feeds a 10 kΩ base resistor (R2) and a 330 Ω series resistor (R1). The base resistor drives an NPN transistor (Q1). The transistor switches the red LED (D1) to GND through the GND plane on the bottom layer.',
    reportedProblem: 'The LED stays dark whenever the 5 V supply is connected.',
    symptoms: ['The LED is dark with the supply on.', 'No burn marks, smell or heat reported.', 'The card was not dropped or modified, according to the customer.'],
    operatingConditions: ['Bench supply at 5 V DC, room temperature.', 'Only the J1 header is used. No external loads are connected.'],
    tools: ['Board meter: DC volts, resistance, continuity, diode and DC current.', 'Element inspector and trace.', 'Supply switch on J1.', 'ESD mat and wrist strap from the cabinet.'],
    safety: ['Disconnect the supply before any resistance, continuity or diode reading. The meter refuses those readings on a powered board.', 'Never place the current meter across the supply or a live node.', 'Handle the card only with an ESD strap and mat.', 'This is a simulated board. No hardware is involved.'],
    objectives: ['Inspect the board before you measure, and say what you saw.', 'Choose the instrument and mode for each check.', 'Identify the faulty element and the kind of failure, supported by readings.', 'Repair the board in the model.', 'Verify recovery with repeated readings.'],
    designData: ['Supply: 5 V DC on J1 pin 1, GND on J1 pin 2.', 'R2: 10 kΩ base resistor, 5 % tolerance (designed value).', 'Q1: NPN transistor, β = 100, saturation about 0.2 V (library model).', 'R1: 330 Ω. D1: red LED, forward voltage 2 V, dynamic resistance 15 Ω.'],
    expectedOutcome: `The transistor saturates. The base sits at about ${SWITCH_BASE_V.toFixed(2)} V, the collector at about ${SWITCH_COLLECTOR_V.toFixed(2)} V, and the LED conducts at about ${(SWITCH_LED_A * 1000).toFixed(1)} mA.`,
  },
  safetyChecklist: [
    'I will disconnect the supply before any resistance, continuity or diode reading.',
    'I will not place the current meter across the supply or a live node.',
    'I understand this is a simulated board. The result is not a hardware measurement.',
  ],
  fault: { id: 'F1', kind: 'open-track', trackId: 'T8', gapMm: 0.4 },
  correct: { kind: 'open-track', elementId: 'T8' },
  inspectionAreas: [
    { id: 'supply', label: 'Supply header J1', elements: ['J1:1', 'J1:2'] },
    { id: 'base-resistor', label: 'Base resistor R2', elements: ['R2:1', 'R2:2'] },
    { id: 'transistor', label: 'Transistor Q1 (E, B, C pads)', elements: ['Q1:1', 'Q1:2', 'Q1:3'] },
    { id: 'led', label: 'LED D1 and series resistor R1', elements: ['D1:1', 'D1:2', 'R1:1', 'R1:2'] },
    { id: 'base-track', label: 'Base drive copper from R2 to the transistor base', elements: ['T7', 'T8', 'T9'] },
    { id: 'collector', label: 'Collector copper from the LED cathode to Q1', elements: ['T5', 'T6'] },
    { id: 'return', label: 'Emitter return via V1 and the GND plane', elements: ['T10', 'V1', 'T11', 'V2'] },
    { id: 'test-points', label: 'Test points TP1, TP2 and TP3', elements: ['TP1:1', 'TP2:1', 'TP3:1'] },
  ],
  checks: [
    { id: 'supply-rail', label: 'Supply rail at TP1 (GND reference J1:2)', phase: 'diagnostic', mode: 'dcv', a: 'TP1:1', b: 'J1:2', expect: { kind: 'value', value: 5, tolerance: 0.05 }, symptom: false },
    { id: 'base-node', label: 'Base drive at TP2 to GND', phase: 'diagnostic', mode: 'dcv', a: 'TP2:1', b: 'J1:2', expect: { kind: 'value', value: 5, tolerance: 0.05 }, symptom: true },
    { id: 'led-anode', label: 'LED anode D1 pad 1 to GND', phase: 'diagnostic', mode: 'dcv', a: 'D1:1', b: 'J1:2', expect: { kind: 'value', value: 5, tolerance: 0.05 }, symptom: true },
    { id: 'led-current', label: 'Current through the LED (D1 pads)', phase: 'diagnostic', mode: 'current', a: 'D1:1', b: 'D1:2', expect: { kind: 'value', value: 0, tolerance: 0.0001 }, symptom: true },
    { id: 'base-continuity', label: 'Continuity TP2 to the transistor base (supply off)', phase: 'diagnostic', mode: 'continuity', a: 'TP2:1', b: 'Q1:2', expect: { kind: 'open' }, symptom: true },
    { id: 'r2-resistance', label: 'Resistance of R2 (supply off)', phase: 'diagnostic', mode: 'resistance', a: 'R2:1', b: 'R2:2', expect: { kind: 'value', value: 10000, tolerance: 100 }, symptom: false },
    { id: 'v-supply', label: 'Supply rail at TP1', phase: 'verification', mode: 'dcv', a: 'TP1:1', b: 'J1:2', expect: { kind: 'value', value: 5, tolerance: 0.05 }, symptom: false },
    { id: 'v-base', label: 'Base drive at TP2 to GND', phase: 'verification', mode: 'dcv', a: 'TP2:1', b: 'J1:2', expect: { kind: 'value', value: SWITCH_BASE_V, tolerance: 0.01 }, symptom: false },
    { id: 'v-collector', label: 'Collector at TP3 to GND', phase: 'verification', mode: 'dcv', a: 'TP3:1', b: 'J1:2', expect: { kind: 'value', value: SWITCH_COLLECTOR_V, tolerance: 0.01 }, symptom: false },
    { id: 'v-current', label: 'Current through the LED (D1 pads)', phase: 'verification', mode: 'current', a: 'D1:1', b: 'D1:2', expect: { kind: 'value', value: SWITCH_LED_A, tolerance: 0.0002 }, symptom: false },
    { id: 'v-base-link', label: 'Continuity TP2 to the transistor base (supply off)', phase: 'verification', mode: 'continuity', a: 'TP2:1', b: 'Q1:2', expect: { kind: 'connected' }, symptom: false },
  ],
  readingBudget: 12,
  hints: {
    receive: ['Read the assignment and the safety checklist before you touch the board.'],
    inspect: ['Select the transistor and its base copper. A transistor only switches when its base receives drive current.'],
    diagnose: ['Measure the base drive first. Then check whether the drive reaches the transistor pad, with the supply disconnected for continuity.'],
    repair: ['A repair must match the kind of failure and the element it affects. Restoring the base copper is the repair for a broken base track.'],
    verify: ['Repeat the readings that showed the symptom. Power the board again for voltage and current readings.'],
  },
  explanation: {
    cause: 'Track T8 was open, a 0.4 mm gap cut at its midpoint. It carries base drive from the BASE test point to the transistor base. With the gap, no base current flowed, the transistor stayed off, and the LED had no return path.',
    diagnosticPath: [
      'The supply rail reads 5 V, so the source is healthy.',
      'The base drive at TP2 reads 5 V. The base resistor R2 is dropping nothing, so no base current flows.',
      'The LED anode reads 5 V with zero current. The LED is not switched on.',
      'With the supply off, the continuity from TP2 to the transistor base is open. R2 reads 10 kΩ, so the resistor is good.',
      'The fault is an open track in the base drive: track T8.',
    ],
    finalBehaviour: `After the repair, the base sits at about ${SWITCH_BASE_V.toFixed(2)} V, the transistor saturates, and the LED carries about ${(SWITCH_LED_A * 1000).toFixed(1)} mA.`,
  },
};

export const MISSIONS: MissionDef[] = [LED_OPEN_TRACK_MISSION, LED_COPPER_SHORT_MISSION, LED_WRONG_VALUE_MISSION, LED_FAILED_LED_MISSION, LED_CRACKED_TRACK_MISSION, TRANSISTOR_OPEN_BASE_MISSION];

export function missionById(id: string): MissionDef | undefined {
  return MISSIONS.find((mission) => mission.id === id);
}

/** The board the learner sees. Only the mission's fault is applied, until a valid repair removes it. */
export function buildMissionBoard(mission: MissionDef, resolvedFaultIds: readonly string[]): PcbBoard {
  const base = mission.base();
  const active = resolvedFaultIds.includes(mission.fault.id) ? [] : [mission.fault];
  return { ...base, name: mission.boardName, faults: active };
}

/** The board elements a mission's fault touches. Diagnosis and repair must name one of these. */
export function missionFaultElements(mission: MissionDef): string[] {
  return faultElementIds(mission.fault, mission.base());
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
    // Two checks can measure the same nets (for example the LED node and the anode, when the copper joins them).
    // Each one gets its own reading: the first matching check that has no reading yet in this phase.
    const candidates = mission.checks.filter((candidate) => candidate.phase === phase && candidate.mode === input.mode && sameNets([netOf(candidate.a), netOf(candidate.b)], [netA, netB]));
    const answered = latestByCheck(run.readings, phase);
    const check = candidates.find((candidate) => !answered.has(candidate.id)) ?? candidates[0];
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
  if (input.mode === 'continuity') {
    if (input.open) return 'open (no continuity)';
    const ohms = formatMeasurement(input.value, 'Ω');
    return input.value <= CONTINUITY_BEEP_OHMS ? `beep, ${ohms} (below the ${CONTINUITY_BEEP_OHMS} Ω simulated threshold)` : `no beep, ${ohms}`;
  }
  if (input.mode === 'diode' && input.open) return 'OL: no forward conduction at the 1 mA test current';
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
  const correct = kind === mission.correct.kind && missionFaultElements(mission).includes(elementId);
  const supporting = symptomSupport(mission, run);
  const diagnosis: MissionDiagnosis = { at: now, kind, elementId, correct, supporting };
  const next = { ...touch(run, now), diagnoses: [...run.diagnoses, diagnosis], stage: correct ? 'repair' as const : run.stage };
  if (!correct) return { run: next, ok: false, message: 'Diagnosis not accepted: the readings do not support that fault. Review the evidence.' };
  return { run: next, ok: true, message: 'Diagnosis accepted. Repair the element that the readings point to.' };
}

/**
 * The elements a fault touches, as board element ids. A part fault touches every pad of the part, so
 * a learner who names either pad of a damaged LED is naming the right element.
 */
export function faultElementIds(fault: PcbFault, board?: PcbBoard): string[] {
  const refId = (ref: ElementRef) => (ref.kind === 'pad' ? `${ref.componentId}:${ref.padNumber}` : ref.kind === 'track' ? ref.trackId : ref.kind === 'via' ? ref.viaId : ref.zoneId);
  switch (fault.kind) {
    case 'open-track': case 'resistive-track': return [fault.trackId];
    case 'damaged-via': return [fault.viaId];
    case 'solder-bridge': case 'copper-short': return [refId(fault.a), refId(fault.b)];
    case 'lifted-pad': return [`${fault.componentId}:${fault.padNumber}`];
    default: {
      const component = board?.components.find((item) => item.id === fault.componentId);
      if (!component) return [fault.componentId];
      return FOOTPRINTS[component.footprint].pads.map((pad) => `${component.id}:${pad.number}`);
    }
  }
}

/** Applies a repair. It succeeds only when the method and the element match the fault that is on the board. */
export function applyRepairRun(mission: MissionDef, run: PcbMissionRun, kind: FaultKind, elementId: string, now: string): ActionResult {
  if (run.stage !== 'repair') return { run, ok: false, message: run.stage === 'verify' || run.stage === 'complete' ? 'The repair is already done.' : 'Identify the fault before you repair it.' };
  const fault = mission.fault;
  const active = !run.resolvedFaultIds.includes(fault.id);
  const ok = active && kind === fault.kind && missionFaultElements(mission).includes(elementId);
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
