import { getComponentDefinition } from './library';
import { junctionTemperatureFactor, junctionThermalVoltage, linearTemperatureSensor, thermistorResistance } from './thermal';
import { buildNetlist, cloneCircuit, componentVoltage, getNetForPin, parseEngineering, pinKey, validateCircuit, type Netlist } from './circuit';
import type {
  AcPoint, AcResult, Circuit, CircuitComponent, Diagnostic, OperatingPoint, PinRef, SimulationOptions, SimulationResult,
  TransientResult,
} from './types';

const GMIN = 1e-12;
const MAX_ITERATIONS = 100;
const LOGIC_TYPES = new Set(['logic-and', 'logic-or', 'logic-not', 'logic-xor', 'logic-nand', 'logic-nor']);

export class CircuitSimulationError extends Error {
  diagnostics: Diagnostic[];
  constructor(message: string, diagnostics: Diagnostic[] = []) {
    super(message);
    this.name = 'CircuitSimulationError';
    this.diagnostics = diagnostics;
  }
}

type Mode = 'dc' | 'tran' | 'ac' | 'initial';
type BranchKind = 'voltage' | 'inductor' | 'capacitor' | 'opamp' | 'logic' | 'dff-q' | 'dff-qbar' | 'timer' | 'sensor' | 'usb';

interface BranchSpec {
  key: string;
  component: CircuitComponent;
  kind: BranchKind;
  plus: PinRef;
  minus?: PinRef;
}

interface CapacitorState { v: number; i: number }
interface InductorState { v: number; i: number }
interface LogicSample { time: number; a: boolean; b: boolean }
interface PreviousState {
  x: number[];
  nodeVoltages: Record<string, number>;
  capacitors: Record<string, CapacitorState>;
  inductors: Record<string, InductorState>;
  digitalStates: Record<string, boolean>;
  /** Last solved op-amp output used by the optional transient slew limit. */
  opampOutputs: Record<string, number>;
  /** Zero-order-held logic input samples used by optional transient delays. */
  logicHistory: Record<string, LogicSample[]>;
}

interface System {
  circuit: Circuit;
  netlist: Netlist;
  mode: Mode;
  time: number;
  frequency: number;
  previous: PreviousState;
  nodeIndex: Map<string, number>;
  branchIndex: Map<string, number>;
  branches: BranchSpec[];
  size: number;
  A: number[][];
  b: number[];
  opampSaturation: boolean;
}

interface SolvedSystem {
  system: System;
  x: number[];
  point: OperatingPoint;
}

const zeros = (size: number): number[] => Array.from({ length: size }, () => 0);
const matrix = (size: number): number[][] => Array.from({ length: size }, () => zeros(size));
const numberParam = (component: CircuitComponent, key: string, fallback = 0): number => {
  const value = parseEngineering(component.params[key]);
  return Number.isFinite(value) ? value : fallback;
};
const booleanParam = (component: CircuitComponent, key: string, fallback = false): boolean => {
  const value = component.params[key];
  return typeof value === 'boolean' ? value : fallback;
};
const stringParam = (component: CircuitComponent, key: string, fallback = ''): string => typeof component.params[key] === 'string' ? String(component.params[key]) : fallback;
const ref = (component: CircuitComponent, pin: string): PinRef => ({ componentId: component.id, pin });

function makePrevious(circuit: Circuit, netlist: Netlist): PreviousState {
  return { x: [], nodeVoltages: {}, capacitors: {}, inductors: {}, digitalStates: Object.fromEntries(circuit.components.filter((component) => component.type === 'd-flipflop').map((component) => [component.id, booleanParam(component, 'state')])), opampOutputs: {}, logicHistory: {} };
}

function branchSpecs(circuit: Circuit, mode: Mode): BranchSpec[] {
  const specs: BranchSpec[] = [];
  for (const component of circuit.components) {
    const add = (key: string, kind: BranchKind, plusPin: string, minusPin?: string) => specs.push({
      key, kind, component, plus: ref(component, plusPin), minus: minusPin ? ref(component, minusPin) : undefined,
    });
    switch (component.type) {
      case 'dc-source': case 'ac-source': case 'pulse-source': add('main', 'voltage', '+', '-'); break;
      case 'usb': add('main', 'usb', 'VBUS', 'GND'); break;
      case 'inductor': add('main', 'inductor', '1', '2'); break;
      case 'capacitor': if (mode !== 'dc') add('main', 'capacitor', '1', '2'); break;
      case 'opamp': add('main', 'opamp', 'OUT'); break;
      case 'd-flipflop':
        add('Q', 'dff-q', 'Q');
        add('Qbar', 'dff-qbar', 'Qbar');
        break;
      case 'timer-555': add('main', 'timer', 'OUT'); break;
      case 'temperature-sensor': add('main', 'sensor', 'OUT'); break;
      default:
        if (LOGIC_TYPES.has(component.type)) add('main', 'logic', 'Y');
    }
  }
  return specs;
}

function waveformValue(component: CircuitComponent, time: number, mode: Mode): number {
  const enabled = booleanParam(component, 'enabled', true);
  if (!enabled) return 0;
  const amplitude = numberParam(component, 'amplitude', numberParam(component, 'voltage', 0));
  const offset = numberParam(component, 'offset', 0);
  const frequency = Math.max(1e-9, numberParam(component, 'frequency', 1000));
  const phase = (numberParam(component, 'phase', 0) * Math.PI) / 180;
  const angle = 2 * Math.PI * frequency * time + phase;
  if (component.type === 'dc-source') return numberParam(component, 'voltage', 0);
  if (component.type === 'usb') return numberParam(component, 'voltage', 5);
  if (component.type === 'ac-source') {
    if (mode === 'dc') return numberParam(component, 'dc', offset);
    if (mode === 'ac') return amplitude * Math.cos(phase);
    const waveform = stringParam(component, 'waveform', 'sine');
    const cycle = ((angle / (2 * Math.PI)) % 1 + 1) % 1;
    if (waveform === 'square') return offset + (cycle < 0.5 ? amplitude : -amplitude);
    if (waveform === 'triangle') return offset + amplitude * (4 * Math.abs(cycle - 0.5) - 1);
    return offset + amplitude * Math.sin(angle);
  }
  if (component.type === 'pulse-source') {
    if (mode === 'dc') return offset;
    if (mode === 'ac') return amplitude * Math.cos(phase);
    const duty = Math.min(99, Math.max(1, numberParam(component, 'duty', 50))) / 100;
    const cycle = ((angle / (2 * Math.PI)) % 1 + 1) % 1;
    return offset + (cycle < duty ? amplitude : 0);
  }
  return 0;
}

function resistanceOf(component: CircuitComponent, time = 0, mode: Mode = 'dc'): number {
  if (booleanParam(component, 'open')) return Number.POSITIVE_INFINITY;
  if (booleanParam(component, 'short')) return 0.001;
  if (component.type === 'switch') {
    const contactResistance = Math.max(1e-6, numberParam(component, 'resistance', 0.05));
    const period = numberParam(component, 'period', 0);
    // DC and small-signal AC retain the manual operating point. Transient
    // analysis samples a piecewise-constant contact state at each time point.
    if ((mode === 'tran' || mode === 'initial') && Number.isFinite(period) && period > 0) {
      const duty = Math.min(100, Math.max(0, numberParam(component, 'duty', 50))) / 100;
      const phase = numberParam(component, 'phase', 0);
      const cycle = ((time / period - phase) % 1 + 1) % 1;
      return cycle < duty ? contactResistance : Number.POSITIVE_INFINITY;
    }
    return booleanParam(component, 'closed', true) ? contactResistance : Number.POSITIVE_INFINITY;
  }
  if (component.type === 'fuse') return booleanParam(component, 'blown') ? Number.POSITIVE_INFINITY : Math.max(1e-6, numberParam(component, 'resistance', 0.1));
  if (component.type === 'thermistor') {
    const r25 = Math.max(1e-9, numberParam(component, 'resistance', 10000));
    const beta = numberParam(component, 'beta', 3950);
    return thermistorResistance(r25, beta, numberParam(component, 'temperature', 25));
  }
  return Math.max(1e-9, numberParam(component, 'resistance', component.type === 'resistor' ? 1000 : 1));
}

function addConductance(system: System, a: string | undefined, b: string | undefined, conductance: number): void {
  if (!Number.isFinite(conductance) || conductance === 0) return;
  const ai = a ? system.nodeIndex.get(a) : undefined;
  const bi = b ? system.nodeIndex.get(b) : undefined;
  if (ai !== undefined) system.A[ai][ai] += conductance;
  if (bi !== undefined) system.A[bi][bi] += conductance;
  if (ai !== undefined && bi !== undefined) {
    system.A[ai][bi] -= conductance;
    system.A[bi][ai] -= conductance;
  }
}

