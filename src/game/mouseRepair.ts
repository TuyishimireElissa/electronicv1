import { cloneCircuit } from '../sim/circuit';
import { getComponentDefinition } from '../sim/library';
import { replacementParameters } from '../sim/repair';
import { getComponentCurrent } from '../sim/solver';
import type { Circuit, CircuitComponent, RepairMission, SimulationResult, Wire } from '../sim/types';

/**
 * Pure model for the playable computer-mouse indicator repair.
 *
 * The circuit, the known-good reference and the solver are the source of truth.
 * Geometry below is presentation only: a joint is "open" exactly when its wire is
 * absent from the live circuit, and the LED is lit exactly when the solver reports
 * current through D1. Visual cues never decide the repair outcome.
 */

export const MOUSE_INDICATOR_MISSION_ID = 'mouse-indicator';
export const LED_ID = 'D1';
/** Visible-light threshold for the indicator LED in the educational model. */
export const LED_LIT_CURRENT = 0.0005;
/** Zoom level at which the fillet surface (and an open joint's crack) becomes visible. */
export const CRACK_VISIBLE_ZOOM = 1.4;
/** Virtual iron dwell needed to reflow a joint. */
export const HEAT_MS = 1200;

export interface MousePad { label: string; x: number; y: number }

/** PCB-local coordinates (the board is 500 × 300). Keys match probeKey() for each terminal. */
export const MOUSE_PADS: Record<string, MousePad> = {
  'V1:+': { label: 'Battery + contact', x: 120, y: 96 },
  'V1:-': { label: 'Battery − contact', x: 120, y: 204 },
  'R1:1': { label: 'R1 pin 1', x: 210, y: 150 },
  'R1:2': { label: 'R1 pin 2', x: 290, y: 150 },
  'D1:1': { label: 'D1 anode (pin 1)', x: 360, y: 150 },
  'D1:2': { label: 'D1 cathode (pin 2)', x: 430, y: 150 },
  'GND:GND': { label: 'Ground plane', x: 430, y: 235 },
};

/** Copper trace routes for each known-good wire. */
export const MOUSE_TRACES: Record<string, [number, number][]> = {
  W1: [[120, 96], [210, 96], [210, 150]],
  W2: [[290, 150], [360, 150]],
  W3: [[430, 150], [430, 235]],
  W4: [[120, 204], [360, 204], [360, 235], [430, 235]],
};

/** Where a joint can be inspected or reflowed on the board. */
export const MOUSE_JOINTS: Record<string, { x: number; y: number }> = {
  W1: { x: 165, y: 96 },
  W2: { x: 325, y: 150 },
  W3: { x: 430, y: 192 },
  W4: { x: 240, y: 204 },
};

export function isMouseIndicatorMission(mission: Pick<RepairMission, 'id'>): boolean {
  return mission.id === MOUSE_INDICATOR_MISSION_ID;
}

export type JointState = 'bonded' | 'open';

export function jointState(circuit: Circuit, wireId: string): JointState {
  return circuit.wires.some((wire) => wire.id === wireId) ? 'bonded' : 'open';
}

export function ledCurrent(simulation: SimulationResult | null | undefined): number {
  if (!simulation) return Number.NaN;
  try { return getComponentCurrent(simulation, LED_ID); } catch { return Number.NaN; }
}

export function ledLit(simulation: SimulationResult | null | undefined): boolean {
  const current = ledCurrent(simulation);
  return Number.isFinite(current) && Math.abs(current) >= LED_LIT_CURRENT;
}

export interface RestorationStatus {
  restored: boolean;
  missingParts: string[];
  openJoints: string[];
}

/** Compares the live board with the known-good reference topology. */
export function restorationStatus(circuit: Circuit, reference: Circuit): RestorationStatus {
  const missingParts = reference.components.filter((part) => !circuit.components.some((c) => c.id === part.id)).map((part) => part.id);
  const openJoints = reference.wires.filter((wire) => !circuit.wires.some((w) => w.id === wire.id)).map((wire) => wire.id);
  return { restored: missingParts.length === 0 && openJoints.length === 0, missingParts, openJoints };
}

export interface EditResult { circuit: Circuit; changed: boolean; message: string }

const cloneWire = (wire: Wire): Wire => ({ ...wire, from: { ...wire.from }, to: { ...wire.to } });

