import { cloneCircuit, parseEngineering } from './circuit';
import { getComponentCurrent, getComponentVoltage, getPinVoltage, simulateCircuit } from './solver';
import { waveformMetrics } from './measurements';
import type { Circuit, CircuitComponent, ComponentParams, FaultSpec, RepairMission, SimulationResult } from './types';

export function applyFault(input: Circuit, fault: FaultSpec): Circuit {
  const circuit = cloneCircuit(input);
  if (fault.kind === 'broken-joint' && fault.wireId) circuit.wires = circuit.wires.filter((wire) => wire.id !== fault.wireId);
  const component = circuit.components.find((candidate) => candidate.id === fault.componentId);
  if (!component) return circuit;
  switch (fault.kind) {
    case 'open':
      if (component.type === 'switch') { component.params.closed = false; component.params.period = 0; }
      else component.params.open = true;
      break;
    case 'short':
      if (component.type === 'switch') { component.params.closed = true; component.params.period = 0; component.params.resistance = 0.001; }
      else component.params.short = true;
      break;
    case 'wrong-value':
      if (fault.parameter) component.params[fault.parameter] = fault.value ?? component.params[fault.parameter];
      break;
    case 'degraded-capacitor':
      component.params.esr = Math.max(50, Number(component.params.esr ?? 0));
      if (fault.parameter && fault.value !== undefined) component.params[fault.parameter] = fault.value;
      else component.params.capacitance = Number(component.params.capacitance ?? 1e-6) * 0.2;
      break;
    case 'failed-diode': case 'failed-transistor':
      component.params.open = true;
      break;
    case 'broken-joint':
      if (fault.wireId) circuit.wires = circuit.wires.filter((wire) => wire.id !== fault.wireId);
      break;
    case 'faulty-switch':
      if (component.type === 'switch') { component.params.closed = false; component.params.period = 0; }
      break;
    case 'intermittent-switch':
      if (component.type === 'switch') {
        const period = Number(fault.period);
        const duty = Number(fault.duty);
        const phase = Number(fault.phase);
        component.params.closed = true;
        component.params.period = Number.isFinite(period) && period > 0 ? period : 0.001;
        component.params.duty = Number.isFinite(duty) ? Math.min(100, Math.max(0, duty)) : 25;
        component.params.phase = Number.isFinite(phase) ? ((phase % 1) + 1) % 1 : 0;
        delete component.params.open;
        delete component.params.short;
      }
      break;
  }
  return circuit;
}

export function applyFaults(input: Circuit, faults: FaultSpec[]): Circuit {
  return faults.reduce((circuit, fault) => applyFault(circuit, fault), cloneCircuit(input));
}

/** Parameters for a replacement part, including removal of latent fault flags. */
export function replacementParameters(base: CircuitComponent, reference: CircuitComponent): ComponentParams {
  // A new switch must not retain a periodic contact program from the old part.
  const params = base.type === 'switch' && reference.type === 'switch' ? { ...reference.params } : { ...base.params };
  delete params.open;
  delete params.short;
  delete params.blown;
  if (base.type === 'switch') params.closed = reference.type === 'switch' ? reference.params.closed === true : true;
  return params;
}

export function missionFaults(mission: RepairMission): FaultSpec[] {
  return [mission.fault, ...(mission.additionalFaults ?? [])];
}

function parameterMatches(actual: unknown, expected: unknown): boolean {
  if (typeof actual === 'boolean' || typeof expected === 'boolean') return actual === expected;
  const actualNumber = parseEngineering(actual);
  const expectedNumber = parseEngineering(expected);
  if (Number.isFinite(actualNumber) && Number.isFinite(expectedNumber)) {
    const scale = Math.max(1, Math.abs(actualNumber), Math.abs(expectedNumber));
    return Math.abs(actualNumber - expectedNumber) <= scale * 1e-9;
  }
  return String(actual) === String(expected);
}

function switchParameterMatches(actual: unknown, expected: unknown, key: string): boolean {
  const defaults: Record<string, number> = { period: 0, duty: 50, phase: 0 };
  const fallback = defaults[key];
  return parameterMatches(fallback !== undefined ? actual ?? fallback : actual, fallback !== undefined ? expected ?? fallback : expected);
}

