import { getProject } from '../data/projects';
import { buildNetlist, cloneCircuit, getNetForPin } from './circuit';
import { getComponentDefinition, makeComponent } from './library';
import { waveformMetrics } from './measurements';
import { estimateCutoff, frequencyResponseFromAc, logarithmicFrequencies } from './frequency';
import { applyFault } from './repair';
import { getComponentCurrent, getComponentVoltage, getPinVoltage, simulateCircuit } from './solver';
import { componentToleranceRange } from './uncertainty';
import { numericalError, type NumericalErrorReport } from './validation';
import type { Circuit, CircuitComponent, FaultSpec, Lesson, ParamValue, Probe, SimulationResult, Wire } from './types';

type ExperimentKind =
  | 'dc-voltage' | 'dc-current' | 'component-voltage' | 'resistance'
  | 'equivalent-resistance' | 'ac-response' | 'reactance'
  | 'tran-voltage' | 'tran-period' | 'rc-time-constant'
  | 'propagation-delay' | 'divider-tolerance';

interface ExperimentSpec {
  projectId?: string;
  circuit?: () => Circuit;
  kind: ExperimentKind;
  probe?: Probe;
  component?: string;
  components?: [string, string];
  topology?: 'series' | 'parallel';
  input?: Probe;
  output?: Probe;
  frequency?: number;
  frequencies?: number[];
  response?: 'magnitude' | 'phase' | 'cutoff';
  time?: number;
  duration?: number;
  step?: number;
  maxPoints?: number;
  supply?: number;
  threshold?: number;
  updates?: Record<string, Record<string, ParamValue>>;
  fault?: FaultSpec;
  modelNote: string;
}

export interface LessonExperimentResult {
  circuit: Circuit;
  simulation: SimulationResult;
  value: number;
  unit: string;
  label: string;
  detail: string;
  modelNote: string;
  expected: number;
  tolerance: number;
  error: NumericalErrorReport;
  /** Whether the simulated value agrees with the documented calculation target. */
  passed: boolean;
  range?: { minimum: number; maximum: number };
}

const wire = (id: string, from: [string, string], to: [string, string]): Wire => ({
  id, from: { componentId: from[0], pin: from[1] }, to: { componentId: to[0], pin: to[1] },
});
const part = (id: string, type: CircuitComponent['type'], params: Record<string, ParamValue> = {}): CircuitComponent =>
  makeComponent(type, id, id, 0, 0, params);

/** A DC RC charging bench used by the transient and uncertainty courses. */
function rcChargeCircuit(): Circuit {
  return {
    id: 'academy-rc-charge', name: 'Academy · RC charging bench',
    components: [
      part('V1', 'pulse-source', { amplitude: 5, offset: 0, frequency: 1, duty: 99 }), part('R1', 'resistor', { resistance: 1000 }),
      part('C1', 'capacitor', { capacitance: 1e-6, esr: 0 }), part('GND', 'ground'),
    ],
    wires: [
      wire('w1', ['V1', '+'], ['R1', '1']), wire('w2', ['R1', '2'], ['C1', '1']),
      wire('w3', ['C1', '2'], ['GND', 'GND']), wire('w4', ['V1', '-'], ['GND', 'GND']),
    ],
  };
}

/** A non-inverting buffered logic circuit with an explicit editable delay. */
function propagationDelayCircuit(): Circuit {
  return {
    id: 'academy-propagation-delay', name: 'Academy · logic propagation delay',
    components: [
      part('IN', 'pulse-source', { amplitude: 5, offset: 0, frequency: 1000, duty: 50, phase: 180 }),
      part('U1', 'logic-or', { delay: 0.0002 }), part('R1', 'resistor', { resistance: 1000 }), part('GND', 'ground'),
    ],
    wires: [
      wire('w1', ['IN', '+'], ['U1', 'A']), wire('w2', ['IN', '-'], ['GND', 'GND']),
      wire('w3', ['U1', 'Y'], ['R1', '1']), wire('w4', ['R1', '2'], ['GND', 'GND']),
      wire('w5', ['U1', 'B'], ['GND', 'GND']),
    ],
  };
}

