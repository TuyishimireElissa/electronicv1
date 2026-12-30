import { buildNetlist, getNetForPin } from '../sim/circuit';
import { getComponentDefinition } from '../sim/library';
import { measureCurrent, measureDiode, measureResistance, measureVoltage } from '../sim/measurements';
import { simulateCircuit } from '../sim/solver';
import type { Circuit, CircuitComponent, ComponentParams, ComponentType, OperatingPoint, Probe, SimulationResult } from '../sim/types';

export type BreadboardSize = 400 | 830;
export type BoardPartKind = 'resistor' | 'led' | 'button' | 'source' | 'jumper' | 'capacitor' | 'diode' | 'zener' | 'motor' | 'speaker' | 'lamp' | 'ldr';

export interface BreadboardHole {
  id: string;
  kind: 'terminal' | 'rail';
  row: number;
  column: number;
  rail: number;
  side: 'left' | 'right';
  index: number;
  label: string;
  net: string;
  x: number;
  y: number;
}

export interface BoardPlacement {
  id: string;
  kind: BoardPartKind;
  /** First and second terminals, in orientation order. */
  holes: [string, string];
  params: ComponentParams;
}

export interface BreadboardState {
  version: 1;
  size: BreadboardSize;
  placements: BoardPlacement[];
}

export const BOARD_PARTS: { kind: BoardPartKind; label: string; detail: string; pins: [string, string] }[] = [
  { kind: 'resistor', label: 'Resistor', detail: '1 kΩ · pins 1 / 2', pins: ['1', '2'] },
  { kind: 'led', label: 'LED', detail: 'Anode pin 1 → cathode pin 2', pins: ['1', '2'] },
  { kind: 'button', label: 'Push button', detail: 'Momentary contact · pins 1 / 2', pins: ['1', '2'] },
  { kind: 'source', label: 'DC source', detail: '5 V educational source · + / −', pins: ['+', '-'] },
  { kind: 'jumper', label: 'Jumper wire', detail: 'Low-resistance board link', pins: ['1', '2'] },
  { kind: 'capacitor', label: 'Capacitor', detail: '1 µF educational model', pins: ['1', '2'] },
  { kind: 'diode', label: 'Silicon diode', detail: 'Pin 1 anode → pin 2 cathode', pins: ['1', '2'] },
  { kind: 'zener', label: 'Zener diode', detail: '5.1 V educational model', pins: ['1', '2'] },
  { kind: 'ldr', label: 'LDR', detail: 'Light-dependent resistance', pins: ['1', '2'] },
  { kind: 'motor', label: 'DC motor', detail: 'Resistive winding model', pins: ['1', '2'] },
  { kind: 'speaker', label: 'Speaker', detail: '8 Ω audio load model', pins: ['1', '2'] },
  { kind: 'lamp', label: 'Lamp', detail: '20 Ω lamp load model', pins: ['1', '2'] },
];

const terminalRows = (size: BreadboardSize): number => size === 830 ? 63 : 30;
const railHoles = (size: BreadboardSize): number => size === 830 ? 50 : 25;
export const BOARD_WIDTH = 560;
export const boardHeight = (size: BreadboardSize): number => terminalRows(size) * 9 + 110;

/**
 * Generate physical hole identities and their internal nets. Terminal rows have
 * five holes on each side of the centre channel. Power rails are intentionally
 * continuous educational rails, rather than a claim about a particular brand's
 * split-rail manufacturing layout.
 */
export function getBoardHoles(size: BreadboardSize): BreadboardHole[] {
  const rows = terminalRows(size);
  const rails = railHoles(size);
  const height = boardHeight(size);
  const holes: BreadboardHole[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < 10; column += 1) {
      const side = column < 5 ? 'left' : 'right';
      holes.push({
        id: `t-${row}-${column}`,
        kind: 'terminal',
        row,
        column,
        rail: -1,
        side,
        index: column,
        label: `R${row + 1} ${side === 'left' ? 'L' : 'R'}${(column % 5) + 1}`,
        net: `row-${row}-${side}`,
        x: 90 + column * 42,
        y: 70 + row * 9,
      });
    }
  }
  for (let rail = 0; rail < 4; rail += 1) {
    const side = rail % 2 === 0 ? 'left' : 'right';
    for (let index = 0; index < rails; index += 1) {
      holes.push({
        id: `p-${rail}-${index}`,
        kind: 'rail',
        row: rail < 2 ? -1 : rows,
        column: -1,
        rail,
        side,
        index,
        label: `Rail ${rail + 1} · ${side} · ${index + 1}`,
        net: `rail-${rail}`,
        // Top/bottom rails are split into distinct left and right halves;
        // otherwise two SVG holes would occupy exactly the same coordinate.
        x: (rail % 2 === 0 ? 30 : 310) + (index * 220) / Math.max(1, rails - 1),
        y: rail < 2 ? 24 : height - 24,
      });
    }
  }
  return holes;
}

