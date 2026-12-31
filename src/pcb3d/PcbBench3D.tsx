import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { PcbMeterMode } from '../pcb/measure';
import type { CopperLayer, PcbBoard } from '../pcb/model';
import { buildBoardScene, elementAnchor, type BoardScene } from './scene';
import { MULTIMETER_BODY_MM, MULTIMETER_DIAL, MULTIMETER_TERMINALS, PROBE_TERMINAL, dialPosition } from './multimeter';

/**
 * WebGL 2 view of a PCB and a multimeter. It is a visual layer over the board model: every board object carries
 * the model's element id, a click selects that id as the active probe, and probe leads run from the meter's
 * terminals to the probe tips. The meter's dial shows the mode in the store; a change of mode from either
 * the 3D panel or the 2D Function selector sets the same value. Readings still come from `readPcb` in the store.
 * Rendering happens on demand (camera changes, probe or mode changes, resize), not in a continuous loop.
 * Component bodies and the meter are simplified boxes and cylinders, not manufacturer models.
 */

export interface PcbBench3DProps {
  board: PcbBoard;
  probeA: string | null;
  probeB: string | null;
  activeProbe: 'a' | 'b';
  onPick: (elementId: string) => void;
  meterMode: PcbMeterMode;
  onMeterModeChange: (mode: PcbMeterMode) => void;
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
const PROBE_COLOUR = { a: 0xd7262e, b: 0x202020 } as const;
/** Gap between the board edge and the meter body, in millimetres. */
const METER_GAP_MM = 6;

export interface TargetInfo { elementId: string; label: string }

/** Keyboard and screen-reader targets: every pad, in model order. */
export function pickTargets(scene: BoardScene): TargetInfo[] {
  return scene.pads.map((pad) => ({
    elementId: pad.elementId,
    label: pad.isTestPoint ? `${pad.componentId} test point ${pad.padNumber}` : `${pad.componentId} pad ${pad.padNumber}`,
  }));
}

interface Bench {
  setProbes(a: string | null, b: string | null): void;
  setMeter(mode: PcbMeterMode): void;
  dispose(): void;
  canvas: HTMLCanvasElement;
}

function disposeGroupChildren(group: THREE.Group) {
  while (group.children.length) {
    const child = group.children.pop()!;
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    }
  }
}

