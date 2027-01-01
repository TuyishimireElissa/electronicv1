import { BENCH_SUPPLY_MODEL, clampLimit, clampVolts, type BenchLinkResult, type BenchSupplyState, type BenchStatus } from '../pcb/benchSupply';
import { formatMeasurement } from '../pcb/inspect';
import type { PcbBoard } from '../pcb/model';
import {
  BENCH_MARGIN_MM,
  KEEP_OUT_MM,
  benchBounds,
  boardRect,
  boardToLocal,
  clampToBench,
  localToBoard,
  meterCorners,
  polygonsOverlap,
  restPose,
  leadRoute,
  type Bounds,
  type MeterPose,
  type Point,
  type Vec3,
} from './bench';

/**
 * Geometry, layout and display rules for the physical bench power supply. Pure functions: no three.js, no WebGL.
 * Every electrical value comes from the store (settings) and the solver readout; this file only lays them out.
 *
 * Proportions. The reference is the Rigol DP800 series datasheet: 239 × 157 × 418 mm (W × H × D). The model's front face
 * keeps that ratio (120 : 79 ≈ 239 : 157), so the front panel has the same shape. The depth is compressed to 96 mm
 * (0.23 of the reference) so the instrument fits the demo bench. These are teaching-model choices, not manufacturer
 * specifications, and the supply is not a copy of any manufacturer's product. See docs/BENCH_SUPPLY_RESEARCH.md.
 *
 * Coordinates. Supply-local millimetres: x to the right of the front panel, y up from the bench top, z towards the viewer.
 * The front face is at z = +depth/2. A pose is `{ x, z, rotationDeg }` in board millimetres, the same as the meter's.
 */

export const SUPPLY_MM = { width: 120, height: 79, depth: 96, footMm: 4 } as const;
export const SUPPLY_FRONT_Z = SUPPLY_MM.depth / 2;

/** Front-panel layout in supply-local millimetres (y above the bench top). Every control and its hit target use these. */
export const SUPPLY_PANEL = {
  display: { x: -30, y: 50, width: 52, height: 26 },
  voltKnob: { x: 20, y: 50, radius: 10 },
  limitKnob: { x: 42, y: 50, radius: 10 },
  outSwitch: { x: -14, y: 24, size: 10 },
  cvLed: { x: -46, y: 26 },
  ccLed: { x: -38, y: 26 },
  outLed: { x: -14, y: 34 },
  terminals: {
    plus: { x: 28, y: 24 },
    minus: { x: 46, y: 24 },
  },
  /** Terminal posts stand this far out of the front face (mm). */
  postLengthMm: 3,
} as const;

/** How far a knob stands out of the front face (mm). The knob's hit target and its drawn shape both use this. */
export const SUPPLY_KNOB_HEIGHT_MM = 5.5;
/** Output switch cap: how far it stands out of the front face when the output is off and when it is on (mm). */
export const SUPPLY_SWITCH_OUT_MM = 1.5;
export const SUPPLY_SWITCH_IN_MM = 0.6;

export const SUPPLY_KNOB_SWEEP_DEG = 300;
export const SUPPLY_KNOB_START_DEG = -150;
/** Knob drag: one pixel moves the value by this fraction of the full range. Shift (fine) divides it by ten. */
export const SUPPLY_DRAG_PX_PER_RANGE = 300;
export const SUPPLY_DRAG_FINE = 0.1;
/** Free connectors must stay this far from the supply body and the board outline (mm). */
export const CONNECTOR_CLEARANCE_MM = 3;

export type SupplyTerminal = 'plus' | 'minus';
export type SupplyPose = MeterPose;

export interface SupplyPlacement {
  pose: SupplyPose;
  /** Where each free connector lies on the bench (board millimetres). Used only while the connector is not on a pad. */
  free: Record<SupplyTerminal, Point>;
}

/** Knob angle (degrees, 0 at the top) for a value in 0..max. The knob's stop is at ±150°. */
export function knobAngleFor(value: number, max: number): number {
  const fraction = max === 0 ? 0 : Math.min(1, Math.max(0, value / max));
  return SUPPLY_KNOB_START_DEG + fraction * SUPPLY_KNOB_SWEEP_DEG;
}