export function holeMap(size: BreadboardSize): Map<string, BreadboardHole> {
  return new Map(getBoardHoles(size).map((hole) => [hole.id, hole]));
}

export function netForHole(size: BreadboardSize, holeId: string): string | undefined {
  return holeMap(size).get(holeId)?.net;
}

export function defaultBoardParams(kind: BoardPartKind): ComponentParams {
  switch (kind) {
    case 'resistor': return { resistance: 1000, tolerance: 5 };
    case 'led': return { vf: 2, rd: 15, temperature: 25 };
    case 'button': return { closed: true, resistance: 0.05, period: 0, duty: 50, phase: 0 };
    case 'source': return { voltage: 5, enabled: true, currentLimit: 0 };
    case 'jumper': return { resistance: 0.05 };
    case 'capacitor': return { capacitance: 1e-6, esr: 0.1, tolerance: 10 };
    case 'diode': return { vf: 0.7, rd: 5, temperature: 25 };
    case 'zener': return { vf: 0.7, rd: 5, vz: 5.1, rz: 8, temperature: 25 };
    case 'ldr': return { resistance: 10000, beta: 3950, temperature: 25 };
    case 'motor': return { resistance: 12, backEmf: 0 };
    case 'speaker': return { resistance: 8 };
    case 'lamp': return { resistance: 20 };
  }
}

export function boardPartType(kind: BoardPartKind): ComponentType {
  switch (kind) {
    case 'button': return 'switch';
    case 'source': return 'dc-source';
    case 'jumper': return 'connector';
    case 'ldr': return 'thermistor';
    default: return kind;
  }
}

export function boardPinNames(kind: BoardPartKind): [string, string] {
  return kind === 'source' ? ['+', '-'] : ['1', '2'];
}

function placementPosition(placement: BoardPlacement, holes: Map<string, BreadboardHole>): { x: number; y: number } {
  const first = holes.get(placement.holes[0]);
  const second = holes.get(placement.holes[1]);
  return { x: ((first?.x ?? 0) + (second?.x ?? 0)) / 2, y: ((first?.y ?? 0) + (second?.y ?? 0)) / 2 };
}

/** Translate a breadboard into the existing solver's circuit representation. */
export function breadboardToCircuit(state: BreadboardState): Circuit {
  const holes = holeMap(state.size);
  const components: CircuitComponent[] = state.placements.map((placement) => ({
    id: placement.id,
    refdes: `${placement.kind === 'source' ? 'V' : placement.kind === 'led' ? 'D' : placement.kind === 'resistor' ? 'R' : placement.kind === 'button' ? 'S' : placement.kind === 'jumper' ? 'J' : 'X'}-${state.placements.indexOf(placement) + 1}`,
    type: boardPartType(placement.kind),
    ...placementPosition(placement, holes),
    rotation: 0,
    params: { ...placement.params },
  }));
  const pinHoles: { componentId: string; pin: string; hole: string; net: string }[] = [];
  for (const placement of state.placements) {
    const pins = boardPinNames(placement.kind);
    pins.forEach((pin, index) => {
      const hole = placement.holes[index];
      const net = holes.get(hole)?.net;
      if (net) pinHoles.push({ componentId: placement.id, pin, hole, net });
    });
  }
  const wires: Circuit['wires'] = [];
  const groups = new Map<string, typeof pinHoles>();
  pinHoles.forEach((pin) => groups.set(pin.net, [...(groups.get(pin.net) ?? []), pin]));
  for (const [net, pins] of groups) {
    const first = pins[0];
    pins.slice(1).forEach((pin, index) => {
      wires.push({
        id: `board-net-${net}-${index}`,
        from: { componentId: first.componentId, pin: first.pin },
        to: { componentId: pin.componentId, pin: pin.pin },
      });
    });
  }
  return { id: `breadboard-${state.size}`, name: `${state.size}-point breadboard`, description: 'Solver-backed educational breadboard with documented internal nets.', components, wires };
}

