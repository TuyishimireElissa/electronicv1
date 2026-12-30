import type { LabProgress, Lesson } from '../sim/types';
import { LESSON_MAP } from './lessons';

export type PathwayIcon = 'meter' | 'circuit' | 'bolt' | 'academy' | 'scope' | 'logic' | 'thermal' | 'repair';

export interface LearningPathway {
  id: string;
  title: string;
  summary: string;
  outcome: string;
  icon: PathwayIcon;
  lessonIds: string[];
  projectIds: string[];
}

/**
 * Eight complete, ordered learning domains. Every catalog lesson appears in
 * exactly one pathway; the tests in pathways.test.ts enforce that contract.
 */
export const LEARNING_PATHWAYS: LearningPathway[] = [
  {
    id: 'dc-measurement', title: 'DC, units & measurement', icon: 'meter',
    summary: 'Build a reliable foundation in units, Ohm’s law, networks, and probing.',
    outcome: 'Measure and explain a DC circuit without confusing voltage, current, and resistance.',
    lessonIds: ['units', 'voltage', 'current', 'resistance', 'ohms-law', 'series', 'parallel', 'breadboards', 'measurements'],
    projectIds: ['voltage-divider', 'series-resistors', 'parallel-resistors', 'connector-demo'],
  },
  {
    id: 'passives-transients', title: 'Passives & transients', icon: 'circuit',
    summary: 'Connect capacitors, inductors, time constants, and component variation.',
    outcome: 'Predict RC/RL behavior and quantify tolerance and measurement uncertainty.',
    lessonIds: ['capacitors', 'inductors', 'tolerances', 'uncertainty'],
    projectIds: ['rc-delay', 'rc-discharging', 'lcr-tank', 'voltage-divider'],
  },
  {
    id: 'diodes-semiconductors', title: 'Diodes & semiconductors', icon: 'bolt',
    summary: 'Explore junction conduction, regulation, BJT switching, and MOSFET control.',
    outcome: 'Choose and measure semiconductor behavior while recognizing model boundaries.',
    lessonIds: ['leds', 'diodes', 'zeners', 'transistors', 'mosfets'],
    projectIds: ['led-circuit', 'diode-rectifier', 'zener-regulator', 'transistor-switch'],
  },
  {
    id: 'analog-amplifiers', title: 'Analog & amplification', icon: 'academy',
    summary: 'Use feedback and op-amp topologies to make gain predictable.',
    outcome: 'Calculate closed-loop gain and inspect input, output, and saturation.',
    lessonIds: ['amplifiers', 'feedback', 'opamp-circuits'],
    projectIds: ['opamp-inverter', 'opamp-noninverting', 'audio-amplifier'],
  },
  {
    id: 'signals-filters', title: 'Signals & filters', icon: 'scope',
    summary: 'Read magnitude, phase, cutoff, and frequency response with AC analysis.',
    outcome: 'Interpret a Bode response and verify first-order RC filter behavior.',
    lessonIds: ['filters', 'frequency-response', 'filter-phase'],
    projectIds: ['low-pass-filter', 'high-pass-filter', 'lcr-tank'],
  },
  {
    id: 'digital-timing', title: 'Digital & timing', icon: 'logic',
    summary: 'Combine truth tables, state elements, clocks, timers, and behavioral delay.',
    outcome: 'Build a timing diagram and distinguish ideal logic from vendor timing.',
    lessonIds: ['timers', 'digital-logic', 'logic-gates', 'flip-flops', 'digital-systems', 'propagation-delay'],
    projectIds: ['logic-and', 'logic-or', 'logic-not', 'd-flipflop', 'timer-555'],
  },
  {
    id: 'sensors-temperature', title: 'Sensors & temperature', icon: 'thermal',
    summary: 'Calibrate linear sensors and use the beta equation for temperature-dependent resistance.',
    outcome: 'Predict and verify sensor output at a specified temperature.',
    lessonIds: ['signal-conditioning', 'thermistors', 'temperature-calibration'],
    projectIds: ['temperature-sensor', 'thermistor-divider'],
  },
  {
    id: 'repair-diagnosis', title: 'Repair & PCB diagnosis', icon: 'repair',
    summary: 'Turn symptoms, continuity, and repeated measurements into a verified repair.',
    outcome: 'Isolate faults, justify a hypothesis, and prove recovery against a known-good circuit.',
    lessonIds: ['pcb', 'diagnosis', 'repair-verification'],
    projectIds: ['connector-demo', 'led-circuit'],
  },
];

export interface PathwayStatus {
  completed: number;
  total: number;
  percent: number;
  nextLesson: Lesson;
  complete: boolean;
}

export function pathwayStatus(pathway: LearningPathway, progress: LabProgress): PathwayStatus {
  const lessons = pathway.lessonIds.map((id) => LESSON_MAP[id]).filter((lesson): lesson is Lesson => Boolean(lesson));
  const completed = lessons.filter((lesson) => progress.lessons[lesson.id]?.completed).length;
  const nextLesson = lessons.find((lesson) => !progress.lessons[lesson.id]?.completed) ?? lessons.at(-1);
  if (!nextLesson) throw new Error(`Pathway ${pathway.id} has no lessons.`);
  return {
    completed,
    total: lessons.length,
    percent: lessons.length ? Math.round((completed / lessons.length) * 100) : 0,
    nextLesson,
    complete: completed === lessons.length,
  };
}
