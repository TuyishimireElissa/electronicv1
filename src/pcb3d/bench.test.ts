import { describe, expect, it } from 'vitest';
import { buildBoardScene } from './scene';
import {
  DEFAULT_PLUGS,
  KEEP_OUT_MM,
  dialAngleOf,
  dialRimPoint,
  leadRoute,
  localToBoard,
  nearestContact,
  nearestDetent,
  nextMode,
  normalizeDeg,
  plugInto,
  poseIsValid,
  restInstrument,
  restPose,
  slidePose,
  socketNear,
  surfaceY,
  terminalPoint,
  boardToLocal,
  type MeterPose,
} from './bench';
import { createDividerCard, createLedCard } from '../pcb/samples';

const board = createDividerCard(); // 40 mm × 24 mm, 1.6 mm thick
const W = board.width;
const H = board.height;

describe('meter pose and terminals (analytic, board millimetres)', () => {
  it('at rest the VΩ terminal is 4 mm left and 13 mm in front of the body centre, which is 6 mm right of the board', () => {
    const pose = restPose(board);
    expect(pose.x).toBeCloseTo(W + 6 + 30, 9);
    const vOhm = terminalPoint(pose, 'vOhm');
    const com = terminalPoint(pose, 'com');
    expect(vOhm.x).toBeCloseTo(W + 6 + 30 - 4, 9);
    expect(vOhm.z).toBeCloseTo(H / 2 + 13, 9);
    expect(com.x).toBeCloseTo(W + 6 + 30 + 4, 9);
  });

  it('a 90° rotation maps the meter’s front (+z local) to +x board, as a three.js rotation about +Y does', () => {
    const pose: MeterPose = { x: 10, z: 10, rotationDeg: 90 };
    const front = localToBoard(pose, 0, 5);
    expect(front.x).toBeCloseTo(15, 9);
    expect(front.z).toBeCloseTo(10, 9);
  });

  it('boardToLocal is the inverse of localToBoard for arbitrary poses', () => {
    const pose: MeterPose = { x: 51.25, z: 7.5, rotationDeg: 37 };
    const world = localToBoard(pose, -4.5, 9.25);
    const back = boardToLocal(pose, world);
    expect(back.x).toBeCloseTo(-4.5, 9);
    expect(back.z).toBeCloseTo(9.25, 9);
  });
});

describe('keep-out and bench constraints', () => {
  const z = H / 2;
  it('at rest the meter is valid, and it is invalid when its left edge reaches the keep-out edge', () => {
    expect(poseIsValid(restPose(board), board)).toBe(true);
    // Body half-width is 30 mm; the keep-out edge is at W + 2. Left edge at W + 2 - 0.5 overlaps; at W + 2 + 0.5 it does not.
    expect(poseIsValid({ x: W + KEEP_OUT_MM + 30 + 0.5, z, rotationDeg: 0 }, board)).toBe(true);
    expect(poseIsValid({ x: W + KEEP_OUT_MM + 30 - 0.5, z, rotationDeg: 0 }, board)).toBe(false);
  });

  it('a 90° turn swaps the footprint, so the 15 mm half-depth now faces the board', () => {
    expect(poseIsValid({ x: W + KEEP_OUT_MM + 15 + 0.5, z, rotationDeg: 90 }, board)).toBe(true);
    expect(poseIsValid({ x: W + KEEP_OUT_MM + 15 - 0.5, z, rotationDeg: 90 }, board)).toBe(false);
  });

  it('the meter cannot leave the bench: a pose 1 mm beyond the left bench edge is invalid', () => {
    expect(poseIsValid({ x: -30 + 30 - 1, z, rotationDeg: 0 }, board)).toBe(false);
  });

  it('a blocked move keeps the current pose', () => {
    const current = restPose(board);
    const blocked = { x: W / 2, z, rotationDeg: 0 };
    expect(slidePose(current, blocked, board)).toEqual(current);
  });

  it('a move blocked along one axis slides along the other', () => {
    const current = restPose(board);
    const slide = { x: W / 2, z: H + 16, rotationDeg: 0 };
    const result = slidePose(current, slide, board);
    expect(result.x).toBeCloseTo(current.x, 9);
    expect(result.z).toBeCloseTo(H + 16, 9);
  });
});

describe('contacts: probe tips touch real board elements', () => {
  const led = createLedCard();
  const scene = buildBoardScene(led);
  const tp1 = scene.pads.find((pad) => pad.elementId === 'TP1:1')!;

  it('a tip on a pad centre touches that pad, with the same id the electrical model uses', () => {
    const hit = nearestContact(scene, { x: tp1.x, z: tp1.y });
    expect(hit?.elementId).toBe('TP1:1');
    expect(hit?.anchor.x).toBeCloseTo(tp1.x, 9);
    expect(hit?.anchor.z).toBeCloseTo(tp1.y, 9);
  });

  it('a tip 10 mm away from every copper element touches nothing', () => {
    expect(nearestContact(scene, { x: -20, z: -20 })).toBeNull();
  });

  it('a tip on a test point touches the test point, not a track that ends on it (track T4 ends on TP2:1)', () => {
    const tp2 = scene.pads.find((pad) => pad.elementId === 'TP2:1')!;
    const track = scene.tracks.find((item) => Math.hypot(item.to.x - tp2.x, item.to.y - tp2.y) < 0.01 || Math.hypot(item.from.x - tp2.x, item.from.y - tp2.y) < 0.01);
    expect(track).toBeDefined();
    expect(nearestContact(scene, { x: tp2.x, z: tp2.y })?.elementId).toBe('TP2:1');
  });

  it('a tip on a track’s centreline touches that track', () => {
    const track = scene.tracks[0];
    const mid = { x: (track.from.x + track.to.x) / 2, z: (track.from.y + track.to.y) / 2 };
    expect(nearestContact(scene, mid)?.elementId).toBe(track.elementId);
  });
});