/** A small MOSFET bias bench; the gate-source voltage is the measured quantity. */
function mosfetBiasCircuit(): Circuit {
  return {
    id: 'academy-mosfet-bias', name: 'Academy · MOSFET gate bias',
    components: [
      part('V1', 'dc-source', { voltage: 5 }), part('V2', 'dc-source', { voltage: 2 }),
      part('R1', 'resistor', { resistance: 1000 }), part('Q1', 'mosfet-n'), part('GND', 'ground'),
    ],
    wires: [
      wire('w1', ['V1', '+'], ['R1', '1']), wire('w2', ['R1', '2'], ['Q1', 'D']),
      wire('w3', ['Q1', 'S'], ['GND', 'GND']), wire('w4', ['V2', '+'], ['Q1', 'G']),
      wire('w5', ['V2', '-'], ['GND', 'GND']), wire('w6', ['V1', '-'], ['GND', 'GND']),
    ],
  };
}

/** A 1 mA diode bias makes the forward voltage directly measurable at DC. */
function diodeBiasCircuit(): Circuit {
  return {
    id: 'academy-diode-bias', name: 'Academy · diode forward bias',
    components: [part('I1', 'current-source', { current: 0.001 }), part('D1', 'diode'), part('GND', 'ground')],
    wires: [
      wire('w1', ['I1', '+'], ['D1', '2']), wire('w2', ['I1', '-'], ['D1', '1']),
      wire('w3', ['D1', '2'], ['GND', 'GND']),
    ],
  };
}

const rcCorner = 1 / (2 * Math.PI * 1000 * 1e-6);
const filterSweep = logarithmicFrequencies(10, 10000, 100);
const acInput = (id = 'VIN'): Probe => ({ componentId: id, pin: '+' });
const acOutput = (id: string, pin = 'OUT'): Probe => ({ componentId: id, pin });
const model = {
  dc: 'Educational DC operating-point model; component behavior is idealized unless the inspector says otherwise.',
  ac: 'Small-signal complex-AC model linearized around the solved DC operating point; not a vendor frequency model.',
  transient: 'Finite-timestep educational transient model; numerical resolution and ideal component behavior limit accuracy.',
};