export function valueForKnobAngle(angleDeg: number, max: number): number {
  const fraction = Math.min(1, Math.max(0, (angleDeg - SUPPLY_KNOB_START_DEG) / SUPPLY_KNOB_SWEEP_DEG));
  return fraction * max;
}

/**
 * The value after a knob drag. Horizontal or upward movement increases it. The new value is clamped and rounded by the
 * supply's own resolution (`clamp`), so a drag can never give a value the front panel could not show.
 */
export function dragKnobValue(
  start: number,
  dxPx: number,
  dyPx: number,
  max: number,
  clamp: (value: number) => number,
  fine = false,
): number {
  const perPx = (max / SUPPLY_DRAG_PX_PER_RANGE) * (fine ? SUPPLY_DRAG_FINE : 1);
  return clamp(start + (dxPx - dyPx) * perPx);
}

export function dragVolts(start: number, dxPx: number, dyPx: number, fine = false): number {
  return dragKnobValue(start, dxPx, dyPx, BENCH_SUPPLY_MODEL.maxVolts, clampVolts, fine);
}

export function dragLimit(start: number, dxPx: number, dyPx: number, fine = false): number {
  return dragKnobValue(start, dxPx, dyPx, BENCH_SUPPLY_MODEL.maxAmps, clampLimit, fine);
}

/** The supply body's footprint (rectangle) in board millimetres, in order around the rectangle. */
export function supplyCorners(pose: SupplyPose): Point[] {
  const hw = SUPPLY_MM.width / 2;
  const hd = SUPPLY_MM.depth / 2;
  return [localToBoard(pose, -hw, -hd), localToBoard(pose, hw, -hd), localToBoard(pose, hw, hd), localToBoard(pose, -hw, hd)];
}

/** A point in supply-local millimetres to board millimetres. */
export function supplyLocalPoint(pose: SupplyPose, lx: number, lz: number): Point {
  return localToBoard(pose, lx, lz);
}

/** Where a supply terminal post's tip sits, in board millimetres. The cable tail starts here and never moves. */
export function supplyTerminalPoint(pose: SupplyPose, terminal: SupplyTerminal): Point {
  const post = SUPPLY_PANEL.terminals[terminal];
  return localToBoard(pose, post.x, SUPPLY_FRONT_Z + SUPPLY_PANEL.postLengthMm);
}

/** Height of a supply terminal post above the bench top, in millimetres. */
export function supplyTerminalHeight(terminal: SupplyTerminal): number {
  return SUPPLY_MM.footMm + SUPPLY_PANEL.terminals[terminal].y;
}

/** Corner points of the supply's footprint. The supply is valid when it is on the bench, clear of the board and the meter. */
export function supplyPoseValid(pose: SupplyPose, board: PcbBoard, meter: MeterPose): boolean {
  const corners = supplyCorners(pose);
  const bench = benchBounds(board);
  if (!corners.every((corner) => inside(corner, bench))) return false;
  if (polygonsOverlap(corners, boardCorners(board))) return false;
  return !polygonsOverlap(corners, meterCorners(meter));
}

/**
 * Moves the supply towards `target`. If the full move is blocked, the move is tried along each axis separately, so the
 * supply slides along an obstacle. If nothing is allowed, the current pose is kept.
 */
export function slideSupplyPose(current: SupplyPose, target: SupplyPose, board: PcbBoard, meter: MeterPose): SupplyPose {
  const candidates: SupplyPose[] = [
    target,
    { x: target.x, z: current.z, rotationDeg: current.rotationDeg },
    { x: current.x, z: target.z, rotationDeg: current.rotationDeg },
    { x: current.x, z: current.z, rotationDeg: target.rotationDeg },
  ];
  for (const candidate of candidates) {
    if (supplyPoseValid(candidate, board, meter)) return candidate;
  }
  return current;
}