/** Reflows an open joint by restoring its reference wire when both parts are on the board. */
export function reflowJoint(circuit: Circuit, reference: Circuit, wireId: string): EditResult {
  const wire = reference.wires.find((candidate) => candidate.id === wireId);
  if (!wire) return { circuit, changed: false, message: `Joint ${wireId} is not part of this board.` };
  if (circuit.wires.some((candidate) => candidate.id === wireId)) {
    return { circuit, changed: false, message: `${wireId} is already bonded. No heat is needed.` };
  }
  const ends = [wire.from.componentId, wire.to.componentId];
  if (ends.some((id) => !circuit.components.some((part) => part.id === id))) {
    return { circuit, changed: false, message: `${wireId} cannot be reflowed: one of its parts is not on the board.` };
  }
  const next = cloneCircuit(circuit);
  next.wires = [...next.wires, cloneWire(wire)];
  return { circuit: next, changed: true, message: `${wireId} reflowed. The solder bridges both pads and continuity is restored.` };
}

/** Desolders a part and every joint attached to it. */
export function removePart(circuit: Circuit, componentId: string): EditResult {
  const part = circuit.components.find((candidate) => candidate.id === componentId);
  if (!part) return { circuit, changed: false, message: `${componentId} is not on the board.` };
  const next = cloneCircuit(circuit);
  next.components = next.components.filter((candidate) => candidate.id !== componentId);
  next.wires = next.wires.filter((wire) => wire.from.componentId !== componentId && wire.to.componentId !== componentId);
  return { circuit: next, changed: true, message: `${part.refdes} desoldered and removed. Fit a replacement to continue.` };
}

/**
 * Fits the known-good part for a removed component. Its reference joints are soldered
 * again. Reversed fitting swaps the two terminals of a two-pin part.
 */
export function fitPart(circuit: Circuit, reference: Circuit, componentId: string, reversed: boolean): EditResult {
  const base = reference.components.find((candidate) => candidate.id === componentId);
  if (!base) return { circuit, changed: false, message: `${componentId} has no known-good reference.` };
  if (circuit.components.some((candidate) => candidate.id === componentId)) {
    return { circuit, changed: false, message: `${base.refdes} is already on the board.` };
  }
  const definition = getComponentDefinition(base.type);
  const swapPins = reversed && definition.pins.length === 2;
  const [first, second] = definition.pins.map((pin) => pin.name);
  const swap = (endpoint: Wire['from']): Wire['from'] => {
    if (!swapPins || endpoint.componentId !== componentId) return { ...endpoint };
    return { ...endpoint, pin: endpoint.pin === first ? second : endpoint.pin === second ? first : endpoint.pin };
  };
  const part: CircuitComponent = {
    ...base,
    params: { ...replacementParameters(base, base) },
    rotation: ((base.rotation + (swapPins ? 180 : 0)) % 360) as 0 | 90 | 180 | 270,
  };
  const next = cloneCircuit(circuit);
  next.components = [...next.components, part];
  const present = new Set(circuit.wires.map((wire) => wire.id));
  const existing = next.wires.map((wire) => (wire.from.componentId === componentId || wire.to.componentId === componentId
    ? { ...wire, from: swap(wire.from), to: swap(wire.to) }
    : wire));
  const restored = reference.wires
    .filter((wire) => (wire.from.componentId === componentId || wire.to.componentId === componentId) && !present.has(wire.id))
    .filter((wire) => [wire.from.componentId, wire.to.componentId].every((id) => next.components.some((candidate) => candidate.id === id)))
    .map((wire) => ({ ...wire, from: swap(wire.from), to: swap(wire.to) }));
  next.wires = [...existing, ...restored];
  const orientation = swapPins ? 'reversed' : 'normal';
  return {
    circuit: next,
    changed: true,
    message: `${base.refdes} fitted with ${orientation} orientation${restored.length ? `; ${restored.length} joint${restored.length === 1 ? '' : 's'} soldered` : ''}. Run the verification measurement.`,
  };
}

export function inspectJointText(wireId: string, state: JointState, zoom: number, revealed: boolean): string {
  const magnified = zoom >= CRACK_VISIBLE_ZOOM || revealed;
  if (state === 'bonded') {
    return magnified
      ? `${wireId}: smooth, continuous fillet wetted to both pads at this magnification.`
      : `${wireId}: the fillet looks bright and even. Zoom in to examine its surface.`;
  }
  return magnified
    ? `${wireId}: hairline crack across a dull, grainy fillet. The surface does not look like a bonded joint.`
    : `${wireId}: the fillet looks bright at this magnification. Zoom to at least ${Math.round(CRACK_VISIBLE_ZOOM * 100)}% to examine its surface.`;
}
