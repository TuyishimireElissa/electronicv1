import type { PcbMeterMode } from '../pcb/measure';
import type { PcbBoard } from '../pcb/model';
import { MULTIMETER_BODY_MM, MULTIMETER_DIAL, MULTIMETER_TERMINALS, dialPosition } from './multimeter';
import { elementAnchor, type BoardScene } from './scene';

/**
 * Pure geometry and constraints for the physical multimeter. No three.js and no WebGL: everything here is
 * tested directly. Units are board millimetres. `x` runs along the board width and `z` along the board height
 * (the model's y), so a point is `{ x, z }`. Three.js objects are placed from these values by PcbBench3D.
 *
 * Constraints are simple and explicit: the meter stays on the bench, its footprint never overlaps the board
 * (with a keep-out margin), and a drag that is blocked on one axis may still slide along the other. This is a
 * rectangle test, not a physics engine: no mass, friction or collision response is simulated.
 */

export type Socket = 'vOhm' | 'com';
export type LeadKey = 'a' | 'b';
export interface Point { x: number; z: number }
export interface Vec3 { x: number; y: number; z: number }
export interface MeterPose { x: number; z: number; rotationDeg: number }
export type PlugState = { kind: 'socket'; socket: Socket } | { kind: 'free'; point: Point };
export interface InstrumentState {
  pose: MeterPose;
  /** Each lead plug is either in a socket or lying free on the bench. */
  plugs: Record<LeadKey, PlugState>;
  /** Each probe tip is either on a board element (store probe) or lying free at this point; null means the rest position. */
  tips: Record<LeadKey, Point | null>;
}

/** The leads as the instrument is wired at rest: red (A) in VΩ, black (B) in COM. */
export const REQUIRED_SOCKET: Record<LeadKey, Socket> = { a: 'vOhm', b: 'com' };
export const DEFAULT_PLUGS: Record<LeadKey, PlugState> = {
  a: { kind: 'socket', socket: 'vOhm' },
  b: { kind: 'socket', socket: 'com' },
};

export const METER_GAP_MM = 6;
export const KEEP_OUT_MM = 2;
export const BENCH_MARGIN_MM = 30;
/**
 * Room on the left of the board for the bench supply (see supply.ts). 140 mm: the supply's rest centre is about 82 mm left of
 * the board so that a 15° turn keeps the keep-out; its turned footprint then reaches about 153 mm from the board's edge.
 */
export const BENCH_EXTRA_LEFT_MM = 140;
export const BENCH_EXTRA_RIGHT_MM = 110;
export const BENCH_EXTRA_FRONT_MM = 70;
export const DIAL_LOCAL_Z = -3;
export const DIAL_RADIUS_MM = 6;
/** Radius of the rotate ring around the body centre. */
export const RING_RADIUS_MM = 36;
export const TIP_RADIUS_MM = 0.6;
export const PLUG_RADIUS_MM = 1.2;
export const LEAD_RADIUS_MM = 0.3;
/** How far a dropped plug or tip may be from its socket or point and still snap to it. */
export const SOCKET_REACH_MM = 3;
/** Extra reach around a pad, via or track centreline for a probe tip to touch it. */
export const TIP_REACH_MM = 0.8;
export const METER_STEP_MM = 5;
export const METER_TURN_DEG = 15;
export const DIAL_LIMIT_DEG = 135;
/** Free probe tips rest here, in front of the meter terminals (meter-local millimetres). */
export const REST_TIP_LOCAL: Record<LeadKey, Point> = { a: { x: -10, z: 24 }, b: { x: 10, z: 24 } };
/** A plug that leaves its socket lies this far in front of the socket (meter-local millimetres). */
export const PARK_DISTANCE_MM = 8;
/** Pad top surface height in board millimetres (pads are drawn 0.04 mm thick above the board). */
export const PAD_TOP_MM = 0.04;

export interface Bounds { minX: number; maxX: number; minZ: number; maxZ: number }

function inside(point: Point, rect: Bounds): boolean {
  return point.x >= rect.minX && point.x <= rect.maxX && point.z >= rect.minZ && point.z <= rect.maxZ;
}

export function boardRect(board: PcbBoard, margin = 0): Bounds {
  return { minX: -margin, maxX: board.width + margin, minZ: -margin, maxZ: board.height + margin };
}