/** Every course entry identifies an actual simulation and a measured quantity. */
const SPECS: Record<string, ExperimentSpec> = {
  units: { projectId: 'voltage-divider', kind: 'resistance', component: 'R1', modelNote: model.dc },
  voltage: { projectId: 'voltage-divider', kind: 'dc-voltage', probe: { componentId: 'V1', pin: '+' }, modelNote: model.dc },
  current: { projectId: 'led-circuit', kind: 'dc-current', component: 'D1', modelNote: model.dc },
  resistance: { projectId: 'series-resistors', kind: 'equivalent-resistance', components: ['R1', 'R2'], topology: 'series', modelNote: model.dc },
  'ohms-law': { projectId: 'voltage-divider', kind: 'dc-current', component: 'R1', modelNote: model.dc },
  series: { projectId: 'series-resistors', kind: 'equivalent-resistance', components: ['R1', 'R2'], topology: 'series', modelNote: model.dc },
  parallel: { projectId: 'parallel-resistors', kind: 'equivalent-resistance', components: ['R1', 'R2'], topology: 'parallel', modelNote: model.dc },
  breadboards: { projectId: 'connector-demo', kind: 'resistance', component: 'CN1', modelNote: model.dc },
  leds: { projectId: 'led-circuit', kind: 'component-voltage', component: 'D1', modelNote: model.dc },
  measurements: { projectId: 'voltage-divider', kind: 'dc-voltage', probe: { componentId: 'R1', pin: '2' }, modelNote: model.dc },
  capacitors: { circuit: rcChargeCircuit, kind: 'tran-voltage', probe: { componentId: 'C1', pin: '1' }, time: 0.005, duration: 0.005, step: 0.00001, maxPoints: 500, modelNote: model.transient },
  inductors: { projectId: 'lcr-tank', kind: 'reactance', component: 'L1', frequency: 1591.55, modelNote: model.ac },
  diodes: { circuit: diodeBiasCircuit, kind: 'component-voltage', component: 'D1', modelNote: 'Educational soft-knee diode biased with a simulated 1 mA test current; not a vendor curve.' },
  zeners: { projectId: 'zener-regulator', kind: 'dc-voltage', probe: { componentId: 'D1', pin: '2' }, modelNote: model.dc },
  transistors: { projectId: 'transistor-switch', kind: 'dc-voltage', probe: { componentId: 'Q1', pin: 'B' }, modelNote: 'Simplified temperature-dependent BJT model; no vendor charge-storage or parasitic timing.' },
  mosfets: { circuit: mosfetBiasCircuit, kind: 'dc-voltage', probe: { componentId: 'Q1', pin: 'G' }, modelNote: 'Ideal long-channel MOSFET bias bench; threshold and square-law behavior are educational approximations.' },
  amplifiers: { projectId: 'opamp-inverter', kind: 'ac-response', input: acInput(), output: acOutput('U1'), frequency: 1000, response: 'magnitude', modelNote: model.ac },
  filters: { projectId: 'low-pass-filter', kind: 'ac-response', input: acInput('V1'), output: acOutput('C1', '1'), frequencies: filterSweep, response: 'cutoff', modelNote: model.ac },
  timers: { projectId: 'timer-555', kind: 'tran-period', probe: { componentId: 'U1', pin: 'OUT' }, duration: 0.02, step: 0.00001, maxPoints: 2000, modelNote: 'Behavioral timer output; external RC components do not implicitly set its frequency.' },
  'digital-logic': { projectId: 'logic-and', kind: 'dc-voltage', probe: { componentId: 'U1', pin: 'Y' }, updates: { S1: { closed: true }, S2: { closed: true } }, modelNote: model.dc },
  'logic-gates': { projectId: 'logic-or', kind: 'dc-voltage', probe: { componentId: 'U1', pin: 'Y' }, updates: { S1: { closed: true }, S2: { closed: true } }, modelNote: model.dc },
  'flip-flops': { projectId: 'd-flipflop', kind: 'tran-voltage', probe: { componentId: 'U1', pin: 'Q' }, time: 0.101, duration: 0.22, step: 0.0005, maxPoints: 440, updates: { S1: { closed: true } }, modelNote: 'Ideal positive-edge state element; setup/hold and vendor timing are not modeled.' },
  feedback: { projectId: 'opamp-inverter', kind: 'ac-response', input: acInput(), output: acOutput('U1'), frequency: 1000, response: 'magnitude', modelNote: model.ac },
  'opamp-circuits': { projectId: 'opamp-noninverting', kind: 'ac-response', input: acInput(), output: acOutput('U1'), frequency: 1000, response: 'magnitude', modelNote: model.ac },
  'frequency-response': { projectId: 'low-pass-filter', kind: 'ac-response', input: acInput('V1'), output: acOutput('C1', '1'), frequency: rcCorner, response: 'magnitude', modelNote: model.ac },
  'signal-conditioning': { projectId: 'temperature-sensor', kind: 'dc-voltage', probe: { componentId: 'U1', pin: 'OUT' }, modelNote: 'Ideal linear sensor output from the solved operating point.' },
  'digital-systems': { projectId: 'd-flipflop', kind: 'tran-voltage', probe: { componentId: 'U1', pin: 'Qbar' }, time: 0.101, duration: 0.22, step: 0.0005, maxPoints: 440, updates: { S1: { closed: true } }, modelNote: 'Sequential state is measured from the simulated transient waveform.' },
  pcb: { projectId: 'connector-demo', kind: 'resistance', component: 'CN1', modelNote: model.dc },
  diagnosis: { projectId: 'led-circuit', kind: 'dc-current', component: 'D1', fault: { kind: 'open', componentId: 'R1', description: 'Open the series resistor for the diagnostic experiment.' }, modelNote: 'The experiment simulates the declared open fault; it does not reveal a repair mission answer.' },
  tolerances: { projectId: 'voltage-divider', kind: 'divider-tolerance', probe: { componentId: 'R1', pin: '2' }, modelNote: 'Nominal and four resistor-tolerance corners are separate DC simulations, not fabricated meter readings.' },
  uncertainty: { circuit: rcChargeCircuit, kind: 'rc-time-constant', probe: { componentId: 'C1', pin: '1' }, time: 0.001, supply: 5, duration: 0.002, step: 0.00001, maxPoints: 200, modelNote: 'Time constant inferred from a simulated RC voltage sample; numerical and model uncertainty remain.' },
  'repair-verification': { projectId: 'led-circuit', kind: 'dc-current', component: 'D1', modelNote: 'Healthy reference current from a fresh DC simulation.' },
  'filter-phase': { projectId: 'high-pass-filter', kind: 'ac-response', input: acInput('V1'), output: acOutput('R1', '1'), frequency: rcCorner, response: 'phase', modelNote: model.ac },
  'propagation-delay': { circuit: propagationDelayCircuit, kind: 'propagation-delay', input: { componentId: 'IN', pin: '+' }, output: { componentId: 'U1', pin: 'Y' }, duration: 0.002, step: 0.000005, maxPoints: 400, threshold: 2.5, modelNote: 'Sampled zero-order-held behavioral delay; not a vendor propagation-delay specification.' },
  thermistors: { projectId: 'thermistor-divider', kind: 'dc-voltage', probe: { componentId: 'RT1', pin: '1' }, updates: { RT1: { temperature: 85 } }, modelNote: 'Beta-equation NTC thermistor at 85 °C in a solved resistive divider; not a vendor R-T curve.' },
  'temperature-calibration': { projectId: 'temperature-sensor', kind: 'dc-voltage', probe: { componentId: 'U1', pin: 'OUT' }, updates: { U1: { temperature: 85, scale: 0.05 } }, modelNote: 'Ideal affine temperature sensor V = offset + scale × temperature; supply pins are high impedance.' },
};