function addCurrentSource(system: System, a: string | undefined, b: string | undefined, current: number): void {
  // Current leaves terminal a and enters terminal b.
  const ai = a ? system.nodeIndex.get(a) : undefined;
  const bi = b ? system.nodeIndex.get(b) : undefined;
  if (ai !== undefined) system.b[ai] -= current;
  if (bi !== undefined) system.b[bi] += current;
}

function netOf(system: System, pin: PinRef | undefined): string | undefined {
  if (!pin) return undefined;
  return system.netlist.pinNets[pinKey(pin)];
}

function addBranchKCL(system: System, spec: BranchSpec, branch: number): void {
  const plus = system.nodeIndex.get(netOf(system, spec.plus) ?? '');
  const minus = system.nodeIndex.get(netOf(system, spec.minus) ?? '');
  if (plus !== undefined) system.A[plus][branch] += 1;
  if (minus !== undefined) system.A[minus][branch] -= 1;
}

function addBranchVoltageEquation(system: System, spec: BranchSpec, branch: number, value: number): void {
  const plus = system.nodeIndex.get(netOf(system, spec.plus) ?? '');
  const minus = system.nodeIndex.get(netOf(system, spec.minus) ?? '');
  if (plus !== undefined) system.A[branch][plus] += 1;
  if (minus !== undefined) system.A[branch][minus] -= 1;
  system.b[branch] = value;
}

function createSystem(circuit: Circuit, netlist: Netlist, mode: Mode, time: number, previous: PreviousState, frequency = 1000): System {
  const nodeIndex = new Map<string, number>();
  netlist.nodes.forEach((node, index) => nodeIndex.set(node, index));
  const branches = branchSpecs(circuit, mode);
  const branchIndex = new Map<string, number>();
  branches.forEach((spec, index) => branchIndex.set(`${spec.component.id}:${spec.key}`, nodeIndex.size + index));
  const size = nodeIndex.size + branches.length;
  const system: System = { circuit, netlist, mode, time, frequency, previous, nodeIndex, branchIndex, branches, size, A: matrix(size), b: zeros(size), opampSaturation: true };

  // A tiny conductance to ground is the usual SPICE gmin stabilization. It
  // makes disconnected nodes solvable while remaining five orders of magnitude
  // below ordinary educational circuit currents.
  for (const index of nodeIndex.values()) system.A[index][index] += GMIN;

  for (const component of circuit.components) {
    const definition = getComponentDefinition(component.type);
    const net = (pin: string) => netlist.pinNets[pinKey(ref(component, pin))];
    switch (component.type) {
      case 'resistor': case 'connector': case 'switch': case 'fuse': case 'thermistor': case 'speaker': case 'lamp': {
        const resistance = resistanceOf(component, time, mode);
        addConductance(system, net('1'), net('2'), Number.isFinite(resistance) ? 1 / resistance : 0);
        break;
      }
      case 'potentiometer': {
        const total = Math.max(1e-9, numberParam(component, 'resistance', 10000));
        const wiper = Math.min(100, Math.max(0, numberParam(component, 'wiper', 50))) / 100;
        addConductance(system, net('1'), net('2'), 1 / Math.max(1e-9, total * wiper));
        addConductance(system, net('2'), net('3'), 1 / Math.max(1e-9, total * (1 - wiper)));
        break;
      }
      case 'current-source': {
        const current = booleanParam(component, 'enabled', true) ? numberParam(component, 'current', 0) : 0;
        addCurrentSource(system, net('+'), net('-'), mode === 'ac' ? 0 : current);
        break;
      }
      // Dynamic elements and independent/dependent sources are stamped as
      // branch equations below. Nonlinear terminal currents are stamped during
      // Newton iteration.
      default: break;
    }
    // Keep the definition lookup explicit: it validates component types even
    // when a component has no linear stamp.
    void definition;
  }

  branches.forEach((spec) => {
    const branch = branchIndex.get(`${spec.component.id}:${spec.key}`)!;
    addBranchKCL(system, spec, branch);
    const component = spec.component;
    const plusNet = netOf(system, spec.plus);
    const minusNet = netOf(system, spec.minus);
    const plusIndex = plusNet ? system.nodeIndex.get(plusNet) : undefined;
    const minusIndex = minusNet ? system.nodeIndex.get(minusNet) : undefined;
    const setEquation = (branchCoefficient: number, value: number) => {
      if (plusIndex !== undefined) system.A[branch][plusIndex] += 1;
      if (minusIndex !== undefined) system.A[branch][minusIndex] -= 1;
      system.A[branch][branch] += branchCoefficient;
      system.b[branch] = value;
    };

    switch (spec.kind) {
      case 'voltage':
        setEquation(0, mode === 'ac' && component.type === 'dc-source'
          ? 0
          : mode === 'initial' ? waveformValue(component, 0, 'tran') : waveformValue(component, time, mode));
        break;
      case 'usb':
        setEquation(0, mode === 'ac' || !booleanParam(component, 'enabled', true) ? 0 : numberParam(component, 'voltage', 5));
        break;
      case 'inductor': {
        const resistance = Math.max(0, numberParam(component, 'resistance', 0));
        if (mode === 'dc') {
          setEquation(-resistance, 0);
        } else if (mode === 'initial') {
          // At t=0 the inductor current is the DC state, while its terminal
          // voltage is determined by the initial source and surrounding network.
          const state = previous.inductors[component.id] ?? { v: 0, i: 0 };
          system.A[branch][branch] = 1;
          system.b[branch] = state.i;
        } else if (mode === 'tran') {
          const inductance = Math.max(1e-15, numberParam(component, 'inductance', 0.01));
          const dt = previous.x.length ? Math.max(1e-15, time - (previous as PreviousState & { time?: number }).time!) : 1e-6;
          // The actual timestep is carried by the transient runner through the
          // state below; this fallback is replaced there for the first step.
          const step = Math.max(1e-15, (previous as PreviousState & { dt?: number }).dt ?? dt);
          const a = (2 * inductance) / step;
          const state = previous.inductors[component.id] ?? { v: 0, i: 0 };
          setEquation(-(resistance + a), -state.v + (resistance - a) * state.i);
        } else {
          // AC systems use a complex stamp in solveAcFrequency; this real
          // placeholder is never used for an AC result.
          setEquation(-resistance, 0);
        }
        break;
      }
      case 'capacitor': {
        const capacitance = Math.max(1e-15, numberParam(component, 'capacitance', 1e-6));
        const esr = Math.max(0, numberParam(component, 'esr', 0));
        if (mode === 'tran') {
          const step = Math.max(1e-15, (previous as PreviousState & { dt?: number }).dt ?? 1e-6);
          const h = step / (2 * capacitance);
          const state = previous.capacitors[component.id] ?? { v: 0, i: 0 };
          setEquation(-(esr + h), state.v + h * state.i);
        } else if (mode === 'initial') {
          // Fix the internal capacitor voltage, not its terminal voltage when
          // ESR is present. The initial branch current remains free.
          const state = previous.capacitors[component.id] ?? { v: 0, i: 0 };
          setEquation(-esr, state.v);
        } else {
          setEquation(-(esr + 1 / (2 * Math.PI * frequency * capacitance)), 0);
        }
        break;
      }
      case 'dff-q': case 'dff-qbar': {
        const high = numberParam(component, 'high', 5);
        const low = numberParam(component, 'low', 0);
        const state = previous.digitalStates[component.id] ?? booleanParam(component, 'state');
        const value = spec.kind === 'dff-q' ? (state ? high : low) : (state ? low : high);
        setEquation(0, mode === 'ac' ? 0 : value);
        break;
      }
      case 'timer': {
        const high = numberParam(component, 'high', 5);
        const low = numberParam(component, 'low', 0);
        const frequency = Math.max(1e-9, numberParam(component, 'frequency', 1000));
        const cycle = ((time * frequency) % 1 + 1) % 1;
        setEquation(0, mode === 'ac' ? 0 : cycle < 0.5 ? high : low);
        break;
      }
      case 'sensor':
        setEquation(0, mode === 'ac' ? 0 : linearTemperatureSensor(numberParam(component, 'temperature', 25), numberParam(component, 'scale', 0.01), numberParam(component, 'offset', 0)));
        break;
      case 'opamp': case 'logic':
        // These equations depend on other node voltages and are added by the
        // nonlinear residual evaluator.
        break;
    }
  });
  return system;
}

function safeExp(value: number): number {
  return Math.exp(Math.max(-60, Math.min(60, value)));
}