function createBench(host: HTMLDivElement, board: PcbBoard, onPick: (id: string) => void, initialMode: PcbMeterMode): Bench {
  const scene3 = buildBoardScene(board);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  host.appendChild(renderer.domElement);
  const canvas = renderer.domElement;
  const world = new THREE.Scene();
  world.background = new THREE.Color(0x151a21);
  // Everything below is in board millimetres and scaled down once, so one scene unit is 10 mm.
  const boardGroup = new THREE.Group();
  boardGroup.scale.setScalar(MM);
  world.add(boardGroup);

  const meterOrigin = { x: board.width + METER_GAP_MM + MULTIMETER_BODY_MM.width / 2, z: board.height / 2 };
  const extentMm = board.width + METER_GAP_MM + MULTIMETER_BODY_MM.width;
  const centre = new THREE.Vector3((extentMm / 2) * MM, 0, (board.height / 2) * MM);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 500);
  // Fit the board and the meter: distance grows with the larger extent.
  const distance = Math.max(extentMm, board.height) * MM * 1.15;
  camera.position.copy(centre).add(new THREE.Vector3(0, distance * 0.9, distance * 0.75));
  world.add(new THREE.HemisphereLight(0xffffff, 0x303640, 1.4));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(centre.x + 10, 30, centre.z - 10);
  world.add(key);

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(centre);
  controls.enableDamping = false;
  controls.update();

  const disposables: { dispose(): void }[] = [];
  const pickables: THREE.Object3D[] = [];
  const pickPoints: Record<string, { x: number; y: number }> = {};
  const probeGroup = new THREE.Group();
  boardGroup.add(probeGroup);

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

  // Multimeter: body, terminals and a dial pointer that turns to the selected mode. Not a board element, so not pickable.
  const meterGroup = new THREE.Group();
  meterGroup.position.set(meterOrigin.x, 0, meterOrigin.z);
  boardGroup.add(meterGroup);
  const bodyGeometry = new THREE.BoxGeometry(MULTIMETER_BODY_MM.width, MULTIMETER_BODY_MM.height, MULTIMETER_BODY_MM.depth);
  const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.55 });
  const bodyMesh = new THREE.Mesh(bodyGeometry, bodyMaterial);
  bodyMesh.position.set(0, MULTIMETER_BODY_MM.height / 2, 0);
  meterGroup.add(bodyMesh);
  disposables.push(bodyGeometry, bodyMaterial);
  const dialGeometry = new THREE.CylinderGeometry(6, 6, 1, 32);
  const dialMaterial = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.4 });
  const dialMesh = new THREE.Mesh(dialGeometry, dialMaterial);
  dialMesh.position.set(0, MULTIMETER_BODY_MM.height + 0.5, -3);
  meterGroup.add(dialMesh);
  const pointerGeometry = new THREE.BoxGeometry(0.8, 0.3, 5);
  const pointerMaterial = new THREE.MeshStandardMaterial({ color: 0xf4f4f4 });
  const pointerMesh = new THREE.Mesh(pointerGeometry, pointerMaterial);
  // The pointer is a child of the dial, so the dial's rotation moves it. Its centre is offset from the pivot.
  pointerMesh.position.set(0, 0.7, -2.5);
  dialMesh.add(pointerMesh);
  disposables.push(dialGeometry, dialMaterial, pointerGeometry, pointerMaterial);
  const terminalGeometry = new THREE.CylinderGeometry(1.6, 1.6, 1, 16);
  const terminalMaterials = { vOhm: new THREE.MeshStandardMaterial({ color: 0xb3261e }), com: new THREE.MeshStandardMaterial({ color: 0x111111 }) };
  for (const key of ['vOhm', 'com'] as const) {
    const terminal = MULTIMETER_TERMINALS[key];
    const mesh = new THREE.Mesh(terminalGeometry, terminalMaterials[key]);
    mesh.position.set(terminal.x, MULTIMETER_BODY_MM.height + 0.5, terminal.z);
    meterGroup.add(mesh);
  }
  disposables.push(terminalGeometry, terminalMaterials.vOhm, terminalMaterials.com);

  function setMeter(mode: PcbMeterMode) {
    // Negative because a clockwise dial turn is a negative rotation about +Y.
    dialMesh.rotation.y = -(dialPosition(mode).angleDeg * Math.PI) / 180;
    render();
  }

  function setProbes(a: string | null, b: string | null) {
    disposeGroupChildren(probeGroup);
    for (const [which, id] of [['a', a], ['b', b]] as const) {
      const point = elementAnchor(scene3, id);
      if (!point) continue;
      // Lead from the meter terminal (top of the body) to the probe tip on the board. Board millimetres.
      const terminal = MULTIMETER_TERMINALS[PROBE_TERMINAL[which]];
      const start = new THREE.Vector3(meterOrigin.x + terminal.x, MULTIMETER_BODY_MM.height + 0.5, meterOrigin.z + terminal.z);
      const end = new THREE.Vector3(point.x, 0.5, point.y);
      const direction = end.clone().sub(start);
      const length = direction.length();
      const leadGeometry = new THREE.CylinderGeometry(0.25, 0.25, length, 8);
      const tipGeometry = new THREE.SphereGeometry(0.5, 12, 10);
      const material = new THREE.MeshStandardMaterial({ color: PROBE_COLOUR[which] });
      const lead = new THREE.Mesh(leadGeometry, material);
      lead.position.copy(start).add(end).multiplyScalar(0.5);
      lead.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
      const tip = new THREE.Mesh(tipGeometry, material);
      tip.position.copy(end);
      probeGroup.add(lead, tip);
      disposables.push(leadGeometry, tipGeometry, material);
    }
    render();
  }

  function sizeTo() {
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    render();
  }

  function render() {
    renderer.render(world, camera);
    // Screen positions of the pick targets, for the browser tests and for debugging. CSS pixels.
    const rect = canvas.getBoundingClientRect();
    for (const pad of scene3.pads) {
      // boardGroup is scaled by MM, so a board-millimetre point maps to world (x·MM, y·MM, z·MM).
      const vector = new THREE.Vector3(pad.x * MM, 0.02 * MM, pad.y * MM).project(camera);
      pickPoints[pad.elementId] = { x: ((vector.x + 1) / 2) * rect.width, y: ((1 - vector.y) / 2) * rect.height };
    }
    (canvas as HTMLCanvasElement & { eml3dPickPoints?: unknown }).eml3dPickPoints = pickPoints;
  }

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let down: { x: number; y: number } | null = null;
  const onDown = (event: PointerEvent) => { down = { x: event.clientX, y: event.clientY }; };
  const onUp = (event: PointerEvent) => {
    if (!down) return;
    const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
    down = null;
    if (moved > 4) return; // a drag rotates the view; only a click picks
    const rect = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(pickables, false)[0];
    const elementId = hit?.object.userData.elementId as string | undefined;
    if (elementId) onPick(elementId);
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
  controls.addEventListener('change', render);

  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sizeTo) : null;
  resizeObserver?.observe(host);
  setMeter(initialMode);
  sizeTo();

  return {
    canvas,
    setProbes: (a, b) => setProbes(a, b),
    setMeter,
    dispose() {
      resizeObserver?.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      controls.dispose();
      disposables.forEach((item) => item.dispose());
      disposeGroupChildren(probeGroup);
      renderer.dispose();
      canvas.remove();
    },
  };
}