function specFor(lesson: Lesson): ExperimentSpec | undefined { return SPECS[lesson.id]; }
export function hasLessonExperiment(lesson: Lesson): boolean { return Boolean(specFor(lesson)); }

function prepareCircuit(lesson: Lesson, spec: ExperimentSpec): Circuit {
  const project = spec.projectId ? getProject(spec.projectId) : getProject(lesson.demoProjectId);
  if (!spec.circuit && !project) throw new Error(`Experiment project ${spec.projectId ?? lesson.demoProjectId} is unavailable.`);
  let circuit = cloneCircuit(spec.circuit ? spec.circuit() : project!.circuit);
  for (const [componentId, params] of Object.entries(spec.updates ?? {})) {
    const component = circuit.components.find((candidate) => candidate.id === componentId);
    if (component) component.params = { ...component.params, ...params };
  }
  if (spec.fault) circuit = applyFault(circuit, spec.fault);
  return circuit;
}

export function getLessonExperimentCircuit(lesson: Lesson): Circuit | undefined {
  const spec = specFor(lesson);
  return spec ? prepareCircuit(lesson, spec) : undefined;
}

function assertSolved(result: SimulationResult): SimulationResult {
  const errors = result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
  if (errors.length) throw new Error(errors.map((diagnostic) => diagnostic.message).join(' '));
  return result;
}

function sampleAt(times: number[], values: number[], target: number): number {
  if (!times.length || times.length !== values.length) return Number.NaN;
  let best = 0;
  for (let index = 1; index < times.length; index += 1) {
    if (Math.abs(times[index] - target) < Math.abs(times[best] - target)) best = index;
  }
  return values[best] ?? Number.NaN;
}

