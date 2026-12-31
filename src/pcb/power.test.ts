import { beforeEach, describe, expect, it } from 'vitest';
import { getPcbPowerState, dischargePcbStorage, getPcbSupplyConnected, resetPcbStoreForTests, setPcbBoard, setPcbSupplyConnected, solvePcbBoard } from './store';
import { readPcb, type PcbMeterMode } from './measure';
import { boardHasStorage, chargeAfterSupply, CHARGED_REFUSAL, ENERGISED_REFUSAL, passiveRefusal, powerStatus, type PowerState } from './power';
import type { PcbBoard, PcbComponent } from './model';
import { createLedCard } from './samples';

/**
 * Power-state tests. The expected values are analytic, not copied from the solver:
 * - The LED card's diode model is vf + rd·I = 2 + 15 × 0.001 = 2.015 V at the 1 mA test current.
 * - The 330 Ω resistor reads its nominal value on an isolated board.
 * - A connected 5 V supply reads 5 V across the supply pads.
 */

const PASSIVE: PcbMeterMode[] = ['resistance', 'continuity', 'diode'];

/** The LED card plus one capacitor. The capacitor has no copper, so it adds storage without changing the DC circuit. */
function boardWithCapacitor(): PcbBoard {
  const capacitor: PcbComponent = {
    id: 'C1', refdes: 'C1', footprint: 'smd-0805', value: '1 µF', x: 32, y: 16, rotation: 0,
    part: { type: 'capacitor', params: { capacitance: 1e-6, esr: 0.1, tolerance: 10 } },
  };
  return { ...createLedCard(), components: [...createLedCard().components, capacitor] };
}

const ENERGISED: PowerState = { supplyConnected: true, charge: 'charged' };
const ISOLATED: PowerState = { supplyConnected: false, charge: 'discharged' };
const CHARGED_ISOLATED: PowerState = { supplyConnected: false, charge: 'charged' };

describe('power status and refusal rule (pure)', () => {
  it('energised: the supply is connected, whatever the charge', () => {
    expect(powerStatus(ENERGISED, false)).toBe('energised');
    expect(powerStatus(ENERGISED, true)).toBe('energised');
    expect(passiveRefusal(ENERGISED, false)).toBe(ENERGISED_REFUSAL);
  });

  it('isolated: de-energised with no storage on the board, so passive modes are allowed', () => {
    expect(powerStatus(ISOLATED, false)).toBe('isolated');
    expect(passiveRefusal(ISOLATED, false)).toBeNull();
  });

  it('isolated, discharged: de-energised, storage present, charge removed, so passive modes are allowed', () => {
    expect(powerStatus(ISOLATED, true)).toBe('isolated');
    expect(passiveRefusal(ISOLATED, true)).toBeNull();
  });

  it('blocked by stored charge: de-energised but charged storage refuses passive modes with a reason', () => {
    expect(powerStatus(CHARGED_ISOLATED, true)).toBe('isolated-charged');
    expect(passiveRefusal(CHARGED_ISOLATED, true)).toBe(CHARGED_REFUSAL);
  });

  it('a charged state on a board without storage does not block anything', () => {
    expect(powerStatus(CHARGED_ISOLATED, false)).toBe('isolated');
    expect(passiveRefusal(CHARGED_ISOLATED, false)).toBeNull();
  });

  it('connecting the supply charges storage; disconnecting keeps the charge until it is discharged', () => {
    expect(chargeAfterSupply(true, 'discharged')).toBe('charged');
    expect(chargeAfterSupply(false, 'charged')).toBe('charged');
    expect(chargeAfterSupply(false, 'discharged')).toBe('discharged');
  });

  it('detects storage from the board parts', () => {
    expect(boardHasStorage(createLedCard())).toBe(false);
    expect(boardHasStorage(boardWithCapacitor())).toBe(true);
  });
});

