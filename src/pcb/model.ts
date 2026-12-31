import type { ComponentParams, ComponentType } from '../sim/types';
import { isFootprintId, type FootprintId } from './footprints';
import type { PcbFault } from './faults';

/**
 * One data model for a printed circuit board. Physical elements (outline, components, pads,
 * tracks, vias, copper zones, silkscreen) and faults are stored here. The electrical view is
 * derived from them by `connectivity.ts` (nets) and `compile.ts` (solver circuit). Nothing is
 * stored twice, so the board the learner sees is the board the solver solves.
 */
export const PCB_SCHEMA_VERSION = 1;

export type CopperLayer = 'F.Cu' | 'B.Cu';
export type SilkLayer = 'F.SilkS' | 'B.SilkS';
export type Rotation = 0 | 90 | 180 | 270;
export const ROTATIONS: Rotation[] = [0, 90, 180, 270];

export interface Point { x: number; y: number }

/** The electrical behaviour of a placed part. Test points and mechanical items have none. */
export interface PcbPart {
  type: ComponentType;
  params: ComponentParams;
}

export interface PcbComponent {
  /** Unique id. It is also the solver component id, so it must not contain ':'. */
  id: string;
  refdes: string;
  footprint: FootprintId;
  /** Label of the designed value, for example "1 kΩ". */
  value: string;
  /** Origin in board millimetres. Pads are placed relative to it. */
  x: number;
  y: number;
  rotation: Rotation;
  part: PcbPart | null;
  /** Test points only: the net name shown beside the pad. */
  netName?: string;
}

export interface PcbTrack {
  id: string;
  layer: CopperLayer;
  /** Track width in millimetres. */
  width: number;
  from: Point;
  to: Point;
}

/** A plated through-hole connecting F.Cu and B.Cu. Blind and buried vias are not modelled. */
export interface PcbVia {
  id: string;
  x: number;
  y: number;
  drill: number;
  diameter: number;
}

/** A copper pour. Its net name labels the net it is attached to. */
export interface PcbZone {
  id: string;
  layer: CopperLayer;
  netName: string;
  points: Point[];
}

export interface PcbSilkText {
  id: string;
  layer: SilkLayer;
  x: number;
  y: number;
  text: string;
  size: number;
}

export interface PcbBoard {
  schemaVersion: typeof PCB_SCHEMA_VERSION;
  id: string;
  name: string;
  description: string;
  /** Rectangular outline in millimetres, origin at the top-left corner. */
  width: number;
  height: number;
  /** Substrate thickness (FR-4 typically 1.6 mm). Used for copper resistance only. */
  thicknessMm: number;
  /** Copper thickness (1 oz is about 0.035 mm). */
  copperThicknessMm: number;
  components: PcbComponent[];
  tracks: PcbTrack[];
  vias: PcbVia[];
  zones: PcbZone[];
  silk: PcbSilkText[];
  /** Active or stored faults. Only supported faults change the electrical model. */
  faults: PcbFault[];
}

const LAYERS: string[] = ['F.Cu', 'B.Cu'];
const SILK_LAYERS: string[] = ['F.SilkS', 'B.SilkS'];

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isPoint = (value: unknown): value is Point => typeof value === 'object' && value !== null && finite((value as Point).x) && finite((value as Point).y);
const uniqueIds = (items: { id: unknown }[]): boolean => new Set(items.map((item) => item.id)).size === items.length;

/** Structural check for a saved or imported board. Faults are validated separately by `sanitizeFaults`. */
export function isValidPcbBoard(value: unknown): value is PcbBoard {
  if (typeof value !== 'object' || value === null) return false;
  const board = value as Partial<PcbBoard>;
  if (board.schemaVersion !== PCB_SCHEMA_VERSION || typeof board.id !== 'string' || typeof board.name !== 'string') return false;
  if (!finite(board.width) || !finite(board.height) || board.width <= 0 || board.height <= 0) return false;
  if (!finite(board.thicknessMm) || !finite(board.copperThicknessMm) || board.thicknessMm <= 0 || board.copperThicknessMm <= 0) return false;
  if (!Array.isArray(board.components) || !Array.isArray(board.tracks) || !Array.isArray(board.vias) || !Array.isArray(board.zones) || !Array.isArray(board.silk)) return false;
  if (!Array.isArray(board.faults)) return false;
  if (!uniqueIds(board.components) || !uniqueIds(board.tracks) || !uniqueIds(board.vias) || !uniqueIds(board.zones)) return false;
  const componentsOk = board.components.every((component) => typeof component?.id === 'string' && !component.id.includes(':')
    && typeof component.refdes === 'string' && isFootprintId(component.footprint) && typeof component.value === 'string'
    && finite(component.x) && finite(component.y) && [0, 90, 180, 270].includes(component.rotation)
    && (component.part === null || (typeof component.part === 'object' && typeof component.part.type === 'string' && typeof component.part.params === 'object' && component.part.params !== null))
    && (component.netName === undefined || typeof component.netName === 'string'));
  if (!componentsOk) return false;
  const tracksOk = board.tracks.every((track) => typeof track?.id === 'string' && LAYERS.includes(track.layer) && finite(track.width) && track.width > 0 && isPoint(track.from) && isPoint(track.to));
  if (!tracksOk) return false;
  const viasOk = board.vias.every((via) => typeof via?.id === 'string' && finite(via.x) && finite(via.y) && finite(via.drill) && finite(via.diameter) && via.drill > 0 && via.diameter > via.drill);
  if (!viasOk) return false;
  const zonesOk = board.zones.every((zone) => typeof zone?.id === 'string' && LAYERS.includes(zone.layer) && typeof zone.netName === 'string' && Array.isArray(zone.points) && zone.points.length >= 3 && zone.points.every(isPoint));
  if (!zonesOk) return false;
  return board.silk.every((text) => typeof text?.id === 'string' && SILK_LAYERS.includes(text.layer) && finite(text.x) && finite(text.y) && typeof text.text === 'string' && finite(text.size));
}

/** Stable order for lists and deterministic net numbering: components, then tracks, vias, zones. */
export function boardElementIds(board: PcbBoard): string[] {
  return [
    ...board.components.map((component) => component.id),
    ...board.tracks.map((track) => track.id),
    ...board.vias.map((via) => via.id),
    ...board.zones.map((zone) => zone.id),
  ];
}

export function componentById(board: PcbBoard, id: string): PcbComponent | undefined {
  return board.components.find((component) => component.id === id);
}

export function trackLength(track: PcbTrack): number {
  return Math.hypot(track.to.x - track.from.x, track.to.y - track.from.y);
}
