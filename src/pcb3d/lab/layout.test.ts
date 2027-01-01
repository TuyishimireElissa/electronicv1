import { describe, expect, it } from 'vitest';
import { LAB_MM, decorZones, labLayout, rectContains, type Rect } from './layout';

const bench: Rect = { minX: -220, maxX: 400, minZ: -60, maxZ: 340 };
const surfaceY = -1.6;

describe('labLayout heights', () => {
  const lab = labLayout(bench, surfaceY);

  it('puts the mat top at the board underside, where instruments stand', () => {
    expect(lab.matTopY).toBe(surfaceY);
  });

  it('stacks the mat, bench top and floor from the design values', () => {
    expect(lab.tableTopY).toBeCloseTo(surfaceY - LAB_MM.matThickness, 9);
    expect(lab.tableBottomY).toBeCloseTo(lab.tableTopY - LAB_MM.topThickness, 9);
    expect(lab.floorY).toBeCloseTo(lab.tableTopY - LAB_MM.workSurfaceHeight, 9);
  });

  it('keeps the work surface at the design height above the floor', () => {
    expect(lab.tableTopY - lab.floorY).toBeCloseTo(LAB_MM.workSurfaceHeight, 9);
  });

  it('places the ceiling the design height above the floor', () => {
    expect(lab.ceilingY - lab.floorY).toBeCloseTo(LAB_MM.ceilingHeight, 9);
  });
});

describe('labLayout plan', () => {
  const lab = labLayout(bench, surfaceY);

  it('extends the mat past the instrument area by the mat margin on every side', () => {
    expect(lab.mat.minX).toBeCloseTo(bench.minX - LAB_MM.matMargin, 9);
    expect(lab.mat.maxX).toBeCloseTo(bench.maxX + LAB_MM.matMargin, 9);
    expect(lab.mat.minZ).toBeCloseTo(bench.minZ - LAB_MM.matMargin, 9);
    expect(lab.mat.maxZ).toBeCloseTo(bench.maxZ + LAB_MM.matMargin, 9);
  });

  it('keeps the mat inside the bench top, with the edge margin kept on the sides', () => {
    expect(rectContains(lab.table, lab.mat)).toBe(true);
    expect(lab.mat.minX - lab.table.minX).toBeGreaterThanOrEqual(LAB_MM.topEdgeMargin - 1e-9);
    expect(lab.table.maxX - lab.mat.maxX).toBeGreaterThanOrEqual(LAB_MM.topEdgeMargin - 1e-9);
    expect(lab.mat.minZ - lab.table.minZ).toBeGreaterThanOrEqual(LAB_MM.topEdgeMargin - 1e-9);
    expect(lab.table.maxZ - lab.mat.maxZ).toBeGreaterThanOrEqual(LAB_MM.topEdgeMargin - 1e-9);
    expect(lab.table.maxX - lab.table.minX).toBeGreaterThanOrEqual(LAB_MM.topMinWidth);
    expect(lab.table.maxZ - lab.table.minZ).toBeGreaterThanOrEqual(LAB_MM.topMinDepth);
  });

  it('keeps the room walls clear of the bench', () => {
    expect(lab.room.minX).toBeLessThan(lab.table.minX);
    expect(lab.room.maxX).toBeGreaterThan(lab.table.maxX);
    expect(lab.room.minZ).toBeLessThan(lab.table.minZ);
    expect(lab.room.maxZ).toBeGreaterThan(lab.table.maxZ);
  });
});

describe('decorative zones', () => {
  const lab = labLayout(bench, surfaceY);
  const zones = decorZones(lab);

  it('has one zone per decorative object type, with unique names', () => {
    const names = zones.map((zone) => zone.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.sort()).toEqual(['component-tray', 'ground-point', 'soldering-stand', 'task-lamp', 'tool-board']);
  });

  it('keeps every zone on the bench top', () => {
    for (const zone of zones) expect(rectContains(lab.table, zone)).toBe(true);
  });

  it('keeps every zone off the instrument area (the mat), except the wrist-strap ground point at its margin', () => {
    for (const zone of zones) {
      if (zone.name === 'ground-point') {
        // Inside the mat's margin, outside the bench (instrument) area itself.
        expect(rectContains(lab.mat, zone)).toBe(true);
        expect(zone.maxX <= bench.minX || zone.minX >= bench.maxX || zone.maxZ <= bench.minZ || zone.minZ >= bench.maxZ).toBe(true);
      } else {
        const overlapsMat = zone.minX < lab.mat.maxX && zone.maxX > lab.mat.minX && zone.minZ < lab.mat.maxZ && zone.maxZ > lab.mat.minZ;
        expect(overlapsMat).toBe(false);
      }
    }
  });

  it('keeps the zones apart from each other', () => {
    const overlaps = (a: Rect, b: Rect) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
    for (let i = 0; i < zones.length; i += 1) {
      for (let j = i + 1; j < zones.length; j += 1) {
        expect(overlaps(zones[i], zones[j]), `${zones[i].name} vs ${zones[j].name}`).toBe(false);
      }
    }
  });
});