export function PcbBench3D({ board, probeA, probeB, activeProbe, onPick, meterMode, onMeterModeChange }: PcbBench3DProps) {
  const [supported] = useState(webgl2Available);
  const hostRef = useRef<HTMLDivElement>(null);
  const benchRef = useRef<Bench | null>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const modeRef = useRef(meterMode);
  modeRef.current = meterMode;
  const targets = useMemo(() => pickTargets(buildBoardScene(board)), [board]);

  useEffect(() => {
    if (!supported || !hostRef.current) return undefined;
    const bench = createBench(hostRef.current, board, (id) => onPickRef.current(id), modeRef.current);
    benchRef.current = bench;
    bench.setProbes(probeA, probeB);
    return () => {
      bench.dispose();
      benchRef.current = null;
    };
    // The bench is rebuilt only when the board changes; probes and mode are applied by the next effects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported, board]);

  useEffect(() => {
    benchRef.current?.setProbes(probeA, probeB);
  }, [probeA, probeB]);

  useEffect(() => {
    benchRef.current?.setMeter(meterMode);
  }, [meterMode]);

  if (!supported) {
    return (
      <div className="pcb-panel pcb-bench3d-fallback" role="status" data-testid="pcb-bench3d-unsupported">
        <h3>3D bench needs WebGL 2</h3>
        <p className="pcb-note">This browser cannot create a WebGL 2 context. Use the 2D board view; readings and missions are identical.</p>
      </div>
    );
  }

  return (
    <div className="pcb-panel pcb-bench3d" aria-label="3D PCB bench">
      <div className="pcb-bench3d-view" ref={hostRef} data-testid="pcb-bench3d" data-probe-a={probeA ?? ''} data-probe-b={probeB ?? ''} data-meter-mode={meterMode} />
      <p className="pcb-note">
        Drag to rotate. Click a pad, via or track to set probe {activeProbe.toUpperCase()}. Probe A runs to the red VΩ terminal and probe B to the black COM terminal.
        Copper on F.Cu is orange and on B.Cu is blue. The meter dial shows the function that the readings use. Component bodies and the meter are simplified.
      </p>
      <div className="pcb-view-switch" role="group" aria-label="Meter dial positions">
        {MULTIMETER_DIAL.map((position) => (
          <button
            key={position.mode}
            type="button"
            className={position.mode === meterMode ? 'btn btn-primary btn-small' : 'btn btn-ghost btn-small'}
            aria-pressed={position.mode === meterMode}
            aria-label={`Set multimeter to ${position.label}`}
            onClick={() => onMeterModeChange(position.mode)}
          >
            {position.label}
          </button>
        ))}
      </div>
      <details>
        <summary>Pick targets without a pointer ({targets.length})</summary>
        <ul className="pcb-bench3d-targets">
          {targets.map((target) => (
            <li key={target.elementId}>
              <button type="button" className="pcb-bench3d-target" onClick={() => onPick(target.elementId)} aria-label={`Set probe ${activeProbe.toUpperCase()} to ${target.elementId}, ${target.label}`}>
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
