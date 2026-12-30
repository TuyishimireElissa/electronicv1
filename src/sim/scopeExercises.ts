import { makeComponent } from './library';
import { measureSeries, type ChannelMeasurements } from './scopeMeasure';
import { acquireFrame, acquireRecord, probeSignal, type Coupling } from './scopeEngine';
import type { Circuit, ComponentType, Probe } from './types';

/**
 * Guided troubleshooting exercises. Each exercise builds a small circuit on its own; the
 * oscilloscope acquires it in a separate exercise context, so the learner's workbench circuit
 * is never changed. Answer keys are computed from the same solver and measurement functions
 * the scope displays, so they track the simulator rather than a typed constant.
 */

export type ExerciseMeasure = 'frequency' | 'period' | 'duty' | 'vpp' | 'vamp' | 'vmax' | 'vmin' | 'vmean' | 'vrms';

export interface ExerciseProbe {
  label: string;
  probe: Probe;
  coupling: Coupling;
}

export type ExerciseQuestion =
  | {
      kind: 'number';
      id: string;
      prompt: string;
      unit: string;
      /** Probe key in the exercise probes map. */
      probe: string;
      measure: ExerciseMeasure;
      /** Multiplier applied to the measured value before comparison (duty is shown in percent). */
      scale: number;
      tolerance: number;
      hint: string;
    }
  | {
      kind: 'range';
      id: string;
      prompt: string;
      unit: string;
      probe: string;
      /** Acceptable trigger-level window as fractions of the peak-to-peak span, inside the signal. */
      rangeFraction: [number, number];
      hint: string;
    }
  | {
      kind: 'choice';
      id: string;
      prompt: string;
      choices: { value: string; label: string }[];
      answer: string;
      hint: string;
      explain: string;
    };

export interface ScopeExercise {
  id: string;
  title: string;
  difficulty: 'Beginner' | 'Intermediate';
  goal: string;
  steps: string[];
  /** Recommended time/div for the reference readings. */
  timeDiv: number;
  /** Recommended vertical scale so the reference signal fits the screen without overrange. */
  voltsPerDiv: number;
  circuit: Circuit;
  probes: Record<string, ExerciseProbe>;
  questions: ExerciseQuestion[];
}

export interface QuestionResult {
  correct: boolean;
  /** The solver's reading that the answer was compared against (unscaled for range/choice). */
  reading: number | null;
  message: string;
}

export type ExerciseReadings = Record<string, ChannelMeasurements & { levelLow: number; levelHigh: number }>;

class ExerciseBuilder {
  circuit: Circuit;
  private wires = 0;
  constructor(id: string, name: string, description: string) {
    this.circuit = { id, name, description, components: [], wires: [] };
  }
  add(type: ComponentType, refdes: string, params: Record<string, string | number | boolean> = {}, x = 0, y = 0): string {
    const component = makeComponent(type, refdes, refdes, x, y, params);
    this.circuit.components.push(component);
    return refdes;
  }
  wire(from: string, fromPin: string, to: string, toPin: string): void {
    this.wires += 1;
    this.circuit.wires.push({ id: `W${this.wires}`, from: { componentId: from, pin: fromPin }, to: { componentId: to, pin: toPin } });
  }
}

function sourceAndLoad(type: ComponentType, params: Record<string, string | number | boolean>, load: number): Circuit {
  const builder = new ExerciseBuilder('exercise', 'exercise', '');
  builder.add(type, 'V1', params, -120, 0);
  builder.add('resistor', 'R1', { resistance: load }, 60, 0);
  builder.add('ground', 'GND', {}, 0, 120);
  builder.wire('V1', '+', 'R1', '1');
  builder.wire('R1', '2', 'GND', 'GND');
  builder.wire('V1', '-', 'GND', 'GND');
  return builder.circuit;
}

function rectifierCircuit(): Circuit {
  const builder = new ExerciseBuilder('ex-ripple', 'Half-wave rectifier', 'Ripple measurement');
  builder.add('ac-source', 'V1', { amplitude: 5, frequency: 50, offset: 0, waveform: 'sine' }, -160, 0);
  builder.add('diode', 'D1', {}, -40, -40);
  builder.add('resistor', 'R1', { resistance: 1000 }, 80, 0);
  builder.add('capacitor', 'C1', { capacitance: 0.0001 }, 80, 80);
  builder.add('ground', 'GND', {}, 0, 140);
  builder.wire('V1', '+', 'D1', '1');
  builder.wire('D1', '2', 'R1', '1');
  builder.wire('D1', '2', 'C1', '1');
  builder.wire('R1', '2', 'GND', 'GND');
  builder.wire('C1', '2', 'GND', 'GND');
  builder.wire('V1', '-', 'GND', 'GND');
  return builder.circuit;
}

