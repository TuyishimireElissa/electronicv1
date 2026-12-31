import type { PcbComponent, Point, Rotation } from './model';
import { FOOTPRINTS, type FootprintPad } from './footprints';

/** Rotate a component-relative offset. Rotation is clockwise on screen (y grows downwards). */
export function rotateOffset(point: Point, rotation: Rotation): Point {
  switch (rotation) {
    case 90: return { x: -point.y, y: point.x };
    case 180: return { x: -point.x, y: -point.y };
    case 270: return { x: point.y, y: -point.x };
    default: return { x: point.x, y: point.y };
  }
}

/** Board position of a pad. */
export function padCenter(component: PcbComponent, pad: FootprintPad): Point {
  const offset = rotateOffset({ x: pad.x, y: pad.y }, component.rotation);
  return { x: component.x + offset.x, y: component.y + offset.y };
}

/**
 * Conservative copper radius of a pad: half the diagonal of a rectangle, half the diameter of a circle.
 * It is used for overlap tests, so a rectangular pad can overlap slightly more than its drawn edge.
 */
export function padRadius(pad: FootprintPad): number {
  return pad.shape === 'circle' ? pad.width / 2 : Math.hypot(pad.width, pad.height) / 2;
}

export function footprintPad(component: PcbComponent, number: string): FootprintPad | undefined {
  return FOOTPRINTS[component.footprint].pads.find((pad) => pad.number === number);
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Shortest distance from a point to a finite segment. */
export function distancePointSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return distance(p, a);
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared));
  return distance(p, { x: a.x + t * dx, y: a.y + t * dy });
}

function orientation(a: Point, b: Point, c: Point): number {
  return Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
}

function onSegment(a: Point, b: Point, p: Point): boolean {
  return Math.min(a.x, b.x) <= p.x && p.x <= Math.max(a.x, b.x) && Math.min(a.y, b.y) <= p.y && p.y <= Math.max(a.y, b.y);
}

/** True when the two segments touch or cross. */
export function segmentsIntersect(a1: Point, a2: Point, b1: Point, b2: Point): boolean {
  const o1 = orientation(a1, a2, b1);
  const o2 = orientation(a1, a2, b2);
  const o3 = orientation(b1, b2, a1);
  const o4 = orientation(b1, b2, a2);
  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSegment(a1, a2, b1)) return true;
  if (o2 === 0 && onSegment(a1, a2, b2)) return true;
  if (o3 === 0 && onSegment(b1, b2, a1)) return true;
  if (o4 === 0 && onSegment(b1, b2, a2)) return true;
  return false;
}

/** Shortest distance between two segments (0 when they touch or cross). */
export function distanceSegmentSegment(a1: Point, a2: Point, b1: Point, b2: Point): number {
  if (segmentsIntersect(a1, a2, b1, b2)) return 0;
  return Math.min(distancePointSegment(a1, b1, b2), distancePointSegment(a2, b1, b2), distancePointSegment(b1, a1, a2), distancePointSegment(b2, a1, a2));
}

/** Ray-casting point-in-polygon test. Points on the boundary may fall either way. */
export function pointInPolygon(p: Point, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Points along a segment, including both ends, at most `step` apart. Used to test a track against a copper zone. */
export function sampleSegment(a: Point, b: Point, step = 0.25): Point[] {
  const length = distance(a, b);
  const count = Math.max(1, Math.ceil(length / step));
  return Array.from({ length: count + 1 }, (_, index) => {
    const t = index / count;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  });
}

/** A point at fraction t along a segment. */
export function pointAt(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/**
 * Copper resistance of a straight track: R = ρ·L / (W·t), with ρ = 1.68e-8 Ω·m (annealed copper, 20 °C).
 * Units are converted from millimetres. This is the DC resistance of an ideal rectangular conductor,
 * not an IPC-2152 temperature-rise or current-capacity calculation.
 */
export const COPPER_RESISTIVITY_OHM_M = 1.68e-8;
export function trackResistance(lengthMm: number, widthMm: number, thicknessMm: number): number {
  if (widthMm <= 0 || thicknessMm <= 0) return Number.POSITIVE_INFINITY;
  const area = (widthMm * 1e-3) * (thicknessMm * 1e-3);
  return COPPER_RESISTIVITY_OHM_M * (lengthMm * 1e-3) / area;
}
