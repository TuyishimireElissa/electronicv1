import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { projectedBounds, pointsInside, solveFrame } from './camera';

const FOV = 38;
const ASPECT = 0.78;
const vTan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));

describe('solveFrame', () => {
  it('matches the analytic distance for a lateral point (x_ndc = x / (aspect * tan(fov/2) * d))', () => {
    // A point 50 units to the side of a target, viewed straight on. For |x_ndc| = m the distance is
    // d = x / (m * aspect * tan(fov/2)). Derived from the projection matrix, not from the solver.
    const margin = 0.9;
    const expected = 50 / (margin * ASPECT * vTan);
    const result = solveFrame({
      target: new THREE.Vector3(0, 0, 0),
      direction: new THREE.Vector3(0, 0, 1),
      points: [new THREE.Vector3(50, 0, 0)],
      fovDeg: FOV,
      aspect: ASPECT,
      margin,
      minDistance: 1,
      maxDistance: 1000,
    });
    expect(result.fits).toBe(true);
    expect(result.distance).toBeCloseTo(expected, 2);
  });

  it('keeps the returned distance just inside the margin and the next-closer distance outside it', () => {
    const points = [new THREE.Vector3(30, 10, -20), new THREE.Vector3(-40, -5, 25), new THREE.Vector3(10, 30, 5)];
    const target = new THREE.Vector3(0, 0, 0);
    const direction = new THREE.Vector3(0.4, 0.8, 0.45).normalize();
    const result = solveFrame({ target, direction, points, fovDeg: FOV, aspect: ASPECT, margin: 0.9, minDistance: 1, maxDistance: 1000 });
    expect(pointsInside(points, result.position, target, FOV, ASPECT, 0.9)).toBe(true);
    const closer = target.clone().add(direction.clone().multiplyScalar(result.distance * 0.98));
    expect(pointsInside(points, closer, target, FOV, ASPECT, 0.9)).toBe(false);
  });

  it('never returns a distance closer than the minimum, and reports when the frame cannot fit', () => {
    const near = solveFrame({
      target: new THREE.Vector3(0, 0, 0),
      direction: new THREE.Vector3(0, 0, 1),
      points: [new THREE.Vector3(1, 0, 0)],
      fovDeg: FOV,
      aspect: ASPECT,
      margin: 0.9,
      minDistance: 20,
      maxDistance: 100,
    });
    expect(near.distance).toBe(20);
    const far = solveFrame({
      target: new THREE.Vector3(0, 0, 0),
      direction: new THREE.Vector3(0, 0, 1),
      points: [new THREE.Vector3(5000, 0, 0)],
      fovDeg: FOV,
      aspect: ASPECT,
      margin: 0.9,
      minDistance: 20,
      maxDistance: 100,
    });
    expect(far.fits).toBe(false);
    expect(far.distance).toBe(100);
  });

  it('frames a narrow (phone) canvas further away than a wide one for the same points', () => {
    const points = [new THREE.Vector3(60, 0, 0), new THREE.Vector3(-60, 0, 0)];
    const base = { target: new THREE.Vector3(0, 0, 0), direction: new THREE.Vector3(0, 0, 1), points, fovDeg: FOV, margin: 0.9, minDistance: 1, maxDistance: 2000 };
    const wide = solveFrame({ ...base, aspect: 1.6 });
    const narrow = solveFrame({ ...base, aspect: 0.5 });
    expect(narrow.distance).toBeGreaterThan(wide.distance);
  });
});

describe('projectedBounds', () => {
  it('reports the on-screen extent that the frame was solved to', () => {
    const points = [new THREE.Vector3(30, 0, 0), new THREE.Vector3(-30, 0, 0)];
    const target = new THREE.Vector3(0, 0, 0);
    const position = new THREE.Vector3(0, 0, 200);
    const bounds = projectedBounds(points, position, target, FOV, ASPECT);
    const expected = 30 / (ASPECT * vTan * 200);
    expect(bounds.maxX).toBeCloseTo(expected, 6);
    expect(bounds.minX).toBeCloseTo(-expected, 6);
  });
});
