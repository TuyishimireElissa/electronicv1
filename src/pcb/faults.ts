import { getComponentDefinition } from '../sim/library';
import { footprintPad } from './geometry';
import { componentById, type PcbBoard } from './model';

/**
 * Electrical faults on a board. A fault is data that names real board elements. `connectivity.ts`
 * uses the copper faults (open, resistive, damaged via, lifted pad) to rebuild nets. `compile.ts`
 * uses all faults to change the solver circuit. Faults are never visual labels only.
 */
export type ElementRef =
  | { kind: 'pad'; componentId: string; padNumber: string }
  | { kind: 'track'; trackId: string }
  | { kind: 'via'; viaId: string }
  | { kind: 'zone'; zoneId: string };

export type PcbFault =
  /** A broken track: a gap of `gapMm` is cut at the centre. The two ends are no longer connected. */
  | { id: string; kind: 'open-track'; trackId: string; gapMm: number }
  /** A cracked or narrowed track: the track stays connected through `ohms` in series. */
  | { id: string; kind: 'resistive-track'; trackId: string; ohms: number }
  /** A via whose barrel has cracked: F.Cu and B.Cu are no longer joined through it. */
  | { id: string; kind: 'damaged-via'; viaId: string }
  /** A blob of solder between two pads or copper items. Modelled as a low resistance between their nets. */
  | { id: string; kind: 'solder-bridge'; a: ElementRef; b: ElementRef; ohms: number }
  /** Copper that should not be there, shorting two nets. Modelled as a low resistance between their nets. */
  | { id: string; kind: 'copper-short'; a: ElementRef; b: ElementRef; ohms: number }
  /** The part is not fitted. Its pads and copper remain. */
  | { id: string; kind: 'missing-component'; componentId: string }
  /** The fitted part has the wrong value. `parameter` is a solver parameter, for example "resistance". */
  | { id: string; kind: 'wrong-value'; componentId: string; parameter: string; value: number }
  /** The part is damaged: open-circuit, or short-circuit for resistors. */
  | { id: string; kind: 'damaged-component'; componentId: string; mode: 'open' | 'short' }
  /** A pad has lifted from the board, so its part pin is no longer connected to the copper. */
  | { id: string; kind: 'lifted-pad'; componentId: string; padNumber: string };

export type FaultKind = PcbFault['kind'];

export const BRIDGE_OHMS = 0.05;
export const DEFAULT_GAP_MM = 0.4;
export const DEFAULT_CRACK_OHMS = 20;

/** Learner-facing names and descriptions. Keep each description to what the model actually does. */
export const FAULT_KIND_INFO: Record<FaultKind, { label: string; description: string; repair: string }> = {
  'open-track': {
    label: 'Open track',
    description: 'A gap is cut in the copper. Nets on either side are no longer connected.',
    repair: 'Bridge the gap with solder wire',
  },
  'resistive-track': {
    label: 'Cracked track',
    description: 'The track stays connected through a series resistance, so it drops voltage and wastes power.',
    repair: 'Bridge around the crack with a jumper',
  },
  'damaged-via': {
    label: 'Damaged via',
    description: 'The via barrel no longer joins the top and bottom copper.',
    repair: 'Re-plate or replace the via',
  },
  'solder-bridge': {
    label: 'Solder bridge',
    description: 'Solder joins two items that should be separate. Modelled as a low resistance.',
    repair: 'Remove the bridge with desoldering braid',
  },
  'copper-short': {
    label: 'Copper short',
    description: 'Copper joins two nets that should be separate. Modelled as a low resistance.',
    repair: 'Cut the copper short with a scalpel',
  },
  'missing-component': {
    label: 'Missing component',
    description: 'The part is not fitted. Its pads stay on the copper and connect to nothing.',
    repair: 'Fit the designed part',
  },
  'wrong-value': {
    label: 'Wrong value',
    description: 'The fitted part has a different value from the design.',
    repair: 'Replace with the designed value',
  },
  'damaged-component': {
    label: 'Damaged component',
    description: 'The part no longer conducts (open), or shorts (resistors only).',
    repair: 'Replace the damaged part',
  },
  'lifted-pad': {
    label: 'Lifted pad',
    description: 'The pad has lifted, so the part pin is cut off from the copper.',
    repair: 'Re-attach the pad',
  },
};

export function elementRefLabel(ref: ElementRef): string {
  switch (ref.kind) {
    case 'pad': return `pad ${ref.componentId}.${ref.padNumber}`;
    case 'track': return `track ${ref.trackId}`;
    case 'via': return `via ${ref.viaId}`;
    case 'zone': return `zone ${ref.zoneId}`;
  }
}

/**
 * Structural check: the fault refers to elements that exist and carries sensible values.
 * It returns a reason string, or null when the structure is valid. Electrical checks (for
 * example whether a short really joins two different nets) are made in `compile.ts`.
 */
