import * as THREE from 'three';
import type { LabLayout } from './layout';
import type { LabMaterials } from './materials';
import { markShadow, boxMesh } from './meshes';

/**
 * The laboratory room shell: floor, walls, ceiling and ceiling lights, and the background storage and shelving on the back
 * wall. Everything here is visual only: none of it takes part in picking or in the electrical simulation. Coordinates are in
 * board millimetres; the caller scales the group to scene units.
 */
export interface RoomParts {
  group: THREE.Group;
  /** Ceiling light panels. They are emissive surfaces; the caller adds the actual light sources. */
  ceilingLights: THREE.Vector3[];
}

function setRepeat(texture: THREE.Texture | null, x: number, y: number): void {
  if (!texture) return;
  texture.repeat.set(x, y);
}

function planeMesh(width: number, height: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  markShadow(mesh, false, true);
  return mesh;
}

export function buildRoom(layout: LabLayout, materials: LabMaterials): RoomParts {
  const group = new THREE.Group();
  group.name = 'lab-room';
  const { room, floorY, ceilingY } = layout;
  const width = room.maxX - room.minX;
  const depth = room.maxZ - room.minZ;
  const height = ceilingY - floorY;
  const cx = (room.minX + room.maxX) / 2;
  const cz = (room.minZ + room.maxZ) / 2;

  // Floor: ESD vinyl. The texture holds two 600 mm tiles, so it repeats once per 1200 mm.
  setRepeat(materials.floor.map, width / 1200, depth / 1200);
  const floor = planeMesh(width, depth, materials.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, floorY, cz);
  floor.name = 'floor';
  group.add(floor);

  // Walls: back wall and the two side walls. The front of the room is open to the viewer.
  setRepeat(materials.wall.map, width / 1000, height / 1000);
  const back = planeMesh(width, height, materials.wall);
  back.position.set(cx, floorY + height / 2, room.minZ);
  back.name = 'wall-back';
  group.add(back);
  const left = planeMesh(depth, height, materials.wall);
  left.rotation.y = Math.PI / 2;
  left.position.set(room.minX, floorY + height / 2, cz);
  left.name = 'wall-left';
  group.add(left);
  const right = planeMesh(depth, height, materials.wall);
  right.rotation.y = -Math.PI / 2;
  right.position.set(room.maxX, floorY + height / 2, cz);
  right.name = 'wall-right';
  group.add(right);

  // Ceiling, facing down.
  setRepeat(materials.ceiling.map, width / 1500, depth / 1500);
  const ceiling = planeMesh(width, depth, materials.ceiling);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(cx, ceilingY, cz);
  ceiling.name = 'ceiling';
  group.add(ceiling);

  // Painted wainscot (1000 mm) on the back and left walls, a darker band under the lighter upper wall.
  group.add(boxMesh(width, 1000, 8, materials.dado, cx, floorY + 500, room.minZ + 4, 'dado-back'));
  group.add(boxMesh(8, 1000, depth, materials.dado, room.minX + 4, floorY + 500, cz, 'dado-left'));
  // Skirting boards along the back and left walls (the right wall meets the room edge and is left plain).
  group.add(boxMesh(width, 90, 20, materials.skirting, cx, floorY + 45, room.minZ + 10, 'skirting-back'));
  group.add(boxMesh(20, 90, depth, materials.skirting, room.minX + 10, floorY + 45, cz, 'skirting-left'));

  // Two ceiling light panels over the work area (about 600 x 300 mm each).
  const ceilingLights: THREE.Vector3[] = [];
  for (const x of [layout.centre.x - 700, layout.centre.x + 700]) {
    const panel = boxMesh(600, 12, 300, materials.ceilingPanel, x, ceilingY - 6, layout.centre.z - 200, 'ceiling-light');
    group.add(panel);
    ceilingLights.push(new THREE.Vector3(x, ceilingY - 12, layout.centre.z - 200));
  }

  // ESD sign on the left wall, about 1.5 m above the floor.
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(600, 300), materials.sign);
  sign.rotation.y = Math.PI / 2;
  sign.position.set(room.minX + 12, floorY + 1500, layout.centre.z - 300);
  sign.name = 'esd-sign';
  group.add(sign);

  // Storage: a drawer base with three drawer fronts, and an open steel rack above it with bins on three shelves. It stands
  // on the back wall, to the right of the bench. Visual only: drawers and bins do not open.
  const cab = cabinetBox(layout);
  const cabX = (cab.minX + cab.maxX) / 2;
  const cabZ = (cab.minZ + cab.maxZ) / 2;
  const cabWidth = cab.maxX - cab.minX;
  const cabDepth = cab.maxZ - cab.minZ;
  const drawerHeight = 700;
  group.add(boxMesh(cabWidth, drawerHeight, cabDepth, materials.cabinet, cabX, cab.floorY + drawerHeight / 2, cabZ, 'storage-drawer-base'));
  for (let drawer = 0; drawer < 3; drawer += 1) {
    const y = cab.floorY + drawerHeight - 20 - drawer * 220 - 100;
    group.add(boxMesh(cabWidth - 40, 200, 12, materials.darkSteel, cabX, y, cab.maxZ + 4, `drawer-front-${drawer}`));
    group.add(boxMesh(260, 12, 10, materials.steel, cabX, y + 70, cab.maxZ + 14, `drawer-pull-${drawer}`));
  }
  const rackBottom = cab.floorY + drawerHeight;
  const rackHeight = cab.topY - rackBottom;
  for (const x of [cab.minX + 15, cab.maxX - 15]) {
    for (const z of [cab.minZ + 15, cab.maxZ - 15]) {
      group.add(boxMesh(30, rackHeight, 30, materials.steel, x, rackBottom + rackHeight / 2, z, 'rack-post'));
    }
  }
  [rackBottom + 300, rackBottom + 700, rackBottom + 1100].forEach((shelfY, row) => {
    group.add(boxMesh(cabWidth - 30, 20, cabDepth - 30, materials.darkSteel, cabX, shelfY, cabZ, `shelf-${row}`));
    for (let bin = 0; bin < 5; bin += 1) {
      const x = cabX - 340 + bin * 170;
      const colour = materials.binColours[(row + bin) % materials.binColours.length];
      group.add(boxMesh(140, 120, 300, colour, x, shelfY + 70, cabZ, `bin-${row}-${bin}`));
    }
  });

  // Background instruments on the cabinet top: plain shapes with a dark display window. Visual only, not functional.
  const topY = cab.topY;
  group.add(boxMesh(420, 200, 320, materials.plastic, cabX - 200, topY + 100, cab.minZ + 160, 'background-scope'));
  group.add(boxMesh(300, 120, 300, materials.cabinet, cabX + 200, topY + 60, cab.minZ + 160, 'background-psu'));

  // Cable tray on the back wall, with three cable bundles. Visual only.
  const trayY = floorY + 1350;
  const trayLength = 1600;
  group.add(boxMesh(trayLength, 20, 70, materials.steel, room.minX + 200 + trayLength / 2, trayY, room.minZ + 40, 'cable-tray'));
  for (let bundle = 0; bundle < 3; bundle += 1) {
    const bundleMesh = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, trayLength - 200, 12), materials.rubber);
    bundleMesh.rotation.z = Math.PI / 2;
    bundleMesh.position.set(room.minX + 200 + trayLength / 2, trayY + 14, room.minZ + 30 + bundle * 16);
    bundleMesh.name = `cable-bundle-${bundle}`;
    markShadow(bundleMesh, true, true);
    group.add(bundleMesh);
  }
  return { group, ceilingLights };
}

/** The storage cabinet's footprint and height, shared by the room and the camera framing (board millimetres). */
export interface CabinetBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorY: number;
  topY: number;
}

export function cabinetBox(layout: LabLayout): CabinetBox {
  const width = 900;
  const depth = 450;
  const height = 1900;
  const centreX = layout.table.maxX + 600;
  const centreZ = layout.room.minZ + depth / 2 + 10;
  return {
    minX: centreX - width / 2,
    maxX: centreX + width / 2,
    minZ: centreZ - depth / 2,
    maxZ: centreZ + depth / 2,
    floorY: layout.floorY,
    topY: layout.floorY + height,
  };
}