export function createLedBoard(size: BreadboardSize = 830, broken = false): BreadboardState {
  const placement = (id: string, kind: BoardPartKind, holes: [string, string], params: ComponentParams = {}): BoardPlacement => ({
    id, kind, holes, params: { ...defaultBoardParams(kind), ...params },
  });
  const rows = size === 830 ? 63 : 30;
  const firstRow = 2;
  const secondRow = Math.max(6, Math.floor(rows * 0.35));
  const thirdRow = Math.min(rows - 2, Math.floor(rows * 0.65));
  return {
    version: 1,
    size,
    placements: [
      placement('source', 'source', ['p-0-0', 'p-2-0']),
      placement('j1', 'jumper', ['p-0-1', `t-${firstRow}-0`]),
      // Components straddle the centre channel; jumpers connect successive
      // rows. This is both easier to inspect and closer to real hand wiring.
      placement('r1', 'resistor', [`t-${firstRow}-4`, `t-${firstRow}-5`]),
      placement('j2', 'jumper', [`t-${firstRow}-6`, `t-${secondRow}-0`]),
      placement('d1', 'led', [`t-${secondRow}-4`, `t-${secondRow}-5`], broken ? { open: true } : {}),
      placement('j3', 'jumper', [`t-${secondRow}-6`, `t-${thirdRow}-0`]),
      placement('s1', 'button', [`t-${thirdRow}-4`, `t-${thirdRow}-5`]),
      placement('j4', 'jumper', [`t-${thirdRow}-6`, 'p-2-1']),
    ],
  };
}

export function emptyBoard(size: BreadboardSize = 830): BreadboardState {
  return { version: 1, size, placements: [] };
}

export function isValidBoardState(value: unknown): value is BreadboardState {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<BreadboardState>;
  if (candidate.version !== 1 || (candidate.size !== 400 && candidate.size !== 830) || !Array.isArray(candidate.placements)) return false;
  const holes = holeMap(candidate.size);
  return candidate.placements.every((placement) => placement && typeof placement.id === 'string' && BOARD_PARTS.some((part) => part.kind === placement.kind) && Array.isArray(placement.holes) && placement.holes.length === 2 && placement.holes.every((hole) => typeof hole === 'string' && holes.has(hole)) && placement.params && typeof placement.params === 'object');
}

export function boardProbeForHole(state: BreadboardState, circuit: Circuit, holeId: string): Probe | null {
  const holes = holeMap(state.size);
  const net = holes.get(holeId)?.net;
  if (!net) return null;
  const netlist = buildNetlist(circuit);
  for (const placement of state.placements) {
    const pins = boardPinNames(placement.kind);
    for (let index = 0; index < pins.length; index += 1) {
      if (placement.holes[index] !== holeId && holes.get(placement.holes[index])?.net !== net) continue;
      const probe = { componentId: placement.id, pin: pins[index] };
      if (getNetForPin(netlist, probe)) return probe;
    }
  }
  // An empty hole can still belong to a net with a component terminal.
  for (const component of circuit.components) {
    const definition = getComponentDefinition(component.type);
    for (const pin of definition.pins) {
      const probe = { componentId: component.id, pin: pin.name };
      if (getNetForPin(netlist, probe)) {
        // Only use a representative from the requested breadboard net. The
        // placement loop above normally handles this; this fallback is for
        // imported/custom board data with a different pin naming convention.
        const placement = state.placements.find((candidate) => candidate.id === component.id);
        if (placement && placement.holes.some((hole) => holes.get(hole)?.net === net)) return probe;
      }
    }
  }
  return null;
}

export interface BoardMeasurement {
  value: number;
  unit: string;
  label: string;
  warning?: string;
  /** True when the reading supplies evidence of a fault for the guided mission. */
  faultEvidence?: boolean;
}