function diodeCurrent(component: CircuitComponent, voltage: number): number {
  if (booleanParam(component, 'open')) return 0;
  if (booleanParam(component, 'short')) return voltage / 0.001;
  const vf = Math.max(0.05, numberParam(component, 'vf', component.type === 'led' ? 2 : 0.7));
  const rd = Math.max(0.001, numberParam(component, 'rd', component.type === 'led' ? 15 : 5));
  const emission = Math.max(0.1, numberParam(component, 'emissionCoefficient', 1));
  const referenceThermal = (component.type === 'led' ? 0.12 : 0.025) * emission;
  const temperatureC = numberParam(component, 'temperature', 25);
  const thermal = junctionThermalVoltage(referenceThermal, temperatureC);
  const kneeCurrent = 1e-6;
  const referenceSaturation = Math.max(1e-30, numberParam(component, 'saturationCurrent', kneeCurrent / Math.max(1e-12, safeExp(vf / referenceThermal) - 1)));
  // A simple bandgap temperature law captures the strong increase of junction
  // saturation current with temperature. vf remains the 25 °C knee reference.
  const bandgap = numberParam(component, 'bandgap', component.type === 'led' ? 1.8 : 1.12);
  const temperatureFactor = junctionTemperatureFactor(temperatureC, bandgap);
  const saturation = Math.max(1e-30, referenceSaturation * temperatureFactor);
  const kneeVoltage = Math.max(0.001, thermal * Math.log(kneeCurrent / saturation + 1));
  if (component.type === 'zener') {
    const vz = Math.max(0.1, numberParam(component, 'vz', 5.1));
    const rz = Math.max(0.001, numberParam(component, 'rz', 8));
    if (voltage < -vz) return -saturation + (voltage + vz) / rz;
  }
  if (voltage < kneeVoltage) return saturation * (safeExp(voltage / thermal) - 1);
  return kneeCurrent + (voltage - kneeVoltage) / rd;
}

function terminalCurrents(component: CircuitComponent, voltages: number[]): number[] {
  const type = component.type;
  if (type === 'diode' || type === 'led' || type === 'zener') {
    const current = diodeCurrent(component, voltages[0] - voltages[1]);
    return [current, -current];
  }
  if (type === 'bjt-npn' || type === 'bjt-pnp') {
    if (booleanParam(component, 'open')) return [0, 0, 0];
    const npn = type === 'bjt-npn';
    const vbe = npn ? voltages[1] - voltages[2] : voltages[2] - voltages[1];
    const vce = npn ? voltages[0] - voltages[2] : voltages[2] - voltages[0];
    const beta = Math.max(1, numberParam(component, 'beta', 100));
    const saturation = Math.max(0.01, numberParam(component, 'saturation', 0.2));
    const temperatureC = numberParam(component, 'temperature', 25);
    const thermal = junctionThermalVoltage(0.025, temperatureC, numberParam(component, 'emissionCoefficient', 1));
    // Use the same simplified bandgap saturation-current law as the junction
    // diode model. At 25 °C the factor is exactly one, preserving legacy DC
    // references; temperature-dependent beta and vendor charge storage are
    // still outside this educational model.
    const bandgap = numberParam(component, 'bandgap', 1.12);
    const temperatureFactor = junctionTemperatureFactor(temperatureC, bandgap);
    const saturationCurrent = Math.max(1e-30, numberParam(component, 'saturationCurrent', 1e-14)) * temperatureFactor;
    const base = saturationCurrent * (safeExp(vbe / thermal) - 1);
    const earlyVoltage = Math.max(0, numberParam(component, 'earlyVoltage', 100));
    const earlyFactor = earlyVoltage > 0 ? 1 + Math.max(0, vce) / earlyVoltage : 1;
    const collector = beta * base * (vce <= 0 ? 0 : vce < saturation ? vce / saturation : 1) * earlyFactor;
    return npn ? [collector, base, -collector - base] : [-collector, -base, collector + base];
  }
  if (type === 'mosfet-n' || type === 'mosfet-p') {
    if (booleanParam(component, 'open')) return [0, 0, 0];
    const nChannel = type === 'mosfet-n';
    const vgs = nChannel ? voltages[1] - voltages[2] : voltages[2] - voltages[1];
    const vds = nChannel ? voltages[0] - voltages[2] : voltages[2] - voltages[0];
    const threshold = Math.max(0.01, numberParam(component, 'threshold', 2));
    const k = Math.max(1e-9, numberParam(component, 'transconductance', 0.02));
    let drain = 0;
    if (vgs > threshold && vds > 0) {
      const overdrive = vgs - threshold;
      const modulation = numberParam(component, 'channelLengthModulation', 0.01);
      drain = vds < overdrive
        ? k * (overdrive * vds - 0.5 * vds * vds)
        : 0.5 * k * overdrive * overdrive * (1 + Math.max(0, modulation) * vds);
    }
    return nChannel ? [drain, 0, -drain] : [-drain, 0, drain];
  }
  if (type === 'opamp') {
    const bias = Math.max(0, numberParam(component, 'inputBiasCurrent', 0));
    return [bias, bias, 0, 0, 0];
  }
  if (type === 'relay') {
    const coilResistance = Math.max(0.001, numberParam(component, 'coilResistance', 400));
    const pickup = Math.max(0.01, numberParam(component, 'pickupVoltage', 2.5));
    const contactResistance = Math.max(0.001, numberParam(component, 'contactResistance', 0.1));
    const coilVoltage = voltages[0] - voltages[1];
    const coilCurrent = coilVoltage / coilResistance;
    const contactCurrent = (voltages[2] - voltages[3]) / (Math.abs(coilVoltage) >= pickup ? contactResistance : 1e12);
    return [coilCurrent, -coilCurrent, contactCurrent, -contactCurrent];
  }
  if (type === 'motor') {
    const resistance = Math.max(0.001, numberParam(component, 'resistance', 12));
    const backEmf = numberParam(component, 'backEmf', 0);
    const current = (voltages[0] - voltages[1] - backEmf) / resistance;
    return [current, -current];
  }
  return voltages.map(() => 0);
}

function pinVoltages(system: System, x: number[], component: CircuitComponent): number[] {
  const definition = getComponentDefinition(component.type);
  return definition.pins.map((pin) => {
    const net = system.netlist.pinNets[pinKey(ref(component, pin.name))];
    const index = net ? system.nodeIndex.get(net) : undefined;
    return index === undefined ? 0 : x[index];
  });
}

function voltageAtPin(system: System, x: number[], component: CircuitComponent, pin: string): number {
  const net = system.netlist.pinNets[pinKey(ref(component, pin))];
  const index = net ? system.nodeIndex.get(net) : undefined;
  return index === undefined ? 0 : x[index];
}

function logicLevel(component: CircuitComponent, input: number): boolean {
  const high = numberParam(component, 'high', 5);
  const low = numberParam(component, 'low', 0);
  return input >= (high + low) / 2;
}

function logicOutput(component: CircuitComponent, a: boolean, b: boolean): boolean {
  switch (component.type) {
    case 'logic-and': return a && b;
    case 'logic-or': return a || b;
    case 'logic-xor': return a !== b;
    case 'logic-nand': return !(a && b);
    case 'logic-nor': return !(a || b);
    case 'logic-not': return !a;
    default: return false;
  }
}

function logicOutputAtTime(system: System, x: number[], spec: BranchSpec): boolean {
  const component = spec.component;
  const definition = getComponentDefinition(component.type);
  const a = logicLevel(component, voltageAtPin(system, x, component, 'A'));
  const b = definition.pins.some((pin) => pin.name === 'B') ? logicLevel(component, voltageAtPin(system, x, component, 'B')) : false;
  const delay = Math.max(0, numberParam(component, 'delay', 0));
  if (system.mode !== 'tran' || delay <= 0) return logicOutput(component, a, b);
  const target = system.time - delay;
  const history = system.previous.logicHistory[component.id] ?? [];
  let selected = history[0];
  for (const sample of history) {
    if (sample.time <= target + 1e-12) selected = sample;
    else break;
  }
  // Before the first stored sample, assume the initial input state was held.
  return logicOutput(component, selected?.a ?? a, selected?.b ?? b);
}

