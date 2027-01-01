import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  SUPPLY_KNOB_HEIGHT_MM,
  SUPPLY_KNOB_START_DEG,
  SUPPLY_KNOB_SWEEP_DEG,
  SUPPLY_MM,
  SUPPLY_PANEL,
  SUPPLY_SWITCH_IN_MM,
  SUPPLY_SWITCH_OUT_MM,
  type SupplyDisplay,
} from './supply';

/**
 * Three.js model of the bench power supply. Original procedural geometry: rounded body, feet and rear vents, a recessed
 * display with a bezel and glass sheen, knurled knobs with metal skirts, a push output switch, binding posts with
 * collars, lamps and printed labels. No manufacturer model, texture, logo or text is used. Dimensions and panel
 * positions come from `supply.ts`, so the drawn shapes match the hit tests.
 *
 * Coordinates are supply-local millimetres (x right, y up from the bench top, z towards the viewer). The caller places
 * the returned group in the board group, which is scaled to scene units. The display and lamps are updated by the caller.
 */

const BODY_COLOUR = 0x3b4048;
const PANEL_COLOUR = 0x1d2127;
const PANEL_TEXT = '#dfe5ec';
const PANEL_MUTED = '#9aa5b1';
const BEZEL_COLOUR = 0x050608;
const METAL = 0x9aa3ad;
const KNOB_COLOUR = 0x17191e;
const RED = 0xc62828;
const BLACK = 0x0e0f11;
const PANEL_PX_PER_MM = 10;
const DISPLAY_PX_PER_MM = 20;
const CONTRAST_DARK = '#0a120e';
const TICK_LENGTH = 2.0;

export interface SupplyMeshParts {
  group: THREE.Group;
  /** Raycast targets: the body, both knobs, the output switch, the display (no action). */
  handles: Record<'body' | 'volts' | 'limit' | 'out' | 'display', THREE.Mesh>;
  /** Rotating knob groups, rotated by the caller from the setting. */
  voltKnob: THREE.Group;
  limitKnob: THREE.Group;
  /** Output switch cap: pushed in when the output is on. */
  switchCap: THREE.Mesh;
  cvLamp: THREE.MeshBasicMaterial;
  ccLamp: THREE.MeshBasicMaterial;
  outLamp: THREE.MeshBasicMaterial;
  /** Terminal posts. */
  posts: Record<'plus' | 'minus', THREE.Mesh>;
  /** Show the display contents from the supply's display model. */
  setDisplay(shown: SupplyDisplay, outputOn: boolean): void;
  setKnobs(voltDeg: number, limitDeg: number): void;
  dispose(): void;
}

