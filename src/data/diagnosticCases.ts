import { PROJECT_MAP } from './projects';
import { applyFaults } from '../sim/repair';
import { cloneCircuit } from '../sim/circuit';
import type { FaultSpec, Probe, RepairMission } from '../sim/types';
import type { DefectKind } from '../lab/microscope';

/**
 * Advanced diagnostic cases. Each case is a repair mission whose faults are
 * injected into a netlist from the project catalogue. The grader never reads a
 * "done" flag: every evidence item is recomputed from the solver (faulty and
 * known-good boards), so a reading only counts if it reflects the real state.
 */

export type CaseInstrument = 'multimeter' | 'scope' | 'microscope' | 'solver';

export type MeasureSpec =
  /** Multimeter DC voltage, AC RMS, or resistance between two pins. */
  | { instrument: 'multimeter'; quantity: 'voltage' | 'resistance'; a: Probe; b: Probe; minDelta: number; unit: string }
  /** Scope peak-to-peak or maximum of one node's transient waveform. */
  | { instrument: 'scope'; quantity: 'vpp' | 'max'; probe: Probe; minDelta: number; unit: string }
  /** Microscope: the stored view must reveal this defect on the target joint or body. */
  | { instrument: 'microscope'; target: { wireId: string } | { componentId: string }; defect: DefectKind }
  /** Solver: a predicted known-good value, checked against the healthy board. */
  | { instrument: 'solver'; quantity: 'voltage' | 'vpp'; a: Probe; b: Probe | null; tolerance: number; unit: string };

export interface EvidenceRequirement {
  id: string;
  title: string;
  prompt: string;
  spec: MeasureSpec;
}

export interface DiagnosticCaseDef {
  id: string;
  order: number;
  device: string;
  customer: string;
  title: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  credits: number;
  xp: number;
  symptom: string;
  projectId: string;
  faults: FaultSpec[];
  verification: RepairMission['verification'];
  requirements: EvidenceRequirement[];
  safetyNote: string;
}

const pin = (componentId: string, name: string): Probe => ({ componentId, pin: name });