function opampTarget(system: System, x: number[], component: CircuitComponent): { desired: number; high: number; low: number } {
  const differential = voltageAtPin(system, x, component, 'IN+') - voltageAtPin(system, x, component, 'IN-') + numberParam(component, 'inputOffsetVoltage', 0);
  const gain = Math.max(1, numberParam(component, 'gain', 100000));
  let desired = gain * differential;
  let high = Number.POSITIVE_INFINITY;
  let low = Number.NEGATIVE_INFINITY;
  if (system.opampSaturation) {
    const positiveRail = voltageAtPin(system, x, component, 'V+');
    const negativeRail = voltageAtPin(system, x, component, 'V-');
    const headroom = Math.max(0, numberParam(component, 'railHeadroom', 1.5));
    high = positiveRail - headroom;
    low = negativeRail + headroom;
    if (high <= low) { high = 15; low = -15; }
    desired = Math.max(low, Math.min(high, desired));
  }
  const slewRate = numberParam(component, 'slewRate', 0);
  if (system.mode === 'tran' && slewRate > 0) {
    const outputNet = netOf(system, ref(component, 'OUT'));
    const previousOutput = system.previous.opampOutputs[component.id]
      ?? (outputNet ? system.previous.nodeVoltages[outputNet] : undefined)
      ?? desired;
    const previousTime = (system.previous as PreviousState & { time?: number }).time ?? system.time;
    const elapsed = Math.max(0, system.time - previousTime);
    const maximumChange = slewRate * elapsed;
    const limited = previousOutput + Math.max(-maximumChange, Math.min(maximumChange, desired - previousOutput));
    desired = Math.max(low, Math.min(high, limited));
  }
  return { desired, high, low };
}

function branchEquation(system: System, x: number[], spec: BranchSpec): number {
  const component = spec.component;
  if (spec.kind === 'opamp') {
    return voltageAtPin(system, x, component, 'OUT') - opampTarget(system, x, component).desired;
  }
  if (spec.kind === 'logic') {
    const output = voltageAtPin(system, x, component, 'Y');
    const high = numberParam(component, 'high', 5);
    const low = numberParam(component, 'low', 0);
    return output - (logicOutputAtTime(system, x, spec) ? high : low);
  }
  return 0;
}

function evaluate(system: System, x: number[]): { F: number[]; J: number[][] } {
  const F = system.A.map((row, rowIndex) => row.reduce((sum, value, column) => sum + value * x[column], 0) - system.b[rowIndex]);
  const J = system.A.map((row) => [...row]);

  for (const component of system.circuit.components) {
    if (!['diode', 'led', 'zener', 'bjt-npn', 'bjt-pnp', 'mosfet-n', 'mosfet-p', 'relay', 'motor', 'opamp'].includes(component.type)) continue;
    const definition = getComponentDefinition(component.type);
    const voltages = pinVoltages(system, x, component);
    const currents = terminalCurrents(component, voltages);
    const pinNodes = definition.pins.map((pin) => system.netlist.pinNets[pinKey(ref(component, pin.name))]);
    pinNodes.forEach((net, index) => {
      const node = net ? system.nodeIndex.get(net) : undefined;
      if (node !== undefined) F[node] += currents[index];
    });
    const uniqueNodes = [...new Set(pinNodes.filter((net): net is string => Boolean(net && system.nodeIndex.has(net))))];
    for (const net of uniqueNodes) {
      const column = system.nodeIndex.get(net)!;
      const epsilon = 1e-6;
      const plus = [...voltages];
      const minus = [...voltages];
      definition.pins.forEach((pin, index) => {
        if (pinNodes[index] === net) { plus[index] += epsilon; minus[index] -= epsilon; }
      });
      const currentPlus = terminalCurrents(component, plus);
      const currentMinus = terminalCurrents(component, minus);
      pinNodes.forEach((pinNet, index) => {
        const row = pinNet ? system.nodeIndex.get(pinNet) : undefined;
        if (row !== undefined) J[row][column] += (currentPlus[index] - currentMinus[index]) / (2 * epsilon);
      });
    }
  }

  for (const spec of system.branches) {
    if (spec.kind !== 'opamp' && spec.kind !== 'logic') continue;
    const row = system.branchIndex.get(`${spec.component.id}:${spec.key}`)!;
    F[row] += branchEquation(system, x, spec);
    const definition = getComponentDefinition(spec.component.type);
    const pinNodes = definition.pins.map((pin) => system.netlist.pinNets[pinKey(ref(spec.component, pin.name))]);
    const uniqueNodes = [...new Set(pinNodes.filter((net): net is string => Boolean(net && system.nodeIndex.has(net))))];
    for (const net of uniqueNodes) {
      const column = system.nodeIndex.get(net)!;
      const epsilon = 1e-6;
      const plus = [...x];
      const minus = [...x];
      // Perturb every terminal belonging to this electrical node.
      definition.pins.forEach((pin) => {
        if (pinNodes[definition.pins.indexOf(pin)] !== net) return;
        const index = system.nodeIndex.get(net);
        if (index !== undefined) { plus[index] += epsilon; minus[index] -= epsilon; }
      });
      J[row][column] += (branchEquation(system, plus, spec) - branchEquation(system, minus, spec)) / (2 * epsilon);
    }
  }
  return { F, J };
}

function solveLinear(inputA: number[][], inputB: number[]): number[] {
  const n = inputB.length;
  if (n === 0) return [];
  const A = inputA.map((row) => [...row]);
  const b = [...inputB];
  for (let column = 0; column < n; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < n; row += 1) if (Math.abs(A[row][column]) > Math.abs(A[pivot][column])) pivot = row;
    if (Math.abs(A[pivot][column]) < 1e-16) throw new CircuitSimulationError('The circuit matrix is singular. Check for floating nodes or conflicting sources.');
    if (pivot !== column) { [A[column], A[pivot]] = [A[pivot], A[column]]; [b[column], b[pivot]] = [b[pivot], b[column]]; }
    const divisor = A[column][column];
    for (let row = column + 1; row < n; row += 1) {
      const factor = A[row][column] / divisor;
      if (factor === 0) continue;
      for (let k = column; k < n; k += 1) A[row][k] -= factor * A[column][k];
      b[row] -= factor * b[column];
    }
  }
  const x = zeros(n);
  for (let row = n - 1; row >= 0; row -= 1) {
    let value = b[row];
    for (let column = row + 1; column < n; column += 1) value -= A[row][column] * x[column];
    x[row] = value / A[row][row];
  }
  return x;
}

function norm(values: number[]): number {
  return values.reduce((maximum, value) => Math.max(maximum, Math.abs(Number.isFinite(value) ? value : Number.MAX_VALUE)), 0);
}

function seedSystem(system: System): number[] {
  const x = zeros(system.size);
  for (const component of system.circuit.components) {
    if (!['dc-source', 'ac-source', 'pulse-source'].includes(component.type)) continue;
    const value = waveformValue(component, 0, 'dc');
    const plus = netOf(system, ref(component, '+'));
    const minus = netOf(system, ref(component, '-'));
    const plusIndex = plus ? system.nodeIndex.get(plus) : undefined;
    const minusIndex = minus ? system.nodeIndex.get(minus) : undefined;
    if (plusIndex !== undefined) x[plusIndex] = value;
    if (minusIndex !== undefined) x[minusIndex] = 0;
  }
  return x;
}

function solveSystem(system: System, initial?: number[]): number[] {
  let x = initial && initial.length === system.size ? [...initial] : seedSystem(system);
  let previousNorm = Number.POSITIVE_INFINITY;
  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration += 1) {
    const { F, J } = evaluate(system, x);
    const residual = norm(F);
    if (residual < 1e-8) return x;
    let delta: number[];
    try { delta = solveLinear(J, F.map((value) => -value)); }
    catch (error) { throw error instanceof CircuitSimulationError ? error : new CircuitSimulationError('The circuit could not be solved.'); }
    const nodeDelta = Math.max(0, ...delta.slice(0, system.nodeIndex.size).map(Math.abs));
    const damping = !system.opampSaturation ? 1 : nodeDelta > 2 ? 2 / nodeDelta : 1;
    let scale = damping;
    // Backtracking prevents exponential diode models from jumping across the
    // entire solution basin on the first iteration.
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const candidate = x.map((value, index) => value + scale * delta[index]);
      const candidateResidual = norm(evaluate(system, candidate).F);
      if (candidateResidual <= residual * 1.05 || scale <= damping / 16) { x = candidate; break; }
      scale /= 2;
      if (attempt === 7) x = x.map((value, index) => value + damping * delta[index]);
    }
    if (norm(delta) < 1e-10 || (residual === previousNorm && iteration > 10)) return x;
    previousNorm = residual;
  }
  throw new CircuitSimulationError('Operating point did not converge. Try a larger series resistance, a different initial value, or check the component connections.');
}

