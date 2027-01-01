import * as THREE from 'three';
import { decorZones, LAB_MM, type LabLayout, type DecorZone } from './layout';
import type { LabMaterials } from './materials';
import { boxMesh, cylinderMesh, markShadow } from './meshes';

/**
 * The electronics workstation: bench top, steel frame, drawer pedestal, ESD mat with a wrist-strap ground point, a task
 * lamp, a tool board, a component tray and a soldering stand. Objects marked "visual only" in the catalogue are decoration:
 * they do not take part in picking, the simulation or any measurement.
 */
export interface WorkstationParts {
  group: THREE.Group;
  /** The task lamp's light position and the point it lights, in board millimetres. */
  taskLight: { position: THREE.Vector3; target: THREE.Vector3 };
  /** Materials created for this workstation only (dispose them with the scene). */
  extraMaterials: THREE.Material[];
  /** The mat's top face is where instruments rest. */
  matTopY: number;
}

function zone(zones: DecorZone[], name: DecorZone['name']): DecorZone {
  const found = zones.find((entry) => entry.name === name);
  if (!found) throw new Error(`missing decorative zone ${name}`);
  return found;
}

function centreX(rect: { minX: number; maxX: number }): number {
  return (rect.minX + rect.maxX) / 2;
}

function centreZ(rect: { minZ: number; maxZ: number }): number {
  return (rect.minZ + rect.maxZ) / 2;
}

