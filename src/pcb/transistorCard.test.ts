import { describe, expect, it } from 'vitest';
import { buildMissionBoard, missionById } from './missions';
import { readPcb } from './measure';
import { createTransistorCard, SAMPLE_BOARDS } from './samples';
import { solvePcbBoard } from './store';
import { isValidPcbBoard, type PcbBoard } from './model';
import { compileBoard } from './compile';
import { faultStructureError } from './faults';

/**
 * Second board: the transistor switch card. Expected values are analytic, computed here from the design and the
 * library's NPN and diode parameters (I_S = 1e-14 A, V_T = 25 mV). They do not come from the solver.
 */

const IS = 1e-14;
const VT = 0.025;
const BETA = 100;
const V_SUPPLY = 5;

/** Base-emitter voltage where (V_SUPPLY − V_BE) / R_base equals the diode current Is·(exp(V_BE/V_T) − 1), by bisection. */
function baseEmitterVoltage(rBase: number): number {
  const f = (v: number) => IS * (Math.exp(v / VT) - 1) - (V_SUPPLY - v) / rBase;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 200; i += 1) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) hi = mid; else lo = mid;
  }
  return (lo + hi) / 2;
}

/** Saturated switch: LED current I from 3 V = (330 + 15)·I + V_CE, with V_CE = 0.2 V·I / (β·I_B). */
function analyticSwitch(rBase: number) {
  const vbe = baseEmitterVoltage(rBase);
  const ib = (V_SUPPLY - vbe) / rBase;
  const current = (V_SUPPLY - 2) / (330 + 15 + 0.2 / (BETA * ib));
  const collector = 0.2 * current / (BETA * ib);
  return { vbe, ib, current, collector, anode: V_SUPPLY - 330 * current };
}

const meterOn = (board: PcbBoard, mode: 'dcv' | 'current', a: string, b: string) => {
  const solution = solvePcbBoard(board, { supplyConnected: true });
  return readPcb(board, solution.compiled, solution.simulation, mode, a, b, { supplyConnected: true, charge: 'discharged' });
};
const meterOff = (board: PcbBoard, mode: 'resistance' | 'continuity', a: string, b: string) => {
  const solution = solvePcbBoard(board, { supplyConnected: false });
  return readPcb(board, solution.compiled, solution.simulation, mode, a, b, { supplyConnected: false, charge: 'discharged' });
};

describe('transistor switch card: design and analytic values', () => {
  const board = createTransistorCard();
  const expected = analyticSwitch(10000);

  it('is a valid board with its own name, a supply, a transistor and an LED, and no faults', () => {
    expect(isValidPcbBoard(board)).toBe(true);
    expect(board.name).toBe('Transistor switch card');
    expect(board.faults).toHaveLength(0);
    expect(board.components.map((component) => component.part?.type).filter(Boolean)).toEqual(['dc-source', 'resistor', 'led', 'resistor', 'bjt-npn']);
  });

  it('is registered as a sample board, so the bench can load it', () => {
    expect(SAMPLE_BOARDS.map((sample) => sample.id)).toContain('transistor-card');
    expect(SAMPLE_BOARDS.find((sample) => sample.id === 'transistor-card')?.create().name).toBe('Transistor switch card');
  });

  it('the supply is 5 V across the supply pads', () => {
    expect(meterOn(board, 'dcv', 'TP1:1', 'J1:2').value).toBeCloseTo(V_SUPPLY, 4);
  });

  it('the base sits at the diode-equation V_BE, about 0.613 V, within 1 mV', () => {
    expect(expected.vbe).toBeCloseTo(0.6126, 3);
    expect(meterOn(board, 'dcv', 'TP2:1', 'J1:2').value).toBeCloseTo(expected.vbe, 3);
  });

  it('the collector sits at the saturation voltage, about 0.039 V, within 2 mV', () => {
    expect(meterOn(board, 'dcv', 'TP3:1', 'J1:2').value).toBeCloseTo(expected.collector, 3);
  });

  it('the LED current is about 8.58 mA, within 0.5 %', () => {
    const measured = meterOn(board, 'current', 'D1:1', 'D1:2').value;
    expect(Math.abs(measured - expected.current) / expected.current).toBeLessThan(0.005);
  });

  it('the LED anode sits at 5 V − 330 Ω × I, about 2.17 V', () => {
    expect(meterOn(board, 'dcv', 'D1:1', 'J1:2').value).toBeCloseTo(expected.anode, 2);
  });

  it('the base resistor reads 10 kΩ and the series resistor reads 330 Ω with the supply off', () => {
    expect(meterOff(board, 'resistance', 'R2:1', 'R2:2').value).toBeCloseTo(10000, -1);
    expect(meterOff(board, 'resistance', 'R1:1', 'R1:2').value).toBeCloseTo(330, 0);
  });

  it('the base track is continuous with the supply off', () => {
    expect(meterOff(board, 'continuity', 'TP2:1', 'Q1:2').value).toBe(0);
  });
});