function isSingleFaultActive(mission: RepairMission, circuit: Circuit, fault: FaultSpec): boolean {
  const healthyComponent = mission.healthyCircuit.components.find((component) => component.id === fault.componentId);
  const component = circuit.components.find((candidate) => candidate.id === fault.componentId);
  if (fault.kind === 'broken-joint') return !circuit.wires.some((wire) => wire.id === fault.wireId);
  if (!component || !healthyComponent) return Boolean(fault.componentId);
  switch (fault.kind) {
    case 'open': case 'failed-diode': case 'failed-transistor':
      if (component.type === 'switch') return component.params.closed !== healthyComponent.params.closed || !switchParameterMatches(component.params.period, healthyComponent.params.period, 'period') || component.params.open === true;
      return component.params.open === true;
    case 'short':
      if (component.type === 'switch') return component.params.short === true || !parameterMatches(component.params.resistance, healthyComponent.params.resistance) || !switchParameterMatches(component.params.period, healthyComponent.params.period, 'period') || component.params.closed !== healthyComponent.params.closed;
      return component.params.short === true;
    case 'wrong-value': case 'degraded-capacitor':
      if (fault.parameter) return component.type === 'switch' ? !switchParameterMatches(component.params[fault.parameter], healthyComponent.params[fault.parameter], fault.parameter) : !parameterMatches(component.params[fault.parameter], healthyComponent.params[fault.parameter]);
      return Object.keys({ ...healthyComponent.params, ...component.params }).some((key) => component.type === 'switch' ? !switchParameterMatches(component.params[key], healthyComponent.params[key], key) : !parameterMatches(component.params[key], healthyComponent.params[key]));
    case 'faulty-switch':
      return component.type === 'switch' && (component.params.closed !== healthyComponent.params.closed || !switchParameterMatches(component.params.period, healthyComponent.params.period, 'period'));
    case 'intermittent-switch':
      return ['closed', 'resistance', 'period', 'duty', 'phase', 'open', 'short'].some((key) => component.type === 'switch' ? !switchParameterMatches(component.params[key], healthyComponent.params[key], key) : !parameterMatches(component.params[key], healthyComponent.params[key]));
    default: return false;
  }
}

export function faultKey(fault: FaultSpec): string {
  return fault.kind === 'broken-joint' && fault.wireId ? `wire:${fault.wireId}` : `component:${fault.componentId ?? 'unknown'}`;
}

export function activeFaults(mission: RepairMission, circuit: Circuit): FaultSpec[] {
  return missionFaults(mission).filter((fault) => isSingleFaultActive(mission, circuit, fault));
}

export function isFaultActive(mission: RepairMission, circuit: Circuit): boolean {
  return activeFaults(mission, circuit).length > 0;
}

function verificationValue(result: SimulationResult, circuit: Circuit, mission: RepairMission, transient = false): number {
  const verification = mission.verification;
  if (verification.quantity === 'frequency') {
    if (!transient || !result.transient) return NaN;
    const key = `pin:${verification.componentId}:${verification.pin ?? 'OUT'}`;
    return waveformMetrics(result.transient.times, result.transient.signals[key] ?? []).frequency;
  }
  if (verification.quantity === 'rms') {
    if (!transient || !result.transient) return NaN;
    const key = verification.pin ? `pin:${verification.componentId}:${verification.pin}` : `component:${verification.componentId}`;
    // Unlike AC-coupled meter RMS, this includes DC content: it is the
    // true RMS of the sampled verification waveform.
    return waveformMetrics(result.transient.times, result.transient.signals[key] ?? []).rms;
  }
  if (verification.quantity === 'current') return Math.abs(getComponentCurrent(result, verification.componentId));
  if (verification.pin) return getPinVoltage(result, circuit, { componentId: verification.componentId, pin: verification.pin });
  return getComponentVoltage(result, circuit, verification.componentId);
}

export interface RepairVerification {
  passed: boolean;
  faultActive: boolean;
  totalFaults: number;
  remainingFaults: number;
  expected: number;
  actual: number;
  /** Measurement produced by the catalog's known-good reference circuit. */
  referenceActual: number;
  referenceMatches: boolean;
  message: string;
}