function pointFromSolution(solved: SolvedSystem): OperatingPoint {
  const { system, x } = solved;
  const nodes = system.netlist.nodes.map((id) => ({ id, name: system.netlist.netNames[id] ?? id, voltage: x[system.nodeIndex.get(id)!] ?? 0 }));
  const nodeVoltages = Object.fromEntries(nodes.map((node) => [node.id, node.voltage]));
  const branchCurrents: Record<string, number> = {};
  const componentCurrents: Record<string, number[]> = {};
  for (const spec of system.branches) {
    const current = x[system.branchIndex.get(`${spec.component.id}:${spec.key}`)!];
    if (!branchCurrents[spec.component.id]) branchCurrents[spec.component.id] = current;
    if (system.branches.filter((candidate) => candidate.component.id === spec.component.id).length > 1) branchCurrents[`${spec.component.id}:${spec.key}`] = current;
  }
  for (const component of system.circuit.components) {
    const definition = getComponentDefinition(component.type);
    const ownBranches = system.branches.filter((spec) => spec.component.id === component.id);
    if (ownBranches.length > 0 && !['opamp', 'logic', 'dff-q', 'dff-qbar', 'timer', 'sensor'].includes(ownBranches[0].kind)) {
      componentCurrents[component.id] = definition.pins.map((pin, index) => {
        if (index === 0) return x[system.branchIndex.get(`${component.id}:${ownBranches[0].key}`)!];
        if (index === 1 && ownBranches[0].minus) return -x[system.branchIndex.get(`${component.id}:${ownBranches[0].key}`)!];
        return 0;
      });
    } else if (['diode', 'led', 'zener', 'bjt-npn', 'bjt-pnp', 'mosfet-n', 'mosfet-p', 'relay', 'motor'].includes(component.type)) {
      componentCurrents[component.id] = terminalCurrents(component, pinVoltages(system, x, component));
    } else if (component.type === 'current-source') {
      const current = booleanParam(component, 'enabled', true) ? numberParam(component, 'current', 0) : 0;
      componentCurrents[component.id] = [-current, current];
    } else if (component.type === 'capacitor' && system.mode === 'dc') {
      componentCurrents[component.id] = [0, 0];
    } else if (ownBranches.length > 0) {
      const currents = definition.pins.map((pin) => pin.name === ownBranches[0].plus.pin ? x[system.branchIndex.get(`${component.id}:${ownBranches[0].key}`)!] : 0);
      if (component.type === 'opamp') {
        const bias = Math.max(0, numberParam(component, 'inputBiasCurrent', 0));
        currents[0] = bias;
        currents[1] = bias;
      }
      componentCurrents[component.id] = currents;
    } else {
      const resistance = resistanceOf(component, system.time, system.mode);
      const voltage = (definition.pins[0] && definition.pins[1]) ? (nodeVoltages[system.netlist.pinNets[pinKey(ref(component, definition.pins[0].name))]] ?? 0) - (nodeVoltages[system.netlist.pinNets[pinKey(ref(component, definition.pins[1].name))]] ?? 0) : 0;
      componentCurrents[component.id] = [Number.isFinite(resistance) ? voltage / resistance : 0, Number.isFinite(resistance) ? -voltage / resistance : 0];
    }
  }
  void nodeVoltages;
  return { nodes, netNames: { ...system.netlist.netNames }, branchCurrents, componentCurrents, diagnostics: [...system.netlist.diagnostics] };
}

function solveDC(circuit: Circuit, netlist: Netlist): SolvedSystem {
  const previous = makePrevious(circuit, netlist);
  const system = createSystem(circuit, netlist, 'dc', 0, previous);
  const hasOpamp = circuit.components.some((component) => component.type === 'opamp');
  let x: number[];
  if (hasOpamp) {
    // Solve the linear feedback network first. Hard rail clamping otherwise
    // has zero derivative and can trap Newton iteration at a poor initial guess.
    const linearSystem: System = { ...system, opampSaturation: false };
    x = solveSystem(linearSystem);
    const targets = circuit.components.filter((component) => component.type === 'opamp').map((component) => ({ component, desired: opampTarget(system, x, component).desired }));
    // Discard only extreme continuation artifacts (especially floating
    // feedback nodes); preserve ordinary linear feedback node voltages.
    const seeded = seedSystem(system);
    x = x.map((value, index) => !Number.isFinite(value) || Math.abs(value) > 1000 ? seeded[index] ?? 0 : value);
    for (const { component, desired } of targets) {
      const outputNet = netlist.pinNets[pinKey(ref(component, 'OUT'))];
      const outputIndex = outputNet ? system.nodeIndex.get(outputNet) : undefined;
      if (outputIndex !== undefined) x[outputIndex] = desired;
    }
  } else x = solveSystem(system);
  x = solveSystem(system, x);
  const solved = { system, x, point: undefined as unknown as OperatingPoint };
  solved.point = pointFromSolution(solved);
  return solved;
}

function stateFromSolution(solved: SolvedSystem, dt: number): PreviousState {
  const { system, x, point } = solved;
  const nodeVoltages = Object.fromEntries(point.nodes.map((node) => [node.id, node.voltage]));
  const capacitors: Record<string, CapacitorState> = {};
  const inductors: Record<string, InductorState> = {};
  for (const spec of system.branches) {
    const current = x[system.branchIndex.get(`${spec.component.id}:${spec.key}`)!];
    const plusNet = netOf(system, spec.plus);
    const minusNet = netOf(system, spec.minus);
    const voltage = (plusNet ? nodeVoltages[plusNet] ?? 0 : 0) - (minusNet ? nodeVoltages[minusNet] ?? 0 : 0);
    if (spec.kind === 'capacitor') {
      const esr = Math.max(0, numberParam(spec.component, 'esr', 0));
      capacitors[spec.component.id] = { v: voltage - esr * current, i: current };
    }
    if (spec.kind === 'inductor') inductors[spec.component.id] = { v: voltage, i: current };
  }
  const opampOutputs = { ...system.previous.opampOutputs };
  for (const component of system.circuit.components) {
    if (component.type === 'opamp') opampOutputs[component.id] = voltageAtPin(system, x, component, 'OUT');
  }
  return { x: [...x], nodeVoltages, capacitors, inductors, digitalStates: { ...system.previous.digitalStates }, opampOutputs, logicHistory: system.previous.logicHistory, dt } as PreviousState & { dt: number };
}

function initialStateFromDC(circuit: Circuit, netlist: Netlist, solved: SolvedSystem): PreviousState {
  const previous = makePrevious(circuit, netlist);
  previous.x = [...solved.x];
  previous.nodeVoltages = Object.fromEntries(solved.point.nodes.map((node) => [node.id, node.voltage]));
  for (const component of circuit.components) {
    if (component.type === 'capacitor') previous.capacitors[component.id] = { v: componentVoltage(solved.point, circuit, component), i: 0 };
    if (component.type === 'inductor') previous.inductors[component.id] = { v: 0, i: solved.point.branchCurrents[component.id] ?? 0 };
    if (component.type === 'opamp') previous.opampOutputs[component.id] = voltageAtPin(solved.system, solved.x, component, 'OUT');
  }
  return previous;
}

function initialTransientState(circuit: Circuit, netlist: Netlist, dc: SolvedSystem): { previous: PreviousState & { dt?: number; time?: number }; solved: SolvedSystem } {
  const previous = initialStateFromDC(circuit, netlist, dc);
  const system = createSystem(circuit, netlist, 'initial', 0, previous);
  // DC and transient systems have different branch counts when capacitors are
  // present. Seed node voltages and any shared branch currents by identity,
  // rather than treating the shorter DC vector as a transient vector.
  const initial = zeros(system.size);
  for (const [net, index] of system.nodeIndex) {
    initial[index] = dc.point.nodes.find((node) => node.id === net)?.voltage ?? 0;
  }
  for (const spec of system.branches) {
    const key = `${spec.component.id}:${spec.key}`;
    const oldIndex = dc.system.branchIndex.get(key);
    const newIndex = system.branchIndex.get(key);
    if (oldIndex !== undefined && newIndex !== undefined) initial[newIndex] = dc.x[oldIndex] ?? 0;
  }
  const x = solveSystem(system, initial);
  const solved = { system, x, point: undefined as unknown as OperatingPoint };
  solved.point = pointFromSolution(solved);
  const state = stateFromSolution(solved, 0) as PreviousState & { dt?: number; time?: number };
  state.opampOutputs = { ...previous.opampOutputs };
  state.digitalStates = { ...previous.digitalStates };
  state.logicHistory = logicHistoryFromSolution(circuit, solved, 0, state.logicHistory);
  // Keep the DC clock sample as the digital edge-history baseline. This
  // preserves the established behavior where a clock that starts high at the
  // first transient sample produces its first rising edge. Analog dynamic
  // states above still come from the consistent initial transient solve.
  state.nodeVoltages = Object.fromEntries(dc.point.nodes.map((node) => [node.id, node.voltage]));
  state.time = 0;
  return { previous: state, solved };
}

