// Plain three.js (no React Three Fiber). Measures GLB loading through GLTFLoader from a file:// page.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const result: Record<string, unknown> = { entry: 'three' };
(window as unknown as { __poc: unknown }).__poc = result;

const canvas = document.createElement('canvas');
document.body.appendChild(canvas);
const gl2 = canvas.getContext('webgl2');
result.webgl2 = Boolean(gl2);

try {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setSize(320, 240, false);
  const scene = new THREE.Scene();
  scene.add(new THREE.DirectionalLight(0xffffff, 2)); scene.add(new THREE.AmbientLight(0xffffff, 1.5));
  const camera = new THREE.PerspectiveCamera(50, 320 / 240, 0.1, 100);
  camera.position.set(0, 0, 3);
  const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x3399aa }));
  scene.add(box);
  renderer.render(scene, camera);
  result.renderOk = true;
} catch (error) {
  result.renderOk = false;
  result.renderError = String(error);
}

// Path 1: relative URL, as a normal web app would do it.
new GLTFLoader().load(
  './triangle.glb',
  () => { result.fileUrlGlb = 'loaded'; },
  undefined,
  (error) => { result.fileUrlGlb = `failed: ${String((error as Error).message ?? error)}`; },
);

// Path 2: the same bytes embedded as base64 in the bundle, parsed without any network request.
const embedded = (window as unknown as { __GLB_BASE64__?: string }).__GLB_BASE64__ ?? '';
if (embedded) {
  const bytes = Uint8Array.from(atob(embedded), (c) => c.charCodeAt(0));
  new GLTFLoader().parse(bytes.buffer, '', () => { result.embeddedGlb = 'parsed'; }, (error) => {
    result.embeddedGlb = `failed: ${String((error as Error).message ?? error)}`;
  });
} else {
  result.embeddedGlb = 'not-embedded';
}