export const SCOPE_EXERCISES: ScopeExercise[] = [
  {
    id: 'rectifier-ripple',
    title: 'Rectifier output: ripple and peak',
    difficulty: 'Beginner',
    goal: 'Read the ripple frequency and peak of a half-wave rectifier, then explain the lower peak.',
    steps: [
      'Choose CH1 and set the probe to the OUT node (R1 pin 1) and the source to V1 +.',
      'Use 5 ms/div, DC coupling and AUTO trigger on a rising edge.',
      'Read the frequency and the maximum value from the measurement readouts.',
    ],
    timeDiv: 0.005,
    voltsPerDiv: 2,
    circuit: rectifierCircuit(),
    probes: {
      out: { label: 'OUT (R1 pin 1)', probe: { componentId: 'R1', pin: '1' }, coupling: 'DC' },
      source: { label: 'V1 +', probe: { componentId: 'V1', pin: '+' }, coupling: 'DC' },
    },
    questions: [
      { kind: 'number', id: 'ripple-frequency', prompt: 'What is the ripple frequency at OUT?', unit: 'Hz', probe: 'out', measure: 'frequency', scale: 1, tolerance: 1, hint: 'A half-wave rectifier produces one output peak per input cycle. Count peaks over time.' },
      { kind: 'number', id: 'output-peak', prompt: 'What is the highest voltage at OUT?', unit: 'V', probe: 'out', measure: 'vmax', scale: 1, tolerance: 0.3, hint: 'Read Vmax from the readouts, not from the peak of the source.' },
      { kind: 'choice', id: 'peak-cause', prompt: 'Why is the peak at OUT lower than the 5 V source peak?', choices: [{ value: 'diode', label: 'The diode forward voltage drop' }, { value: 'resistor', label: 'The load resistor divides the voltage' }, { value: 'capacitor', label: 'The capacitor stores charge' }], answer: 'diode', hint: 'Compare V1 + and OUT on the same time base.', explain: 'A conducting silicon diode drops about 0.7 V, so the peak at OUT is roughly 0.7 V below the source peak.' },
    ],
  },
  {
    id: 'pulse-duty',
    title: 'Pulse train: duty cycle and frequency',
    difficulty: 'Beginner',
    goal: 'Measure the duty cycle and frequency of a 1 kHz pulse train with a 25 % high time.',
    steps: [
      'Probe the pulse node V1 + with CH1 and DC coupling.',
      'Use 0.5 ms/div and rising-edge trigger on the same channel.',
      'Read Duty and Frequency; the duty is the fraction of each cycle spent high.',
    ],
    timeDiv: 0.0005,
    voltsPerDiv: 1,
    circuit: sourceAndLoad('pulse-source', { amplitude: 3.3, offset: 0, frequency: 1000, duty: 25, phase: 0 }, 1000),
    probes: {
      pulse: { label: 'V1 + (pulse)', probe: { componentId: 'V1', pin: '+' }, coupling: 'DC' },
    },
    questions: [
      { kind: 'number', id: 'duty', prompt: 'What is the duty cycle (percent high)?', unit: '%', probe: 'pulse', measure: 'duty', scale: 100, tolerance: 2, hint: 'Duty is high time divided by the period. Use the readout, not the setting.' },
      { kind: 'number', id: 'pulse-frequency', prompt: 'What is the frequency?', unit: 'Hz', probe: 'pulse', measure: 'frequency', scale: 1, tolerance: 5, hint: 'Frequency is the inverse of the period between rising edges.' },
    ],
  },
  {
    id: 'ac-coupling',
    title: 'Signal on a DC offset: AC coupling',
    difficulty: 'Beginner',
    goal: 'Use DC and AC coupling to separate the 2 V bias from the 0.5 V signal riding on it.',
    steps: [
      'Measure with DC coupling first and read the mean level.',
      'Switch CH1 to AC coupling. The offset is removed and the trace centres on zero.',
      'Read Vmax with AC coupling.',
    ],
    timeDiv: 0.0002,
    voltsPerDiv: 1,
    circuit: sourceAndLoad('ac-source', { amplitude: 0.5, offset: 2, frequency: 1000, phase: 0, waveform: 'sine', dc: 0 }, 1000),
    probes: {
      dc: { label: 'V1 + (DC coupled)', probe: { componentId: 'V1', pin: '+' }, coupling: 'DC' },
      ac: { label: 'V1 + (AC coupled)', probe: { componentId: 'V1', pin: '+' }, coupling: 'AC' },
    },
    questions: [
      { kind: 'number', id: 'dc-level', prompt: 'With DC coupling, what is the mean level?', unit: 'V', probe: 'dc', measure: 'vmean', scale: 1, tolerance: 0.05, hint: 'The mean is the DC bias that the offset sets.' },
      { kind: 'number', id: 'ac-peak', prompt: 'With AC coupling, what is the highest value?', unit: 'V', probe: 'ac', measure: 'vmax', scale: 1, tolerance: 0.05, hint: 'AC coupling removes the average. What remains is the signal swing above zero.' },
    ],
  },
  {
    id: 'trigger-level',
    title: 'Trigger a stable display',
    difficulty: 'Intermediate',
    goal: 'Choose a trigger level inside the signal swing so the display locks, then measure the frequency of the locked waveform.',
    steps: [
      'Set the trigger source to CH1 with a rising edge.',
      'Enter a trigger level. A level outside the signal shows NO TRIGGER.',
      'Once triggered, read the frequency.',
    ],
    timeDiv: 0.0002,
    voltsPerDiv: 0.5,
    circuit: sourceAndLoad('ac-source', { amplitude: 1, offset: 0, frequency: 1000, phase: 0, waveform: 'sine', dc: 0 }, 1000),
    probes: {
      sig: { label: 'V1 + (sine)', probe: { componentId: 'V1', pin: '+' }, coupling: 'DC' },
    },
    questions: [
      { kind: 'range', id: 'trigger-in-range', prompt: 'Enter a rising-edge trigger level (V) that lies inside the signal swing.', unit: 'V', probe: 'sig', rangeFraction: [0.1, 0.9], hint: 'A level above the highest sample never triggers. Stay between the minimum and maximum.' },
      { kind: 'number', id: 'triggered-frequency', prompt: 'With the display triggered, what is the frequency?', unit: 'Hz', probe: 'sig', measure: 'frequency', scale: 1, tolerance: 5, hint: 'Frequency is measured from the triggered window. Enable a stable trigger first.' },
    ],
  },
];

