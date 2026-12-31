import type { CopperLayer } from './model';

/**
 * Footprint library for the PCB model. Dimensions are educational values chosen for this model,
 * not taken from a manufacturer datasheet or an IPC land-pattern table. Pad numbers are the
 * physical pad names; `pin` names the solver terminal the pad electrically connects to.
 */
export type FootprintId = 'axial-400' | 'smd-0805' | 'led-5mm' | 'header-2' | 'test-point' | 'to-92';

export interface FootprintPad {
  number: string;
  x: number;
  y: number;
  shape: 'rect' | 'circle';
  /** Rectangle width, or the diameter for a circle (mm). */
  width: number;
  /** Rectangle height (mm). Ignored for circles. */
  height: number;
  /** Through-hole pads have copper on both sides; SMD pads on one side only. */
  layers: CopperLayer[];
  drill?: number;
  /** Solver pin of the part this pad connects to, or null for a copper-only pad. */
  pin: string | null;
  /** Silkscreen label drawn beside the pad. */
  label: string;
}

export interface Footprint {
  id: FootprintId;
  name: string;
  description: string;
  /** Silkscreen body outline, relative to the component origin (mm). */
  body: { shape: 'rect' | 'circle'; width: number; height: number };
  pads: FootprintPad[];
  tht: boolean;
  /** Where the reference designator is drawn, relative to the origin. */
  refOffset: { x: number; y: number };
}

const THT: CopperLayer[] = ['F.Cu', 'B.Cu'];
const TOP: CopperLayer[] = ['F.Cu'];

export const FOOTPRINTS: Record<FootprintId, Footprint> = {
  'axial-400': {
    id: 'axial-400',
    name: 'Axial resistor, 400 mil',
    description: 'Through-hole axial resistor with 10.16 mm lead spacing.',
    body: { shape: 'rect', width: 6.3, height: 2.5 },
    tht: true,
    refOffset: { x: 0, y: -2.2 },
    pads: [
      { number: '1', x: -5.08, y: 0, shape: 'circle', width: 1.9, height: 1.9, layers: THT, drill: 0.9, pin: '1', label: '1' },
      { number: '2', x: 5.08, y: 0, shape: 'circle', width: 1.9, height: 1.9, layers: THT, drill: 0.9, pin: '2', label: '2' },
    ],
  },
  'smd-0805': {
    id: 'smd-0805',
    name: 'Chip resistor, 0805',
    description: 'Surface-mount chip resistor on the top copper layer. Bottom-side placement is not modelled.',
    body: { shape: 'rect', width: 2.0, height: 1.25 },
    tht: false,
    refOffset: { x: 0, y: -1.6 },
    pads: [
      { number: '1', x: -0.95, y: 0, shape: 'rect', width: 1.0, height: 1.3, layers: TOP, pin: '1', label: '1' },
      { number: '2', x: 0.95, y: 0, shape: 'rect', width: 1.0, height: 1.3, layers: TOP, pin: '2', label: '2' },
    ],
  },
  'led-5mm': {
    id: 'led-5mm',
    name: 'LED, 5 mm',
    description: 'Through-hole 5 mm LED. Pad 1 is the anode, pad 2 the cathode.',
    body: { shape: 'circle', width: 5.0, height: 5.0 },
    tht: true,
    refOffset: { x: 0, y: -3.6 },
    pads: [
      { number: '1', x: -1.27, y: 0, shape: 'circle', width: 1.7, height: 1.7, layers: THT, drill: 0.8, pin: '1', label: 'A' },
      { number: '2', x: 1.27, y: 0, shape: 'circle', width: 1.7, height: 1.7, layers: THT, drill: 0.8, pin: '2', label: 'K' },
    ],
  },
  'header-2': {
    id: 'header-2',
    name: '2-pin header, 2.54 mm',
    description: 'Two-pin header for an external supply. Pad 1 is +, pad 2 is −.',
    body: { shape: 'rect', width: 2.54, height: 5.08 },
    tht: true,
    refOffset: { x: 2.2, y: -1.5 },
    pads: [
      { number: '1', x: 0, y: 0, shape: 'circle', width: 1.7, height: 1.7, layers: THT, drill: 1.0, pin: '+', label: '+' },
      { number: '2', x: 0, y: 2.54, shape: 'circle', width: 1.7, height: 1.7, layers: THT, drill: 1.0, pin: '-', label: '−' },
    ],
  },
  'to-92': {
    id: 'to-92',
    name: 'Three-pin transistor, in-line',
    description: 'Three in-line through-hole pads for a small transistor: pad 1 is emitter, pad 2 base, pad 3 collector. Spacing is an educational value, not a datasheet dimension.',
    body: { shape: 'rect', width: 4.5, height: 3.5 },
    tht: true,
    refOffset: { x: 0, y: -2.6 },
    pads: [
      { number: '1', x: -2.54, y: 0, shape: 'circle', width: 1.6, height: 1.6, layers: THT, drill: 0.8, pin: 'E', label: 'E' },
      { number: '2', x: 0, y: 0, shape: 'circle', width: 1.6, height: 1.6, layers: THT, drill: 0.8, pin: 'B', label: 'B' },
      { number: '3', x: 2.54, y: 0, shape: 'circle', width: 1.6, height: 1.6, layers: THT, drill: 0.8, pin: 'C', label: 'C' },
    ],
  },
  'test-point': {
    id: 'test-point',
    name: 'Test point',
    description: 'A through-hole copper pad with no part. It labels the net it touches and gives the meter a place to probe.',
    body: { shape: 'circle', width: 1.6, height: 1.6 },
    tht: true,
    refOffset: { x: 0, y: -1.4 },
    pads: [
      { number: '1', x: 0, y: 0, shape: 'circle', width: 1.5, height: 1.5, layers: THT, drill: 0.9, pin: null, label: 'TP' },
    ],
  },
};

export const FOOTPRINT_IDS = Object.keys(FOOTPRINTS) as FootprintId[];

export function isFootprintId(value: unknown): value is FootprintId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(FOOTPRINTS, value);
}