function signalNames(circuit: Circuit, netlist: Netlist): string[] {
  // Ground is a real 0 V reference and must be available to instruments too.
  const names = ['node:0', ...netlist.nodes.map((node) => `node:${node}`)];
  for (const component of circuit.components) {
    if (['dc-source', 'ac-source', 'pulse-source', 'current-source', 'usb'].includes(component.type)) names.push(`source:${component.id}`);
    if (['resistor', 'capacitor', 'inductor', 'led', 'diode', 'zener', 'bjt-npn', 'bjt-pnp', 'mosfet-n', 'mosfet-p', 'opamp', 'motor', 'speaker', 'lamp', 'switch'].includes(component.type)) names.push(`component:${component.id}`);
    for (const pin of getComponentDefinition(component.type).pins) names.push(`pin:${component.id}:${pin.name}`);
  }
  return names;
}

function captureSignals(system: System, x: number[], point: OperatingPoint, signals: Record<string, number[]>): void {
  const nodeVoltages = Object.fromEntries(point.nodes.map((node) => [node.id, node.voltage]));
  if (signals['node:0']) signals['node:0'].push(0);
  for (const node of point.nodes) signals[`node:${node.id}`].push(node.voltage);
  for (const component of system.circuit.components) {
    const definition = getComponentDefinition(component.type);
    if (['dc-source', 'ac-source', 'pulse-source', 'current-source', 'usb'].includes(component.type)) {
      const plus = definition.pins[0];
      const minus = definition.pins[1];
      const a = plus ? nodeVoltages[system.netlist.pinNets[pinKey(ref(component, plus.name))]] ?? 0 : 0;
      const b = minus ? nodeVoltages[system.netlist.pinNets[pinKey(ref(component, minus.name))]] ?? 0 : 0;
      signals[`source:${component.id}`].push(a - b);
    }
    if (signals[`component:${component.id}`]) {
      const first = definition.pins[0];
      const second = definition.pins[1];
      const a = first ? nodeVoltages[system.netlist.pinNets[pinKey(ref(component, first.name))]] ?? 0 : 0;
      const b = second ? nodeVoltages[system.netlist.pinNets[pinKey(ref(component, second.name))]] ?? 0 : 0;
      signals[`component:${component.id}`].push(a - b);
    }
    for (const pin of definition.pins) {
      const key = `pin:${component.id}:${pin.name}`;
      if (signals[key]) signals[key].push(nodeVoltages[system.netlist.pinNets[pinKey(ref(component, pin.name))]] ?? 0);
    }
  }
}

function logicHistoryFromSolution(
  circuit: Circuit,
  solved: SolvedSystem,
  time: number,
  history: Record<string, LogicSample[]>,
): Record<string, LogicSample[]> {
  const next = { ...history };
  for (const component of circuit.components) {
    if (!LOGIC_TYPES.has(component.type)) continue;
    const definition = getComponentDefinition(component.type);
    const voltages = pinVoltages(solved.system, solved.x, component);
    const sample: LogicSample = {
      time,
      a: logicLevel(component, voltages[0] ?? 0),
      b: definition.pins.some((pin) => pin.name === 'B') ? logicLevel(component, voltages[1] ?? 0) : false,
    };
    next[component.id] = [...(next[component.id] ?? []), sample];
  }
  return next;
}

function updateDigitalStates(circuit: Circuit, netlist: Netlist, previous: PreviousState, time: number, newNodeVoltages?: Record<string, number>): PreviousState {
  const next: PreviousState = { ...previous, digitalStates: { ...previous.digitalStates }, x: [...previous.x], nodeVoltages: { ...previous.nodeVoltages }, capacitors: { ...previous.capacitors }, inductors: { ...previous.inductors } };
  for (const component of circuit.components) {
    if (component.type !== 'd-flipflop') continue;
    const clockNet = netlist.pinNets[pinKey(ref(component, 'CLK'))];
    const dataNet = netlist.pinNets[pinKey(ref(component, 'D'))];
    const threshold = (numberParam(component, 'high', 5) + numberParam(component, 'low', 0)) / 2;
    const clockComponent = circuit.components.find((candidate) => ['dc-source', 'ac-source', 'pulse-source'].includes(candidate.type) && netlist.pinNets[pinKey(ref(candidate, '+'))] === clockNet);
    const oldClock = previous.nodeVoltages[clockNet] ?? 0;
    // Prefer the newly solved clock node. This remains correct when a clock is
    // driven through a resistor or another network instead of an ideal source.
    const newClock = newNodeVoltages ? newNodeVoltages[clockNet] ?? 0 : clockComponent ? waveformValue(clockComponent, time, 'tran') : oldClock;
    // Sample the data node at the edge. Setup/hold timing is intentionally
    // outside this ideal educational model; using the new solved sample also
    // handles a data source that starts high during the first transient step.
    const data = newNodeVoltages ? newNodeVoltages[dataNet] ?? previous.nodeVoltages[dataNet] ?? 0 : previous.nodeVoltages[dataNet] ?? 0;
    if (oldClock < threshold && newClock >= threshold) next.digitalStates[component.id] = data >= threshold;
  }
  return next;
}

function runTransient(circuit: Circuit, netlist: Netlist, dc: SolvedSystem, options: SimulationOptions): TransientResult {
  const duration = Math.max(1e-9, options.duration ?? 0.005);
  const maxPoints = Math.max(20, Math.min(5000, options.maxPoints ?? 800));
  const requestedStep = options.step && options.step > 0 ? options.step : duration / maxPoints;
  const step = Math.max(duration / maxPoints, Math.min(requestedStep, duration));
  const count = Math.max(1, Math.ceil(duration / step));
  const actualStep = duration / count;
  const initial = initialTransientState(circuit, netlist, dc);
  let previous = initial.previous;
  previous.dt = actualStep;
  previous.time = 0;
  const times = [0];
  const signals: Record<string, number[]> = Object.fromEntries(signalNames(circuit, netlist).map((name) => [name, []]));
  captureSignals(initial.solved.system, initial.solved.x, initial.solved.point, signals);
  let last = initial.solved;
  const diagnostics: Diagnostic[] = [];
  for (const component of circuit.components) {
    if (component.type !== 'switch') continue;
    const period = numberParam(component, 'period', 0);
    if (period > 0 && period < actualStep * 2) {
      diagnostics.push({ severity: 'warning', componentId: component.id, message: `${component.refdes} contact period is shorter than two transient timesteps; reduce the timestep to resolve its switching waveform.` });
    }
  }
  for (let index = 1; index <= count; index += 1) {
    const time = index * actualStep;
    previous.dt = actualStep;
    previous.time = time - actualStep;
    let system = createSystem(circuit, netlist, 'tran', time, previous, 1 / actualStep);
    try {
      let x = solveSystem(system, previous.x);
      let solved: SolvedSystem = { system, x, point: undefined as unknown as OperatingPoint };
      solved.point = pointFromSolution(solved);
      const currentNodeVoltages = Object.fromEntries(solved.point.nodes.map((node) => [node.id, node.voltage]));
      const updated = updateDigitalStates(circuit, netlist, previous, time, currentNodeVoltages);
      const digitalChanged = circuit.components.some((component) => component.type === 'd-flipflop' && previous.digitalStates[component.id] !== updated.digitalStates[component.id]);
      if (digitalChanged) {
        // Re-solve at the same time with the new state so Q and Qbar reflect
        // the edge in this sample, rather than one timestep later.
        previous = { ...previous, digitalStates: { ...updated.digitalStates } };
        system = createSystem(circuit, netlist, 'tran', time, previous, 1 / actualStep);
        solved.system = system;
        solved.x = solveSystem(system, x);
        solved.point = pointFromSolution(solved);
      }
      last = solved;
      times.push(time);
      captureSignals(system, solved.x, last.point, signals);
      previous = stateFromSolution(last, actualStep) as PreviousState & { dt?: number; time?: number };
      previous.logicHistory = logicHistoryFromSolution(circuit, last, time, previous.logicHistory);
      previous.digitalStates = { ...updated.digitalStates };
      previous.dt = actualStep;
      previous.time = time;
    } catch (error) {
      diagnostics.push({ severity: 'error', message: `Transient stopped at ${(time * 1000).toFixed(3)} ms: ${error instanceof Error ? error.message : 'convergence failure'}` });
      break;
    }
  }
  return { times, signals, finalNodes: last.point.nodes, finalBranchCurrents: last.point.branchCurrents, diagnostics };
}