/**
 * The supply's rest pose: to the left of the board, with its back to the bench edge. Candidates are tried in order and the
 * first valid one is used, so the rule holds for every sample board. The meter is at its own rest pose.
 */
/** Half the x extent of the supply footprint turned by `deg` about its centre (mm). */
export function supplyReach(deg: number): number {
  const a = (deg * Math.PI) / 180;
  return (SUPPLY_MM.width / 2) * Math.cos(a) + (SUPPLY_MM.depth / 2) * Math.sin(a);
}

export function supplyRestPose(board: PcbBoard): SupplyPose {
  const meter = restPose(board);
  // The rest centre leaves room for a 15° turn: the turned footprint keeps its keep-out from the board. Its z centre is
  // the bench's z centre, because a 15° turn needs the bench's full depth (the footprint is 96 mm deep and turns to
  // about 124 mm of z extent, which a short board's bench may only just hold).
  const centreX = -(KEEP_OUT_MM + 10 + supplyReach(15));
  const bench = benchBounds(board);
  const benchCentreZ = (bench.minZ + bench.maxZ) / 2;
  const candidates: SupplyPose[] = [
    { x: centreX, z: benchCentreZ, rotationDeg: 0 },
    { x: centreX, z: board.height / 2, rotationDeg: 0 },
    { x: centreX, z: board.height / 2 + 6, rotationDeg: 0 },
    { x: centreX, z: board.height / 2 - 6, rotationDeg: 0 },
    { x: centreX - 10, z: board.height / 2, rotationDeg: 0 },
  ];
  return candidates.find((candidate) => supplyPoseValid(candidate, board, meter)) ?? candidates[0];
}

/**
 * A free connector's point, moved out of the supply body and the board outline if it was dropped inside either, and kept
 * on the bench. Dropping a connector on the supply or the board never leaves it hidden inside them.
 */
export function freeConnectorPoint(point: Point, board: PcbBoard, pose: SupplyPose): Point {
  let next = clampToBench(board, point);
  const local = boardToLocal(pose, next);
  const hw = SUPPLY_MM.width / 2 + CONNECTOR_CLEARANCE_MM;
  const hd = SUPPLY_MM.depth / 2 + CONNECTOR_CLEARANCE_MM;
  if (Math.abs(local.x) < hw && Math.abs(local.z) < hd) {
    // Push out along the nearest side of the supply rectangle.
    const moves = [
      { d: hw - local.x, lx: hw, lz: local.z },
      { d: hw + local.x, lx: -hw, lz: local.z },
      { d: hd - local.z, lx: local.x, lz: hd },
      { d: hd + local.z, lx: local.x, lz: -hd },
    ];
    const best = moves.reduce((a, b) => (b.d < a.d ? b : a));
    next = localToBoard(pose, best.lx, best.lz);
  }
  const rect = boardRect(board, CONNECTOR_CLEARANCE_MM);
  if (next.x > rect.minX && next.x < rect.maxX && next.z > rect.minZ && next.z < rect.maxZ) {
    const moves = [
      { d: next.x - rect.minX, p: { x: rect.minX, z: next.z } },
      { d: rect.maxX - next.x, p: { x: rect.maxX, z: next.z } },
      { d: next.z - rect.minZ, p: { x: next.x, z: rect.minZ } },
      { d: rect.maxZ - next.z, p: { x: next.x, z: rect.maxZ } },
    ];
    next = moves.reduce((a, b) => (b.d < a.d ? b : a)).p;
  }
  return clampToBench(board, next);
}

/** Where an unplugged connector lies: on the bench, in front of its terminal post, clear of the supply and the board. */
export function parkedConnectorPoint(board: PcbBoard, pose: SupplyPose, terminal: SupplyTerminal): Point {
  const post = SUPPLY_PANEL.terminals[terminal];
  return freeConnectorPoint(localToBoard(pose, post.x, SUPPLY_FRONT_Z + 16), board, pose);
}

/** The rest placement: the supply at its rest pose, and both connectors lying in front of its terminals. */
export function restSupplyPlacement(board: PcbBoard): SupplyPlacement {
  const pose = supplyRestPose(board);
  return { pose, free: { plus: parkedConnectorPoint(board, pose, 'plus'), minus: parkedConnectorPoint(board, pose, 'minus') } };
}

