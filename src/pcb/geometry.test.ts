import { describe, expect, it } from 'vitest';
import {
  COPPER_RESISTIVITY_OHM_M, distancePointSegment, distanceSegmentSegment, padCenter, padRadius, pointInPolygon, rotateOffset, sampleSegment, segmentsIntersect, trackResistance,
} from './geometry';
import { FOOTPRINTS } from './footprints';
import type { PcbComponent } from './model';

describe('PCB geometry', () => {
  it('rotates offsets clockwise on screen and keeps the magnitude', () => {
    const near = (p: { x: number; y: number }, x: number, y: number) => { expect(p.x).toBeCloseTo(x, 12); expect(p.y).toBeCloseTo(y, 12); };
    near(rotateOffset({ x: 1, y: 0 }, 90), 0, 1);
    near(rotateOffset({ x: 1, y: 0 }, 180), -1, 0);
    near(rotateOffset({ x: 1, y: 0 }, 270), 0, -1);
    const r = rotateOffset({ x: 3, y: 4 }, 90);
    expect(Math.hypot(r.x, r.y)).toBeCloseTo(5, 12);
  });

  it('places a rotated pad at the rotated footprint offset', () => {
    const component: PcbComponent = { id: 'R9', refdes: 'R9', footprint: 'axial-400', value: '', x: 10, y: 5, rotation: 90, part: null };
    const pad2 = FOOTPRINTS['axial-400'].pads[1];
    // Pad 2 is at (+5.08, 0). Rotated by 90 it is at (0, +5.08), so the board position is (10, 10.08).
    const centre = padCenter(component, pad2);
    expect(centre.x).toBeCloseTo(10, 9);
    expect(centre.y).toBeCloseTo(10.08, 9);
  });

  it('gives a conservative pad radius (half-diagonal for rectangles)', () => {
    expect(padRadius(FOOTPRINTS['axial-400'].pads[0])).toBeCloseTo(0.95, 9);
    expect(padRadius(FOOTPRINTS['smd-0805'].pads[0])).toBeCloseTo(Math.hypot(1.0, 1.3) / 2, 9);
  });

  it('measures point-to-segment distance, including past the end', () => {
    expect(distancePointSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBeCloseTo(3, 9);
    expect(distancePointSegment({ x: 13, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBeCloseTo(5, 9);
  });

  it('detects crossing and touching segments, and measures separation of parallel ones', () => {
    expect(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: -5 }, { x: 5, y: 5 })).toBe(true);
    expect(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 11, y: 0 }, { x: 12, y: 0 })).toBe(false);
    expect(distanceSegmentSegment({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 2 }, { x: 10, y: 2 })).toBeCloseTo(2, 9);
  });

  it('point-in-polygon handles interior and exterior points', () => {
    const square = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
    expect(pointInPolygon({ x: 5, y: 5 }, square)).toBe(true);
    expect(pointInPolygon({ x: 15, y: 5 }, square)).toBe(false);
  });

  it('samples a segment from end to end at no more than the step', () => {
    const points = sampleSegment({ x: 0, y: 0 }, { x: 10, y: 0 }, 0.25);
    expect(points[0]).toEqual({ x: 0, y: 0 });
    expect(points[points.length - 1]).toEqual({ x: 10, y: 0 });
    for (let i = 1; i < points.length; i += 1) expect(points[i].x - points[i - 1].x).toBeLessThanOrEqual(0.25 + 1e-9);
  });

  it('computes copper track resistance analytically: R = ρL/(Wt)', () => {
    // 100 mm long, 0.6 mm wide, 35 µm thick: ρ·0.1 / (0.6e-3 · 35e-6) = 0.08 Ω.
    expect(trackResistance(100, 0.6, 0.035)).toBeCloseTo(COPPER_RESISTIVITY_OHM_M * 0.1 / (0.6e-3 * 35e-6), 9);
    expect(trackResistance(100, 0.6, 0.035)).toBeCloseTo(0.08, 2);
    expect(trackResistance(0, 0.6, 0.035)).toBe(0);
  });
});
