import { getComponentDefinition, makeComponent } from './library';
import { buildNetlist, cloneCircuit, getNetForPin, pinKey } from './circuit';
import { getPinVoltage, simulateCircuit } from './solver';
import type { Circuit, MeasurementResult, Probe, SimulationResult } from './types';

export interface WaveformMetrics {
  minimum: number;
  maximum: number;
  peakToPeak: number;
  rms: number;
  average: number;
  frequency: number;
  period: number;
}

export function probeLabel(circuit: Circuit, probe: Probe): string {
  const component = circuit.components.find((candidate) => candidate.id === probe.componentId);
  if (!component) return 'Missing terminal';
  const definition = getComponentDefinition(component.type);
  const pin = definition.pins.find((candidate) => candidate.name === probe.pin);
  return `${component.refdes}.${pin?.label ?? probe.pin}`;
}

export function probeOptions(circuit: Circuit): { value: string; label: string; probe: Probe }[] {
  return circuit.components.flatMap((component) => getComponentDefinition(component.type).pins.map((pin) => ({
    value: `${component.id}:${pin.name}`,
    label: `${component.refdes} · ${pin.label}`,
    probe: { componentId: component.id, pin: pin.name },
  })));
}

export function parseProbe(value: string): Probe | undefined {
  const separator = value.indexOf(':');
  if (separator < 1) return undefined;
  return { componentId: value.slice(0, separator), pin: value.slice(separator + 1) };
}

export function probeKey(probe: Probe): string { return `${probe.componentId}:${probe.pin}`; }

function voltageBetween(result: SimulationResult, circuit: Circuit, a: Probe, b: Probe): number {
  return getPinVoltage(result, circuit, a) - getPinVoltage(result, circuit, b);
}

function disableSources(circuit: Circuit): void {
  for (const component of circuit.components) {
    if (['dc-source', 'ac-source', 'pulse-source', 'current-source', 'usb'].includes(component.type)) component.params.enabled = false;
  }
}

function removeIndependentSources(circuit: Circuit): void {
  const sourceIds = new Set(circuit.components.filter((component) => ['dc-source', 'ac-source', 'pulse-source', 'current-source', 'usb'].includes(component.type)).map((component) => component.id));
  circuit.components = circuit.components.filter((component) => !sourceIds.has(component.id));
  circuit.wires = circuit.wires.filter((wire) => !sourceIds.has(wire.from.componentId) && !sourceIds.has(wire.to.componentId));
}

function addTestConnection(circuit: Circuit, kind: 'resistor' | 'voltage' | 'current', a: Probe, b: Probe, value: number): string {
  const id = `__measure_${kind}`;
  const component = kind === 'resistor'
    ? makeComponent('resistor', id, 'MTR', 0, 0, { resistance: value })
    : kind === 'voltage'
      ? makeComponent('dc-source', id, 'MTR', 0, 0, { voltage: value, enabled: true, currentLimit: 0 })
      : makeComponent('current-source', id, 'MTR', 0, 0, { current: value, enabled: true });
  circuit.components.push(component);
  const plusPin = kind === 'resistor' ? '1' : '+';
  const minusPin = kind === 'resistor' ? '2' : '-';
  circuit.wires.push(
    { id: `${id}_a`, from: a, to: { componentId: id, pin: plusPin } },
    { id: `${id}_b`, from: b, to: { componentId: id, pin: minusPin } },
  );
  return id;
}

export function measureVoltage(result: SimulationResult, circuit: Circuit, a: Probe, b: Probe, mode: 'dc' | 'ac' = 'dc'): MeasurementResult {
  if (mode === 'dc') {
    const value = voltageBetween(result, circuit, a, b);
    return { value, unit: 'V', label: 'DC voltage', warning: Number.isFinite(value) ? undefined : 'The selected terminals do not have a solved voltage.' };
  }
  const netlist = buildNetlist(circuit);
  const netA = getNetForPin(netlist, a);
  const netB = getNetForPin(netlist, b);
  if (!netA || !netB || !result.transient) return { value: Number.NaN, unit: 'V', label: 'AC voltage', warning: 'Run a transient simulation to measure AC voltage.' };
  const aSignal = result.transient.signals[`node:${netA}`] ?? [];
  const bSignal = result.transient.signals[`node:${netB}`] ?? [];
  const length = Math.min(aSignal.length, bSignal.length);
  if (length < 2) return { value: Number.NaN, unit: 'V', label: 'AC voltage', warning: 'Not enough waveform samples.' };
  let sum = 0;
  for (let index = 0; index < length; index += 1) sum += aSignal[index] - bSignal[index];
  const mean = sum / length;
  let sumSquares = 0;
  for (let index = 0; index < length; index += 1) {
    const acDifference = aSignal[index] - bSignal[index] - mean;
    sumSquares += acDifference * acDifference;
  }
  return { value: Math.sqrt(sumSquares / length), unit: 'V', label: 'AC-coupled RMS voltage' };
}

