import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { decorZones, labLayout } from './lab/layout';
import { projectedBounds, solveFrame } from './lab/camera';
import { createLabMaterials } from './lab/materials';
import { buildRoom, cabinetBox } from './lab/room';
import { buildWorkstation } from './lab/workstation';
import { createLabLights } from './lab/lighting';
import { configureRenderer, createLabEnvironment } from './lab/renderer';
import { PCB_METER_MODES, type PcbMeterMode } from '../pcb/measure';
import type { MeterOutcome } from '../pcb/meterLeads';
import { formatMeasurement } from '../pcb/inspect';
import type { CopperLayer, PcbBoard } from '../pcb/model';
import {
  DIAL_LOCAL_Z,
  DIAL_LIMIT_DEG,
  DIAL_RADIUS_MM,
  LEAD_RADIUS_MM,
  METER_STEP_MM,
  METER_TURN_DEG,
  PAD_TOP_MM,
  PLUG_RADIUS_MM,
  RING_RADIUS_MM,
  TIP_RADIUS_MM,
  angleAboutPose,
  benchBounds,
  clampToBench,
  benchY,
  dialAngleOf,
  dialRimPoint,
  leadRoute,
  localToBoard,
  nearestContact,
  nearestDetent,
  nextMode,
  normalizeDeg,
  plugInto,
  plugSocket,
  restPose,
  restTipPoint,
  parkPoint,
  slidePose,
  socketNear,
  surfaceY,
  terminalPoint,
  detentAngle,
  type InstrumentState,
  type LeadKey,
  type MeterPose,
  type PlugState,
  type Point,
  type Socket,
  type Vec3,
  boardRect,
  meterCorners,
} from './bench';
import { buildBoardScene, elementAnchor, type BoardScene } from './scene';
import { MULTIMETER_BODY_MM, MULTIMETER_DIAL, MULTIMETER_TERMINALS } from './multimeter';
import { BENCH_SUPPLY_MODEL, DEFAULT_BENCH_SUPPLY, clampLimit, clampVolts, type BenchSupplyState } from '../pcb/benchSupply';
import { buildSupplyMesh, type SupplyMeshParts } from './supplyMesh';
import {
  SUPPLY_FRONT_Z,
  SUPPLY_KNOB_HEIGHT_MM,
  SUPPLY_SWITCH_IN_MM,
  SUPPLY_SWITCH_OUT_MM,
  SUPPLY_PANEL,
  SUPPLY_MM,
  dragLimit,
  dragVolts,
  freeConnectorPoint,
  knobAngleFor,
  parkedConnectorPoint,
  restSupplyPlacement,
  slideSupplyPose,
  supplyCorners,
  supplyDisplay,
  supplyCableRoute,
  supplyTerminalHeight,
  supplyTerminalPoint,
  type SupplyDisplay,
  type SupplyPlacement,
  type SupplyPose,
  type SupplyTerminal,
} from './supply';


/**
 * WebGL 2 view of a PCB and a physical multimeter. The meter, its leads and its probes are operated with the mouse,
 * touch or the buttons under the view; every operation changes one state:
 *  - the dial sets the mode (the same value as the 2D Function selector and the 3D mode buttons);
 *  - a probe tip dropped on a copper element sets that probe's contact in the store (the same value as the 2D board);
 *  - a plug dropped on a socket sets the lead's socket in the instrument state.
 * Readings come from `readMeter` in the store, never from this component. Geometry and constraints are in `bench.ts`.
 * Rendering happens on demand (camera changes and state changes), not in a continuous loop. Component bodies and the
 * meter are simplified boxes and cylinders, not manufacturer models.
 */

export interface PcbBench3DProps {
  board: PcbBoard;
  probeA: string | null;
  probeB: string | null;
  activeProbe: 'a' | 'b';
  /** A pad, via or track was picked (click or keyboard): sets the active probe's contact. */
  onPick: (elementId: string) => void;
  /** A probe tip was dropped: sets that probe's contact (null when it is in the air). */
  onProbeContact: (which: LeadKey, elementId: string | null) => void;
  /** Bench supply: its settings and its display contents (both from the store and the solver readout). */
  supply: BenchSupplyState;
  supplyShown: SupplyDisplay;
  /** Physical placement of the supply and its free connectors (session state, like the meter's pose). */
  supplyPlacement: SupplyPlacement;
  /** True during a mission, when the bench supply is not available (the mission uses its own J1 switch). */
  supplyLocked: boolean;
  onSupplySettings: (update: Partial<Pick<BenchSupplyState, 'volts' | 'limitAmps' | 'outputOn'>>) => void;
  /** Plugs a cable into a supply terminal (an element id) or unplugs it (null). Returns the store's result for the notice. */
  onSupplyCable: (which: SupplyTerminal, elementId: string | null, quiet?: boolean) => { ok: boolean; message: string };
  onSupplyPlacementChange: (placement: SupplyPlacement) => void;
  onResetSupply: () => void;
  onActiveProbeChange: (which: LeadKey) => void;
  meterMode: PcbMeterMode;
  onMeterModeChange: (mode: PcbMeterMode) => void;
  instrument: InstrumentState;
  onInstrumentChange: (next: InstrumentState) => void;
  /** The reading the workspace computed from the same state the bench shows. */
  reading: MeterOutcome;
  onResetInstrument: () => void;
}

/** True when the browser can create a WebGL 2 context. Evaluated only once per mount. */
export function webgl2Available(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2'));
  } catch {
    return false;
  }
}

/** Board millimetres to scene units: 1 unit = 10 mm, so a 40 mm board is 4 units wide. */
const MM = 0.1;
const COPPER_COLOUR: Record<CopperLayer, number> = { 'F.Cu': 0xc98a3c, 'B.Cu': 0x6f8fb3 };
const LEAD_COLOUR: Record<LeadKey, number> = { a: 0xd7262e, b: 0x202020 };
const BODY_H = MULTIMETER_BODY_MM.height;
const DRAG_PX = 4;
/** Where the body is grabbed, in meter-local millimetres (rear of the top, outside the dial's radius). */
const BODY_GRAB_LOCAL_Z = -12;

export interface TargetInfo { elementId: string; label: string }

/** Keyboard and screen-reader targets: every pad, in model order. */
export function pickTargets(scene: BoardScene): TargetInfo[] {
  return scene.pads.map((pad) => ({
    elementId: pad.elementId,
    label: pad.isTestPoint ? `${pad.componentId} test point ${pad.padNumber}` : `${pad.componentId} pad ${pad.padNumber}`,
  }));
}

/** What the bench shows. Built from props, then changed only by a drag in progress. */
interface View {
  probes: Record<LeadKey, string | null>;
  activeProbe: LeadKey;
  mode: PcbMeterMode;
  instrument: InstrumentState;
  supply: SupplyView;
}

/** Every drag starts at a screen point; it counts as a drag (not a click) only after moving DRAG_PX pixels. */
type Drag = { px: { x: number; y: number }; moved: boolean; height: number } & (
  | { kind: 'body'; offset: Point }
  | { kind: 'ring'; startAngle: number; startRot: number }
  | { kind: 'dial'; startAngle: number; startDial: number; shown: number }
  | { kind: 'tip'; key: LeadKey }
  | { kind: 'plug'; key: LeadKey; base: Record<LeadKey, PlugState> }
  | { kind: 'sup-body'; offset: Point; pose: SupplyPose }
  | { kind: 'sup-knob'; which: 'volts' | 'limit'; startValue: number }
  | { kind: 'sup-out' }
  | { kind: 'sup-cable'; key: SupplyTerminal }
);

/** What the bench shows of the supply: the store's settings, the display contents and the physical placement. */
interface SupplyView {
  state: BenchSupplyState;
  shown: SupplyDisplay;
  placement: SupplyPlacement;
  locked: boolean;
}

interface Bench {
  apply(next: View): void;
  nudge(dx: number, dz: number, turn: number): void;
  focus(id: CameraPreset): void;
  zoom(factor: number): void;
  dispose(): void;
  canvas: HTMLCanvasElement;
}

/** Camera: vertical field of view, distance limits in scene units (1 unit = 10 mm), and the transition length. */
/** The camera views a student can move to. */
export type CameraPreset = 'workbench' | 'wide' | 'pcb' | 'meter' | 'supply';

const CAMERA_FOV = 38;
const CAMERA_MIN_DISTANCE = 2;
const CAMERA_MAX_DISTANCE = 400;
const CAMERA_TWEEN_MS = 520;