function risingEdgeTime(times: number[], values: number[], threshold: number): number {
  for (let index = 1; index < values.length; index += 1) {
    if (values[index - 1] < threshold && values[index] >= threshold) {
      const fraction = (threshold - values[index - 1]) / (values[index] - values[index - 1] || 1);
      return times[index - 1] + fraction * (times[index] - times[index - 1]);
    }
  }
  return Number.NaN;
}

function transientSignals(result: SimulationResult, probe: Probe): { times: number[]; values: number[] } {
  return { times: result.transient?.times ?? [], values: result.transient?.signals[`pin:${probe.componentId}:${probe.pin}`] ?? [] };
}

function finish(lesson: Lesson, circuit: Circuit, simulation: SimulationResult, value: number, unit: string, label: string, detail: string, modelNote: string, range?: { minimum: number; maximum: number }): LessonExperimentResult {
  const expected = lesson.measurement.expected;
  const tolerance = lesson.measurement.tolerance;
  const error = numericalError(value, expected, tolerance);
  const passed = error.withinTolerance && (!range || (Number.isFinite(range.minimum) && Number.isFinite(range.maximum)));
  return { circuit, simulation, value, unit, label, detail, modelNote, expected, tolerance, error, passed, range };
}

function resistanceFromSimulation(circuit: Circuit, simulation: SimulationResult, componentId: string): number {
  const voltage = Math.abs(getComponentVoltage(simulation, circuit, componentId));
  const current = Math.abs(getComponentCurrent(simulation, componentId));
  return current > 1e-12 ? voltage / current : Number.NaN;
}

function equivalentResistance(circuit: Circuit, simulation: SimulationResult, ids: [string, string], topology: 'series' | 'parallel'): number {
  const [first, second] = ids;
  const firstCurrent = Math.abs(getComponentCurrent(simulation, first));
  const secondCurrent = Math.abs(getComponentCurrent(simulation, second));
  const firstVoltage = Math.abs(getComponentVoltage(simulation, circuit, first));
  const secondVoltage = Math.abs(getComponentVoltage(simulation, circuit, second));
  if (topology === 'parallel') {
    // Parallel branches share voltage; their currents add. This also works
    // when both branch currents happen to be equal.
    const denominator = firstCurrent + secondCurrent;
    return denominator > 1e-12 ? (firstVoltage + secondVoltage) / 2 / denominator : Number.NaN;
  }
  // Series branches share current; their voltage drops add.
  const denominator = (firstCurrent + secondCurrent) / 2;
  return denominator > 1e-12 ? (firstVoltage + secondVoltage) / denominator : Number.NaN;
}

function reactanceFromAc(circuit: Circuit, simulation: SimulationResult, componentId: string): number {
  const component = circuit.components.find((candidate) => candidate.id === componentId);
  const point = simulation.ac?.points[0];
  if (!component || !point) return Number.NaN;
  const definition = getComponentDefinition(component.type);
  const netlist = buildNetlist(circuit);
  const first = getNetForPin(netlist, { componentId, pin: definition.pins[0].name });
  const second = getNetForPin(netlist, { componentId, pin: definition.pins[1].name });
  const polar = (net: string | undefined) => {
    if (!net) return undefined;
    if (net === '0') return { re: 0, im: 0 };
    const node = point.nodes[net];
    if (!node) return undefined;
    const radians = node.phase * Math.PI / 180;
    return { re: node.magnitude * Math.cos(radians), im: node.magnitude * Math.sin(radians) };
  };
  const voltageA = polar(first);
  const voltageB = polar(second);
  const current = point.branchCurrents[componentId]?.magnitude ?? Number.NaN;
  if (!voltageA || !voltageB || !(current > 1e-12)) return Number.NaN;
  // Subtract the complex terminal phasors, then divide |V| by |I|.
  return Math.hypot(voltageA.re - voltageB.re, voltageA.im - voltageB.im) / current;
}