describe('measurement safety matrix on the LED card', () => {
  const board = createLedCard();

  it.each(PASSIVE)('%s is refused while energised, with a reason and no number', (mode) => {
    const solution = solvePcbBoard(board, { supplyConnected: true });
    const reading = readPcb(board, solution.compiled, solution.simulation, mode, 'R1:1', 'R1:2', ENERGISED);
    expect(Number.isNaN(reading.value)).toBe(true);
    expect(reading.warning).toBe(ENERGISED_REFUSAL);
  });

  it.each(PASSIVE)('%s is allowed when isolated', (mode) => {
    const solution = solvePcbBoard(board, { supplyConnected: false });
    const reading = readPcb(board, solution.compiled, solution.simulation, mode, 'R1:1', 'R1:2', ISOLATED);
    expect(Number.isNaN(reading.value)).toBe(false);
    expect(reading.warning ?? '').not.toMatch(/refused|Energised|Stored charge/);
  });

  it('isolated resistance is the 330 Ω part value', () => {
    const solution = solvePcbBoard(board, { supplyConnected: false });
    expect(readPcb(board, solution.compiled, solution.simulation, 'resistance', 'R1:1', 'R1:2', ISOLATED).value).toBeCloseTo(330, 0);
  });

  it('isolated continuity across R1 reads 330 Ω and does not beep', () => {
    const solution = solvePcbBoard(board, { supplyConnected: false });
    const reading = readPcb(board, solution.compiled, solution.simulation, 'continuity', 'R1:1', 'R1:2', ISOLATED);
    expect(reading.value).toBeCloseTo(330, 0);
    expect(reading.warning).toMatch(/No beep/);
  });

  it('isolated diode forward voltage is vf + rd·I = 2.015 V', () => {
    const solution = solvePcbBoard(board, { supplyConnected: false });
    const reading = readPcb(board, solution.compiled, solution.simulation, 'diode', 'D1:1', 'D1:2', ISOLATED);
    expect(reading.value).toBeCloseTo(2.015, 2);
  });

  it('DC volts is allowed while energised and reads the 5 V supply across the supply pads', () => {
    const solution = solvePcbBoard(board, { supplyConnected: true });
    const reading = readPcb(board, solution.compiled, solution.simulation, 'dcv', 'J1:1', 'J1:2', ENERGISED);
    expect(reading.value).toBeCloseTo(5, 3);
  });

  it('DC volts reads zero on the isolated board, not a refusal', () => {
    const solution = solvePcbBoard(board, { supplyConnected: false });
    const reading = readPcb(board, solution.compiled, solution.simulation, 'dcv', 'TP1:1', 'J1:2', ISOLATED);
    expect(reading.value).toBeCloseTo(0, 3);
  });

  it('a state that does not match the compiled circuit is refused, never measured', () => {
    const solution = solvePcbBoard(board, { supplyConnected: true });
    const reading = readPcb(board, solution.compiled, solution.simulation, 'resistance', 'R1:1', 'R1:2', ISOLATED);
    expect(Number.isNaN(reading.value)).toBe(true);
    expect(reading.warning).toMatch(/does not match the displayed board/);
  });
});

describe('stored charge on a board with a capacitor', () => {
  beforeEach(() => { resetPcbStoreForTests(); });

  it('charged storage blocks passive readings even with the supply disconnected', () => {
    const board = boardWithCapacitor();
    const solution = solvePcbBoard(board, { supplyConnected: false });
    const reading = readPcb(board, solution.compiled, solution.simulation, 'resistance', 'R1:1', 'R1:2', CHARGED_ISOLATED);
    expect(Number.isNaN(reading.value)).toBe(true);
    expect(reading.warning).toBe(CHARGED_REFUSAL);
  });

  it('discharged storage allows the same passive reading', () => {
    const board = boardWithCapacitor();
    const solution = solvePcbBoard(board, { supplyConnected: false });
    const reading = readPcb(board, solution.compiled, solution.simulation, 'resistance', 'R1:1', 'R1:2', ISOLATED);
    expect(reading.value).toBeCloseTo(330, 0);
  });

  it('the store: connecting charges, discharge is refused while energised, and discharge works when isolated', () => {
    setPcbBoard(boardWithCapacitor());
    expect(getPcbPowerState()).toEqual({ supplyConnected: true, charge: 'charged' });
    expect(dischargePcbStorage().ok).toBe(false);
    setPcbSupplyConnected(false);
    expect(getPcbPowerState()).toEqual({ supplyConnected: false, charge: 'charged' });
    expect(dischargePcbStorage()).toMatchObject({ ok: true });
    expect(getPcbPowerState()).toEqual({ supplyConnected: false, charge: 'discharged' });
    setPcbSupplyConnected(true);
    expect(getPcbPowerState().charge).toBe('charged');
  });

  it('a reload starts energised and charged, so the unknown state is never shown as discharged', () => {
    setPcbBoard(boardWithCapacitor());
    setPcbSupplyConnected(false);
    dischargePcbStorage();
    resetPcbStoreForTests();
    expect(getPcbSupplyConnected()).toBe(true);
    expect(getPcbPowerState()).toEqual({ supplyConnected: true, charge: 'charged' });
  });
});
