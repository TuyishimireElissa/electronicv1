import * as THREE from 'three';

/**
 * Camera framing from actual projected points. Pure three.js maths, no WebGL context, so the rules are unit-tested.
 *
 * A frame is defined by a target, a view direction (unit vector from the target towards the camera), and a set of scene
 * points that must stay visible. The solver finds the nearest distance from the target at which every point projects
 * inside a normalised-device-coordinate margin (|x| and |y| <= margin, and in front of the camera). Projection shrinks
 * monotonically as the camera backs away, so a bisection on distance is exact to the tolerance.
 */

export interface FrameSpec {
  target: THREE.Vector3;
  direction: THREE.Vector3;
  points: THREE.Vector3[];
  fovDeg: number;
  aspect: number;
  /** Largest allowed |NDC| on each axis, 0 < margin <= 1. 0.9 leaves a 5% border on each side. */
  margin: number;
  minDistance: number;
  maxDistance: number;
}

export interface FrameResult {
  distance: number;
  /** False when even maxDistance cannot keep every point inside the margin. */
  fits: boolean;
  position: THREE.Vector3;
}

/** Whether every point is in front of the camera and inside the margin, for a camera at `position` looking at `target`. */
export function pointsInside(points: THREE.Vector3[], position: THREE.Vector3, target: THREE.Vector3, fovDeg: number, aspect: number, margin: number): boolean {
  const camera = new THREE.PerspectiveCamera(fovDeg, aspect, 0.1, 10000);
  camera.position.copy(position);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  return points.every((point) => {
    const ndc = point.clone().applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
    // A point behind the camera projects with a flipped sign; the w term tells the two apart.
    const cameraZ = point.clone().applyMatrix4(camera.matrixWorldInverse).z;
    if (cameraZ >= 0) return false;
    return Math.abs(ndc.x) <= margin && Math.abs(ndc.y) <= margin;
  });
}

/** Nearest distance at which the frame fits (bisection; the range is searched on the view direction through the target). */
export function solveFrame(spec: FrameSpec): FrameResult {
  const { target, direction, points, fovDeg, aspect, margin, minDistance, maxDistance } = spec;
  const dir = direction.clone().normalize();
  const at = (distance: number) => target.clone().add(dir.clone().multiplyScalar(distance));
  const fits = (distance: number) => pointsInside(points, at(distance), target, fovDeg, aspect, margin);

  if (fits(minDistance)) return { distance: minDistance, fits: true, position: at(minDistance) };
  if (!fits(maxDistance)) return { distance: maxDistance, fits: false, position: at(maxDistance) };
  let low = minDistance;
  let high = maxDistance;
  for (let step = 0; step < 60 && high - low > 1e-4; step += 1) {
    const mid = (low + high) / 2;
    if (fits(mid)) high = mid;
    else low = mid;
  }
  return { distance: high, fits: true, position: at(high) };
}

/** Normalised-device bounds of the points from a camera, for reports and tests. */
export function projectedBounds(points: THREE.Vector3[], position: THREE.Vector3, target: THREE.Vector3, fovDeg: number, aspect: number): { minX: number; maxX: number; minY: number; maxY: number } {
  const camera = new THREE.PerspectiveCamera(fovDeg, aspect, 0.1, 10000);
  camera.position.copy(position);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const point of points) {
    const ndc = point.clone().project(camera);
    bounds.minX = Math.min(bounds.minX, ndc.x);
    bounds.maxX = Math.max(bounds.maxX, ndc.x);
    bounds.minY = Math.min(bounds.minY, ndc.y);
    bounds.maxY = Math.max(bounds.maxY, ndc.y);
  }
  return bounds;
}