describe('transistor switch card: a component change propagates to the solver and the meter', () => {
  it('a 4.7 kΩ base resistor changes the base current and the LED current by the analytic amount', () => {
    const base = createTransistorCard();
    const changed: PcbBoard = {
      ...base,
      components: base.components.map((component) => (component.id === 'R2'
        ? { ...component, value: '4.7 kΩ', part: { type: 'resistor', params: { resistance: 4700, tolerance: 5 } } }
        : component)),
    };
    const analytic = analyticSwitch(4700);
    expect(meterOn(changed, 'dcv', 'TP2:1', 'J1:2').value).toBeCloseTo(analytic.vbe, 3);
    const current = meterOn(changed, 'current', 'D1:1', 'D1:2').value;
    expect(Math.abs(current - analytic.current) / analytic.current).toBeLessThan(0.005);
    // The resistor reads its new value, so the meter and the solver agree on the change.
    expect(meterOff(changed, 'resistance', 'R2:1', 'R2:2').value).toBeCloseTo(4700, -1);
  });
});

describe('transistor switch card: the hidden fault and the repair', () => {
  const mission = missionById('transistor-open-base');

  it('the mission exists, names the transistor board, and the fault is on the base track', () => {
    expect(mission?.boardName).toBe('Transistor switch card');
    expect(mission?.fault).toMatchObject({ kind: 'open-track', trackId: 'T8' });
    expect(mission && faultStructureError(buildMissionBoard(mission, []), mission.fault)).toBeNull();
  });

  it('the faulty board shows the analytic symptom: base drive at the supply, no base or LED current, open continuity', () => {
    const faulty = buildMissionBoard(mission!, []);
    expect(compileBoard(faulty).faults.map((status) => [status.faultId, status.active])).toEqual([['F1', true]]);
    // With no base current, R2 drops nothing, so TP2 sits at 5 V. The base pad floats to 0 V.
    expect(meterOn(faulty, 'dcv', 'TP2:1', 'J1:2').value).toBeCloseTo(V_SUPPLY, 2);
    expect(meterOn(faulty, 'dcv', 'Q1:2', 'J1:2').value).toBeCloseTo(0, 2);
    expect(meterOn(faulty, 'dcv', 'D1:1', 'J1:2').value).toBeCloseTo(V_SUPPLY, 2);
    expect(meterOn(faulty, 'current', 'D1:1', 'D1:2').value).toBeCloseTo(0, 6);
    expect(meterOff(faulty, 'continuity', 'TP2:1', 'Q1:2').value).toBe(Number.POSITIVE_INFINITY);
  });

  it('the repaired board reproduces the verification values from the analytic design', () => {
    const repaired = buildMissionBoard(mission!, [mission!.fault.id]);
    const expected = analyticSwitch(10000);
    expect(meterOn(repaired, 'dcv', 'TP2:1', 'J1:2').value).toBeCloseTo(expected.vbe, 3);
    expect(meterOn(repaired, 'dcv', 'TP3:1', 'J1:2').value).toBeCloseTo(expected.collector, 3);
    expect(meterOff(repaired, 'continuity', 'TP2:1', 'Q1:2').value).toBe(0);
  });
});