/** The bench is the area the meter may occupy: the board plus a margin on every side (larger on the right and front). */
export function benchBounds(board: PcbBoard): Bounds {
  return {
    minX: -BENCH_MARGIN_MM - BENCH_EXTRA_LEFT_MM,
    maxX: board.width + BENCH_EXTRA_RIGHT_MM,
    minZ: -BENCH_MARGIN_MM,
    maxZ: board.height + BENCH_EXTRA_FRONT_MM,
  };
}

export function restPose(board: PcbBoard): MeterPose {
  return { x: board.width + METER_GAP_MM + MULTIMETER_BODY_MM.width / 2, z: board.height / 2, rotationDeg: 0 };
}

export function restInstrument(board: PcbBoard): InstrumentState {
  return { pose: restPose(board), plugs: { ...DEFAULT_PLUGS }, tips: { a: null, b: null } };
}

/** Meter-local millimetres to board millimetres for a pose. Matches a three.js rotation about +Y by `rotationDeg`. */
export function localToBoard(pose: MeterPose, lx: number, lz: number): Point {
  const theta = (pose.rotationDeg * Math.PI) / 180;
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return { x: pose.x + lx * c + lz * s, z: pose.z - lx * s + lz * c };
}

export function boardToLocal(pose: MeterPose, point: Point): Point {
  const theta = (pose.rotationDeg * Math.PI) / 180;
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const dx = point.x - pose.x;
  const dz = point.z - pose.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

export function terminalPoint(pose: MeterPose, socket: Socket): Point {
  const terminal = MULTIMETER_TERMINALS[socket];
  return localToBoard(pose, terminal.x, terminal.z);
}

export function parkPoint(pose: MeterPose, socket: Socket): Point {
  const terminal = MULTIMETER_TERMINALS[socket];
  return localToBoard(pose, terminal.x, terminal.z + PARK_DISTANCE_MM);
}

export function restTipPoint(pose: MeterPose, lead: LeadKey): Point {
  const local = REST_TIP_LOCAL[lead];
  return localToBoard(pose, local.x, local.z);
}

/** Corners of the meter body footprint in board millimetres, in order around the rectangle. */
export function meterCorners(pose: MeterPose): Point[] {
  const hw = MULTIMETER_BODY_MM.width / 2;
  const hd = MULTIMETER_BODY_MM.depth / 2;
  return [
    localToBoard(pose, -hw, -hd),
    localToBoard(pose, hw, -hd),
    localToBoard(pose, hw, hd),
    localToBoard(pose, -hw, hd),
  ];
}

function rectCorners(rect: Bounds): Point[] {
  return [
    { x: rect.minX, z: rect.minZ },
    { x: rect.maxX, z: rect.minZ },
    { x: rect.maxX, z: rect.maxZ },
    { x: rect.minX, z: rect.maxZ },
  ];
}

/**
 * Separating-axis test for two convex quadrilaterals. Touching edges do not count as overlap, so the meter may sit
 * exactly on the keep-out edge.
 */
export function polygonsOverlap(a: Point[], b: Point[]): boolean {
  for (const polygon of [a, b]) {
    for (let i = 0; i < polygon.length; i++) {
      const p1 = polygon[i];
      const p2 = polygon[(i + 1) % polygon.length];
      const axis = { x: -(p2.z - p1.z), z: p2.x - p1.x };
      const [minA, maxA] = projectRange(a, axis);
      const [minB, maxB] = projectRange(b, axis);
      if (maxA <= minB || maxB <= minA) return false;
    }
  }
  return true;
}

function projectRange(points: Point[], axis: Point): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const point of points) {
    const value = point.x * axis.x + point.z * axis.z;
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return [min, max];
}

/**
 * True when the meter is entirely on the bench and clear of the board (with the keep-out margin) and of any other
 * instrument footprint in `obstacles` (corner polygons in board millimetres).
 */
export function poseIsValid(pose: MeterPose, board: PcbBoard, obstacles: Point[][] = []): boolean {
  const corners = meterCorners(pose);
  const bench = benchBounds(board);
  if (!corners.every((corner) => inside(corner, bench))) return false;
  if (polygonsOverlap(corners, rectCorners(boardRect(board, KEEP_OUT_MM)))) return false;
  return !obstacles.some((polygon) => polygonsOverlap(corners, polygon));
}

