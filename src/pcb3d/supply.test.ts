import { describe, expect, it } from 'vitest';
import { BENCH_SUPPLY_MODEL, DEFAULT_BENCH_SUPPLY, type BenchLinkResult } from '../pcb/benchSupply';
import { SAMPLE_BOARDS, createDividerCard } from '../pcb/samples';
import { benchBounds, boardRect, restPose } from './bench';
import {
  SUPPLY_MM,
  SUPPLY_PANEL,
  dragLimit,
  dragVolts,
  freeConnectorPoint,
  knobAngleFor,
  restSupplyPlacement,
  slideSupplyPose,
  supplyReach,
  supplyCorners,
  supplyDisplay,
  supplyPoseValid,
  supplyRestPose,
  supplyTerminalPoint,
  valueForKnobAngle,
} from './supply';

/**
 * Expected values are analytic, from the geometry constants and the divider card (two 1 kΩ resistors, loop 2000.1 Ω
 * with the two 0.05 Ω leads). Display readings are given as inputs here, never taken from the solver.
 */

const divider = createDividerCard();
const meter = restPose(divider);

function extent(points: { x: number; z: number }[]) {
  return {
    minX: Math.min(...points.map((p) => p.x)),
    maxX: Math.max(...points.map((p) => p.x)),
    minZ: Math.min(...points.map((p) => p.z)),
    maxZ: Math.max(...points.map((p) => p.z)),
  };
}

describe('knob mapping', () => {
  it('0 V is at the left stop (−150°), full scale at the right stop (+150°), mid-scale at 0°', () => {
    expect(knobAngleFor(0, 30)).toBeCloseTo(-150, 9);
    expect(knobAngleFor(30, 30)).toBeCloseTo(150, 9);
    expect(knobAngleFor(15, 30)).toBeCloseTo(0, 9);
  });

  it('the angle maps back to the same value', () => {
    expect(valueForKnobAngle(knobAngleFor(7.5, 30), 30)).toBeCloseTo(7.5, 9);
    expect(valueForKnobAngle(-400, 30)).toBe(0);
    expect(valueForKnobAngle(400, 30)).toBe(30);
  });
});

describe('knob drag', () => {
  it('100 px right adds 10 V at 0.1 V per pixel (30 V over 300 px)', () => {
    expect(dragVolts(0, 100, 0)).toBeCloseTo(10, 9);
  });

  it('upward movement increases the value as well, and fine drag is one tenth as fast', () => {
    expect(dragVolts(5, 0, -50)).toBeCloseTo(10, 9);
    expect(dragVolts(5, 10, 0, true)).toBeCloseTo(5.1, 9);
  });

  it('a drag is clamped to 0..30 V and rounded to the 10 mV step', () => {
    expect(dragVolts(29.95, 100, 0)).toBe(BENCH_SUPPLY_MODEL.maxVolts);
    expect(dragVolts(2, -100, 0)).toBe(0);
    expect(dragVolts(0, 0, 0)).toBe(0);
    expect(dragVolts(0, 3, 0)).toBeCloseTo(0.3, 9);
  });

  it('the current limit drags at 0.01 A per pixel (3 A over 300 px) and is clamped to 0..3 A', () => {
    expect(dragLimit(0.1, 100, 0)).toBeCloseTo(1.1, 9);
    expect(dragLimit(0.1, 100, 0, true)).toBeCloseTo(0.2, 9);
    expect(dragLimit(2.9, 100, 0)).toBe(BENCH_SUPPLY_MODEL.maxAmps);
  });
});