export function exerciseById(id: string): ScopeExercise | undefined {
  return SCOPE_EXERCISES.find((exercise) => exercise.id === id);
}

/**
 * Compute reference readings for each probe of an exercise with the scope's own acquisition and
 * framing, using AUTO trigger on the probe at its mid level so the window is stable.
 */
export function exerciseReadings(exercise: ScopeExercise): ExerciseReadings {
  const { record, error } = acquireRecord(exercise.circuit, exercise.timeDiv);
  if (!record) throw new Error(error ?? 'Exercise circuit did not produce samples.');
  const readings: ExerciseReadings = {};
  for (const [key, spec] of Object.entries(exercise.probes)) {
    const signal = probeSignal(exercise.circuit, spec.probe);
    if (!signal || !record.signals[signal]) throw new Error(`Probe ${spec.label} is not on a solved node.`);
    const raw = record.signals[signal]!;
    const span = measureSeries(record.times, raw);
    const level = Number.isFinite(span.vmean) ? span.vmean : 0;
    const channel = { signal, coupling: spec.coupling, attenuation: 1 as const, voltsPerDiv: 1, offsetDiv: 0, enabled: true };
    const trigger = { source: signal, edge: 'rising' as const, level, mode: 'auto' as const };
    const frame = acquireFrame(record, exercise.timeDiv, [channel], trigger);
    const measured = measureSeries(frame.times, frame.channels[0]!.volts);
    const coupled = frame.channels[0]!.volts;
    readings[key] = {
      ...measured,
      levelLow: coupled.length ? Math.min(...coupled) : Number.NaN,
      levelHigh: coupled.length ? Math.max(...coupled) : Number.NaN,
    };
  }
  return readings;
}

/** Grade one answer against the reference readings. Pure: the same inputs always grade the same. */
export function gradeQuestion(question: ExerciseQuestion, answer: string | number, readings: ExerciseReadings, exercise: ScopeExercise): QuestionResult {
  if (question.kind === 'choice') {
    const correct = String(answer) === question.answer;
    return { correct, reading: null, message: correct ? `Correct. ${question.explain}` : `Not quite. ${question.hint}` };
  }
  const value = typeof answer === 'number' ? answer : Number(String(answer).trim());
  if (!Number.isFinite(value)) return { correct: false, reading: null, message: 'Enter a number to check this answer.' };
  const label = exercise.probes[question.probe]?.label ?? question.probe;
  const reading = readings[question.probe];
  if (!reading) return { correct: false, reading: null, message: 'No reading is available for this probe.' };
  if (question.kind === 'range') {
    const low = reading.vmin + question.rangeFraction[0] * reading.vpp;
    const high = reading.vmax - (1 - question.rangeFraction[1]) * reading.vpp;
    const correct = value >= low && value <= high;
    const span = `${reading.vmin.toFixed(2)} to ${reading.vmax.toFixed(2)} V`;
    return correct
      ? { correct, reading: value, message: `Correct. The signal at ${label} swings ${span}, so a level of ${value.toFixed(2)} V crosses on every cycle.` }
      : { correct, reading: value, message: `Not in the usable window. ${label} swings ${span}. ${question.hint}` };
  }
  const measured = reading[question.measure] * question.scale;
  if (!Number.isFinite(measured)) return { correct: false, reading: null, message: `The solver does not show a measurable ${question.measure} at ${label}.` };
  const correct = Math.abs(value - measured) <= question.tolerance;
  const shown = `${measured.toFixed(question.unit === 'Hz' ? 1 : 3)} ${question.unit}`;
  return correct
    ? { correct, reading: measured, message: `Correct. The solver reads ${shown} at ${label}.` }
    : { correct, reading: measured, message: `The solver reads ${shown} at ${label}, outside ±${question.tolerance} ${question.unit}. ${question.hint}` };
}

export function isExerciseComplete(results: Record<string, boolean>, exercise: ScopeExercise): boolean {
  return exercise.questions.every((question) => results[question.id]);
}