/** Builds the supply. The caller adds `group` to the board group and positions it at the bench surface. */
export function buildSupplyMesh(disposables: { dispose(): void }[]): SupplyMeshParts {
  const group = new THREE.Group();
  const { width, height, depth, footMm } = SUPPLY_MM;
  const halfD = depth / 2;
  const bodyH = height - footMm;
  const bodyCentreY = footMm + bodyH / 2;

  // Body: a rounded box, so its edges catch the light like a moulded enclosure.
  const bodyGeometry = new RoundedBoxGeometry(width, bodyH, depth, 3, 2.5);
  const bodyMaterial = new THREE.MeshStandardMaterial({ color: BODY_COLOUR, roughness: 0.68, metalness: 0.18 });
  const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
  body.castShadow = true;
  body.receiveShadow = true;
  body.position.set(0, bodyCentreY, 0);
  body.userData.handle = 'sup-body';
  group.add(body);
  disposables.push(bodyGeometry, bodyMaterial);

  // Feet: four dark rubber pads under the corners.
  const footGeometry = new RoundedBoxGeometry(10, footMm, 10, 2, 1.2);
  const footMaterial = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.95 });
  for (const [x, z] of [[-width / 2 + 10, -halfD + 10], [width / 2 - 10, -halfD + 10], [-width / 2 + 10, halfD - 10], [width / 2 - 10, halfD - 10]] as const) {
    const foot = new THREE.Mesh(footGeometry, footMaterial);
    foot.position.set(x, footMm / 2, z);
    group.add(foot);
  }
  disposables.push(footGeometry, footMaterial);

  // Vents: dark slots on the top and rear. Shading detail only; they have no function.
  const ventMaterial = new THREE.MeshStandardMaterial({ color: 0x06070a, roughness: 0.95 });
  const ventTop = new THREE.BoxGeometry(22, 0.3, 1.4);
  const ventRear = new THREE.BoxGeometry(1.4, 12, 0.3);
  disposables.push(ventTop, ventRear, ventMaterial);
  for (let i = 0; i < 6; i++) {
    const top = new THREE.Mesh(ventTop, ventMaterial);
    top.position.set(-40 + i * 16, height + 0.05, -halfD + 14);
    group.add(top);
  }
  for (let i = 0; i < 8; i++) {
    const rear = new THREE.Mesh(ventRear, ventMaterial);
    rear.position.set(-44 + i * 12.5, bodyCentreY, -halfD - 0.05);
    group.add(rear);
  }

  // Front panel: one plane with the printed labels and the knob scales, drawn on a canvas.
  const panelCanvas = document.createElement('canvas');
  panelCanvas.width = Math.round(width * PANEL_PX_PER_MM);
  panelCanvas.height = Math.round(bodyH * PANEL_PX_PER_MM);
  drawPanel(panelCanvas);
  const panelTexture = new THREE.CanvasTexture(panelCanvas);
  panelTexture.colorSpace = THREE.SRGBColorSpace;
  const panelGeometry = new THREE.PlaneGeometry(width - 4, bodyH - 4);
  const panelMaterial = new THREE.MeshStandardMaterial({ map: panelTexture, roughness: 0.5, metalness: 0.1 });
  const panel = new THREE.Mesh(panelGeometry, panelMaterial);
  panel.position.set(0, bodyCentreY, halfD + 0.02);
  group.add(panel);
  disposables.push(panelGeometry, panelMaterial, panelTexture);

  // Display: a dark bezel, the screen, and a glass sheen over it.
  const { display } = SUPPLY_PANEL;
  const bezelGeometry = new THREE.PlaneGeometry(display.width + 3, display.height + 3);
  const bezelMaterial = new THREE.MeshBasicMaterial({ color: BEZEL_COLOUR });
  const bezel = new THREE.Mesh(bezelGeometry, bezelMaterial);
  bezel.position.set(display.x, display.y, halfD + 0.05);
  group.add(bezel);
  disposables.push(bezelGeometry, bezelMaterial);

  const displayCanvas = document.createElement('canvas');
  displayCanvas.width = Math.round(display.width * DISPLAY_PX_PER_MM);
  displayCanvas.height = Math.round(display.height * DISPLAY_PX_PER_MM);
  const displayTexture = new THREE.CanvasTexture(displayCanvas);
  displayTexture.colorSpace = THREE.SRGBColorSpace;
  const displayGeometry = new THREE.PlaneGeometry(display.width, display.height);
  const displayMaterial = new THREE.MeshBasicMaterial({ map: displayTexture, toneMapped: false });
  const displayMesh = new THREE.Mesh(displayGeometry, displayMaterial);
  displayMesh.position.set(display.x, display.y, halfD + 0.1);
  displayMesh.userData.handle = 'sup-display';
  group.add(displayMesh);
  const glossGeometry = new THREE.PlaneGeometry(display.width, display.height);
  const glossMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.06, depthWrite: false });
  const gloss = new THREE.Mesh(glossGeometry, glossMaterial);
  gloss.position.set(display.x, display.y, halfD + 0.14);
  group.add(gloss);
  disposables.push(displayGeometry, displayMaterial, displayTexture, glossGeometry, glossMaterial);
  const displayContext = displayCanvas.getContext('2d')!;

  // Knobs: a knurled cylinder on a metal skirt, with a pointer on its face. Each knob group rotates about z.
  const voltKnob = buildKnob(SUPPLY_PANEL.voltKnob.radius, disposables, 'sup-volts');
  voltKnob.group.position.set(SUPPLY_PANEL.voltKnob.x, SUPPLY_PANEL.voltKnob.y, halfD);
  group.add(voltKnob.group);
  const limitKnob = buildKnob(SUPPLY_PANEL.limitKnob.radius, disposables, 'sup-limit');
  limitKnob.group.position.set(SUPPLY_PANEL.limitKnob.x, SUPPLY_PANEL.limitKnob.y, halfD);
  group.add(limitKnob.group);

  // Output switch: a push button with a lit lamp above it.
  const { size } = SUPPLY_PANEL.outSwitch;
  const capGeometry = new RoundedBoxGeometry(size, size, 4, 2, 1);
  const capMaterial = new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.35, metalness: 0.4 });
  const switchCap = new THREE.Mesh(capGeometry, capMaterial);
  switchCap.position.set(SUPPLY_PANEL.outSwitch.x, SUPPLY_PANEL.outSwitch.y, halfD + SUPPLY_SWITCH_OUT_MM);
  switchCap.userData.handle = 'sup-out';
  group.add(switchCap);
  disposables.push(capGeometry, capMaterial);

  // Lamps: CV, CC and output. Colours are the model's own choice; the manuals disagree on CV/CC colours.
  const lampGeometry = new THREE.CircleGeometry(1.5, 24);
  const lampMaterial = (colour: number) => new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.22 });
  const cvLamp = lampMaterial(0x3ddc84);
  const ccLamp = lampMaterial(0xffb000);
  const outLamp = lampMaterial(0x3ddc84);
  const cvMesh = new THREE.Mesh(lampGeometry, cvLamp);
  cvMesh.position.set(SUPPLY_PANEL.cvLed.x, SUPPLY_PANEL.cvLed.y, halfD + 0.12);
  const ccMesh = new THREE.Mesh(lampGeometry, ccLamp);
  ccMesh.position.set(SUPPLY_PANEL.ccLed.x, SUPPLY_PANEL.ccLed.y, halfD + 0.12);
  const outMesh = new THREE.Mesh(lampGeometry, outLamp);
  outMesh.position.set(SUPPLY_PANEL.outLed.x, SUPPLY_PANEL.outLed.y, halfD + 0.12);
  group.add(cvMesh, ccMesh, outMesh);
  disposables.push(lampGeometry, cvLamp, ccLamp, outLamp);

  // Binding posts: a dark collar on the face and a coloured post, red for + and black for −.
  const collarGeometry = new THREE.CylinderGeometry(3.4, 3.4, 1.2, 28);
  collarGeometry.rotateX(Math.PI / 2);
  const postGeometry = new THREE.CylinderGeometry(2.1, 2.1, SUPPLY_PANEL.postLengthMm, 20);
  postGeometry.rotateX(Math.PI / 2);
  const collarMaterial = new THREE.MeshStandardMaterial({ color: 0x2a2e35, roughness: 0.5, metalness: 0.5 });
  const postMaterial = { plus: new THREE.MeshStandardMaterial({ color: RED, roughness: 0.35 }), minus: new THREE.MeshStandardMaterial({ color: BLACK, roughness: 0.35 }) };
  const posts = {} as Record<'plus' | 'minus', THREE.Mesh>;
  for (const terminal of ['plus', 'minus'] as const) {
    const at = SUPPLY_PANEL.terminals[terminal];
    const collar = new THREE.Mesh(collarGeometry, collarMaterial);
    collar.position.set(at.x, at.y, halfD + 0.6);
    group.add(collar);
    const mesh = new THREE.Mesh(postGeometry, postMaterial[terminal]);
    mesh.position.set(at.x, at.y, halfD + SUPPLY_PANEL.postLengthMm / 2 + 0.6);
    group.add(mesh);
    posts[terminal] = mesh;
  }
  disposables.push(collarGeometry, postGeometry, collarMaterial, postMaterial.plus, postMaterial.minus);

  // Raycast targets are meshes (the raycaster does not descend into groups).
  const handles: SupplyMeshParts['handles'] = { body, volts: voltKnob.knob, limit: limitKnob.knob, out: switchCap, display: displayMesh };

  function setDisplay(shown: SupplyDisplay, outputOn: boolean) {
    const ctx = displayContext;
    const w = displayCanvas.width;
    const h = displayCanvas.height;
    ctx.fillStyle = CONTRAST_DARK;
    ctx.fillRect(0, 0, w, h);
    // Mode: the large word at the top left (OFF, CV, CC, REV, OPEN, ERR). The colour follows the supply's tone.
    ctx.fillStyle = shown.tone === 'danger' ? '#ff7b7b' : shown.tone === 'warn' ? '#ffd166' : shown.tone === 'muted' ? '#7c9486' : '#9dffae';
    ctx.font = `bold ${Math.round(h * 0.2)}px monospace`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(shown.mode, w * 0.03, h * 0.03);
    ctx.font = `bold ${Math.round(h * 0.085)}px monospace`;
    ctx.fillStyle = outputOn ? '#9dffae' : '#607566';
    ctx.textAlign = 'right';
    ctx.fillText(outputOn ? 'OUTPUT ON' : 'OUTPUT OFF', w * 0.97, h * 0.05);
    ctx.textAlign = 'left';
    shown.rows.forEach((row, index) => {
      const y = h * (0.33 + index * 0.165);
      // Settings are green; values measured from the solved circuit are white, so the two never look alike.
      ctx.fillStyle = row.measured ? '#f2fff6' : '#9dffae';
      ctx.font = `${Math.round(h * 0.12)}px monospace`;
      ctx.textAlign = 'left';
      ctx.fillText(row.label, w * 0.03, y);
      ctx.textAlign = 'right';
      ctx.fillText(row.value, w * 0.97, y);
    });
    displayTexture.needsUpdate = true;
  }

  function setKnobs(voltDeg: number, limitDeg: number) {
    voltKnob.group.rotation.z = -(voltDeg * Math.PI) / 180;
    limitKnob.group.rotation.z = -(limitDeg * Math.PI) / 180;
  }

  return {
    group,
    handles,
    voltKnob: voltKnob.group,
    limitKnob: limitKnob.group,
    switchCap,
    cvLamp,
    ccLamp,
    outLamp,
    posts,
    setDisplay,
    setKnobs,
    dispose() {
      displayTexture.dispose();
      panelTexture.dispose();
    },
  };
}