describe('placement on the bench', () => {
  it('the supply body is the documented size: 96 × 62 mm footprint', () => {
    const pose = supplyRestPose(divider);
    const box = extent(supplyCorners(pose));
    expect(box.maxX - box.minX).toBeCloseTo(SUPPLY_MM.width, 9);
    expect(box.maxZ - box.minZ).toBeCloseTo(SUPPLY_MM.depth, 9);
  });

  it('the rest pose puts the supply left of the board, clear of the board outline with 2 mm keep-out', () => {
    const pose = supplyRestPose(divider);
    const box = extent(supplyCorners(pose));
    // Centre at −(2 + 10 + reach15) mm, where reach15 is the footprint's half-extent turned by 15°. The rest pose is
    // unrotated, so its right edge is the unrotated half-width from that centre: 2 + 10 + reach15 − width / 2 mm clear.
    const centre = -(2 + 10 + supplyReach(15));
    expect(box.maxX).toBeCloseTo(centre + SUPPLY_MM.width / 2, 9);
    expect(box.maxX).toBeCloseTo(-(2 + 10 + supplyReach(15) - SUPPLY_MM.width / 2), 9);
    expect(box.minX).toBeCloseTo(centre - SUPPLY_MM.width / 2, 9);
    expect(box.maxX).toBeLessThan(-2);
    // The rest z centre is the bench's z centre (a 15° turn needs the full bench depth).
    const bench = benchBounds(divider);
    expect(pose.z).toBeCloseTo((bench.minZ + bench.maxZ) / 2, 9);
  });

  it('the supply turns by 15° at its rest pose without leaving the bench (corner reach 60 cos 15° + 48 sin 15° mm)', () => {
    const rest = supplyRestPose(divider);
    const turned = slideSupplyPose(rest, { ...rest, rotationDeg: 15 }, divider, restPose(divider));
    expect(turned.rotationDeg).toBe(15);
    const reach = (SUPPLY_MM.width / 2) * Math.cos((15 * Math.PI) / 180) + (SUPPLY_MM.depth / 2) * Math.sin((15 * Math.PI) / 180);
    const bench = benchBounds(divider);
    expect(reach).toBeCloseTo(supplyReach(15), 9);
    expect(turned.x - reach).toBeGreaterThan(bench.minX);
    // The turned footprint keeps the keep-out from the board's left edge.
    expect(turned.x + reach).toBeLessThan(-2);
  });

  it('every sample board has a valid rest pose that does not overlap the meter rest pose', () => {
    for (const sample of SAMPLE_BOARDS) {
      const board = sample.create();
      const pose = supplyRestPose(board);
      expect(supplyPoseValid(pose, board, restPose(board)), sample.id).toBe(true);
    }
  });

  it('a pose on the board is invalid, a pose over the meter is invalid, and a pose off the bench is invalid', () => {
    expect(supplyPoseValid({ x: 20, z: 12, rotationDeg: 0 }, divider, meter)).toBe(false);
    expect(supplyPoseValid({ x: 70, z: 12, rotationDeg: 0 }, divider, meter)).toBe(false);
    expect(supplyPoseValid({ x: -300, z: 12, rotationDeg: 0 }, divider, meter)).toBe(false);
  });

  it('a blocked move keeps the supply where it was; a valid move is taken', () => {
    const current = supplyRestPose(divider);
    const blocked = { x: 20, z: 12, rotationDeg: 0 };
    expect(slideSupplyPose(current, blocked, divider, meter)).toEqual(current);
    const moved = { x: current.x, z: current.z + 10, rotationDeg: 0 };
    expect(slideSupplyPose(current, moved, divider, meter)).toEqual(moved);
  });

  it('the bench extends to the left for the supply, and the board area is unchanged', () => {
    expect(benchBounds(divider).minX).toBeLessThan(-100);
    expect(boardRect(divider).minX).toBeCloseTo(0, 9);
  });
});

describe('terminals and connectors', () => {
  it('the + and − posts are on the front face, one above the other in the panel order, and the + post is to the left of − ', () => {
    const pose = supplyRestPose(divider);
    const plus = supplyTerminalPoint(pose, 'plus');
    const minus = supplyTerminalPoint(pose, 'minus');
    expect(plus.z).toBeCloseTo(minus.z, 9);
    // In the panel, + is at x = 28 and − at x = 46, so − lies further right (bigger x) on the body.
    expect(minus.x).toBeGreaterThan(plus.x);
    expect(SUPPLY_PANEL.terminals.plus.x).toBe(28);
  });

  it('a free connector dropped on the supply body is pushed out of it', () => {
    const pose = supplyRestPose(divider);
    const inside = { x: pose.x, z: pose.z };
    const out = freeConnectorPoint(inside, divider, pose);
    const box = extent(supplyCorners(pose));
    const isInside = out.x > box.minX && out.x < box.maxX && out.z > box.minZ && out.z < box.maxZ;
    expect(isInside).toBe(false);
  });

  it('a free connector dropped on the board is pushed off the board outline', () => {
    const pose = supplyRestPose(divider);
    const out = freeConnectorPoint({ x: 10, z: 10 }, divider, pose);
    const rect = boardRect(divider);
    const onBoard = out.x > rect.minX && out.x < rect.maxX && out.z > rect.minZ && out.z < rect.maxZ;
    expect(onBoard).toBe(false);
  });

  it('the rest placement parks both connectors on the bench, not on the body or the board', () => {
    const placement = restSupplyPlacement(divider);
    const pose = placement.pose;
    for (const terminal of ['plus', 'minus'] as const) {
      const point = placement.free[terminal];
      const box = extent(supplyCorners(pose));
      const onSupply = point.x > box.minX && point.x < box.maxX && point.z > box.minZ && point.z < box.maxZ;
      expect(onSupply).toBe(false);
    }
  });
});