describe('dial: angles, detents and modes', () => {
  it('the detents are the five instrument modes in the instrument’s order, and each detent snaps to its own mode', () => {
    expect(nearestDetent(-135).mode).toBe('dcv');
    expect(nearestDetent(-67.5).mode).toBe('resistance');
    expect(nearestDetent(0).mode).toBe('continuity');
    expect(nearestDetent(67.5).mode).toBe('diode');
    expect(nearestDetent(135).mode).toBe('current');
  });

  it('between detents the nearest one wins (30° is continuity, 40° is diode)', () => {
    expect(nearestDetent(30).mode).toBe('continuity');
    expect(nearestDetent(40).mode).toBe('diode');
  });

  it('a pointer on the dial rim reads back the angle it was placed at', () => {
    const pose: MeterPose = { x: 80, z: 12, rotationDeg: 25 };
    for (const angle of [-120, -40, 0, 55, 130]) {
      expect(dialAngleOf(pose, dialRimPoint(pose, angle))).toBeCloseTo(angle, 6);
    }
  });

  it('the top of the dial is at angle 0, straight towards the front-left of the body in local coordinates', () => {
    const pose = restPose(board);
    const top = dialRimPoint(pose, 0);
    expect(top.x).toBeCloseTo(pose.x, 9);
    expect(top.z).toBeCloseTo(pose.z - 3 - 6, 9);
  });

  it('modes step one position at a time and stop at the last one', () => {
    expect(nextMode('dcv')).toBe('resistance');
    expect(nextMode('current')).toBe('current');
  });

  it('angles are normalised to (−180°, 180°]', () => {
    expect(normalizeDeg(190)).toBeCloseTo(-170, 9);
    expect(normalizeDeg(-180)).toBe(180);
    expect(normalizeDeg(45)).toBeCloseTo(45, 9);
  });
});

describe('plugs and sockets', () => {
  it('the default leads are plugged in the required sockets (red VΩ, black COM)', () => {
    expect(DEFAULT_PLUGS.a).toEqual({ kind: 'socket', socket: 'vOhm' });
    expect(DEFAULT_PLUGS.b).toEqual({ kind: 'socket', socket: 'com' });
  });

  it('moving a lead into an occupied socket moves the other lead out, in front of its socket', () => {
    const pose = restPose(board);
    const next = plugInto(DEFAULT_PLUGS, pose, 'b', 'vOhm');
    expect(next.b).toEqual({ kind: 'socket', socket: 'vOhm' });
    expect(next.a.kind).toBe('free');
    if (next.a.kind === 'free') {
      const park = terminalPoint(pose, 'vOhm');
      expect(next.a.point.z).toBeGreaterThan(park.z);
    }
  });

  it('a plug dropped within reach of a socket is in that socket, and one far away is in no socket', () => {
    const pose = restPose(board);
    expect(socketNear(pose, terminalPoint(pose, 'com'))).toBe('com');
    expect(socketNear(pose, { x: pose.x, z: pose.z - 50 })).toBeNull();
  });
});

describe('lead route and surface', () => {
  it('the lead route starts and ends exactly at its two endpoints and has five control points', () => {
    const start = { x: 1, y: 16.5, z: 2 };
    const end = { x: 20, y: 0.6, z: 9 };
    const route = leadRoute(start, end);
    expect(route).toHaveLength(5);
    expect(route[0]).toEqual(start);
    expect(route[4]).toEqual(end);
    // The route rises above both endpoints, so the cable does not pass through the board or the body.
    expect(Math.max(...route.map((point) => point.y))).toBeGreaterThan(16.5);
  });

  it('a point on the board is on its top surface, and a point off the board is on the bench (board thickness below)', () => {
    expect(surfaceY(board, { x: 5, z: 5 })).toBe(0);
    expect(surfaceY(board, { x: 60, z: 5 })).toBe(-board.thicknessMm);
  });

  it('the rest pose of a fresh instrument has both tips free and both leads plugged', () => {
    const state = restInstrument(board);
    expect(state.tips).toEqual({ a: null, b: null });
    expect(state.plugs).toEqual(DEFAULT_PLUGS);
  });
});

describe('slidePose keeps the meter off the board for any rotation', () => {
  it('a 180° turn of the rest pose stays valid, because the footprint is symmetric', () => {
    const rest = restPose(board);
    expect(poseIsValid({ ...rest, rotationDeg: 180 }, board)).toBe(true);
  });
});