export function measureBoard(
  state: BreadboardState,
  circuit: Circuit,
  result: SimulationResult,
  mode: 'dcv' | 'resistance' | 'continuity' | 'diode' | 'current',
  holeA: string | null,
  holeB: string | null,
): BoardMeasurement {
  if (!holeA || !holeB) return { value: Number.NaN, unit: mode === 'dcv' || mode === 'diode' ? 'V' : mode === 'current' ? 'A' : 'Ω', label: mode, warning: 'Place both probes on breadboard holes.' };
  const a = boardProbeForHole(state, circuit, holeA);
  const b = boardProbeForHole(state, circuit, holeB);
  if (!a || !b) return { value: Number.NaN, unit: mode === 'dcv' || mode === 'diode' ? 'V' : mode === 'current' ? 'A' : 'Ω', label: mode, warning: 'A probe is on an unconnected net; add a component or jumper.' };
  try {
    if (mode === 'dcv') return measureVoltage(result, circuit, a, b, 'dc');
    if (mode === 'resistance') return measureResistance(circuit, a, b);
    if (mode === 'diode') return measureDiode(circuit, a, b);
    if (mode === 'continuity') {
      const sameNet = boardProbeForHole(state, circuit, holeA) && boardProbeForHole(state, circuit, holeB) && (() => {
        const netlist = buildNetlist(circuit);
        return getNetForPin(netlist, a) === getNetForPin(netlist, b);
      })();
      return { value: sameNet ? 0 : Number.POSITIVE_INFINITY, unit: 'Ω', label: 'Continuity', warning: sameNet ? 'Beep · connected' : 'No continuity · open net' };
    }
    // A 10 mΩ shunt gives a solver-backed current reading without changing the
    // saved board or the original circuit.
    return measureCurrent(circuit, a, b);
  } catch (error) {
    return { value: Number.NaN, unit: mode === 'dcv' || mode === 'diode' ? 'V' : mode === 'current' ? 'A' : 'Ω', label: mode, warning: error instanceof Error ? error.message : 'Measurement failed.' };
  }
}

export function boardLedEvidence(state: BreadboardState): { result: SimulationResult | null; circuit: Circuit; led?: BoardPlacement; source?: BoardPlacement; message: string } {
  const circuit = breadboardToCircuit(state);
  let result: SimulationResult | null = null;
  try { result = simulateCircuit(circuit, { analysis: 'dc' }); } catch { /* UI displays the solver error separately. */ }
  const led = state.placements.find((placement) => placement.kind === 'led');
  const source = state.placements.find((placement) => placement.kind === 'source');
  if (!led || !source || !result) return { result, circuit, message: 'Place a source and LED, then run the solver.' };
  const current = Math.abs(result.operatingPoint.branchCurrents[source.id] ?? 0);
  const ledCircuit = circuit.components.find((component) => component.id === led.id);
  const forwardVoltage = ledCircuit && result ? componentVoltageSafe(result.operatingPoint, circuit, ledCircuit) : Number.NaN;
  return {
    result, circuit, led, source,
    message: current > 0.0005 && forwardVoltage > 1.5
      ? `LED is conducting: ${formatCurrent(current)} at ${forwardVoltage.toFixed(2)} V forward drop.`
      : `No useful LED current (${formatCurrent(current)}); inspect orientation, the button, jumpers, and LED continuity.`,
  };
}

function componentVoltageSafe(point: OperatingPoint, circuit: Circuit, component: CircuitComponent): number {
  const netlist = buildNetlist(circuit);
  const a = getNetForPin(netlist, { componentId: component.id, pin: '1' });
  const b = getNetForPin(netlist, { componentId: component.id, pin: '2' });
  if (!a || !b) return Number.NaN;
  const voltage = (node: string | undefined): number => node === '0' ? 0 : point.nodes.find((candidate) => candidate.id === node)?.voltage ?? Number.NaN;
  return voltage(a) - voltage(b);
}

function formatCurrent(current: number): string {
  return Number.isFinite(current) ? `${(current * 1000).toFixed(2)} mA` : '0 mA';
}