/**
 * A knob: a metal skirt, a knurled grip with vertex ridges, and a white pointer on its face. The knob's axis is z; it
 * stands out of the front face by SUPPLY_KNOB_HEIGHT_MM.
 */
function buildKnob(radius: number, disposables: { dispose(): void }[], handle: string) {
  const group = new THREE.Group();
  const top = SUPPLY_KNOB_HEIGHT_MM;
  const skirtR = radius * 1.18;
  // Profile (radius, height) revolved about the y axis, then turned so the axis points at the viewer.
  const profile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(skirtR, 0),
    new THREE.Vector2(skirtR, 1.0),
    new THREE.Vector2(radius, 1.2),
    new THREE.Vector2(radius * 0.96, top - 0.4),
    new THREE.Vector2(radius * 0.9, top),
    new THREE.Vector2(0, top),
  ];
  const bodyGeometry = new THREE.LatheGeometry(profile, 72);
  bodyGeometry.rotateX(Math.PI / 2);
  // Knurling: ridges on the grip (above the skirt), by pushing alternate vertices outward.
  const positions = bodyGeometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    const r = Math.hypot(x, y);
    if (z < 1.3 || r < radius * 0.5 || r > radius * 1.0) continue;
    const angle = Math.atan2(y, x);
    const ridge = Math.sign(Math.sin(angle * 36)) * 0.35;
    const scale = (radius * 0.99 + ridge) / r;
    positions.setXY(i, x * scale, y * scale);
  }
  positions.needsUpdate = true;
  bodyGeometry.computeVertexNormals();
  const bodyMaterial = new THREE.MeshStandardMaterial({ color: KNOB_COLOUR, roughness: 0.42, metalness: 0.25 });
  const knob = new THREE.Mesh(bodyGeometry, bodyMaterial);
  knob.userData.handle = handle;
  group.add(knob);
  // Top insert: a metal cap, so the knob reads as a real control, not a plain cylinder.
  const capGeometry = new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, 0.4, 36);
  capGeometry.rotateX(Math.PI / 2);
  const capMaterial = new THREE.MeshStandardMaterial({ color: METAL, roughness: 0.3, metalness: 0.7 });
  const cap = new THREE.Mesh(capGeometry, capMaterial);
  cap.position.z = top + 0.1;
  group.add(cap);
  // Pointer: a white line on the cap, near its edge.
  const pointerGeometry = new THREE.BoxGeometry(0.9, radius * 0.45, 0.3);
  const pointerMaterial = new THREE.MeshBasicMaterial({ color: 0xf4f4f4 });
  const pointer = new THREE.Mesh(pointerGeometry, pointerMaterial);
  pointer.position.set(0, radius * 0.38, top + 0.35);
  group.add(pointer);
  disposables.push(bodyGeometry, bodyMaterial, capGeometry, capMaterial, pointerGeometry, pointerMaterial);
  return { group, knob };
}