/**
 * Moves the meter towards `target`. If the full move is blocked, the move is tried along each axis separately, so the
 * meter slides along a board edge. If nothing is allowed, the current pose is kept.
 */
export function slidePose(current: MeterPose, target: MeterPose, board: PcbBoard, obstacles: Point[][] = []): MeterPose {
  const candidates: MeterPose[] = [
    target,
    { x: target.x, z: current.z, rotationDeg: current.rotationDeg },
    { x: current.x, z: target.z, rotationDeg: current.rotationDeg },
    { x: current.x, z: current.z, rotationDeg: target.rotationDeg },
  ];
  for (const candidate of candidates) {
    if (poseIsValid(candidate, board, obstacles)) return candidate;
  }
  return current;
}

/** A free probe tip or plug stays on the bench: its point is clamped to the bench bounds. */
export function clampToBench(board: PcbBoard, point: Point): Point {
  const bounds = benchBounds(board);
  return {
    x: Math.min(bounds.maxX, Math.max(bounds.minX, point.x)),
    z: Math.min(bounds.maxZ, Math.max(bounds.minZ, point.z)),
  };
}

/** Surface height in board millimetres at a point: the board top inside its outline, the bench outside. */
export function surfaceY(board: PcbBoard, point: Point): number {
  return inside(point, boardRect(board)) ? 0 : -board.thicknessMm;
}

export function benchY(board: PcbBoard): number {
  return -board.thicknessMm;
}

export interface ContactHit { elementId: string; anchor: Point }

/**
 * The board element a probe tip touches at `point`, using the same ids and anchors as the electrical model. Pads count
 * within half their size plus `TIP_REACH_MM`, vias within their radius plus reach, tracks within half their width plus
 * reach. The closest hit wins. Returns null when no copper is in reach.
 */
export function nearestContact(scene: BoardScene, point: Point): ContactHit | null {
  // A test point in reach always wins: a probe is snapped to a real test-point ID when one is there, even if a track
  // that ends on the same pad is nearer to the tip.
  const testPoint = nearestTestPoint(scene, point);
  if (testPoint) return { elementId: testPoint.elementId, anchor: { x: testPoint.x, z: testPoint.y } };
  let bestId: string | null = null;
  let bestScore = Infinity;
  const consider = (elementId: string, distance: number, reach: number) => {
    const score = distance - reach;
    if (score <= 0 && score < bestScore) {
      bestScore = score;
      bestId = elementId;
    }
  };
  for (const pad of scene.pads) {
    consider(pad.elementId, Math.hypot(point.x - pad.x, point.z - pad.y), Math.max(pad.width, pad.height) / 2 + TIP_REACH_MM);
  }
  for (const via of scene.vias) {
    consider(via.elementId, Math.hypot(point.x - via.x, point.z - via.y), via.diameter / 2 + TIP_REACH_MM);
  }
  for (const track of scene.tracks) {
    const from = { x: track.from.x, z: track.from.y };
    const to = { x: track.to.x, z: track.to.y };
    consider(track.elementId, distanceToSegment(point, from, to), track.width / 2 + TIP_REACH_MM);
  }
  const elementId: string | null = bestId;
  if (elementId === null) return null;
  const anchor = elementAnchor(scene, elementId);
  return anchor ? { elementId, anchor: { x: anchor.x, z: anchor.y } } : null;
}

/** The nearest test-point pad whose copper is within reach of the tip, or null. */
function nearestTestPoint(scene: BoardScene, point: Point): { elementId: string; x: number; y: number } | null {
  let best: { elementId: string; x: number; y: number; distance: number } | null = null;
  for (const pad of scene.pads) {
    if (!pad.isTestPoint) continue;
    const distance = Math.hypot(point.x - pad.x, point.z - pad.y);
    if (distance > Math.max(pad.width, pad.height) / 2 + TIP_REACH_MM) continue;
    if (!best || distance < best.distance) best = { elementId: pad.elementId, x: pad.x, y: pad.y, distance };
  }
  return best;
}

export function distanceToSegment(point: Point, from: Point, to: Point): number {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const lengthSquared = dx * dx + dz * dz;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.z - from.z) * dz) / lengthSquared));
  return Math.hypot(point.x - (from.x + t * dx), point.z - (from.z + t * dz));
}