function runDividerTolerance(lesson: Lesson, spec: ExperimentSpec, circuit: Circuit): LessonExperimentResult {
  if (!spec.probe) throw new Error('Divider experiment requires a probe.');
  const r1 = circuit.components.find((component) => component.id === 'R1');
  const r2 = circuit.components.find((component) => component.id === 'R2');
  if (!r1 || !r2) throw new Error('Divider experiment requires R1 and R2.');
  const first = componentToleranceRange(r1, 'resistance');
  const second = componentToleranceRange(r2, 'resistance');
  const nominal = assertSolved(simulateCircuit(circuit, { analysis: 'dc' }));
  const corners: number[] = [];
  for (const a of [first.minimum, first.maximum]) for (const b of [second.minimum, second.maximum]) {
    const corner = cloneCircuit(circuit);
    corner.components.find((component) => component.id === 'R1')!.params.resistance = a;
    corner.components.find((component) => component.id === 'R2')!.params.resistance = b;
    const result = assertSolved(simulateCircuit(corner, { analysis: 'dc' }));
    corners.push(getPinVoltage(result, corner, spec.probe));
  }
  if (corners.some((value) => !Number.isFinite(value))) throw new Error('A tolerance-corner simulation did not produce a finite reading.');
  const value = getPinVoltage(nominal, circuit, spec.probe);
  const range = { minimum: Math.min(...corners), maximum: Math.max(...corners) };
  return finish(lesson, circuit, nominal, value, 'V', 'Simulated divider midpoint', `Nominal ${value.toFixed(4)} V; four simulated tolerance corners span ${range.minimum.toFixed(4)}–${range.maximum.toFixed(4)} V.`, spec.modelNote, range);
}