/** The cable as a smooth route from the supply post to the connector, in board millimetres (see `leadRoute`). */
export function supplyCableRoute(start: Vec3, end: Vec3): Vec3[] {
  return leadRoute(start, end);
}

function boardCorners(board: PcbBoard): Point[] {
  const rect = boardRect(board, KEEP_OUT_MM);
  return [
    { x: rect.minX, z: rect.minZ },
    { x: rect.maxX, z: rect.minZ },
    { x: rect.maxX, z: rect.maxZ },
    { x: rect.minX, z: rect.maxZ },
  ];
}

function inside(point: Point, rect: Bounds): boolean {
  return point.x >= rect.minX && point.x <= rect.maxX && point.z >= rect.minZ && point.z <= rect.maxZ;
}

/** What the supply's display shows, computed from the settings, the link decision and the solver readout. */
export type SupplyDisplayMode = 'OFF' | 'CV' | 'CC' | 'REV' | 'OPEN' | 'ERR';

export interface SupplyDisplayRow {
  label: string;
  value: string;
  /** True for a value measured from the solved circuit, false for a setting. */
  measured: boolean;
}

export interface SupplyDisplay {
  mode: SupplyDisplayMode;
  rows: SupplyDisplayRow[];
  message: string;
  tone: 'ok' | 'warn' | 'danger' | 'muted';
  /** The CV lamp is lit in constant-voltage operation. The CC lamp is lit when the current limit is reached. */
  cvLit: boolean;
  ccLit: boolean;
}

export interface SupplyReadout {
  volts: number;
  amps: number;
  limited: boolean;
}

/**
 * Display contents. Settings (SET) are what the learner dialled in. Readbacks (OUT) are measured from the solved circuit
 * and are shown as not available ("--") when the supply is not attached to a board, because nothing is measured then.
 * With the output off the readback is 0.00 V, as a real supply shows it.
 */
export function supplyDisplay(state: BenchSupplyState, link: BenchLinkResult | null, readout: SupplyReadout | null): SupplyDisplay {
  const attached = Boolean(link?.attached && readout);
  const status: BenchStatus = link?.status ?? 'output-off';
  let mode: SupplyDisplayMode;
  let tone: SupplyDisplay['tone'];
  if (!state.outputOn) {
    mode = 'OFF';
    tone = 'muted';
  } else if (status === 'reversed') {
    mode = 'REV';
    tone = 'danger';
  } else if (attached && readout?.limited) {
    // Constant current is a property of the solved circuit (the limit is engaged), not of the link decision.
    mode = 'CC';
    tone = 'warn';
  } else if (attached && status === 'cv') {
    mode = 'CV';
    tone = 'ok';
  } else if (status === 'same-net' || status === 'unsupported') {
    mode = 'ERR';
    tone = 'danger';
  } else {
    mode = 'OPEN';
    tone = 'muted';
  }
  const measuredVolts = attached && readout ? formatMeasurement(readout.volts, 'V') : state.outputOn ? '--' : '0.00 V';
  const measuredAmps = attached && readout ? formatMeasurement(readout.amps, 'A') : state.outputOn ? '--' : '0 A';
  return {
    mode,
    rows: [
      { label: 'SET V', value: `${state.volts.toFixed(2)} V`, measured: false },
      { label: 'SET I', value: `${state.limitAmps.toFixed(3)} A`, measured: false },
      { label: 'OUT V', value: measuredVolts, measured: true },
      { label: 'OUT I', value: measuredAmps, measured: true },
    ],
    message: attached && mode === 'CC'
      ? `Constant-current mode: the output is held at ${formatMeasurement(state.limitAmps, 'A')}, so the voltage falls below the setting.`
      : link ? link.message : state.outputOn ? 'Connect the red and black cables.' : 'Output is off.',
    tone,
    cvLit: mode === 'CV',
    ccLit: mode === 'CC',
  };
}
