import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * Renderer and colour setup for the laboratory. WebGL 2 is the baseline; nothing here needs WebGPU.
 *
 * - sRGB output, so colour textures and material colours are authored in sRGB and shown correctly.
 * - ACES Filmic tone mapping, so bright lamp and display highlights roll off instead of clipping.
 * - A procedural environment: three's RoomEnvironment (MIT, part of the three package) is built in code and filtered once
 *   with PMREM into a cube map. It supplies the image-based reflections and ambient light for the PBR materials. No
 *   environment image file is loaded, so the scene works offline.
 */

export interface LabRenderSetup {
  environment: THREE.Texture;
  dispose(): void;
}

export function configureRenderer(renderer: THREE.WebGLRenderer): void {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
}

export function createLabEnvironment(renderer: THREE.WebGLRenderer): LabRenderSetup {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const target = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  return {
    environment: target.texture,
    dispose() {
      target.dispose();
    },
  };
}