function applyCurrentLimits(circuit: Circuit, initial: SolvedSystem): { circuit: Circuit; solved: SolvedSystem; engaged: boolean; diagnostics: Diagnostic[] } {
  const working = cloneCircuit(circuit);
  let solved = initial;
  const diagnostics: Diagnostic[] = [];
  const warned = new Set<string>();
  let engaged = false;
  const solve = () => { solved = solveDC(working, buildNetlist(working)); };
  const currentOf = (component: CircuitComponent) => Math.abs(solved.point.branchCurrents[component.id] ?? 0);

  // A proportional voltage scale is not a regulator for a nonlinear load: it
  // can jump below an LED's knee and stop with nearly zero current. Bisect
  // between zero (known safe) and the original voltage (known excessive) so
  // the final solve retains useful current without exceeding the limit.
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false;
    for (const component of working.components) {
      if (component.type !== 'dc-source' || !booleanParam(component, 'enabled', true)) continue;
      const limit = numberParam(component, 'currentLimit', 0);
      if (limit <= 0 || currentOf(component) <= limit * 1.001) continue;
      const originalVoltage = numberParam(component, 'voltage', 0);
      let safeVoltage = 0;
      let excessiveVoltage = originalVoltage;
      const currentAt = (voltage: number) => {
        component.params.voltage = voltage;
        solve();
        return currentOf(component);
      };
      if (currentAt(0) > limit) {
        component.params.voltage = 0;
        solve();
      } else {
        for (let iteration = 0; iteration < 16; iteration += 1) {
          const midpoint = (safeVoltage + excessiveVoltage) / 2;
          if (currentAt(midpoint) > limit) excessiveVoltage = midpoint;
          else safeVoltage = midpoint;
        }
        component.params.voltage = safeVoltage;
        solve();
      }
      engaged = true;
      changed = true;
      if (!warned.has(component.id)) {
        warned.add(component.id);
        diagnostics.push({ severity: 'warning', message: `${component.refdes} entered current-limit mode at ${limit.toPrecision(3)} A.` });
      }
    }
    if (!changed) break;
  }
  return { circuit: working, solved, engaged, diagnostics };
}

interface Complex { re: number; im: number }
const cx = (re: number, im = 0): Complex => ({ re, im });
const cadd = (a: Complex, b: Complex): Complex => cx(a.re + b.re, a.im + b.im);
const csub = (a: Complex, b: Complex): Complex => cx(a.re - b.re, a.im - b.im);
const cmul = (a: Complex, b: Complex): Complex => cx(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const cdiv = (a: Complex, b: Complex): Complex => {
  const denominator = b.re * b.re + b.im * b.im;
  return cx((a.re * b.re + a.im * b.im) / denominator, (a.im * b.re - a.re * b.im) / denominator);
};
const cabs = (a: Complex): number => Math.hypot(a.re, a.im);
const cphase = (a: Complex): number => Math.atan2(a.im, a.re);

function complexSolve(inputA: Complex[][], inputB: Complex[]): Complex[] {
  const n = inputB.length;
  if (!n) return [];
  const A = inputA.map((row) => row.map((value) => cx(value.re, value.im)));
  const b = inputB.map((value) => cx(value.re, value.im));
  for (let column = 0; column < n; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < n; row += 1) if (cabs(A[row][column]) > cabs(A[pivot][column])) pivot = row;
    if (cabs(A[pivot][column]) < 1e-16) throw new CircuitSimulationError('The AC circuit matrix is singular.');
    if (pivot !== column) { [A[column], A[pivot]] = [A[pivot], A[column]]; [b[column], b[pivot]] = [b[pivot], b[column]]; }
    for (let row = column + 1; row < n; row += 1) {
      const factor = cdiv(A[row][column], A[column][column]);
      for (let k = column; k < n; k += 1) A[row][k] = csub(A[row][k], cmul(factor, A[column][k]));
      b[row] = csub(b[row], cmul(factor, b[column]));
    }
  }
  const x: Complex[] = Array.from({ length: n }, () => cx(0));
  for (let row = n - 1; row >= 0; row -= 1) {
    let value = b[row];
    for (let column = row + 1; column < n; column += 1) value = csub(value, cmul(A[row][column], x[column]));
    x[row] = cdiv(value, A[row][row]);
  }
  return x;
}

function acConductance(system: System, A: Complex[][], a: string | undefined, b: string | undefined, value: Complex): void {
  const ai = a ? system.nodeIndex.get(a) : undefined;
  const bi = b ? system.nodeIndex.get(b) : undefined;
  if (ai !== undefined) A[ai][ai] = cadd(A[ai][ai], value);
  if (bi !== undefined) A[bi][bi] = cadd(A[bi][bi], value);
  if (ai !== undefined && bi !== undefined) {
    A[ai][bi] = csub(A[ai][bi], value);
    A[bi][ai] = csub(A[bi][ai], value);
  }
}

function acPinVoltage(point: OperatingPoint, netlist: Netlist, component: CircuitComponent, pin: string): number {
  const net = netlist.pinNets[pinKey(ref(component, pin))];
  if (!net || net === '0') return 0;
  return point.nodes.find((node) => node.id === net)?.voltage ?? 0;
}

function stampAcNonlinear(system: System, A: Complex[][], component: CircuitComponent, point: OperatingPoint): void {
  const definition = getComponentDefinition(component.type);
  const voltages = definition.pins.map((pin) => acPinVoltage(point, system.netlist, component, pin.name));
  const pinNodes = definition.pins.map((pin) => system.netlist.pinNets[pinKey(ref(component, pin.name))]);
  const uniqueNodes = [...new Set(pinNodes.filter((net): net is string => Boolean(net && system.nodeIndex.has(net))))];
  for (const net of uniqueNodes) {
    const column = system.nodeIndex.get(net)!;
    const epsilon = 1e-6;
    const plus = [...voltages];
    const minus = [...voltages];
    definition.pins.forEach((pin, index) => {
      if (pinNodes[index] === net) { plus[index] += epsilon; minus[index] -= epsilon; }
    });
    const currentPlus = terminalCurrents(component, plus);
    const currentMinus = terminalCurrents(component, minus);
    pinNodes.forEach((pinNet, index) => {
      const row = pinNet ? system.nodeIndex.get(pinNet) : undefined;
      if (row !== undefined) A[row][column] = cadd(A[row][column], cx((currentPlus[index] - currentMinus[index]) / (2 * epsilon)));
    });
  }
}