export function buildWorkstation(layout: LabLayout, materials: LabMaterials): WorkstationParts {
  const extraMaterials: THREE.Material[] = [];
  const group = new THREE.Group();
  group.name = 'workstation';
  const { table, mat, floorY, tableTopY, tableBottomY, matTopY } = layout;
  const zones = decorZones(layout);
  const topWidth = table.maxX - table.minX;
  const topDepth = table.maxZ - table.minZ;
  const topCentreX = (table.minX + table.maxX) / 2;
  const topCentreZ = (table.minZ + table.maxZ) / 2;

  // Bench top: a laminate slab on a steel frame.
  // Box faces: +x, -x, top, bottom, +z, -z. The top is laminate; the edges are a dark band.
  const topFaces = [materials.benchEdge, materials.benchEdge, materials.laminate, materials.benchEdge, materials.benchEdge, materials.benchEdge];
  group.add(boxMesh(topWidth, LAB_MM.topThickness, topDepth, topFaces, topCentreX, tableTopY - LAB_MM.topThickness / 2, topCentreZ, 'bench-top'));

  // Steel frame: two legs at the left, and a drawer pedestal at the right.
  const legHeight = tableBottomY - floorY;
  const legY = floorY + legHeight / 2;
  for (const z of [table.minZ + LAB_MM.legInset + LAB_MM.legSize / 2, table.maxZ - LAB_MM.legInset - LAB_MM.legSize / 2]) {
    const x = table.minX + LAB_MM.legInset + LAB_MM.legSize / 2;
    group.add(boxMesh(LAB_MM.legSize, legHeight, LAB_MM.legSize, materials.steel, x, legY, z, 'leg'));
    group.add(cylinderMesh(14, 12, materials.rubber, x, floorY + 6, z, 'leveller'));
  }
  // Stretchers under the top, front and back, joining the legs to the pedestal.
  const stretcherLength = topWidth - 2 * LAB_MM.legInset - 420;
  const stretcherX = table.minX + LAB_MM.legInset + LAB_MM.legSize + stretcherLength / 2;
  for (const z of [table.minZ + LAB_MM.legInset + LAB_MM.legSize / 2, table.maxZ - LAB_MM.legInset - LAB_MM.legSize / 2]) {
    group.add(boxMesh(stretcherLength, 50, 24, materials.darkSteel, stretcherX, tableBottomY - 40, z, 'stretcher'));
  }

  // Drawer pedestal on the right, with three drawer fronts and bar handles. Visual only.
  const pedestalWidth = 380;
  const pedestalDepth = topDepth - 40;
  const pedestalX = table.maxX - 30 - pedestalWidth / 2;
  const pedestalBottom = floorY + 40;
  const pedestalHeight = tableBottomY - pedestalBottom;
  const pedestalY = pedestalBottom + pedestalHeight / 2;
  group.add(boxMesh(pedestalWidth, pedestalHeight, pedestalDepth, materials.cabinet, pedestalX, pedestalY, topCentreZ, 'pedestal'));
  const frontZ = topCentreZ + pedestalDepth / 2;
  for (let drawer = 0; drawer < 3; drawer += 1) {
    const y = tableBottomY - 10 - drawer * (pedestalHeight / 3) - pedestalHeight / 6;
    group.add(boxMesh(pedestalWidth - 16, pedestalHeight / 3 - 10, 4, materials.darkSteel, pedestalX, y, frontZ + 2, `drawer-front-${drawer}`));
    group.add(boxMesh(120, 10, 8, materials.steel, pedestalX, y + 4, frontZ + 8, `drawer-handle-${drawer}`));
  }

  // ESD mat on the top, flush with the mat top height. Instruments stand on it.
  const matWidth = mat.maxX - mat.minX;
  const matDepth = mat.maxZ - mat.minZ;
  const matMesh = boxMesh(matWidth, LAB_MM.matThickness, matDepth, materials.esdMat, centreX(mat), tableTopY + LAB_MM.matThickness / 2, centreZ(mat), 'esd-mat');
  group.add(matMesh);

  // Wrist-strap ground point: a snap post on a steel plate at the mat's front-left corner, with a coiled strap on the top.
  const ground = zone(zones, 'ground-point');
  const groundX = centreX(ground);
  const groundZ = centreZ(ground);
  group.add(boxMesh(ground.maxX - ground.minX, 2, ground.maxZ - ground.minZ, materials.darkSteel, groundX, matTopY + 1, groundZ, 'ground-plate'));
  group.add(cylinderMesh(5, 22, materials.steel, groundX, matTopY + 13, groundZ, 'ground-post', 16));
  const strapCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(groundX, matTopY + 20, groundZ),
    new THREE.Vector3(groundX + 20, matTopY + 2, groundZ + 40),
    new THREE.Vector3(groundX + 90, matTopY + 1.5, groundZ + 80),
    new THREE.Vector3(groundX + 150, matTopY + 1.5, groundZ + 110),
  ]);
  const strap = new THREE.Mesh(new THREE.TubeGeometry(strapCurve, 40, 1.6, 8, false), materials.rubber);
  strap.name = 'wrist-strap-cord';
  markShadow(strap, true, false);
  group.add(strap);
  const coil = new THREE.Mesh(new THREE.TorusGeometry(14, 2, 8, 24), materials.rubber);
  coil.rotation.x = -Math.PI / 2;
  coil.position.set(groundX + 150, matTopY + 2, groundZ + 110);
  coil.name = 'wrist-strap-coil';
  markShadow(coil, true, false);
  group.add(coil);

  // Task lamp at the back-left of the top: a weighted base, an arm, and an angled head with a lit lens.
  const lampZone = zone(zones, 'task-lamp');
  const lampX = centreX(lampZone);
  const lampZ = centreZ(lampZone);
  group.add(cylinderMesh(45, 14, materials.darkSteel, lampX, tableTopY + 7, lampZ, 'lamp-base', 32));
  const armTop = new THREE.Vector3(lampX + 40, tableTopY + 430, lampZ + 20);
  group.add(cylinderMesh(6, 420, materials.lampHead, lampX, tableTopY + 14 + 210, lampZ, 'lamp-arm', 16));
  const headCentre = armTop.clone().add(new THREE.Vector3(60, -20, 60));
  const lampTarget = new THREE.Vector3(layout.centre.x, matTopY, layout.centre.z);
  const direction = lampTarget.clone().sub(headCentre).normalize();
  const head = new THREE.Mesh(new THREE.CylinderGeometry(42, 30, 130, 24), materials.lampHead);
  head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().negate());
  head.position.copy(headCentre);
  head.name = 'lamp-head';
  markShadow(head, true, false);
  group.add(head);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(30, 24), materials.lampLens);
  lens.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction);
  lens.position.copy(headCentre).add(direction.clone().multiplyScalar(-66));
  lens.name = 'lamp-lens';
  group.add(lens);

  // Tool board: a vertical panel on the back edge with a few hung tools.
  const toolZone = zone(zones, 'tool-board');
  const toolX = centreX(toolZone);
  const toolWidth = toolZone.maxX - toolZone.minX;
  group.add(boxMesh(toolWidth, 200, toolZone.maxZ - toolZone.minZ, materials.plastic, toolX, tableTopY + 100, centreZ(toolZone), 'tool-board-panel'));
  const toolColours = [0xb3261e, 0x1f6fb2, 0x2d7d46, 0xe0b23a];
  const handleMaterials = toolColours.map((colour) => new THREE.MeshStandardMaterial({ color: colour, roughness: 0.7 }));
  extraMaterials.push(...handleMaterials);
  for (let tool = 0; tool < 4; tool += 1) {
    const x = toolZone.minX + 40 + tool * ((toolWidth - 80) / 3);
    const shaft = cylinderMesh(3, 110, materials.steel, x, tableTopY + 120, toolZone.maxZ + 12, `tool-shaft-${tool}`, 10);
    shaft.rotation.z = Math.PI / 8;
    group.add(shaft);
    group.add(cylinderMesh(8, 36, handleMaterials[tool], x, tableTopY + 170, toolZone.maxZ + 12, `tool-handle-${tool}`, 16));
  }

  // Component tray: three compartments with small parts in them.
  const trayZone = zone(zones, 'component-tray');
  const trayX = centreX(trayZone);
  const trayZ = centreZ(trayZone);
  group.add(boxMesh(trayZone.maxX - trayZone.minX, 16, trayZone.maxZ - trayZone.minZ, materials.plastic, trayX, tableTopY + 8, trayZ, 'component-tray'));
  for (let compartment = 0; compartment < 3; compartment += 1) {
    const colour = materials.binColours[compartment];
    group.add(boxMesh(trayZone.maxX - trayZone.minX - 12, 2, 8, colour, trayX, tableTopY + 17, trayZ - 16 + compartment * 16, `tray-part-${compartment}`));
  }

  // Soldering stand: a weighted base with a coiled holder. Visual only: the iron is not modelled.
  const standZone = zone(zones, 'soldering-stand');
  const standX = centreX(standZone);
  const standZ = centreZ(standZone);
  group.add(cylinderMesh(26, 10, materials.darkSteel, standX, tableTopY + 5, standZ, 'stand-base', 24));
  group.add(cylinderMesh(5, 60, materials.steel, standX, tableTopY + 40, standZ, 'stand-post', 12));
  const holder = new THREE.Mesh(new THREE.TorusGeometry(18, 3, 8, 24), materials.steel);
  holder.position.set(standX, tableTopY + 70, standZ);
  holder.name = 'stand-holder';
  group.add(holder);

  return {
    group,
    extraMaterials,
    taskLight: { position: headCentre.clone(), target: lampTarget },
    matTopY,
  };
}