export function ledRepairReading(state: BreadboardState): BoardMeasurement {
  const circuit = breadboardToCircuit(state);
  const led = state.placements.find((placement) => placement.kind === 'led');
  if (!led) return { value: Number.NaN, unit: 'V', label: 'LED diode test', warning: 'No LED is installed.' };
  let result: SimulationResult;
  try { result = simulateCircuit(circuit, { analysis: 'dc' }); }
  catch (error) { return { value: Number.NaN, unit: 'V', label: 'LED diode test', warning: error instanceof Error ? error.message : 'Solver failed.' }; }
  const source = state.placements.find((placement) => placement.kind === 'source');
  const poweredCurrent = source ? Math.abs(result.operatingPoint.branchCurrents[source.id] ?? 0) : 0;
  // Test the junction in isolation with a resistive forward-bias circuit. An
  // ideal current source into an open LED can fail to converge and is not a
  // useful diagnostic reading.
  const ledComponent = circuit.components.find((component) => component.id === led.id);
  if (!ledComponent) return { value: Number.NaN, unit: 'V', label: 'Isolated LED forward test', warning: 'LED component is missing.' };
  const isolated: Circuit = {
    id: 'isolated-led-test', name: 'Isolated LED forward test',
    components: [
      ledComponent,
      { id: 'test-series-resistor', refdes: 'TR', type: 'resistor', x: 0, y: 0, rotation: 0, params: { resistance: 1000, tolerance: 1 } },
      { id: 'test-forward-source', refdes: 'TV', type: 'dc-source', x: 0, y: 0, rotation: 0, params: { voltage: 5, enabled: true, currentLimit: 0 } },
    ],
    wires: [
      { id: 'test-w1', from: { componentId: 'test-forward-source', pin: '+' }, to: { componentId: 'test-series-resistor', pin: '1' } },
      { id: 'test-w2', from: { componentId: 'test-series-resistor', pin: '2' }, to: { componentId: led.id, pin: '1' } },
      { id: 'test-w3', from: { componentId: led.id, pin: '2' }, to: { componentId: 'test-forward-source', pin: '-' } },
    ],
  };
  let isolatedReading: BoardMeasurement;
  try {
    const isolatedResult = simulateCircuit(isolated, { analysis: 'dc' });
    const forwardCurrent = Math.abs(isolatedResult.operatingPoint.branchCurrents['test-forward-source'] ?? 0);
    const forwardVoltage = componentVoltageSafe(isolatedResult.operatingPoint, isolated, ledComponent);
    const openJunction = forwardCurrent <= 0.0005 || !Number.isFinite(forwardVoltage) || forwardVoltage < 0.15;
    isolatedReading = {
      value: forwardVoltage,
      unit: 'V',
      label: 'Isolated LED forward test (5 V / 1 kΩ)',
      warning: openJunction ? 'No healthy forward junction reading; check LED orientation or an open junction.' : undefined,
      faultEvidence: openJunction,
    };
  } catch (error) {
    isolatedReading = { value: Number.NaN, unit: 'V', label: 'Isolated LED forward test', warning: error instanceof Error ? error.message : 'Isolated solver failed.' };
  }
  const noPoweredCurrent = poweredCurrent <= 0.0005;
  const faultEvidence = noPoweredCurrent || Boolean(isolatedReading.faultEvidence) || Boolean(isolatedReading.warning);
  if (noPoweredCurrent) {
    return {
      ...isolatedReading,
      warning: `No LED current in the powered circuit (${(poweredCurrent * 1000).toFixed(2)} mA). ${isolatedReading.warning ?? 'The isolated forward test did not confirm conduction.'}`,
      faultEvidence: true,
    };
  }
  return { ...isolatedReading, faultEvidence };
}

export function ledRepairPasses(state: BreadboardState): { passed: boolean; message: string } {
  const evidence = boardLedEvidence(state);
  const button = state.placements.find((placement) => placement.kind === 'button');
  const buttonClosed = button?.params.closed !== false;
  const passed = Boolean(evidence.result && evidence.led && evidence.source && !evidence.led.params.open && buttonClosed && evidence.result.operatingPoint.branchCurrents[evidence.source.id] !== undefined && Math.abs(evidence.result.operatingPoint.branchCurrents[evidence.source.id]) > 0.0005);
  return { passed, message: passed ? 'Verification passed: the repaired LED circuit conducts with the button closed.' : 'Verification failed: a required fault or open switch remains. Do not mark the repair complete.' };
}