export function runLessonExperiment(lesson: Lesson): LessonExperimentResult {
  const spec = specFor(lesson);
  if (!spec) throw new Error(`No simulation experiment is configured for ${lesson.id}.`);
  const circuit = prepareCircuit(lesson, spec);
  if (spec.kind === 'divider-tolerance') return runDividerTolerance(lesson, spec, circuit);

  if (['dc-voltage', 'dc-current', 'component-voltage', 'resistance', 'equivalent-resistance'].includes(spec.kind)) {
    const simulation = assertSolved(simulateCircuit(circuit, { analysis: 'dc' }));
    let value = Number.NaN;
    let unit = 'V';
    let label = 'Simulated DC voltage';
    if (spec.kind === 'dc-voltage') {
      if (!spec.probe) throw new Error('DC voltage experiment requires a probe.');
      value = getPinVoltage(simulation, circuit, spec.probe);
    } else if (spec.kind === 'dc-current') {
      if (!spec.component) throw new Error('DC current experiment requires a component.');
      value = Math.abs(getComponentCurrent(simulation, spec.component)); unit = 'A'; label = 'Simulated DC current';
    } else if (spec.kind === 'component-voltage') {
      if (!spec.component) throw new Error('Component voltage experiment requires a component.');
      value = Math.abs(getComponentVoltage(simulation, circuit, spec.component)); label = 'Simulated component voltage';
    } else if (spec.kind === 'resistance') {
      if (!spec.component) throw new Error('Resistance experiment requires a component.');
      value = resistanceFromSimulation(circuit, simulation, spec.component); unit = 'Ω'; label = 'Simulated resistance';
    } else {
      if (!spec.components) throw new Error('Equivalent resistance experiment requires two components.');
      if (!spec.topology) throw new Error('Equivalent resistance experiment requires a declared topology.');
      value = equivalentResistance(circuit, simulation, spec.components, spec.topology); unit = 'Ω'; label = 'Simulated equivalent resistance';
    }
    return finish(lesson, circuit, simulation, value, unit, label, `Fresh DC operating-point simulation${spec.component ? ` with ${spec.component}` : ''} measurement.`, spec.modelNote);
  }

  if (spec.kind === 'ac-response') {
    if (!spec.input || !spec.output) throw new Error('AC experiment requires input and output probes.');
    const frequencies = spec.frequencies?.length ? spec.frequencies : [spec.frequency ?? 1000];
    const simulation = assertSolved(simulateCircuit(circuit, { analysis: 'ac', frequencies }));
    const response = frequencyResponseFromAc(circuit, simulation, spec.input, spec.output);
    const point = response[0];
    const value = spec.response === 'cutoff' ? estimateCutoff(response) : spec.response === 'phase' ? point?.phase : point?.magnitude;
    const unit = spec.response === 'phase' ? '°' : spec.response === 'cutoff' ? 'Hz' : 'V/V';
    return finish(lesson, circuit, simulation, value ?? Number.NaN, unit, spec.response === 'cutoff' ? 'Simulated cutoff frequency' : `Simulated AC ${spec.response}`, `Complex-AC response from ${frequencies.length} requested frequency point${frequencies.length === 1 ? '' : 's'}.`, spec.modelNote);
  }

  if (spec.kind === 'reactance') {
    if (!spec.component || !spec.frequency) throw new Error('Reactance experiment requires a component and frequency.');
    const simulation = assertSolved(simulateCircuit(circuit, { analysis: 'ac', frequencies: [spec.frequency] }));
    const value = reactanceFromAc(circuit, simulation, spec.component);
    return finish(lesson, circuit, simulation, value, 'Ω', 'Simulated impedance magnitude', `AC branch voltage and current at ${spec.frequency} Hz.`, spec.modelNote);
  }

  if (!spec.probe && spec.kind !== 'propagation-delay') throw new Error('Transient experiment requires a probe.');
  const simulation = assertSolved(simulateCircuit(circuit, { analysis: 'tran', duration: spec.duration ?? 0.005, step: spec.step, maxPoints: spec.maxPoints ?? 800 }));
  if (spec.kind === 'propagation-delay') {
    if (!spec.input || !spec.output) throw new Error('Delay experiment requires input and output probes.');
    const input = transientSignals(simulation, spec.input);
    const output = transientSignals(simulation, spec.output);
    const inputEdge = risingEdgeTime(input.times, input.values, spec.threshold ?? 2.5);
    const outputEdge = risingEdgeTime(output.times, output.values, spec.threshold ?? 2.5);
    const value = outputEdge - inputEdge;
    return finish(lesson, circuit, simulation, value, 's', 'Simulated propagation delay', `Input rising edge ${inputEdge.toFixed(7)} s; output rising edge ${outputEdge.toFixed(7)} s.`, spec.modelNote);
  }

  const probe = spec.probe!;
  const signal = transientSignals(simulation, probe);
  if (spec.kind === 'tran-period') {
    const value = waveformMetrics(signal.times, signal.values).period;
    return finish(lesson, circuit, simulation, value, 's', 'Simulated waveform period', `Period extracted from ${signal.values.length} simulated output samples.`, spec.modelNote);
  }
  if (spec.kind === 'rc-time-constant') {
    const time = spec.time ?? 0.001;
    const voltage = sampleAt(signal.times, signal.values, time);
    const supply = spec.supply ?? 5;
    const fraction = voltage / supply;
    const value = fraction > 0 && fraction < 1 ? -time / Math.log(1 - fraction) : Number.NaN;
    return finish(lesson, circuit, simulation, value, 's', 'Simulated RC time constant', `Capacitor voltage ${voltage.toFixed(6)} V at ${time * 1000} ms; τ inferred from the RC charging equation.`, spec.modelNote);
  }
  const time = spec.time ?? signal.times.at(-1) ?? 0;
  const value = sampleAt(signal.times, signal.values, time);
  return finish(lesson, circuit, simulation, value, 'V', 'Simulated transient voltage', `Nearest transient sample at ${time * 1000} ms.`, spec.modelNote);
}
