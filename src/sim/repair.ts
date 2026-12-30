import { cloneCircuit, parseEngineering } from './circuit';
import { getComponentCurrent, getComponentVoltage, getPinVoltage, simulateCircuit } from './solver';
import { waveformMetrics } from './measurements';
import type { Circuit, FaultSpec, RepairMission, SimulationResult } from './types';

export function applyFault(input: Circuit, fault: FaultSpec): Circuit {
  const circuit = cloneCircuit(input);
  if (fault.kind === 'broken-joint' && fault.wireId) circuit.wires = circuit.wires.filter((wire) => wire.id !== fault.wireId);
  const component = circuit.components.find((candidate) => candidate.id === fault.componentId);
  if (!component) return circuit;
  switch (fault.kind) {
    case 'open':
      if (component.type === 'switch') component.params.closed = false;
      else component.params.open = true;
      break;
    case 'short':
      if (component.type === 'switch') { component.params.closed = true; component.params.resistance = 0.001; }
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
      component.params.closed = false;
      break;
  }
  return circuit;
}

export function applyFaults(input: Circuit, faults: FaultSpec[]): Circuit {
  return faults.reduce((circuit, fault) => applyFault(circuit, fault), cloneCircuit(input));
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

function isSingleFaultActive(mission: RepairMission, circuit: Circuit, fault: FaultSpec): boolean {
  const healthyComponent = mission.healthyCircuit.components.find((component) => component.id === fault.componentId);
  const component = circuit.components.find((candidate) => candidate.id === fault.componentId);
  if (fault.kind === 'broken-joint') return !circuit.wires.some((wire) => wire.id === fault.wireId);
  if (!component || !healthyComponent) return Boolean(fault.componentId);
  switch (fault.kind) {
    case 'open': case 'failed-diode': case 'failed-transistor': return component.params.open === true || (component.type === 'switch' && component.params.closed === false);
    case 'short': return component.params.short === true || (component.type === 'switch' && Number(component.params.resistance) <= 0.001);
    case 'wrong-value': case 'degraded-capacitor':
      if (fault.parameter) return !parameterMatches(component.params[fault.parameter], healthyComponent.params[fault.parameter]);
      return Object.keys({ ...healthyComponent.params, ...component.params }).some((key) => !parameterMatches(component.params[key], healthyComponent.params[key]));
    case 'faulty-switch': return component.params.closed !== healthyComponent.params.closed;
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

export function verifyMission(mission: RepairMission, circuit: Circuit): RepairVerification {
  const totalFaults = missionFaults(mission).length;
  const remainingFaults = missionFaults(mission).filter((fault) => isSingleFaultActive(mission, circuit, fault)).length;
  const faultActive = remainingFaults > 0;
  try {
    const needsTransient = mission.verification.quantity === 'frequency';
    const options = needsTransient ? { analysis: 'tran' as const, duration: 0.02, maxPoints: 500 } : { analysis: 'dc' as const };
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