/** The front panel: graphite background, printed labels, and a scale of ticks around each knob. */
function drawPanel(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  const px = PANEL_PX_PER_MM;
  // Panel coordinates are supply-local millimetres; the canvas covers the full front face.
  const toX = (x: number) => (x + SUPPLY_MM.width / 2) * px;
  const toY = (y: number) => (SUPPLY_MM.height - y) * px;
  ctx.fillStyle = '#' + PANEL_COLOUR.toString(16).padStart(6, '0');
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // A brushed-metal strip along the top, with the model name printed on it.
  ctx.fillStyle = '#262b33';
  ctx.fillRect(0, 0, canvas.width, 9 * px);
  ctx.fillStyle = PANEL_TEXT;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${Math.round(2.6 * px)}px sans-serif`;
  ctx.fillText('DC BENCH SUPPLY', toX(-SUPPLY_MM.width / 2 + 5), toY(SUPPLY_MM.height - 4.5));
  ctx.fillStyle = PANEL_MUTED;
  ctx.font = `${Math.round(1.7 * px)}px sans-serif`;
  ctx.textAlign = 'right';
  ctx.fillText('TEACHING MODEL · 0–30 V · 0–3 A · LOW-VOLTAGE DC', toX(SUPPLY_MM.width / 2 - 5), toY(SUPPLY_MM.height - 4.5));

  // The display bezel is drawn by the mesh; here its caption.
  const { display } = SUPPLY_PANEL;
  ctx.fillStyle = PANEL_MUTED;
  ctx.textAlign = 'center';
  ctx.font = `${Math.round(1.6 * px)}px sans-serif`;
  ctx.fillText('DISPLAY', toX(display.x), toY(display.y + display.height / 2 + 3.6));

  // Knob scales: ticks outside each skirt, and the knob's name below it.
  ctx.strokeStyle = PANEL_TEXT;
  ctx.fillStyle = PANEL_TEXT;
  ctx.lineWidth = 0.45 * px;
  for (const [centre, label] of [[SUPPLY_PANEL.voltKnob, 'VOLTAGE'], [SUPPLY_PANEL.limitKnob, 'CURRENT LIMIT']] as const) {
    const inner = centre.radius * 1.18 + 1.0;
    for (let i = 0; i <= 10; i++) {
      const deg = SUPPLY_KNOB_START_DEG + (i / 10) * SUPPLY_KNOB_SWEEP_DEG;
      const a = (deg * Math.PI) / 180;
      const length = i % 5 === 0 ? TICK_LENGTH + 0.6 : TICK_LENGTH;
      ctx.beginPath();
      ctx.moveTo(toX(centre.x + inner * Math.sin(a)), toY(centre.y + inner * Math.cos(a)));
      ctx.lineTo(toX(centre.x + (inner + length) * Math.sin(a)), toY(centre.y + (inner + length) * Math.cos(a)));
      ctx.stroke();
    }
    ctx.font = `bold ${Math.round(1.8 * px)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(label, toX(centre.x), toY(centre.y - centre.radius - 6.5));
  }

  // Lamps, switch and terminals.
  ctx.font = `bold ${Math.round(1.6 * px)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('CV', toX(SUPPLY_PANEL.cvLed.x), toY(SUPPLY_PANEL.cvLed.y + 3.6));
  ctx.fillText('CC', toX(SUPPLY_PANEL.ccLed.x), toY(SUPPLY_PANEL.ccLed.y + 3.6));
  ctx.fillText('OUTPUT', toX(SUPPLY_PANEL.outSwitch.x), toY(SUPPLY_PANEL.outSwitch.y - 8));
  ctx.font = `bold ${Math.round(3.2 * px)}px sans-serif`;
  ctx.fillStyle = '#ff7b7b';
  ctx.fillText('+', toX(SUPPLY_PANEL.terminals.plus.x), toY(SUPPLY_PANEL.terminals.plus.y - 7.5));
  ctx.fillStyle = '#d0d4da';
  ctx.fillText('−', toX(SUPPLY_PANEL.terminals.minus.x), toY(SUPPLY_PANEL.terminals.minus.y - 7.5));
}