export const DIAGNOSTIC_CASE_DEFS: DiagnosticCaseDef[] = [
  {
    id: 'case-divider-open',
    order: 1,
    device: 'Sensor divider board',
    customer: 'Grace · Field lab',
    title: 'Output tap reads zero',
    difficulty: 'Beginner',
    credits: 60,
    xp: 100,
    symptom: 'The supply is correct at 10 V, but the divider output tap reads 0 V and the sensor never wakes up.',
    projectId: 'voltage-divider',
    faults: [{ kind: 'broken-joint', wireId: 'W2', description: 'The joint between the two divider resistors has cracked open.' }],
    verification: { componentId: 'R2', quantity: 'voltage', expected: 5, tolerance: 0.2, unit: 'V' },
    requirements: [
      { id: 'meter-r2', title: 'Multimeter: voltage across R2', prompt: 'Measure the output tap. The lower resistor should carry half of the supply.', spec: { instrument: 'multimeter', quantity: 'voltage', a: pin('R2', '1'), b: pin('R2', '2'), minDelta: 1, unit: 'V' } },
      { id: 'scope-joint', title: 'Microscope: the W2 joint', prompt: 'Inspect the W2 joint. Use raking light and at least ×3 magnification.', spec: { instrument: 'microscope', target: { wireId: 'W2' }, defect: 'cold-joint' } },
      { id: 'solver-r2', title: 'Solver: known-good output', prompt: 'Predict the healthy voltage across R2 from the divider ratio, then check it against the solver.', spec: { instrument: 'solver', quantity: 'voltage', a: pin('R2', '1'), b: pin('R2', '2'), tolerance: 0.2, unit: 'V' } },
    ],
    safetyNote: 'Low-voltage simulation only. Disconnect a real supply before touching any joint.',
  },
  {
    id: 'case-led-resistor-drift',
    order: 2,
    device: 'Indicator LED board',
    customer: 'Ben · Night shift',
    title: 'Indicator is too dim',
    difficulty: 'Beginner',
    credits: 80,
    xp: 120,
    symptom: 'The indicator is barely visible even though the supply and LED are both fine. The LED voltage looks normal.',
    projectId: 'led-circuit',
    faults: [{ kind: 'wrong-value', componentId: 'R1', parameter: 'resistance', value: 33000, description: 'The current-limit resistor has drifted to 100 times its marked value.' }],
    verification: { componentId: 'D1', quantity: 'current', expected: 0.0087, tolerance: 0.002, unit: 'A' },
    requirements: [
      { id: 'meter-r1', title: 'Multimeter: resistance of R1', prompt: 'Read the current-limit resistor. Compare it with its marking (330 Ω).', spec: { instrument: 'multimeter', quantity: 'resistance', a: pin('R1', '1'), b: pin('R1', '2'), minDelta: 1000, unit: 'Ω' } },
      { id: 'solver-led', title: 'Solver: known-good LED voltage', prompt: 'Predict the healthy LED forward voltage at this supply, then compare with the solver.', spec: { instrument: 'solver', quantity: 'voltage', a: pin('D1', '1'), b: pin('D1', '2'), tolerance: 0.1, unit: 'V' } },
    ],
    safetyNote: 'Low-voltage simulation only. Resistors can run hot when they are wrong; let them cool before handling.',
  },
  {
    id: 'case-load-short',
    order: 3,
    device: 'Low-voltage reference board',
    customer: 'Amina · Maker desk',
    title: 'Reference output is dead and warm',
    difficulty: 'Intermediate',
    credits: 100,
    xp: 150,
    symptom: 'The 5 V reference output has fallen to zero and the board is warm. The 12 V input is present.',
    projectId: 'zener-regulator',
    faults: [{ kind: 'short', componentId: 'R2', description: 'The load resistor has failed as a dead short and scorched its body.' }],
    verification: { componentId: 'R2', quantity: 'voltage', expected: 5.11, tolerance: 0.3, unit: 'V' },
    requirements: [
      { id: 'meter-r2', title: 'Multimeter: voltage across R2', prompt: 'Measure the reference output across the load resistor.', spec: { instrument: 'multimeter', quantity: 'voltage', a: pin('R2', '1'), b: pin('R2', '2'), minDelta: 1, unit: 'V' } },
      { id: 'scope-body', title: 'Microscope: the R2 body', prompt: 'Inspect the load resistor body for heat damage (coaxial or ring light, ×1.5 or more).', spec: { instrument: 'microscope', target: { componentId: 'R2' }, defect: 'scorched-body' } },
      { id: 'solver-zener', title: 'Solver: known-good zener voltage', prompt: 'Predict the healthy regulated voltage across the zener, then compare with the solver.', spec: { instrument: 'solver', quantity: 'voltage', a: pin('D1', '2'), b: pin('D1', '1'), tolerance: 0.3, unit: 'V' } },
    ],
    safetyNote: 'Low-voltage simulation only. A shorted load can overheat a real supply: power down before probing.',
  },
  {
    id: 'case-amp-gain-runaway',
    order: 4,
    device: 'Inverting amplifier module',
    customer: 'Noah · Music room',
    title: 'Output clips at the rails',
    difficulty: 'Advanced',
    credits: 150,
    xp: 200,
    symptom: 'A 100 mV sine input gives a flat-topped output that sits on the rails instead of a clean 1 V sine.',
    projectId: 'opamp-inverter',
    faults: [{ kind: 'wrong-value', componentId: 'R2', parameter: 'resistance', value: 47000, description: 'The feedback resistor has drifted to 47 kΩ, raising the gain from −10 to −47 and clipping the output at the rails.' }],
    verification: { componentId: 'U1', pin: 'OUT', quantity: 'rms', expected: 0.7071, tolerance: 0.07, unit: 'V RMS' },
    requirements: [
      { id: 'scope-vpp', title: 'Scope: output peak-to-peak', prompt: 'Capture the output waveform. Clipping shows as a much larger swing than the healthy gain predicts.', spec: { instrument: 'scope', quantity: 'vpp', probe: pin('U1', 'OUT'), minDelta: 1, unit: 'V' } },
      { id: 'scope-peak', title: 'Scope: output peak', prompt: 'Read the highest output level on the scope. A clipped output is held at the rail instead of following the expected 1 V peak.', spec: { instrument: 'scope', quantity: 'max', probe: pin('U1', 'OUT'), minDelta: 1, unit: 'V' } },
      { id: 'solver-vpp', title: 'Solver: known-good output swing', prompt: 'Predict the healthy peak-to-peak output for a −10 gain stage with a 0.1 V sine input, then check it against the solver.', spec: { instrument: 'solver', quantity: 'vpp', a: pin('U1', 'OUT'), b: null, tolerance: 0.2, unit: 'V' } },
    ],
    safetyNote: 'Low-voltage simulation only. The op-amp is modelled; a real module with a clipped output can overheat its supply.',
  },
];