export function measureCurrent(circuit: Circuit, a: Probe, b: Probe): MeasurementResult {
  if (probeKey(a) === probeKey(b)) return { value: 0, unit: 'A', label: 'DC current' };
  const copy = cloneCircuit(circuit);
  const id = addTestConnection(copy, 'resistor', a, b, 0.01);
  try {
    const result = simulateCircuit(copy, { analysis: 'dc' });
    const component = copy.components.find((candidate) => candidate.id === id)!;
    const definition = getComponentDefinition(component.type);
    const netlist = buildNetlist(copy);
    const netA = getNetForPin(netlist, { componentId: id, pin: definition.pins[0].name });
    const netB = getNetForPin(netlist, { componentId: id, pin: definition.pins[1].name });
    const nodeA = result.operatingPoint.nodes.find((node) => node.id === netA)?.voltage ?? 0;
    const nodeB = result.operatingPoint.nodes.find((node) => node.id === netB)?.voltage ?? 0;
    const value = (nodeA - nodeB) / 0.01;
    return { value, unit: 'A', label: 'DC current (10 mΩ shunt)', warning: Math.abs(value) > 10 ? 'Reading exceeds the educational bench current range.' : undefined };
  } catch (error) {
    return { value: Number.NaN, unit: 'A', label: 'DC current', warning: error instanceof Error ? error.message : 'Current measurement failed.' };
  }
}

export function measureResistance(circuit: Circuit, a: Probe, b: Probe): MeasurementResult {
  const netlist = buildNetlist(circuit);
  if (getNetForPin(netlist, a) === getNetForPin(netlist, b)) return { value: 0, unit: 'Ω', label: 'Resistance' };
  const copy = cloneCircuit(circuit);
  disableSources(copy);
  const id = addTestConnection(copy, 'voltage', a, b, 1);
  try {
    const result = simulateCircuit(copy, { analysis: 'dc' });
    const current = Math.abs(result.operatingPoint.branchCurrents[id] ?? Number.NaN);
    const value = current > 1e-12 ? 1 / current : Number.POSITIVE_INFINITY;
    return { value, unit: 'Ω', label: 'Resistance (1 V test)', warning: !Number.isFinite(value) ? 'Open circuit or excessively high resistance.' : value > 1e6 ? 'High-resistance reading; tolerance and meter burden may matter.' : undefined };
  } catch (error) {
    return { value: Number.NaN, unit: 'Ω', label: 'Resistance', warning: error instanceof Error ? error.message : 'Resistance measurement failed.' };
  }
}

export function measureDiode(circuit: Circuit, a: Probe, b: Probe): MeasurementResult {
  const copy = cloneCircuit(circuit);
  disableSources(copy);
  // Inject 1 mA into terminal A so a forward-biased diode between A and B
  // develops its forward voltage. The original circuit is never modified.
  addTestConnection(copy, 'current', b, a, 0.001);
  try {
    const result = simulateCircuit(copy, { analysis: 'dc' });
    const value = voltageBetween(result, copy, a, b);
    return { value, unit: 'V', label: 'Diode forward voltage (1 mA)', warning: value < 0.15 ? 'No forward junction drop detected; check orientation or an open device.' : undefined };
  } catch (error) {
    return { value: Number.NaN, unit: 'V', label: 'Diode test', warning: error instanceof Error ? error.message : 'Diode test failed.' };
  }
}

export interface LcrMeasurement extends MeasurementResult {
  resistance: number;
  reactance: number;
  inductance: number;
  capacitance: number;
  phase: number;
}