export function faultStructureError(board: PcbBoard, fault: PcbFault): string | null {
  const track = (id: string) => board.tracks.find((candidate) => candidate.id === id);
  const via = (id: string) => board.vias.find((candidate) => candidate.id === id);
  const refError = (ref: ElementRef): string | null => {
    if (ref.kind === 'track') return track(ref.trackId) ? null : `No track ${ref.trackId}.`;
    if (ref.kind === 'via') return via(ref.viaId) ? null : `No via ${ref.viaId}.`;
    if (ref.kind === 'zone') return board.zones.some((zone) => zone.id === ref.zoneId) ? null : `No zone ${ref.zoneId}.`;
    const component = componentById(board, ref.componentId);
    if (!component) return `No component ${ref.componentId}.`;
    return footprintPad(component, ref.padNumber) ? null : `${component.refdes} has no pad ${ref.padNumber}.`;
  };
  switch (fault.kind) {
    case 'open-track': {
      const target = track(fault.trackId);
      if (!target) return `No track ${fault.trackId}.`;
      const length = Math.hypot(target.to.x - target.from.x, target.to.y - target.from.y);
      if (!(fault.gapMm > 0) || fault.gapMm >= length - 0.2) return 'The gap must be positive and shorter than the track.';
      return null;
    }
    case 'resistive-track':
      if (!track(fault.trackId)) return `No track ${fault.trackId}.`;
      return fault.ohms >= 0.01 && fault.ohms <= 100000 ? null : 'Crack resistance must be between 0.01 Ω and 100 kΩ.';
    case 'damaged-via':
      return via(fault.viaId) ? null : `No via ${fault.viaId}.`;
    case 'solder-bridge':
    case 'copper-short': {
      const a = refError(fault.a);
      if (a) return a;
      const b = refError(fault.b);
      if (b) return b;
      if (JSON.stringify(fault.a) === JSON.stringify(fault.b)) return 'Both ends are the same element.';
      return fault.ohms > 0 && fault.ohms <= 10 ? null : 'Bridge resistance must be above 0 and at most 10 Ω.';
    }
    case 'missing-component':
      return componentById(board, fault.componentId)?.part ? null : 'Only a component with a part can be missing.';
    case 'wrong-value': {
      const component = componentById(board, fault.componentId);
      if (!component?.part) return 'Only a component with a part can have a wrong value.';
      const definition = getComponentDefinition(component.part.type);
      const parameter = definition.parameters.find((candidate) => candidate.key === fault.parameter);
      if (!parameter || parameter.kind !== 'number') return `${component.refdes} has no numeric parameter ${fault.parameter}.`;
      if (!Number.isFinite(fault.value)) return 'The wrong value must be a number.';
      if (parameter.min !== undefined && fault.value < parameter.min) return `Value is below the minimum ${parameter.min}.`;
      if (parameter.max !== undefined && fault.value > parameter.max) return `Value is above the maximum ${parameter.max}.`;
      return null;
    }
    case 'damaged-component': {
      const component = componentById(board, fault.componentId);
      if (!component?.part) return 'Only a component with a part can be damaged.';
      if (fault.mode === 'short' && component.part.type !== 'resistor') return 'A short-circuit damage mode is modelled for resistors only.';
      if (fault.mode === 'open' && !['resistor', 'led', 'diode'].includes(component.part.type)) return 'An open-circuit damage mode is modelled for resistors, LEDs and diodes only.';
      return null;
    }
    case 'lifted-pad': {
      const component = componentById(board, fault.componentId);
      if (!component) return `No component ${fault.componentId}.`;
      const pad = footprintPad(component, fault.padNumber);
      if (!pad) return `${component.refdes} has no pad ${fault.padNumber}.`;
      return pad.pin ? null : 'Only a pad that connects to a part pin can lift.';
    }
  }
}

const KINDS: FaultKind[] = Object.keys(FAULT_KIND_INFO) as FaultKind[];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isElementRef(value: unknown): boolean {
  if (!isRecord(value)) return false;
  switch (value.kind) {
    case 'pad': return typeof value.componentId === 'string' && typeof value.padNumber === 'string';
    case 'track': return typeof value.trackId === 'string';
    case 'via': return typeof value.viaId === 'string';
    case 'zone': return typeof value.zoneId === 'string';
    default: return false;
  }
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isString = (value: unknown): value is string => typeof value === 'string';

/** True when a saved fault has every field its kind needs. Structure against the board is checked later. */
export function isWellFormedFault(value: unknown): value is PcbFault {
  if (!isRecord(value) || !isString(value.id) || !KINDS.includes(value.kind as FaultKind)) return false;
  switch (value.kind) {
    case 'open-track': return isString(value.trackId) && isNumber(value.gapMm);
    case 'resistive-track': return isString(value.trackId) && isNumber(value.ohms);
    case 'damaged-via': return isString(value.viaId);
    case 'solder-bridge': case 'copper-short': return isElementRef(value.a) && isElementRef(value.b) && isNumber(value.ohms);
    case 'missing-component': return isString(value.componentId);
    case 'wrong-value': return isString(value.componentId) && isString(value.parameter) && isNumber(value.value);
    case 'damaged-component': return isString(value.componentId) && (value.mode === 'open' || value.mode === 'short');
    case 'lifted-pad': return isString(value.componentId) && isString(value.padNumber);
    default: return false;
  }
}

/** Keeps only well-formed faults from saved data. A damaged fault entry is dropped, not guessed at. */
export function sanitizeFaults(value: unknown): PcbFault[] {
  if (!Array.isArray(value)) return [];
  return value.filter((fault): fault is PcbFault => isWellFormedFault(fault));
}

/** Keeps only faults whose structure still matches the board (for example, the part was removed). */
export function faultsForBoard(board: PcbBoard): PcbFault[] {
  return board.faults.filter((fault) => faultStructureError(board, fault) === null);
}