function createBench(host: HTMLDivElement, board: PcbBoard, callbacks: () => PcbBench3DProps): Bench {
  const scene3 = buildBoardScene(board);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  configureRenderer(renderer);
  host.appendChild(renderer.domElement);
  const canvas = renderer.domElement;
  canvas.style.touchAction = 'none';
  const world = new THREE.Scene();
  world.background = new THREE.Color(0x151a21);
  // Procedural room reflections and ambient light for the PBR materials (no image file is loaded).
  const labEnv = createLabEnvironment(renderer);
  world.environment = labEnv.environment;
  world.environmentIntensity = 0.42;
  // Everything is in board millimetres and scaled down once, so one scene unit is 10 mm.
  const boardGroup = new THREE.Group();
  boardGroup.scale.setScalar(MM);
  world.add(boardGroup);
  const bench = benchBounds(board);
  const surfaceBench = benchY(board);

  const centre = new THREE.Vector3(((bench.minX + bench.maxX) / 2) * MM, 0, ((bench.minZ + bench.maxZ) / 2) * MM);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 500);
  camera.position.copy(centre).add(new THREE.Vector3(0, 30, 25));

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(centre);
  controls.enableDamping = false;
  controls.minDistance = CAMERA_MIN_DISTANCE;
  controls.maxDistance = CAMERA_MAX_DISTANCE;
  controls.update();

  const disposables: { dispose(): void }[] = [];
  const pickables: THREE.Object3D[] = [];
  const handles: THREE.Object3D[] = [];
  const pickPoints: Record<string, { x: number; y: number }> = {};

  // Laboratory: the room shell and the workstation. The ESD mat's top face is at the board's underside (surfaceBench), so
  // the meter, the supply and the board stand on the same plane as before. Lab objects are not pick targets.
  const lab = labLayout(bench, surfaceBench);
  const labMaterials = createLabMaterials();
  const room = buildRoom(lab, labMaterials);
  const workstation = buildWorkstation(lab, labMaterials);
  boardGroup.add(room.group, workstation.group);
  const labLights = createLabLights(lab, room.ceilingLights, workstation.taskLight);
  world.add(...labLights.objects);
  disposables.push({
    dispose() {
      for (const group of [room.group, workstation.group]) {
        group.traverse((object) => {
          if (object instanceof THREE.Mesh) object.geometry.dispose();
        });
      }
      for (const material of workstation.extraMaterials) material.dispose();
      labMaterials.dispose();
      labLights.dispose();
      labEnv.dispose();
    },
  });

  // Board substrate: top surface at y = 0, so copper sits at y = 0.
  const plate = new THREE.BoxGeometry(board.width, board.thicknessMm, board.height);
  const plateMat = new THREE.MeshStandardMaterial({ color: 0x2a6b3f, roughness: 0.6 });
  const plateMesh = new THREE.Mesh(plate, plateMat);
  plateMesh.position.set(board.width / 2, -board.thicknessMm / 2, board.height / 2);
  boardGroup.add(plateMesh);
  disposables.push(plate, plateMat);

  // Tracks: thin boxes along each model segment, coloured by copper layer.
  for (const track of scene3.tracks) {
    const dx = track.to.x - track.from.x;
    const dz = track.to.y - track.from.y;
    const length = Math.hypot(dx, dz);
    if (length === 0) continue;
    const geometry = new THREE.BoxGeometry(length, 0.035, track.width);
    const material = new THREE.MeshStandardMaterial({ color: COPPER_COLOUR[track.layer], metalness: 0.7, roughness: 0.35 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set((track.from.x + track.to.x) / 2, 0.018, (track.from.y + track.to.y) / 2);
    mesh.rotation.y = -Math.atan2(dz, dx);
    mesh.userData.elementId = track.elementId;
    boardGroup.add(mesh);
    pickables.push(mesh);
    disposables.push(geometry, material);
  }

  // Vias: short copper cylinders through the substrate.
  for (const via of scene3.vias) {
    const geometry = new THREE.CylinderGeometry(via.diameter / 2, via.diameter / 2, board.thicknessMm + 0.04, 16);
    const material = new THREE.MeshStandardMaterial({ color: 0xd8b26a, metalness: 0.8, roughness: 0.3 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(via.x, -board.thicknessMm / 2, via.y);
    mesh.userData.elementId = via.elementId;
    boardGroup.add(mesh);
    pickables.push(mesh);
    disposables.push(geometry, material);
  }

  // Component bodies: simplified boxes, rotated with the model's rotation (clockwise on screen).
  for (const component of scene3.components) {
    const height = component.footprint === 'smd-0805' ? 0.6 : component.footprint === 'test-point' ? 0.8 : 2.5;
    const geometry = new THREE.BoxGeometry(component.body.width, height, component.body.height);
    const colour = component.footprint === 'led-5mm' ? 0xc0392b : component.footprint === 'axial-400' ? 0xd8c3a5 : component.footprint === 'to-92' ? 0x1d1d1f : 0x3a3f46;
    const material = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.7 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(component.x, height / 2, component.y);
    // Board y maps to world z, so a model rotation of +90° is a world rotation of −90° about Y.
    mesh.rotation.y = -(component.rotation * Math.PI) / 180;
    boardGroup.add(mesh);
    disposables.push(geometry, material);
  }

  // Pads: copper discs or squares on the top surface. Test points are pale so they are easy to find.
  for (const pad of scene3.pads) {
    const geometry = pad.shape === 'circle'
      ? new THREE.CylinderGeometry(pad.width / 2, pad.width / 2, 0.04, 20)
      : new THREE.BoxGeometry(pad.width, 0.04, pad.height);
    const material = new THREE.MeshStandardMaterial({ color: pad.isTestPoint ? 0xe6e6e6 : 0xd8b26a, metalness: 0.8, roughness: 0.3 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(pad.x, 0.02, pad.y);
    mesh.userData.elementId = pad.elementId;
    boardGroup.add(mesh);
    pickables.push(mesh);
    disposables.push(geometry, material);
  }

  // ---- Multimeter -------------------------------------------------------------------------------------------
  const meterGroup = new THREE.Group();
  boardGroup.add(meterGroup);
  const bodyGeometry = new THREE.BoxGeometry(MULTIMETER_BODY_MM.width, BODY_H, MULTIMETER_BODY_MM.depth);
  const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.55 });
  const bodyMesh = new THREE.Mesh(bodyGeometry, bodyMaterial);
  bodyMesh.position.set(0, BODY_H / 2, 0);
  // Instruments cast shadows on the bench (contact darkening under the case).
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.userData.handle = 'body';
  meterGroup.add(bodyMesh);
  handles.push(bodyMesh);
  disposables.push(bodyGeometry, bodyMaterial);

  const dialGeometry = new THREE.CylinderGeometry(DIAL_RADIUS_MM, DIAL_RADIUS_MM, 1, 32);
  const dialMaterial = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.4 });
  const dialMesh = new THREE.Mesh(dialGeometry, dialMaterial);
  dialMesh.position.set(0, BODY_H + 0.5, DIAL_LOCAL_Z);
  dialMesh.userData.handle = 'dial';
  meterGroup.add(dialMesh);
  handles.push(dialMesh);
  const pointerGeometry = new THREE.BoxGeometry(0.8, 0.3, 5);
  const pointerMaterial = new THREE.MeshStandardMaterial({ color: 0xf4f4f4 });
  const pointerMesh = new THREE.Mesh(pointerGeometry, pointerMaterial);
  // The pointer is a child of the dial, so the dial's rotation moves it. Its centre is offset from the pivot.
  pointerMesh.position.set(0, 0.7, -2.5);
  dialMesh.add(pointerMesh);
  disposables.push(dialGeometry, dialMaterial, pointerGeometry, pointerMaterial);

  // Detent ticks around the dial: one per mode, the selected one lit.
  const tickGeometry = new THREE.BoxGeometry(0.5, 0.2, 1.4);
  const tickIdle = new THREE.MeshStandardMaterial({ color: 0x7d8590 });
  const tickLit = new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0x3a2f00 });
  disposables.push(tickGeometry, tickIdle, tickLit);
  const ticks: { mesh: THREE.Mesh; mode: PcbMeterMode }[] = [];
  for (const position of MULTIMETER_DIAL) {
    const a = (position.angleDeg * Math.PI) / 180;
    const tick = new THREE.Mesh(tickGeometry, tickIdle);
    tick.position.set(Math.sin(a) * 6.8, BODY_H + 0.45, DIAL_LOCAL_Z - Math.cos(a) * 6.8);
    tick.rotation.y = -a;
    meterGroup.add(tick);
    ticks.push({ mesh: tick, mode: position.mode });
  }

  const terminalGeometry = new THREE.CylinderGeometry(1.6, 1.6, 1, 16);
  const terminalMaterials = { vOhm: new THREE.MeshStandardMaterial({ color: 0xb3261e }), com: new THREE.MeshStandardMaterial({ color: 0x111111 }) };
  for (const socket of ['vOhm', 'com'] as const) {
    const terminal = MULTIMETER_TERMINALS[socket];
    const mesh = new THREE.Mesh(terminalGeometry, terminalMaterials[socket]);
    mesh.position.set(terminal.x, BODY_H + 0.5, terminal.z);
    meterGroup.add(mesh);
  }
  disposables.push(terminalGeometry, terminalMaterials.vOhm, terminalMaterials.com);

  // Rotate ring: a visible thin ring around the body, with a wider invisible proxy so it is easy to grab.
  const ringGeometry = new THREE.TorusGeometry(RING_RADIUS_MM, 0.6, 6, 72);
  ringGeometry.rotateX(Math.PI / 2);
  const ringMaterial = new THREE.MeshStandardMaterial({ color: 0x5b6573, roughness: 0.5 });
  const ringMesh = new THREE.Mesh(ringGeometry, ringMaterial);
  ringMesh.position.y = 0.1;
  meterGroup.add(ringMesh);
  const ringProxyGeometry = new THREE.RingGeometry(RING_RADIUS_MM - 3, RING_RADIUS_MM + 3, 72);
  ringProxyGeometry.rotateX(-Math.PI / 2);
  const ringProxyMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  const ringProxy = new THREE.Mesh(ringProxyGeometry, ringProxyMaterial);
  ringProxy.position.y = 0.2;
  ringProxy.userData.handle = 'ring';
  meterGroup.add(ringProxy);
  handles.push(ringProxy);
  disposables.push(ringGeometry, ringMaterial, ringProxyGeometry, ringProxyMaterial);

  // ---- Leads, plugs and tips --------------------------------------------------------------------------------
  interface LeadObjects { tube: THREE.Mesh | null; plug: THREE.Mesh; tip: THREE.Mesh; proxy: THREE.Mesh; ring: THREE.Mesh }
  const leads = {} as Record<LeadKey, LeadObjects>;
  const leadMaterial = { a: new THREE.MeshStandardMaterial({ color: LEAD_COLOUR.a, roughness: 0.6 }), b: new THREE.MeshStandardMaterial({ color: LEAD_COLOUR.b, roughness: 0.6 }) };
  const plugGeometry = new THREE.CylinderGeometry(PLUG_RADIUS_MM, PLUG_RADIUS_MM, 4, 14);
  const tipGeometry = new THREE.SphereGeometry(TIP_RADIUS_MM, 12, 10);
  const proxyGeometry = new THREE.SphereGeometry(1.8, 10, 8);
  const proxyMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  const indicatorGeometry = new THREE.RingGeometry(0.8, 1.2, 24);
  indicatorGeometry.rotateX(-Math.PI / 2);
  const indicatorMaterials = {
    none: new THREE.MeshBasicMaterial({ color: 0x6b7280, transparent: true, opacity: 0.8, depthWrite: false }),
    contact: new THREE.MeshBasicMaterial({ color: 0x3ddc84, transparent: true, opacity: 0.95, depthWrite: false }),
    active: new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.95, depthWrite: false }),
  };
  disposables.push(leadMaterial.a, leadMaterial.b, plugGeometry, tipGeometry, proxyGeometry, proxyMaterial, indicatorGeometry, ...Object.values(indicatorMaterials));
  for (const key of ['a', 'b'] as const) {
    const plug = new THREE.Mesh(plugGeometry, leadMaterial[key]);
    plug.userData.handle = `plug-${key}`;
    const tip = new THREE.Mesh(tipGeometry, leadMaterial[key]);
    const proxy = new THREE.Mesh(proxyGeometry, proxyMaterial);
    proxy.userData.handle = `tip-${key}`;
    tip.add(proxy);
    const ring = new THREE.Mesh(indicatorGeometry, indicatorMaterials.none);
    boardGroup.add(plug, tip, ring);
    handles.push(plug, proxy);
    leads[key] = { tube: null, plug, tip, proxy, ring };
  }
  disposables.push(...Object.values(leadMaterial));

  // ---- Bench power supply -----------------------------------------------------------------------------------
  // A physical object with its own placement. Its settings and terminals are in the store; this code only shows them.
  const supplyParts: SupplyMeshParts = buildSupplyMesh(disposables);
  boardGroup.add(supplyParts.group);
  handles.push(supplyParts.handles.body, supplyParts.handles.volts, supplyParts.handles.limit, supplyParts.handles.out, supplyParts.handles.display);
  const supplyPlugGeometry = new THREE.CylinderGeometry(1.3, 1.3, 5, 14);
  const supplyCableMaterial = { plus: new THREE.MeshStandardMaterial({ color: LEAD_COLOUR.a, roughness: 0.6 }), minus: new THREE.MeshStandardMaterial({ color: LEAD_COLOUR.b, roughness: 0.6 }) };
  disposables.push(supplyPlugGeometry, supplyCableMaterial.plus, supplyCableMaterial.minus);
  const supplyPlugs = {} as Record<SupplyTerminal, { plug: THREE.Mesh; ring: THREE.Mesh; tube: THREE.Mesh | null }>;
  for (const key of ['plus', 'minus'] as const) {
    const plug = new THREE.Mesh(supplyPlugGeometry, supplyCableMaterial[key]);
    plug.userData.handle = `sup-${key}`;
    const ring = new THREE.Mesh(indicatorGeometry, indicatorMaterials.none);
    boardGroup.add(plug, ring);
    handles.push(plug);
    supplyPlugs[key] = { plug, ring, tube: null };
  }

  /** Live values while a knob is being dragged. Cleared when the drag is released (the store then holds the value). */
  let supplyPreview: { volts?: number; limit?: number } | null = null;
  /** Live connector positions while a connector is being dragged: the pad it would touch, or the free point. */
  const cablePreview: Partial<Record<SupplyTerminal, { contact: string | null; point: Point }>> = {};

  let view: View = {
    probes: { a: null, b: null },
    activeProbe: 'a',
    mode: 'dcv',
    instrument: { pose: restPose(board), plugs: { a: { kind: 'socket', socket: 'vOhm' }, b: { kind: 'socket', socket: 'com' } }, tips: { a: null, b: null } },
    supply: { state: DEFAULT_BENCH_SUPPLY, shown: supplyDisplay(DEFAULT_BENCH_SUPPLY, null, null), placement: restSupplyPlacement(board), locked: false },
  };
  let dialShown: number | null = null;
  let drag: Drag | null = null;

  /** Height of a plug's centre when it is in a socket. */
  function socketPlugHeight(): number {
    return surfaceBench + BODY_H + 2.5;
  }

  /** Where a plug's centre sits, in board millimetres. */
  function plugPosition(instrument: InstrumentState, key: LeadKey): Vec3 {
    const plug = instrument.plugs[key];
    if (plug.kind === 'socket') {
      const terminal = terminalPoint(instrument.pose, plug.socket);
      return { x: terminal.x, y: socketPlugHeight(), z: terminal.z };
    }
    const point = plug.point;
    return { x: point.x, y: surfaceY(board, point) + PLUG_RADIUS_MM, z: point.z };
  }

  /** Where a probe tip sits and whether it touches copper. A probe that touches an element sits on that element's anchor. */
  function tipPosition(v: View, key: LeadKey): { position: Vec3; contact: boolean } {
    const id = v.probes[key];
    const anchor = id ? elementAnchor(scene3, id) : undefined;
    if (anchor) return { position: { x: anchor.x, y: PAD_TOP_MM + TIP_RADIUS_MM, z: anchor.y }, contact: true };
    const point = v.instrument.tips[key] ?? restTipPoint(v.instrument.pose, key);
    return { position: { x: point.x, y: surfaceY(board, point) + TIP_RADIUS_MM, z: point.z }, contact: false };
  }

  function layoutMeter() {
    const pose = view.instrument.pose;
    meterGroup.position.set(pose.x, surfaceBench, pose.z);
    meterGroup.rotation.y = (pose.rotationDeg * Math.PI) / 180;
    const shownAngle = dialShown ?? detentAngle(view.mode);
    dialMesh.rotation.y = -(shownAngle * Math.PI) / 180;
    for (const tick of ticks) tick.mesh.material = tick.mode === view.mode ? tickLit : tickIdle;
  }

  function layoutLeads() {
    for (const key of ['a', 'b'] as const) {
      const lead = leads[key];
      const plug = plugPosition(view.instrument, key);
      const tip = tipPosition(view, key);
      // Cable: from the plug to the tip. Rebuilt on every change, so its ends always follow the plug and the tip.
      if (lead.tube) {
        boardGroup.remove(lead.tube);
        lead.tube.geometry.dispose();
        lead.tube = null;
      }
      const route = leadRoute(plug, tip.position).map((point) => new THREE.Vector3(point.x, point.y, point.z));
      const curve = new THREE.CatmullRomCurve3(route);
      const tubeGeometry = new THREE.TubeGeometry(curve, 24, LEAD_RADIUS_MM, 6, false);
      const tube = new THREE.Mesh(tubeGeometry, leadMaterial[key]);
      boardGroup.add(tube);
      lead.tube = tube;
      lead.plug.position.set(plug.x, plug.y, plug.z);
      // Cable endpoints in board millimetres, for the browser tests: the cable must start at the plug and end at the tip.
      const first = route[0];
      const last = route[route.length - 1];
      host.dataset[`cable${key.toUpperCase()}Start`] = `${first.x.toFixed(2)},${first.y.toFixed(2)},${first.z.toFixed(2)}`;
      host.dataset[`cable${key.toUpperCase()}End`] = `${last.x.toFixed(2)},${last.y.toFixed(2)},${last.z.toFixed(2)}`;
      host.dataset[`plug${key.toUpperCase()}Pos`] = `${plug.x.toFixed(2)},${plug.y.toFixed(2)},${plug.z.toFixed(2)}`;
      host.dataset[`tip${key.toUpperCase()}Pos`] = `${tip.position.x.toFixed(2)},${tip.position.y.toFixed(2)},${tip.position.z.toFixed(2)}`;
      lead.tip.position.set(tip.position.x, tip.position.y, tip.position.z);
      lead.ring.position.set(tip.position.x, tip.position.y - TIP_RADIUS_MM + 0.05, tip.position.z);
      const active = view.activeProbe === key;
      lead.ring.material = active ? indicatorMaterials.active : tip.contact ? indicatorMaterials.contact : indicatorMaterials.none;
    }
  }

  /** Supply-local millimetres to board millimetres (for handle screen points). */
  function supplyPoint(lx: number, ly: number, lz: number): Vec3 {
    const pose = view.supply.placement.pose;
    const point = localToBoard(pose, lx, lz);
    return { x: point.x, y: surfaceBench + ly, z: point.z };
  }

  function layoutSupply() {
    const v = view.supply;
    const pose = v.placement.pose;
    const group = supplyParts.group;
    group.position.set(pose.x, surfaceBench, pose.z);
    group.rotation.y = (pose.rotationDeg * Math.PI) / 180;
    const volts = supplyPreview?.volts ?? v.state.volts;
    const limit = supplyPreview?.limit ?? v.state.limitAmps;
    supplyParts.setKnobs(knobAngleFor(volts, BENCH_SUPPLY_MODEL.maxVolts), knobAngleFor(limit, BENCH_SUPPLY_MODEL.maxAmps));
    supplyParts.setDisplay(v.shown, v.state.outputOn);
    supplyParts.cvLamp.opacity = v.shown.cvLit ? 1 : 0.25;
    supplyParts.ccLamp.opacity = v.shown.ccLit ? 1 : 0.25;
    supplyParts.outLamp.opacity = v.state.outputOn ? 1 : 0.25;
    // The output switch sits further in when the output is on.
    supplyParts.switchCap.position.z = SUPPLY_FRONT_Z + (v.state.outputOn ? SUPPLY_SWITCH_IN_MM : SUPPLY_SWITCH_OUT_MM);
    if (host) {
      host.dataset.supplyX = pose.x.toFixed(2);
      host.dataset.supplyZ = pose.z.toFixed(2);
      host.dataset.supplyRot = pose.rotationDeg.toFixed(1);
      host.dataset.supplyVolts = v.state.volts.toFixed(2);
      host.dataset.supplyLimit = v.state.limitAmps.toFixed(3);
      host.dataset.supplyOut = v.state.outputOn ? 'on' : 'off';
      host.dataset.supplyMode = v.shown.mode;
      host.dataset.supplyLocked = v.locked ? 'yes' : 'no';
    }
    for (const key of ['plus', 'minus'] as const) {
      const start = supplyTerminalPoint(pose, key);
      const startY = surfaceBench + supplyTerminalHeight(key);
      const preview = cablePreview[key];
      const linked = v.state.terminals[key];
      const anchor = preview ? (preview.contact ? elementAnchor(scene3, preview.contact) : undefined) : linked ? elementAnchor(scene3, linked) : undefined;
      let end: Vec3;
      let touching: boolean;
      if (preview) {
        touching = Boolean(anchor);
        end = anchor
          ? { x: anchor.x, y: PAD_TOP_MM + PLUG_RADIUS_MM, z: anchor.y }
          : { x: preview.point.x, y: surfaceY(board, preview.point) + PLUG_RADIUS_MM, z: preview.point.z };
      } else if (anchor) {
        touching = true;
        end = { x: anchor.x, y: PAD_TOP_MM + PLUG_RADIUS_MM, z: anchor.y };
      } else {
        touching = false;
        const free = v.placement.free[key];
        end = { x: free.x, y: surfaceY(board, free) + PLUG_RADIUS_MM, z: free.z };
      }
      const entry = supplyPlugs[key];
      if (entry.tube) {
        boardGroup.remove(entry.tube);
        entry.tube.geometry.dispose();
      }
      const route = supplyCableRoute({ x: start.x, y: startY, z: start.z }, end).map((point) => new THREE.Vector3(point.x, point.y, point.z));
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(route), 24, 0.45, 6, false), supplyCableMaterial[key]);
      boardGroup.add(tube);
      entry.tube = tube;
      entry.plug.position.set(end.x, end.y, end.z);
      entry.ring.position.set(end.x, end.y - PLUG_RADIUS_MM + 0.05, end.z);
      entry.ring.material = touching ? indicatorMaterials.contact : indicatorMaterials.none;
      if (host) {
        const K = key.charAt(0).toUpperCase() + key.slice(1);
        host.dataset[`supply${K}Plug`] = linked ?? 'free';
        host.dataset[`supply${K}Start`] = `${start.x.toFixed(2)},${startY.toFixed(2)},${start.z.toFixed(2)}`;
        host.dataset[`supply${K}End`] = `${end.x.toFixed(2)},${end.y.toFixed(2)},${end.z.toFixed(2)}`;
      }
    }
  }

  function layout() {
    layoutMeter();
    layoutLeads();
    layoutSupply();
    host.dataset.probeA = view.probes.a ?? '';
    host.dataset.probeB = view.probes.b ?? '';
    host.dataset.plugA = plugSocket(view.instrument.plugs.a) ?? 'free';
    host.dataset.plugB = plugSocket(view.instrument.plugs.b) ?? 'free';
    host.dataset.meterX = view.instrument.pose.x.toFixed(2);
    host.dataset.meterZ = view.instrument.pose.z.toFixed(2);
    host.dataset.meterRot = view.instrument.pose.rotationDeg.toFixed(1);
    render();
  }

  // ---- Camera -------------------------------------------------------------------------------------------------
  // Each preset frames real scene points (the mat, the instruments, the board, the cable ends, the lamp, the tool board)
  // with the projection the canvas actually uses, so a phone and a desktop both keep the same objects in view. The solver
  // is in lab/camera.ts. The bench top's far corners are framed only by the wide view: on a portrait screen the top's
  // outer edges may run off the canvas, but no instrument, board, cable end or lamp does.
  const mm = (x: number, y: number, z: number) => new THREE.Vector3(x * MM, y * MM, z * MM);
  const boardCentre = { x: board.width / 2, z: board.height / 2 };
  const rectCorners = (rect: { minX: number; maxX: number; minZ: number; maxZ: number }): Point[] => [
    { x: rect.minX, z: rect.minZ },
    { x: rect.maxX, z: rect.minZ },
    { x: rect.maxX, z: rect.maxZ },
    { x: rect.minX, z: rect.maxZ },
  ];
  const tableRect = lab.table;

  /** The points that must stay visible in the workbench view, in board millimetres. */
  function essentialMm(): Vec3[] {
    const out: Vec3[] = [];
    for (const corner of rectCorners(lab.mat)) out.push({ x: corner.x, y: lab.matTopY, z: corner.z });
    for (const zone of decorZones(lab)) {
      const top = zone.name === 'tool-board' ? lab.tableTopY + 200 : lab.tableTopY + 80;
      for (const corner of rectCorners(zone)) out.push({ x: corner.x, y: top, z: corner.z });
    }
    out.push({ x: workstation.taskLight.position.x, y: workstation.taskLight.position.y, z: workstation.taskLight.position.z });
    for (const corner of meterCorners(view.instrument.pose)) {
      out.push({ x: corner.x, y: surfaceBench, z: corner.z });
      out.push({ x: corner.x, y: surfaceBench + BODY_H + 4, z: corner.z });
    }
    for (const corner of supplyCorners(view.supply.placement.pose)) {
      out.push({ x: corner.x, y: surfaceBench, z: corner.z });
      out.push({ x: corner.x, y: surfaceBench + SUPPLY_MM.height, z: corner.z });
    }
    for (const corner of rectCorners({ minX: 0, maxX: board.width, minZ: 0, maxZ: board.height })) {
      out.push({ x: corner.x, y: surfaceBench, z: corner.z });
      out.push({ x: corner.x, y: surfaceBench + 6, z: corner.z });
    }
    for (const key of ['a', 'b'] as const) {
      const tip = tipPosition(view, key).position;
      out.push({ x: tip.x, y: tip.y, z: tip.z });
      const plug = plugPosition(view.instrument, key);
      out.push({ x: plug.x, y: plug.y, z: plug.z });
    }
    for (const key of ['plus', 'minus'] as const) {
      const plug = supplyPlugs[key].plug.position;
      out.push({ x: plug.x, y: plug.y, z: plug.z });
    }
    return out;
  }

  let preset: CameraPreset | null = 'workbench';
  let tween: { raf: number } | null = null;

  /** Target, view direction (from target towards the camera), and the points the preset must keep in view. */
  function presetSpec(id: CameraPreset): { target: THREE.Vector3; direction: THREE.Vector3; points: THREE.Vector3[]; margin: number } {
    const steep = new THREE.Vector3(0, 0.9, 0.75).normalize();
    const overhead = new THREE.Vector3(0, 1, 0.3).normalize();
    const low = new THREE.Vector3(0, 0.55, 1).normalize();
    if (id === 'wide') {
      const top = [...rectCorners(tableRect).map((c) => mm(c.x, lab.tableTopY, c.z)), ...rectCorners(tableRect).map((c) => mm(c.x, lab.floorY + 2, c.z))];
      const cabinet = cabinetBox(lab);
      const cabinetPoints = [...rectCorners(cabinet).map((c) => mm(c.x, cabinet.floorY, c.z)), ...rectCorners(cabinet).map((c) => mm(c.x, cabinet.topY, c.z))];
      return { target: mm((tableRect.minX + tableRect.maxX) / 2, lab.tableTopY, (tableRect.minZ + tableRect.maxZ) / 2), direction: low, points: [...top, ...cabinetPoints], margin: 0.92 };
    }
    if (id === 'pcb') {
      const points = [...rectCorners({ minX: 0, maxX: board.width, minZ: 0, maxZ: board.height }).flatMap((c) => [mm(c.x, surfaceBench, c.z), mm(c.x, surfaceBench + 6, c.z)])];
      return { target: mm(boardCentre.x, surfaceBench, boardCentre.z), direction: overhead, points, margin: 0.9 };
    }
    if (id === 'meter') {
      const pose = view.instrument.pose;
      const points = [...meterCorners(pose).flatMap((c) => [mm(c.x, surfaceBench, c.z), mm(c.x, surfaceBench + BODY_H + 4, c.z)])];
      for (const key of ['a', 'b'] as const) {
        const tip = tipPosition(view, key).position;
        points.push(mm(tip.x, tip.y, tip.z));
        const plug = plugPosition(view.instrument, key);
        points.push(mm(plug.x, plug.y, plug.z));
      }
      const centre = localToBoard(pose, 0, 0);
      return { target: mm(centre.x, surfaceBench + BODY_H / 2, centre.z), direction: steep, points, margin: 0.85 };
    }
    if (id === 'supply') {
      const pose = view.supply.placement.pose;
      const points: THREE.Vector3[] = [];
      for (const corner of supplyCorners(pose)) {
        points.push(mm(corner.x, surfaceBench, corner.z), mm(corner.x, surfaceBench + SUPPLY_MM.height, corner.z));
      }
      for (const key of ['plus', 'minus'] as const) {
        const plug = supplyPlugs[key].plug.position;
        points.push(mm(plug.x, plug.y, plug.z));
      }
      return { target: mm(pose.x, surfaceBench + SUPPLY_MM.height / 2, pose.z), direction: steep, points, margin: 0.85 };
    }
    // Workbench: the essential objects, centred on the mat.
    const points = essentialMm().map((v) => mm(v.x, v.y, v.z));
    return { target: mm((lab.mat.minX + lab.mat.maxX) / 2, surfaceBench, (lab.mat.minZ + lab.mat.maxZ) / 2), direction: steep, points, margin: 0.9 };
  }

  /** Solves the distance for a preset at the canvas aspect. */
  function presetFrame(id: CameraPreset) {
    const spec = presetSpec(id);
    const solved = solveFrame({
      target: spec.target,
      direction: spec.direction,
      points: spec.points,
      fovDeg: CAMERA_FOV,
      aspect: camera.aspect,
      margin: spec.margin,
      minDistance: CAMERA_MIN_DISTANCE,
      maxDistance: CAMERA_MAX_DISTANCE,
    });
    return { ...solved, target: spec.target, fits: solved.fits };
  }

  function cancelTween() {
    if (tween) cancelAnimationFrame(tween.raf);
    tween = null;
  }

  function placeCamera(position: THREE.Vector3, target: THREE.Vector3) {
    camera.position.copy(position);
    controls.target.copy(target);
    controls.update();
    render();
  }

  /** Moves to a preset. Animated unless told otherwise (resizes re-frame instantly). */
  function goPreset(id: CameraPreset, animate: boolean) {
    preset = id;
    const frame = presetFrame(id);
    cancelTween();
    if (!animate) {
      placeCamera(frame.position, frame.target);
      return;
    }
    const from = camera.position.clone();
    const fromTarget = controls.target.clone();
    const started = performance.now();
    const state = { raf: 0 };
    const step = (now: number) => {
      const t = Math.min(1, (now - started) / CAMERA_TWEEN_MS);
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      camera.position.lerpVectors(from, frame.position, eased);
      controls.target.lerpVectors(fromTarget, frame.target, eased);
      controls.update();
      // The last frame clears the transition before it draws, so the camera report says the move has finished.
      if (t < 1 && tween === state) state.raf = requestAnimationFrame(step);
      else if (tween === state) tween = null;
      render();
    };
    tween = state;
    state.raf = requestAnimationFrame(step);
  }

  /** Zooms towards or away from the target by a factor (below 1 is closer). Leaves the preset. */
  function dolly(factor: number) {
    const offset = camera.position.clone().sub(controls.target);
    const length = Math.min(CAMERA_MAX_DISTANCE, Math.max(CAMERA_MIN_DISTANCE, offset.length() * factor));
    preset = null;
    cancelTween();
    camera.position.copy(controls.target).add(offset.normalize().multiplyScalar(length));
    controls.update();
    render();
  }

  /**
   * Selecting an instrument by its case (a click, not a drag) frames it. Its controls (dial, probes, leads, knobs, output
   * switch) act in place and never move the camera, so a click on a control does not start a transition.
   */
  function focusFor(kind: string) {
    const target: CameraPreset | null = kind === 'body' ? 'meter' : kind === 'sup-body' ? 'supply' : null;
    if (target && preset !== target) goPreset(target, true);
  }

  // Any user orbit, pan or zoom leaves the preset, so a later resize keeps the student's own view.
  controls.addEventListener('start', () => {
    cancelTween();
    preset = null;
  });
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', '3D electronics workstation. Arrow keys pan, plus and minus zoom, 0 returns to the workbench view.');
  controls.listenToKeyEvents(canvas);
  const onCanvasKey = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const keyPreset: Record<string, CameraPreset> = { '0': 'workbench', Home: 'workbench', w: 'wide', p: 'pcb', m: 'meter', s: 'supply' };
    // The camera keys are handled here and stopped at the canvas, so the app's window shortcuts (M opens the multimeter
    // page, for example) do not also fire while the student is moving the camera.
    const id = keyPreset[event.key] ?? keyPreset[event.key.toLowerCase()];
    if (id) {
      event.preventDefault();
      event.stopPropagation();
      goPreset(id, true);
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      event.stopPropagation();
      dolly(0.85);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      event.stopPropagation();
      dolly(1.18);
    }
  };
  canvas.addEventListener('keydown', onCanvasKey);

  function sizeTo() {
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (preset) goPreset(preset, false);
    else {
      controls.update();
      render();
    }
  }

  /** Screen position in CSS pixels of a board-millimetre point (x, y up, z = board y). */
  function toScreen(x: number, y: number, z: number): { x: number; y: number } {
    const rect = canvas.getBoundingClientRect();
    const vector = new THREE.Vector3(x * MM, y * MM, z * MM).project(camera);
    return { x: ((vector.x + 1) / 2) * rect.width, y: ((1 - vector.y) / 2) * rect.height };
  }

  function render() {
    renderer.render(world, camera);
    // Screen positions of the pick targets and handles, for the browser tests and for debugging. CSS pixels.
    for (const pad of scene3.pads) {
      pickPoints[pad.elementId] = toScreen(pad.x, 0.02, pad.y);
    }
    const pose = view.instrument.pose;
    const handlePoints: Record<string, { x: number; y: number }> = {};
    for (const key of ['a', 'b'] as const) {
      const tip = tipPosition(view, key).position;
      handlePoints[`tip-${key}`] = toScreen(tip.x, tip.y, tip.z);
      const plug = plugPosition(view.instrument, key);
      handlePoints[`plug-${key}`] = toScreen(plug.x, plug.y, plug.z);
    }
    // The body is grabbed at the rear of its top, clear of the dial (which covers the centre of the top).
    const body = localToBoard(pose, 0, BODY_GRAB_LOCAL_Z);
    handlePoints.body = toScreen(body.x, surfaceBench + BODY_H, body.z);
    for (const socket of ['vOhm', 'com'] as const) {
      const terminal = terminalPoint(pose, socket);
      handlePoints[`socket-${socket}`] = toScreen(terminal.x, socketPlugHeight(), terminal.z);
    }
    const dialCentre = localToBoard(pose, 0, DIAL_LOCAL_Z);
    handlePoints.dial = toScreen(dialCentre.x, surfaceBench + BODY_H + 1, dialCentre.z);
    // Supply handles: where a learner clicks each control (screen pixels), and where each connector plug is.
    const supplyHandle = (name: string, lx: number, ly: number, lz: number) => {
      const point = supplyPoint(lx, ly, lz);
      handlePoints[name] = toScreen(point.x, point.y, point.z);
    };
    supplyHandle('sup-body', 0, SUPPLY_MM.height - 2, 0);
    const knobTop = SUPPLY_FRONT_Z + SUPPLY_KNOB_HEIGHT_MM;
    supplyHandle('sup-volts', SUPPLY_PANEL.voltKnob.x, SUPPLY_PANEL.voltKnob.y, knobTop);
    supplyHandle('sup-limit', SUPPLY_PANEL.limitKnob.x, SUPPLY_PANEL.limitKnob.y, knobTop);
    supplyHandle('sup-out', SUPPLY_PANEL.outSwitch.x, SUPPLY_PANEL.outSwitch.y, SUPPLY_FRONT_Z + SUPPLY_SWITCH_OUT_MM);
    supplyHandle('sup-display', SUPPLY_PANEL.display.x, SUPPLY_PANEL.display.y, SUPPLY_FRONT_Z + 1);
    for (const key of ['plus', 'minus'] as const) {
      const plug = supplyPlugs[key].plug.position;
      handlePoints[`sup-${key}`] = toScreen(plug.x, plug.y, plug.z);
    }

    // Camera report for the browser tests: the preset in use and the on-screen bounds (CSS px) of every essential point.
    const essentialScreen = essentialMm().map((v) => toScreen(v.x, v.y, v.z));
    const canvasRect = canvas.getBoundingClientRect();
    (canvas as HTMLCanvasElement & { eml3dCamera?: unknown }).eml3dCamera = {
      preset,
      tweening: tween !== null,
      width: canvasRect.width,
      height: canvasRect.height,
      distance: camera.position.distanceTo(controls.target) / MM,
      screen: {
        minX: Math.min(...essentialScreen.map((p) => p.x)),
        maxX: Math.max(...essentialScreen.map((p) => p.x)),
        minY: Math.min(...essentialScreen.map((p) => p.y)),
        maxY: Math.max(...essentialScreen.map((p) => p.y)),
      },
    };
    (canvas as HTMLCanvasElement & { eml3dPickPoints?: unknown; eml3dHandles?: unknown; eml3dDialScreen?: unknown; eml3dRingScreen?: unknown }).eml3dPickPoints = pickPoints;
    (canvas as HTMLCanvasElement & { eml3dHandles?: unknown }).eml3dHandles = handlePoints;
    (canvas as HTMLCanvasElement & { eml3dDialScreen?: unknown }).eml3dDialScreen = (deg: number) => {
      const p = dialRimPoint(view.instrument.pose, deg, DIAL_RADIUS_MM * 0.8);
      return toScreen(p.x, surfaceBench + BODY_H + 1, p.z);
    };
    (canvas as HTMLCanvasElement & { eml3dRingScreen?: unknown }).eml3dRingScreen = (deg: number) => {
      const a = (deg * Math.PI) / 180;
      return toScreen(pose.x + RING_RADIUS_MM * Math.sin(a), surfaceBench + 0.2, pose.z + RING_RADIUS_MM * Math.cos(a));
    };
  }

  // ---- Pointer -----------------------------------------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const hit = new THREE.Vector3();
  let down: { x: number; y: number } | null = null;

  function setPointer(event: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
  }

  function handleAt(): string | null {
    const found = raycaster.intersectObjects(handles, false)[0];
    return (found?.object.userData.handle as string | undefined) ?? null;
  }

  /**
   * The point under the pointer on the horizontal plane at `heightMm`, in board millimetres. The plane is the height of
   * the handle that was grabbed, so a grab and its moves are measured on the same plane (no parallax between them).
   */
  function benchPoint(heightMm: number): Point | null {
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -heightMm * MM);
    if (!raycaster.ray.intersectPlane(plane, hit)) return null;
    return { x: hit.x / MM, z: hit.z / MM };
  }

  /**
   * Height in board millimetres of the plane a drag is measured on. Tips use the pad surface, where the test-point
   * pick targets are; plugs use the socket height, where a plug is dropped onto a socket. Using one plane per kind of
   * target keeps the pointer's point on the same plane as the drop target (no parallax between them).
   */
  function handleHeight(handle: string): number {
    if (handle === 'body') return surfaceBench + BODY_H;
    if (handle === 'dial') return surfaceBench + BODY_H + 1;
    if (handle === 'ring') return surfaceBench + 0.2;
    if (handle.startsWith('tip-')) return PAD_TOP_MM;
    return socketPlugHeight();
  }

  function commitInstrument(next: InstrumentState) {
    callbacks().onInstrumentChange(next);
  }

  /**
   * A connector is dropped. On a pad, the store is asked to connect it; a refused pad (not a supply terminal) leaves it
   * unplugged and lying where it was dropped. In the air it is unplugged. The refusal message is the one the learner sees.
   */
  function dropConnector(key: SupplyTerminal, preview: { contact: string | null; point: Point }) {
    const cb = callbacks();
    const pose = view.supply.placement.pose;
    const free = { ...view.supply.placement.free };
    if (preview.contact) {
      const result = cb.onSupplyCable(key, preview.contact);
      if (result.ok) return;
    }
    // Not connected. A refused pad keeps its message, so that unplug is quiet; an air drop says the cable is unplugged.
    if (view.supply.state.terminals[key] !== null) cb.onSupplyCable(key, null, Boolean(preview.contact));
    free[key] = freeConnectorPoint(preview.point, board, pose);
    cb.onSupplyPlacementChange({ ...view.supply.placement, free });
  }

  const onWindowDown = (event: PointerEvent) => {
    if (event.target !== canvas || event.button > 0) return;
    setPointer(event);
    const handle = handleAt();
    if (!handle) {
      down = { x: event.clientX, y: event.clientY };
      return;
    }
    const px = { x: event.clientX, y: event.clientY };
    if (handle.startsWith('sup-')) {
      // The bench supply. Locked during a mission: its controls do nothing there (the mission uses its own J1 switch).
      if (view.supply.locked || handle === 'sup-display') return;
      const supplyPose = view.supply.placement.pose;
      if (handle === 'sup-body') {
        const start = benchPoint(surfaceBench + SUPPLY_MM.height);
        if (!start) return;
        drag = { px, moved: false, height: surfaceBench + SUPPLY_MM.height, kind: 'sup-body', offset: { x: start.x - supplyPose.x, z: start.z - supplyPose.z }, pose: supplyPose };
      } else if (handle === 'sup-volts' || handle === 'sup-limit') {
        const which = handle === 'sup-volts' ? 'volts' : 'limit';
        const startValue = which === 'volts' ? (supplyPreview?.volts ?? view.supply.state.volts) : (supplyPreview?.limit ?? view.supply.state.limitAmps);
        drag = { px, moved: false, height: 0, kind: 'sup-knob', which, startValue };
      } else if (handle === 'sup-out') {
        drag = { px, moved: false, height: 0, kind: 'sup-out' };
      } else if (handle === 'sup-plus' || handle === 'sup-minus') {
        // Measured on the pad surface, where the pads' pick points are, so the drop target is the pad under the pointer (no parallax).
        drag = { px, moved: false, height: PAD_TOP_MM, kind: 'sup-cable', key: handle.slice(4) as SupplyTerminal };
      } else {
        return;
      }
      controls.enabled = false;
      canvas.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    const height = handleHeight(handle);
    const start = benchPoint(height);
    if (!start) return;
    const pose = view.instrument.pose;
    if (handle === 'body') {
      drag = { px, moved: false, height, kind: 'body', offset: { x: start.x - pose.x, z: start.z - pose.z } };
    } else if (handle === 'ring') {
      drag = { px, moved: false, height, kind: 'ring', startAngle: angleAboutPose(pose, start), startRot: pose.rotationDeg };
    } else if (handle === 'dial') {
      drag = { px, moved: false, height, kind: 'dial', startAngle: dialAngleOf(pose, start), startDial: detentAngle(view.mode), shown: detentAngle(view.mode) };
    } else if (handle.startsWith('tip-')) {
      drag = { px, moved: false, height, kind: 'tip', key: handle.slice(4) as LeadKey };
    } else if (handle.startsWith('plug-')) {
      drag = { px, moved: false, height, kind: 'plug', key: handle.slice(5) as LeadKey, base: view.instrument.plugs };
    } else {
      return;
    }
    controls.enabled = false;
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const onMove = (event: PointerEvent) => {
    if (!drag) {
      if (event.buttons === 0 || event.pointerType === 'mouse') {
        setPointer(event);
        canvas.style.cursor = handleAt() ? 'grab' : 'default';
      }
      return;
    }
    setPointer(event);
    if (!drag.moved && Math.hypot(event.clientX - drag.px.x, event.clientY - drag.px.y) <= DRAG_PX) return;
    drag.moved = true;
    if (drag.kind === 'sup-knob') {
      const dx = event.clientX - drag.px.x;
      const dy = event.clientY - drag.px.y;
      supplyPreview = drag.which === 'volts' ? { volts: dragVolts(drag.startValue, dx, dy, event.shiftKey) } : { limit: dragLimit(drag.startValue, dx, dy, event.shiftKey) };
      layout();
      return;
    }
    if (drag.kind === 'sup-out') return;
    const point = benchPoint(drag.height);
    if (!point) return;
    const current = view.instrument.pose;
    if (drag.kind === 'sup-body') {
      const supplyPose = view.supply.placement.pose;
      const target = { x: point.x - drag.offset.x, z: point.z - drag.offset.z, rotationDeg: supplyPose.rotationDeg };
      const next = slideSupplyPose(supplyPose, target, board, current);
      view.supply = { ...view.supply, placement: { ...view.supply.placement, pose: next } };
      layout();
      return;
    }
    if (drag.kind === 'sup-cable') {
      const contact = nearestContact(scene3, point);
      cablePreview[drag.key] = { contact: contact?.elementId ?? null, point: clampToBench(board, point) };
      layout();
      return;
    }
    if (drag.kind === 'body') {
      const target = { x: point.x - drag.offset.x, z: point.z - drag.offset.z, rotationDeg: current.rotationDeg };
      view.instrument = { ...view.instrument, pose: slidePose(current, target, board, [supplyCorners(view.supply.placement.pose)]) };
    } else if (drag.kind === 'ring') {
      const rotation = drag.startRot + normalizeDeg(angleAboutPose(current, point) - drag.startAngle);
      view.instrument = { ...view.instrument, pose: slidePose(current, { ...current, rotationDeg: rotation }, board, [supplyCorners(view.supply.placement.pose)]) };
    } else if (drag.kind === 'dial') {
      const delta = normalizeDeg(dialAngleOf(current, point) - drag.startAngle);
      drag.shown = Math.max(-DIAL_LIMIT_DEG, Math.min(DIAL_LIMIT_DEG, drag.startDial + delta));
      dialShown = drag.shown;
    } else if (drag.kind === 'tip') {
      const contact = nearestContact(scene3, point);
      view.probes = { ...view.probes, [drag.key]: contact?.elementId ?? null };
      view.instrument = { ...view.instrument, tips: { ...view.instrument.tips, [drag.key]: contact ? null : clampToBench(board, point) } };
    } else {
      const socket = socketNear(current, point);
      const plugs: Record<LeadKey, PlugState> = socket
        ? plugInto(drag.base, current, drag.key, socket)
        : { ...drag.base, [drag.key]: { kind: 'free', point: clampToBench(board, point) } };
      view.instrument = { ...view.instrument, plugs };
    }
    layout();
  };

  const onUp = (event: PointerEvent) => {
    if (drag) {
      const finished = drag;
      drag = null;
      controls.enabled = true;
      if (!finished.moved) focusFor(finished.kind);
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      const instrument = view.instrument;
      if (finished.kind === 'dial') {
        dialShown = null;
        // A click on the dial steps to the next function; a turn snaps to the nearest detent (a mode, never in between).
        const mode = finished.moved ? nearestDetent(finished.shown).mode : nextMode(view.mode);
        view.mode = mode;
        callbacks().onMeterModeChange(mode);
      } else if (finished.kind === 'tip') {
        if (!finished.moved) {
          callbacks().onActiveProbeChange(finished.key);
        } else {
          commitInstrument(instrument);
          callbacks().onProbeContact(finished.key, view.probes[finished.key]);
        }
      } else if (finished.kind === 'sup-out') {
        if (!finished.moved) callbacks().onSupplySettings({ outputOn: !view.supply.state.outputOn });
      } else if (finished.kind === 'sup-knob') {
        if (finished.moved && supplyPreview) {
          if (finished.which === 'volts' && supplyPreview.volts !== undefined) callbacks().onSupplySettings({ volts: supplyPreview.volts });
          if (finished.which === 'limit' && supplyPreview.limit !== undefined) callbacks().onSupplySettings({ limitAmps: supplyPreview.limit });
        }
        supplyPreview = null;
      } else if (finished.kind === 'sup-body') {
        if (finished.moved) {
          // A connector left lying under the supply is moved clear of it, so it is never hidden.
          const pose = view.supply.placement.pose;
          const free = view.supply.placement.free;
          callbacks().onSupplyPlacementChange({
            pose,
            free: { plus: freeConnectorPoint(free.plus, board, pose), minus: freeConnectorPoint(free.minus, board, pose) },
          });
        }
      } else if (finished.kind === 'sup-cable') {
        const preview = cablePreview[finished.key];
        delete cablePreview[finished.key];
        if (finished.moved && preview) dropConnector(finished.key, preview);
      } else if (finished.moved) {
        commitInstrument(instrument);
      }
      layout();
      down = null;
      return;
    }
    if (!down) return;
    const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
    down = null;
    if (moved > DRAG_PX) return; // a drag rotates the view; only a click picks
    setPointer(event);
    const found = raycaster.intersectObjects(pickables, false)[0];
    const elementId = found?.object.userData.elementId as string | undefined;
    if (elementId) callbacks().onPick(elementId);
  };

  window.addEventListener('pointerdown', onWindowDown, { capture: true });
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  controls.addEventListener('change', render);

  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sizeTo) : null;
  resizeObserver?.observe(host);
  sizeTo();

  function apply(next: View) {
    // A drag in progress keeps its own live values until it is released; a prop change then restates them.
    if (drag) return;
    view = next;
    dialShown = null;
    supplyPreview = null;
    layout();
  }

  function nudge(dx: number, dz: number, turn: number) {
    const current = view.instrument.pose;
    const target = { x: current.x + dx, z: current.z + dz, rotationDeg: current.rotationDeg + turn };
    const pose = slidePose(current, target, board, [supplyCorners(view.supply.placement.pose)]);
    if (pose.x === current.x && pose.z === current.z && pose.rotationDeg === current.rotationDeg) return;
    commitInstrument({ ...view.instrument, pose });
  }

  return {
    canvas,
    apply,
    nudge,
    focus(id: CameraPreset) {
      goPreset(id, true);
    },
    zoom(factor: number) {
      dolly(factor);
    },
    dispose() {
      cancelTween();
      canvas.removeEventListener('keydown', onCanvasKey);
      resizeObserver?.disconnect();
      window.removeEventListener('pointerdown', onWindowDown, { capture: true });
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      controls.dispose();
      for (const lead of Object.values(leads)) {
        if (lead.tube) {
          lead.tube.geometry.dispose();
          lead.tube = null;
        }
      }
      disposables.forEach((item) => item.dispose());
      renderer.dispose();
      canvas.remove();
    },
  };
}

