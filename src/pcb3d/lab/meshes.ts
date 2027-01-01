import * as THREE from 'three';

/**
 * Small helpers shared by the laboratory modules. Every mesh created here is decorative unless a caller registers it as a
 * pick target, so the helpers never add to the picking list.
 */

/** Sets the shadow flags: casters cast shadows; receivers take them. Shadows are soft and cheap (one directional light). */
export function markShadow(mesh: THREE.Mesh, cast: boolean, receive: boolean): THREE.Mesh {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

/**
 * A box centred on (x, y, z), in board millimetres. A material array gives one material per face, in three.js box order
 * (+x, -x, +y top, -y, +z, -z).
 */
export function boxMesh(
  width: number,
  height: number,
  depth: number,
  material: THREE.Material | THREE.Material[],
  x: number,
  y: number,
  z: number,
  name: string,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  mesh.name = name;
  markShadow(mesh, true, true);
  return mesh;
}

/** A cylinder whose axis is vertical, centred on (x, y, z). */
export function cylinderMesh(radius: number, height: number, material: THREE.Material, x: number, y: number, z: number, name: string, segments = 24): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, segments), material);
  mesh.position.set(x, y, z);
  mesh.name = name;
  markShadow(mesh, true, true);
  return mesh;
}
