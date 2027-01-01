import * as THREE from 'three';
import type { LabLayout } from './layout';

/**
 * Laboratory lights. All positions are in scene units (1 unit = 10 mm), because the lights live in the world, not in the
 * board group that is scaled to scene units.
 *
 * - Hemisphere fill: a soft sky and floor bounce, so no face of the room is black.
 * - Key: one directional light with soft shadows over the bench. It is the only shadow caster, which keeps the cost low on
 *   phones.
 * - Ceiling panels: two point lights under the ceiling light panels. They add believable falloff on the bench, not shadows.
 * - Task lamp: a spotlight from the lamp head onto the mat.
 *
 * Intensities are visual choices tuned against screenshots. They are not photometric measurements.
 */

export interface LabLights {
  objects: THREE.Object3D[];
  key: THREE.DirectionalLight;
  dispose(): void;
}

const MM_PER_UNIT = 10;

export function createLabLights(layout: LabLayout, ceilingLights: THREE.Vector3[], taskLight: { position: THREE.Vector3; target: THREE.Vector3 }): LabLights {
  const objects: THREE.Object3D[] = [];
  const toUnits = (value: number) => value / MM_PER_UNIT;

  const hemisphere = new THREE.HemisphereLight(0xe6edf5, 0x3a3f46, 0.45);
  objects.push(hemisphere);

  const centre = new THREE.Vector3(toUnits(layout.centre.x), 0, toUnits(layout.centre.z));
  const key = new THREE.DirectionalLight(0xfff1e0, 1.7);
  key.position.set(centre.x + 12, 55, centre.z - 30);
  key.target.position.copy(centre);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -40;
  key.shadow.camera.right = 40;
  key.shadow.camera.top = 40;
  key.shadow.camera.bottom = -40;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 140;
  key.shadow.bias = -0.0008;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 3;
  objects.push(key, key.target);

  // Ceiling panels, physical inverse-square falloff (decay 2). Intensity = 0.9 x distance^2, so the illuminance
  // straight below each panel, on the bench, is about 0.9 in scene lighting units.
  const ceilingHeightUnits = toUnits(layout.ceilingY - layout.matTopY);
  for (const position of ceilingLights) {
    const light = new THREE.PointLight(0xfff8ee, 0.6 * ceilingHeightUnits * ceilingHeightUnits, 0, 2);
    light.position.set(toUnits(position.x), toUnits(position.y), toUnits(position.z));
    objects.push(light);
  }

  // Task lamp: aimed at the mat centre, so the working area is brighter than the room.
  const spot = new THREE.SpotLight(0xfff2dd, 800, 0, 0.55, 0.6, 2);
  spot.position.set(toUnits(taskLight.position.x), toUnits(taskLight.position.y), toUnits(taskLight.position.z));
  spot.target.position.set(toUnits(taskLight.target.x), toUnits(taskLight.target.y), toUnits(taskLight.target.z));
  objects.push(spot, spot.target);

  return {
    objects,
    key,
    dispose() {
      key.shadow.map?.dispose();
    },
  };
}