function verificationOptions(mission: RepairMission, circuit: Circuit) {
  const quantity = mission.verification.quantity;
  if (quantity === 'frequency') return { analysis: 'tran' as const, duration: 0.02, maxPoints: 500 };
  if (quantity !== 'rms') return { analysis: 'dc' as const };
  const periods = missionFaults(mission)
    .filter((fault) => fault.kind === 'intermittent-switch' && Number.isFinite(fault.period) && Number(fault.period) > 0)
    .map((fault) => Number(fault.period));
  for (const component of [...circuit.components, ...mission.healthyCircuit.components]) {
    if (component.type !== 'switch') continue;
    const period = Number(component.params.period);
    if (Number.isFinite(period) && period > 0) periods.push(period);
  }
  const shortestPeriod = periods.length ? Math.min(...periods) : 0;
  if (shortestPeriod > 0) {
    // Four complete cycles with 500 samples per cycle resolve contact
    // transitions while keeping verification work bounded by the solver.
    return { analysis: 'tran' as const, duration: shortestPeriod * 4, step: shortestPeriod / 500, maxPoints: 2000 };
  }
  return { analysis: 'tran' as const, duration: 0.02, maxPoints: 2000 };
}

export function verifyMission(mission: RepairMission, circuit: Circuit): RepairVerification {
  const totalFaults = missionFaults(mission).length;
  const remainingFaults = missionFaults(mission).filter((fault) => isSingleFaultActive(mission, circuit, fault)).length;
  const faultActive = remainingFaults > 0;
  try {
    const needsTransient = mission.verification.quantity === 'frequency' || mission.verification.quantity === 'rms';
    const options = verificationOptions(mission, circuit);
    const healthyResult = simulateCircuit(mission.healthyCircuit, options);
    const actualResult = simulateCircuit(circuit, options);
    const expected = mission.verification.expected;
    const referenceActual = verificationValue(healthyResult, mission.healthyCircuit, mission, needsTransient);
    const actual = verificationValue(actualResult, circuit, mission, needsTransient);
    const tolerance = mission.verification.tolerance;
    const referenceMatches = Number.isFinite(referenceActual) && Math.abs(referenceActual - expected) <= tolerance;
    const matches = Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance;
    const passed = !faultActive && referenceMatches && matches;
    let message: string;
    if (!referenceMatches) message = `The known-good reference does not match its declared target: expected ${expected} ${mission.verification.unit}, reference measured ${Number.isFinite(referenceActual) ? referenceActual.toFixed(4) : '—'} ${mission.verification.unit}. Check the circuit model or mission data.`;
    else if (passed) message = 'Repair verified: the fault is cleared and the measurement matches the declared known-good target.';
    else if (faultActive) message = `${remainingFaults} of ${totalFaults} injected fault${totalFaults === 1 ? '' : 's'} remain. Continue diagnosing or repair the connection.`;
    else if (!matches) message = `Measurement mismatch: expected ${expected.toFixed(4)} ${mission.verification.unit}, measured ${Number.isFinite(actual) ? actual.toFixed(4) : '—'} ${mission.verification.unit}.`;
    else message = 'The circuit could not be verified. Check connections and component values.';
    return { passed, faultActive, totalFaults, remainingFaults, expected, actual, referenceActual, referenceMatches, message };
  } catch (error) {
    return { passed: false, faultActive, totalFaults, remainingFaults, expected: NaN, actual: NaN, referenceActual: NaN, referenceMatches: false, message: error instanceof Error ? error.message : 'Repair verification failed.' };
  }
}

/** Build a fresh faulty board from a mission's healthy reference and fault pool. */
export function randomizeMissionFault(mission: RepairMission, random: () => number = Math.random): RepairMission {
  const variants = [mission.fault, ...(mission.faultVariants ?? [])];
  const index = Math.min(variants.length - 1, Math.max(0, Math.floor(random() * variants.length)));
  const fault = variants[index];
  const next = { ...mission, fault };
  return { ...next, circuit: applyFaults(mission.healthyCircuit, missionFaults(next)) };
}