describe('display contents', () => {
  const on = { ...DEFAULT_BENCH_SUPPLY, volts: 10, limitAmps: 1, outputOn: true };
  const cvLink: BenchLinkResult = { attached: true, status: 'cv', message: 'ok', polarity: 'ok' };

  it('with the output off: OFF, the readback is 0.00 V, and no current', () => {
    const shown = supplyDisplay({ ...on, outputOn: false }, { attached: false, status: 'output-off', message: 'off', polarity: null }, null);
    expect(shown.mode).toBe('OFF');
    expect(shown.rows.find((row) => row.label === 'OUT V')?.value).toBe('0.00 V');
    expect(shown.cvLit).toBe(false);
  });

  it('constant voltage: the set values are settings; the readbacks come from the readout (10 V and 10/2000.1 A = 5.00 mA)', () => {
    const loop = 2000 + 2 * 0.05;
    const shown = supplyDisplay(on, cvLink, { volts: 10, amps: 10 / loop, limited: false });
    expect(shown.mode).toBe('CV');
    expect(shown.cvLit).toBe(true);
    expect(shown.rows.map((row) => [row.label, row.value, row.measured])).toEqual([
      ['SET V', '10.00 V', false],
      ['SET I', '1.000 A', false],
      ['OUT V', '10.00 V', true],
      ['OUT I', '5.00 mA', true],
    ]);
  });

  it('constant current at a 2 mA limit shows CC, the lit CC lamp, and 2.00 mA measured', () => {
    const limited = { ...on, limitAmps: 0.002 };
    // The link decision is 'cv' for any attached, normal-polarity supply: constant current comes from the solved readout.
    const shown = supplyDisplay(limited, { attached: true, status: 'cv', message: 'Polarity normal', polarity: 'ok' }, { volts: 4.0002, amps: 0.002, limited: true });
    expect(shown.mode).toBe('CC');
    expect(shown.message).toContain('Constant-current mode');
    expect(shown.message).toContain('2.00 mA');
    expect(shown.ccLit).toBe(true);
    expect(shown.cvLit).toBe(false);
    expect(shown.rows.find((row) => row.label === 'OUT I')?.value).toBe('2.00 mA');
    expect(shown.tone).toBe('warn');
  });

  it('reversed polarity is shown as REV with a danger tone, never as CV', () => {
    const shown = supplyDisplay(on, { attached: true, status: 'reversed', message: 'reversed', polarity: 'reversed' }, { volts: -10, amps: 10 / 2000.1, limited: false });
    expect(shown.mode).toBe('REV');
    expect(shown.tone).toBe('danger');
    expect(shown.cvLit).toBe(false);
  });

  it('with the output on and no cables, the readbacks are not available ("--") and the mode is OPEN', () => {
    const shown = supplyDisplay(on, { attached: false, status: 'not-connected', message: 'connect', polarity: null }, null);
    expect(shown.mode).toBe('OPEN');
    expect(shown.rows.find((row) => row.label === 'OUT V')?.value).toBe('--');
  });

  it('same-net cables are shown as an error, not as a supply state', () => {
    const shown = supplyDisplay(on, { attached: false, status: 'same-net', message: 'short', polarity: null }, null);
    expect(shown.mode).toBe('ERR');
    expect(shown.tone).toBe('danger');
  });

});