function viewOf(props: PcbBench3DProps): View {
  return {
    probes: { a: props.probeA, b: props.probeB },
    activeProbe: props.activeProbe,
    mode: props.meterMode,
    instrument: props.instrument,
    supply: { state: props.supply, shown: props.supplyShown, placement: props.supplyPlacement, locked: props.supplyLocked },
  };
}

const MODE_LABEL: Record<PcbMeterMode, string> = Object.fromEntries(PCB_METER_MODES.map((entry) => [entry.id, entry.label])) as Record<PcbMeterMode, string>;
const SOCKET_LABEL: Record<Socket, string> = { vOhm: 'VΩ', com: 'COM' };

export function PcbBench3D(props: PcbBench3DProps) {
  const { board, probeA, probeB, activeProbe, meterMode, instrument, reading } = props;
  const [supported] = useState(webgl2Available);
  const hostRef = useRef<HTMLDivElement>(null);
  const benchRef = useRef<Bench | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const targets = useMemo(() => pickTargets(buildBoardScene(board)), [board]);

  useEffect(() => {
    if (!supported || !hostRef.current) return undefined;
    const bench = createBench(hostRef.current, board, () => propsRef.current);
    benchRef.current = bench;
    bench.apply(viewOf(propsRef.current));
    return () => {
      bench.dispose();
      benchRef.current = null;
    };
    // The bench is rebuilt only when the board changes; the other values are applied by the next effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported, board]);

  useEffect(() => {
    benchRef.current?.apply(viewOf(propsRef.current));
  }, [probeA, probeB, activeProbe, meterMode, instrument, props.supply, props.supplyShown, props.supplyPlacement, props.supplyLocked]);

  if (!supported) {
    return (
      <div className="pcb-panel pcb-bench3d-fallback" role="status" data-testid="pcb-bench3d-unsupported">
        <h3>3D bench needs WebGL 2</h3>
        <p className="pcb-note">This browser cannot create a WebGL 2 context. Use the 2D board view; readings and missions are identical.</p>
      </div>
    );
  }

  const modeLabel = MODE_LABEL[meterMode];
  const plugSockets = { a: plugSocket(instrument.plugs.a), b: plugSocket(instrument.plugs.b) } as const;
  const leadName: Record<LeadKey, string> = { a: 'Red lead (A)', b: 'Black lead (B)' };
  const leadWord: Record<LeadKey, string> = { a: 'red lead', b: 'black lead' };
  const displayValue = Number.isNaN(reading.value) ? '—' : reading.value === Infinity ? 'OL' : formatMeasurement(reading.value, reading.unit);
  const nudge = (dx: number, dz: number, turn: number) => benchRef.current?.nudge(dx, dz, turn);

  const plugTo = (key: LeadKey, socket: Socket | 'free') => {
    const current = instrument;
    if (socket === 'free') {
      const existing = current.plugs[key];
      if (existing.kind === 'free') return;
      const park = parkPoint(current.pose, existing.socket);
      props.onInstrumentChange({ ...current, plugs: { ...current.plugs, [key]: { kind: 'free', point: park } } });
      return;
    }
    props.onInstrumentChange({ ...current, plugs: plugInto(current.plugs, current.pose, key, socket) });
  };

  const liftProbe = (key: LeadKey) => {
    props.onProbeContact(key, null);
    props.onInstrumentChange({ ...instrument, tips: { ...instrument.tips, [key]: null } });
  };


  const camera = (id: CameraPreset) => benchRef.current?.focus(id);

  return (
    <div className="pcb-panel pcb-bench3d" aria-label="3D PCB bench">
      <div className="pcb-bench3d-cameras" role="group" aria-label="Camera views">
        <button type="button" className="btn btn-ghost btn-small" onClick={() => camera('workbench')}>Workbench view</button>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => camera('wide')}>Wide lab</button>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => camera('pcb')}>PCB close-up</button>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => camera('meter')}>Focus meter</button>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => camera('supply')}>Focus supply</button>
        <button type="button" className="btn btn-ghost btn-small" aria-label="Zoom in" onClick={() => benchRef.current?.zoom(0.8)}>+</button>
        <button type="button" className="btn btn-ghost btn-small" aria-label="Zoom out" onClick={() => benchRef.current?.zoom(1.25)}>−</button>
      </div>
      <div
        className="pcb-bench3d-view"
        ref={hostRef}
        data-testid="pcb-bench3d"
        data-probe-a={probeA ?? ''}
        data-probe-b={probeB ?? ''}
        data-meter-mode={meterMode}
        data-plug-a={plugSockets.a ?? 'free'}
        data-plug-b={plugSockets.b ?? 'free'}
      />
      <div className="pcb-meter-display" data-testid="meter-display" data-status={reading.status} aria-live="polite">
        <span className="pcb-meter-display-mode">{modeLabel}</span>
        <strong>{displayValue}</strong>
        <span>{reading.label}</span>
        {reading.warning && <small>{reading.warning}</small>}
      </div>
      <p className="pcb-note">
        Drag the dial to turn it (or click it to step to the next function). Drag a probe tip onto a pad, test point, track or via; drop it in the air to lift it.
        Drag a lead's plug onto VΩ or COM to plug it in. Drag the meter body to move it and the grey ring to turn it. Probe A is the red lead (VΩ), probe B the black (COM).
        Component bodies and the meter are simplified; this is not a calibrated instrument.
      </p>
      <div className="pcb-view-switch" role="group" aria-label="Meter dial positions">
        {MULTIMETER_DIAL.map((position) => (
          <button
            key={position.mode}
            type="button"
            className={position.mode === meterMode ? 'btn btn-primary btn-small' : 'btn btn-ghost btn-small'}
            aria-pressed={position.mode === meterMode}
            aria-label={`Set multimeter to ${position.label}`}
            onClick={() => props.onMeterModeChange(position.mode)}
          >
            {position.label}
          </button>
        ))}
      </div>
      <div className="pcb-instrument-controls">
        {(['a', 'b'] as const).map((key) => (
          <div className="pcb-probe-row" role="group" aria-label={`${leadName[key]} plug`} key={key}>
            <span className="pcb-note">{leadName[key]}:</span>
            {(['vOhm', 'com'] as const).map((socket) => (
              <button
                key={socket}
                type="button"
                className={plugSockets[key] === socket ? 'btn btn-primary btn-small' : 'btn btn-ghost btn-small'}
                aria-pressed={plugSockets[key] === socket}
                aria-label={`Plug ${leadWord[key]} into ${SOCKET_LABEL[socket]}`}
                onClick={() => plugTo(key, socket)}
              >
                {SOCKET_LABEL[socket]}
              </button>
            ))}
            <button
              type="button"
              className={plugSockets[key] === null ? 'btn btn-primary btn-small' : 'btn btn-ghost btn-small'}
              aria-pressed={plugSockets[key] === null}
              aria-label={`Unplug ${leadWord[key]}`}
              onClick={() => plugTo(key, 'free')}
            >
              Unplugged
            </button>
            <button type="button" className="btn btn-ghost btn-small" aria-label={`Lift probe ${key.toUpperCase()} off the board`} onClick={() => liftProbe(key)}>
              Lift probe {key.toUpperCase()}
            </button>
          </div>
        ))}
        <div className="pcb-probe-row" role="group" aria-label="Move the meter">
          <button type="button" className="btn btn-ghost btn-small" aria-label="Move meter left" onClick={() => nudge(-METER_STEP_MM, 0, 0)}>←</button>
          <button type="button" className="btn btn-ghost btn-small" aria-label="Move meter right" onClick={() => nudge(METER_STEP_MM, 0, 0)}>→</button>
          <button type="button" className="btn btn-ghost btn-small" aria-label="Move meter forward" onClick={() => nudge(0, -METER_STEP_MM, 0)}>↑</button>
          <button type="button" className="btn btn-ghost btn-small" aria-label="Move meter back" onClick={() => nudge(0, METER_STEP_MM, 0)}>↓</button>
          <button type="button" className="btn btn-ghost btn-small" aria-label="Turn meter anticlockwise" onClick={() => nudge(0, 0, -METER_TURN_DEG)}>⟲</button>
          <button type="button" className="btn btn-ghost btn-small" aria-label="Turn meter clockwise" onClick={() => nudge(0, 0, METER_TURN_DEG)}>⟳</button>
          <button type="button" className="btn btn-ghost btn-small" onClick={props.onResetInstrument}>Reset instrument</button>
        </div>
      </div>
      <details>
        <summary>Pick targets without a pointer ({targets.length})</summary>
        <ul className="pcb-bench3d-targets">
          {targets.map((target) => (
            <li key={target.elementId}>
              <button type="button" className="pcb-bench3d-target" onClick={() => props.onPick(target.elementId)} aria-label={`Set probe ${activeProbe.toUpperCase()} to ${target.elementId}, ${target.label}`}>
                {target.elementId}
              </button>{' '}
              <span className="pcb-note">{target.label}</span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
