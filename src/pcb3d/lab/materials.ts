import * as THREE from 'three';

/**
 * Physically based materials for the laboratory. Every texture is drawn on a canvas by code, with a fixed random seed, so
 * the look is identical on every run and nothing is downloaded. No external texture or model is used.
 */

/** A small deterministic random generator (mulberry32), so the texture noise is the same on every load. */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function paintTexture(
  size: number,
  repeatX: number,
  repeatY: number,
  seed: number,
  draw: (ctx: CanvasRenderingContext2D, size: number, rnd: () => number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, size, random(seed));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 4;
  return texture;
}

/** Fine grain: scatters light and dark pixels over the surface. */
function grain(ctx: CanvasRenderingContext2D, size: number, rnd: () => number, amount: number): void {
  for (let i = 0; i < size * size * 0.06; i += 1) {
    const x = rnd() * size;
    const y = rnd() * size;
    ctx.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${amount})` : `rgba(0,0,0,${amount})`;
    ctx.fillRect(x, y, 1.5, 1.5);
  }
}

/** ESD vinyl floor: 600 mm tiles with grout lines and a slight tone change per tile. */
function floorTexture(): THREE.CanvasTexture {
  return paintTexture(512, 1, 1, 11, (ctx, size, rnd) => {
    const tiles = 2;
    const cell = size / tiles;
    for (let ty = 0; ty < tiles; ty += 1) {
      for (let tx = 0; tx < tiles; tx += 1) {
        const shade = 0.96 + rnd() * 0.06;
        ctx.fillStyle = `rgb(${Math.round(82 * shade)},${Math.round(89 * shade)},${Math.round(92 * shade)})`;
        ctx.fillRect(tx * cell, ty * cell, cell, cell);
      }
    }
    ctx.strokeStyle = 'rgb(38,43,46)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= tiles; i += 1) {
      ctx.beginPath();
      ctx.moveTo(i * cell, 0);
      ctx.lineTo(i * cell, size);
      ctx.moveTo(0, i * cell);
      ctx.lineTo(size, i * cell);
      ctx.stroke();
    }
    grain(ctx, size, rnd, 0.05);
  });
}

/** Painted plaster wall: an off-white with very soft mottling. */
function wallTexture(): THREE.CanvasTexture {
  return paintTexture(256, 4, 2, 23, (ctx, size, rnd) => {
    ctx.fillStyle = 'rgb(170,178,184)';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 40; i += 1) {
      const x = rnd() * size;
      const y = rnd() * size;
      const r = 20 + rnd() * 50;
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
      gradient.addColorStop(0, `rgba(255,255,255,${0.04 + rnd() * 0.03})`);
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    grain(ctx, size, rnd, 0.03);
  });
}

/** Bench top laminate: a dark grey ESD-dissipative laminate with a fine, low-contrast grain. */
function laminateTexture(): THREE.CanvasTexture {
  return paintTexture(512, 2, 1, 37, (ctx, size, rnd) => {
    ctx.fillStyle = 'rgb(58,62,68)';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 2) {
      ctx.fillStyle = `rgba(255,255,255,${rnd() * 0.025})`;
      ctx.fillRect(0, y, size, 1);
    }
    grain(ctx, size, rnd, 0.04);
  });
}

/** Static-dissipative mat: a dark grey rubber with a faint stipple. */
function matTexture(): THREE.CanvasTexture {
  return paintTexture(256, 2, 2, 41, (ctx, size, rnd) => {
    ctx.fillStyle = 'rgb(44,50,54)';
    ctx.fillRect(0, 0, size, size);
    grain(ctx, size, rnd, 0.05);
  });
}

/** Ceiling: a plain off-white acoustic tile. */
function ceilingTexture(): THREE.CanvasTexture {
  return paintTexture(256, 3, 3, 53, (ctx, size, rnd) => {
    ctx.fillStyle = 'rgb(198,202,204)';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(96,100,104,0.7)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);
    grain(ctx, size, rnd, 0.025);
  });
}

/** The ESD caution sign, drawn in original type and colours on a wall. Not copied from any standard symbol set. */
function esdSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgb(246,242,228)';
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = 'rgb(28,28,28)';
    ctx.lineWidth = 14;
    ctx.strokeRect(10, 10, 492, 236);
    ctx.fillStyle = 'rgb(28,28,28)';
    ctx.font = 'bold 64px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ESD PROTECTED', 256, 96);
    ctx.fillText('WORK AREA', 256, 170);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export interface LabMaterials {
  floor: THREE.MeshStandardMaterial;
  wall: THREE.MeshStandardMaterial;
  ceiling: THREE.MeshStandardMaterial;
  skirting: THREE.MeshStandardMaterial;
  /** Painted wainscot band on the walls. */
  dado: THREE.MeshStandardMaterial;
  /** Dark edge band on the bench top (the front and side faces). */
  benchEdge: THREE.MeshStandardMaterial;
  sign: THREE.MeshStandardMaterial;
  laminate: THREE.MeshStandardMaterial;
  esdMat: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  darkSteel: THREE.MeshStandardMaterial;
  cabinet: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  plastic: THREE.MeshStandardMaterial;
  lampHead: THREE.MeshStandardMaterial;
  lampLens: THREE.MeshStandardMaterial;
  ceilingPanel: THREE.MeshStandardMaterial;
  copperWire: THREE.MeshStandardMaterial;
  binColours: THREE.MeshStandardMaterial[];
  dispose(): void;
}

/** Creates the shared materials once per laboratory. The caller disposes them when the scene is torn down. */
export function createLabMaterials(): LabMaterials {
  const textures = [floorTexture(), wallTexture(), ceilingTexture(), laminateTexture(), matTexture(), esdSignTexture()];
  const [floorMap, wallMap, ceilingMap, laminateMap, matMap, signMap] = textures;
  const materials: THREE.Material[] = [];
  const track = <T extends THREE.Material>(material: T): T => {
    materials.push(material);
    return material;
  };
  const lampLens = track(new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xfff1d6, emissiveIntensity: 1.6, roughness: 0.2 }));
  return {
    floor: track(new THREE.MeshStandardMaterial({ map: floorMap, roughness: 0.55, metalness: 0 })),
    wall: track(new THREE.MeshStandardMaterial({ map: wallMap, roughness: 0.92, metalness: 0 })),
    ceiling: track(new THREE.MeshStandardMaterial({ map: ceilingMap, roughness: 0.95, metalness: 0 })),
    skirting: track(new THREE.MeshStandardMaterial({ color: 0x4b5258, roughness: 0.6, metalness: 0 })),
    dado: track(new THREE.MeshStandardMaterial({ color: 0x5c7079, roughness: 0.75, metalness: 0 })),
    benchEdge: track(new THREE.MeshStandardMaterial({ color: 0x1d2025, roughness: 0.55, metalness: 0.1 })),
    sign: track(new THREE.MeshStandardMaterial({ map: signMap, roughness: 0.7, metalness: 0 })),
    laminate: track(new THREE.MeshPhysicalMaterial({ map: laminateMap, roughness: 0.45, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.4 })),
    esdMat: track(new THREE.MeshStandardMaterial({ map: matMap, roughness: 0.9, metalness: 0 })),
    steel: track(new THREE.MeshStandardMaterial({ color: 0xb7bec6, roughness: 0.32, metalness: 1 })),
    darkSteel: track(new THREE.MeshStandardMaterial({ color: 0x3b4149, roughness: 0.5, metalness: 0.8 })),
    cabinet: track(new THREE.MeshStandardMaterial({ color: 0x4d5760, roughness: 0.45, metalness: 0.5 })),
    rubber: track(new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.85, metalness: 0 })),
    plastic: track(new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.55, metalness: 0 })),
    lampHead: track(new THREE.MeshStandardMaterial({ color: 0xd9dde2, roughness: 0.35, metalness: 0.6 })),
    lampLens,
    ceilingPanel: track(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4e0, emissiveIntensity: 0.9, roughness: 0.3 })),
    copperWire: track(new THREE.MeshStandardMaterial({ color: 0xc77c3a, roughness: 0.35, metalness: 0.9 })),
    binColours: [0x3f6f9f, 0xb5542e, 0x4c8a4f, 0xc9a233, 0x6c4f8a].map((colour) =>
      track(new THREE.MeshStandardMaterial({ color: colour, roughness: 0.5, metalness: 0 })),
    ),
    dispose() {
      for (const texture of textures) texture.dispose();
      for (const material of materials) material.dispose();
    },
  };
}