function solveAcFrequency(circuit: Circuit, netlist: Netlist, point: OperatingPoint, frequency: number): AcPoint {
  const base = createSystem(circuit, netlist, 'ac', 0, makePrevious(circuit, netlist), frequency);
  const size = base.size;
  const A = Array.from({ length: size }, () => Array.from({ length: size }, () => cx(0)));
  const b = Array.from({ length: size }, () => cx(0));
  for (const index of base.nodeIndex.values()) A[index][index] = cx(GMIN);
  const net = (component: CircuitComponent, pin: string) => netlist.pinNets[pinKey(ref(component, pin))];

  for (const component of circuit.components) {
    switch (component.type) {
      case 'resistor': case 'connector': case 'switch': case 'fuse': case 'thermistor': case 'speaker': case 'lamp': {
        const resistance = resistanceOf(component, 0, 'ac');
        acConductance(base, A, net(component, '1'), net(component, '2'), Number.isFinite(resistance) ? cx(1 / resistance) : cx(0));
        break;
      }
      case 'potentiometer': {
        const total = Math.max(1e-9, numberParam(component, 'resistance', 10000));
        const wiper = Math.min(100, Math.max(0, numberParam(component, 'wiper', 50))) / 100;
        acConductance(base, A, net(component, '1'), net(component, '2'), cx(1 / Math.max(1e-9, total * wiper)));
        acConductance(base, A, net(component, '2'), net(component, '3'), cx(1 / Math.max(1e-9, total * (1 - wiper))));
        break;
      }
      case 'diode': case 'led': case 'zener': case 'bjt-npn': case 'bjt-pnp': case 'mosfet-n': case 'mosfet-p': case 'relay': case 'motor':
        stampAcNonlinear(base, A, component, point);
        break;
      default: break;
    }
  }

  const equationPin = (spec: BranchSpec, row: number, pin: string, value: Complex) => {
    const index = base.nodeIndex.get(netOf(base, ref(spec.component, pin)) ?? '') ;
    if (index !== undefined) A[row][index] = cadd(A[row][index], value);
  };

  for (const spec of base.branches) {
    const branch = base.branchIndex.get(`${spec.component.id}:${spec.key}`)!;
    const component = spec.component;
    const plus = base.nodeIndex.get(netOf(base, spec.plus) ?? '');
    const minus = base.nodeIndex.get(netOf(base, spec.minus) ?? '');
    if (plus !== undefined) A[plus][branch] = cadd(A[plus][branch], cx(1));
    if (minus !== undefined) A[minus][branch] = csub(A[minus][branch], cx(1));
    const setVoltageEquation = (value: Complex) => {
      if (plus !== undefined) A[branch][plus] = cadd(A[branch][plus], cx(1));
      if (minus !== undefined) A[branch][minus] = csub(A[branch][minus], cx(1));
      b[branch] = value;
    };
    const setImpedanceEquation = (impedance: Complex) => {
      if (plus !== undefined) A[branch][plus] = cadd(A[branch][plus], cx(1));
      if (minus !== undefined) A[branch][minus] = csub(A[branch][minus], cx(1));
      A[branch][branch] = csub(A[branch][branch], impedance);
      b[branch] = cx(0);
    };
    const omega = 2 * Math.PI * frequency;
    switch (spec.kind) {
      case 'voltage': {
        if (!booleanParam(component, 'enabled', true)) setVoltageEquation(cx(0));
        else if (component.type === 'ac-source' || component.type === 'pulse-source') {
          const amplitude = numberParam(component, 'amplitude', 0);
          const phase = (numberParam(component, 'phase', 0) * Math.PI) / 180;
          setVoltageEquation(cx(amplitude * Math.cos(phase), -amplitude * Math.sin(phase)));
        } else setVoltageEquation(cx(0));
        break;
      }
      case 'usb': setVoltageEquation(cx(0)); break;
      case 'inductor': {
        const resistance = Math.max(0, numberParam(component, 'resistance', 0));
        const inductance = Math.max(1e-15, numberParam(component, 'inductance', 0.01));
        setImpedanceEquation(cx(resistance, omega * inductance));
        break;
      }
      case 'capacitor': {
        const capacitance = Math.max(1e-15, numberParam(component, 'capacitance', 1e-6));
        const esr = Math.max(0, numberParam(component, 'esr', 0));
        setImpedanceEquation(cx(esr, -1 / (omega * capacitance)));
        break;
      }
      case 'opamp': {
        const gain = Math.max(1, numberParam(component, 'gain', 100000));
        const dcDifferential = acPinVoltage(point, netlist, component, 'IN+') - acPinVoltage(point, netlist, component, 'IN-') + numberParam(component, 'inputOffsetVoltage', 0);
        const positiveRail = acPinVoltage(point, netlist, component, 'V+');
        const negativeRail = acPinVoltage(point, netlist, component, 'V-');
        const headroom = Math.max(0, numberParam(component, 'railHeadroom', 1.5));
        let high = positiveRail - headroom;
        let low = negativeRail + headroom;
        if (high <= low) { high = 15; low = -15; }
        const desired = Math.max(low, Math.min(high, gain * dcDifferential));
        const saturated = desired <= low + 1e-6 || desired >= high - 1e-6;
        if (saturated) {
          // A saturated ideal op-amp has no small-signal output response until
          // its input crosses back out of saturation.
          setVoltageEquation(cx(0));
        } else {
          // A single dominant pole gives A(f) = A0 / (1 + j f/fc).
          // Multiplying the op-amp equation by its denominator keeps the
          // complex MNA stamp linear: (1 + j f/fc)Vout - A0(V+ - V-) = 0.
          // bandwidth = 0 preserves the original ideal, frequency-flat model.
          const bandwidth = numberParam(component, 'bandwidth', 0);
          const denominator = bandwidth > 0 ? cx(1, frequency / bandwidth) : cx(1);
          equationPin(spec, branch, 'OUT', denominator);
          equationPin(spec, branch, 'IN+', cx(-gain));
          equationPin(spec, branch, 'IN-', cx(gain));
          b[branch] = cx(0);
        }
        break;
      }
      case 'logic': case 'dff-q': case 'dff-qbar': case 'timer': case 'sensor':
        setVoltageEquation(cx(0));
        break;
    }
  }

  const x = complexSolve(A, b);
  const nodes: AcPoint['nodes'] = {};
  for (const [id, index] of base.nodeIndex) nodes[id] = { magnitude: cabs(x[index]), phase: cphase(x[index]) * 180 / Math.PI };
  const branchCurrents: AcPoint['branchCurrents'] = {};
  for (const spec of base.branches) {
    const value = x[base.branchIndex.get(`${spec.component.id}:${spec.key}`)!];
    const converted = { magnitude: cabs(value), phase: cphase(value) * 180 / Math.PI };
    if (!branchCurrents[spec.component.id]) branchCurrents[spec.component.id] = converted;
    if (base.branches.filter((candidate) => candidate.component.id === spec.component.id).length > 1) branchCurrents[`${spec.component.id}:${spec.key}`] = converted;
  }
  return { frequency, nodes, branchCurrents };
}

function simulateAc(circuit: Circuit, netlist: Netlist, point: OperatingPoint, frequencies: number[]): AcResult {
  const points: AcPoint[] = [];
  const diagnostics: Diagnostic[] = [];
  for (const frequency of frequencies) {
    if (!Number.isFinite(frequency) || frequency <= 0) continue;
    try { points.push(solveAcFrequency(circuit, netlist, point, frequency)); }
    catch (error) { diagnostics.push({ severity: 'error', message: `AC analysis failed at ${frequency} Hz: ${error instanceof Error ? error.message : 'convergence failure'}` }); }
  }
  return { points, diagnostics };
}

export function simulateCircuit(input: Circuit, options: SimulationOptions = {}): SimulationResult {
  const startedAt = performance.now();
  const validation = validateCircuit(input);
  const validationErrors = validation.filter((diagnostic) => diagnostic.severity === 'error');
  if (validationErrors.length) throw new CircuitSimulationError(validationErrors.map((diagnostic) => diagnostic.message).join(' ') || 'The circuit contains invalid connections or values.', validation);
  let circuit = cloneCircuit(input);
  let netlist = buildNetlist(circuit);
  let solved = solveDC(circuit, netlist);
  const limited = applyCurrentLimits(circuit, solved);
  circuit = limited.circuit;
  netlist = buildNetlist(circuit);
  solved = limited.solved;
  const diagnostics = [...validation, ...netlist.diagnostics, ...limited.diagnostics, ...solved.point.diagnostics];
  const analysis = options.analysis ?? 'tran';
  const result: SimulationResult = {
    circuitId: input.id, analysis, operatingPoint: solved.point, diagnostics,
    startedAt, durationMs: 0, currentLimitEngaged: limited.engaged,
  };
  if (analysis === 'tran') {
    try { result.transient = runTransient(circuit, netlist, solved, options); }
    catch (error) { result.diagnostics.push({ severity: 'error', message: error instanceof Error ? error.message : 'Transient analysis failed.' }); }
    result.diagnostics.push(...(result.transient?.diagnostics ?? []));
  }
  if (analysis === 'ac') {
    const frequencies = options.frequencies?.length ? options.frequencies : [10, 100, 1000, 10000, 100000];
    result.ac = simulateAc(circuit, netlist, solved.point, frequencies);
    result.diagnostics.push(...result.ac.diagnostics);
  }
  result.durationMs = performance.now() - startedAt;
  return result;
}

export function solveOperatingPoint(circuit: Circuit): OperatingPoint {
  const netlist = buildNetlist(circuit);
  return solveDC(circuit, netlist).point;
}

export function getTransientSignal(result: SimulationResult, key: string): number[] {
  return result.transient?.signals[key] ?? [];
}

export function getNodeVoltage(result: SimulationResult, netId: string): number {
  if (netId === '0') return 0;
  return result.operatingPoint.nodes.find((node) => node.id === netId)?.voltage ?? Number.NaN;
}

export function getPinVoltage(result: SimulationResult, circuit: Circuit, probe: PinRef): number {
  const netlist = buildNetlist(circuit);
  const net = getNetForPin(netlist, probe);
  return net ? getNodeVoltage(result, net) : Number.NaN;
}

export function getComponentCurrent(result: SimulationResult, componentId: string): number {
  return result.operatingPoint.componentCurrents[componentId]?.[0] ?? result.operatingPoint.branchCurrents[componentId] ?? Number.NaN;
}

export function getComponentVoltage(result: SimulationResult, circuit: Circuit, componentId: string): number {
  const component = circuit.components.find((candidate) => candidate.id === componentId);
  if (!component) return Number.NaN;
  const definition = getComponentDefinition(component.type);
  const first = definition.pins[0];
  const second = definition.pins[1];
  if (!first || !second) return Number.NaN;
  return componentVoltage(result.operatingPoint, circuit, component, first.name, second.name);
}

export { createSystem, solveSystem, pointFromSolution, makePrevious, stateFromSolution, type System, type PreviousState, type BranchSpec };