export function measureImpedance(circuit: Circuit, a: Probe, b: Probe, frequency: number): LcrMeasurement {
  const copy = cloneCircuit(circuit);
  // A disabled ideal voltage source is a short. Remove source branches for
  // this test so a source directly across the probes cannot short the DUT.
  removeIndependentSources(copy);
  const id = `__measure_lcr`;
  const source = makeComponent('ac-source', id, 'LCR', 0, 0, { amplitude: 1, offset: 0, dc: 0, frequency, phase: 0, waveform: 'sine', enabled: true });
  copy.components.push(source);
  copy.wires.push(
    { id: `${id}_a`, from: a, to: { componentId: id, pin: '+' } },
    { id: `${id}_b`, from: b, to: { componentId: id, pin: '-' } },
  );
  const empty: LcrMeasurement = { value: NaN, unit: 'Ω', label: 'Impedance', resistance: NaN, reactance: NaN, inductance: NaN, capacitance: NaN, phase: NaN, warning: 'Impedance measurement failed.' };
  try {
    const result = simulateCircuit(copy, { analysis: 'ac', frequencies: [frequency] });
    const point = result.ac?.points[0];
    const current = point?.branchCurrents[id];
    if (!point || !current || current.magnitude < 1e-15) return { ...empty, warning: 'Open circuit or no measurable AC current.' };
    const magnitude = 1 / current.magnitude;
    // The MNA source branch current enters the source's + terminal, so the
    // load current is its negative. Include that 180° reversal in Z = V / I.
    const rawPhaseDegrees = -current.phase + 180;
    const phaseDegrees = ((rawPhaseDegrees + 180) % 360 + 360) % 360 - 180;
    const phase = phaseDegrees * Math.PI / 180;
    const resistance = magnitude * Math.cos(phase);
    const reactance = magnitude * Math.sin(phase);
    const omega = 2 * Math.PI * frequency;
    const inductance = reactance > 0 ? reactance / omega : 0;
    const capacitance = reactance < 0 ? 1 / (omega * Math.abs(reactance)) : 0;
    return { value: magnitude, unit: 'Ω', label: `Impedance at ${frequency} Hz`, resistance, reactance, inductance, capacitance, phase: phaseDegrees };
  } catch (error) {
    return { ...empty, warning: error instanceof Error ? error.message : 'Impedance measurement failed.' };
  }
}

export function waveformMetrics(times: number[], signal: number[]): WaveformMetrics {
  const length = Math.min(times.length, signal.length);
  if (length === 0) return { minimum: NaN, maximum: NaN, peakToPeak: NaN, rms: NaN, average: NaN, frequency: NaN, period: NaN };
  const values = signal.slice(0, length);
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const average = values.reduce((sum, value) => sum + value, 0) / length;
  const rms = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / length);
  const centered = values.map((value) => value - average);
  const crossings: number[] = [];
  for (let index = 1; index < length; index += 1) {
    if (centered[index - 1] < 0 && centered[index] >= 0) {
      const fraction = -centered[index - 1] / (centered[index] - centered[index - 1] || 1);
      crossings.push(times[index - 1] + fraction * (times[index] - times[index - 1]));
    }
  }
  let frequency = NaN;
  let period = NaN;
  if (crossings.length >= 2) {
    period = (crossings.at(-1)! - crossings[0]!) / (crossings.length - 1);
    frequency = period > 0 ? 1 / period : NaN;
  }
  return { minimum, maximum, peakToPeak: maximum - minimum, rms, average, frequency, period };
}

export function cursorMeasurement(times: number[], signal: number[], cursorA: number, cursorB: number): { deltaTime: number; deltaVoltage: number; frequency: number } {
  const interpolate = (time: number): number => {
    if (times.length === 0) return NaN;
    if (time <= times[0]) return signal[0];
    if (time >= times.at(-1)!) return signal.at(-1)!;
    let index = 1;
    while (index < times.length && times[index] < time) index += 1;
    const fraction = (time - times[index - 1]) / (times[index] - times[index - 1] || 1);
    return signal[index - 1] + fraction * (signal[index] - signal[index - 1]);
  };
  const deltaTime = cursorB - cursorA;
  const deltaVoltage = interpolate(cursorB) - interpolate(cursorA);
  return { deltaTime, deltaVoltage, frequency: deltaTime !== 0 ? 1 / deltaTime : NaN };
}

export function downloadText(filename: string, text: string, type = 'text/plain'): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function waveformCsv(times: number[], channels: { name: string; values: number[] }[]): string {
  const header = ['time_s', ...channels.map((channel) => channel.name)].join(',');
  const rows = times.map((time, index) => [time, ...channels.map((channel) => channel.values[index] ?? '')].join(','));
  return [header, ...rows].join('\n');
}

export function pinNet(circuit: Circuit, probe: Probe): string | undefined {
  return getNetForPin(buildNetlist(circuit), probe);
}

export { pinKey };