/** Pointer angle around the dial, in degrees: 0 at the top of the dial, positive clockwise (as seen from above). */
export function dialAngleOf(pose: MeterPose, point: Point): number {
  const local = boardToLocal(pose, point);
  return (Math.atan2(local.x, -(local.z - DIAL_LOCAL_Z)) * 180) / Math.PI;
}

/** A point on the dial rim at a dial angle, in board millimetres. */
export function dialRimPoint(pose: MeterPose, angleDeg: number, radius = DIAL_RADIUS_MM): Point {
  const a = (angleDeg * Math.PI) / 180;
  return localToBoard(pose, radius * Math.sin(a), DIAL_LOCAL_Z - radius * Math.cos(a));
}

export function normalizeDeg(angle: number): number {
  let value = ((angle + 180) % 360 + 360) % 360 - 180;
  if (value === -180) value = 180;
  return value;
}

/** The angle about the body centre, in the same sense as the pose rotation. */
export function angleAboutPose(pose: MeterPose, point: Point): number {
  return (Math.atan2(point.x - pose.x, point.z - pose.z) * 180) / Math.PI;
}

/** The mode whose dial detent is nearest to an angle. Detents are the instrument's modes, never extra positions. */
export function nearestDetent(angleDeg: number): { mode: PcbMeterMode; angleDeg: number } {
  let best = MULTIMETER_DIAL[0];
  for (const position of MULTIMETER_DIAL) {
    if (Math.abs(angleDeg - position.angleDeg) < Math.abs(angleDeg - best.angleDeg)) best = position;
  }
  return { mode: best.mode, angleDeg: best.angleDeg };
}

export function detentAngle(mode: PcbMeterMode): number {
  return dialPosition(mode).angleDeg;
}

export function nextMode(mode: PcbMeterMode): PcbMeterMode {
  const index = MULTIMETER_DIAL.findIndex((position) => position.mode === mode);
  return MULTIMETER_DIAL[Math.min(MULTIMETER_DIAL.length - 1, index + 1)].mode;
}

/** Lead route in board millimetres: from the plug end up, over, and down to the tip. Five control points. */
export function leadRoute(start: Vec3, end: Vec3): Vec3[] {
  const horizontal = Math.hypot(end.x - start.x, end.z - start.z);
  const arc = Math.min(8, 1.5 + 0.2 * horizontal);
  const lift = (p: Vec3, amount: number): Vec3 => ({ x: p.x, y: p.y + amount, z: p.z });
  const mid: Vec3 = { x: (start.x + end.x) / 2, y: Math.max(start.y, end.y) + arc, z: (start.z + end.z) / 2 };
  return [start, lift(start, arc * 0.6), mid, lift(end, arc * 0.6), end];
}

/**
 * Socket assignment after a plug is moved into `socket`. A socket holds one plug, so a lead already in it is moved
 * out and parked in front of its socket. Returns the new plug states for both leads.
 */
export function plugInto(
  plugs: Record<LeadKey, PlugState>,
  pose: MeterPose,
  lead: LeadKey,
  socket: Socket,
): Record<LeadKey, PlugState> {
  const other: LeadKey = lead === 'a' ? 'b' : 'a';
  const next: Record<LeadKey, PlugState> = { ...plugs, [lead]: { kind: 'socket', socket } };
  const otherPlug = plugs[other];
  if (otherPlug.kind === 'socket' && otherPlug.socket === socket) {
    next[other] = { kind: 'free', point: parkPoint(pose, socket) };
  }
  return next;
}

export function plugSocket(plug: PlugState): Socket | null {
  return plug.kind === 'socket' ? plug.socket : null;
}

/** The socket within reach of a dropped plug, if any. */
export function socketNear(pose: MeterPose, point: Point): Socket | null {
  let best: { socket: Socket; distance: number } | null = null;
  for (const socket of ['vOhm', 'com'] as const) {
    const terminal = terminalPoint(pose, socket);
    const distance = Math.hypot(point.x - terminal.x, point.z - terminal.z);
    if (distance <= SOCKET_REACH_MM && (!best || distance < best.distance)) best = { socket, distance };
  }
  return best?.socket ?? null;
}
