import { describe, expect, it } from 'vitest';
import { netProbe } from './compile';
import {
  BENCH_SUPPLY_MODEL,
  benchLink,
  benchPolarity,
  clampLimit,
  clampVolts,
  DEFAULT_BENCH_SUPPLY,
  isSupplyTerminal,
  type BenchSupplyState,
} from './benchSupply';
import { createDividerCard, createLedCard } from './samples';
import { resetPcbStoreForTests, setPcbBench, setPcbBenchTerminal, dischargePcbStorage, solvePcbBoard, getPcbPowerState } from './store';
import { measureVoltage } from '../sim/measurements';
import type { PcbBoard } from './model';
import type { PcbFault } from './faults';

/**
 * Expected values are analytic, derived from the model in `benchSupply.ts` and the divider card (two 1 kΩ resistors
 * between J1 and GND, OUT between them). Each output lead adds 0.05 Ω, so the loop resistance is 2000 + 0.1 Ω.
 * No expected value is copied from solver output.
 */

const LEAD_TOTAL = 2 * BENCH_SUPPLY_MODEL.leadOhms; // 0.1 Ω
const DIVIDER_LOOP = 2000 + LEAD_TOTAL; // 2000.1 Ω

function supplyOn(volts: number, limitAmps: number, plus: string | null, minus: string | null): BenchSupplyState {
  return { volts, limitAmps, outputOn: true, terminals: { plus, minus } };
}

function netOf(solution: ReturnType<typeof solvePcbBoard>, name: string) {
  const net = solution.compiled.connectivity.nets.find((candidate) => candidate.name === name);
  if (!net) throw new Error(`no net ${name}`);
  return netProbe(net.id);
}

function voltsBetween(board: PcbBoard, bench: BenchSupplyState | null, a: string, b: string): number {
  const solution = solvePcbBoard(board, { supplyConnected: bench ? false : true, bench });
  if (!solution.simulation) throw new Error(solution.error ?? 'no simulation');
  return measureVoltage(solution.simulation, solution.compiled.circuit, netOf(solution, a), netOf(solution, b)).value;
}

describe('bench supply model: settings', () => {
  it('voltage is clamped to 0–30 V in 10 mV steps', () => {
    expect(clampVolts(12.345)).toBeCloseTo(12.35, 9);
    expect(clampVolts(-1)).toBe(0);
    expect(clampVolts(31)).toBe(30);
    expect(clampVolts(Number.NaN)).toBe(BENCH_SUPPLY_MODEL.defaultVolts);
  });

  it('current limit is clamped to 0–3 A in 10 mA steps', () => {
    expect(clampLimit(0.1234)).toBeCloseTo(0.12, 9);
    expect(clampLimit(-0.5)).toBe(0);
    expect(clampLimit(9)).toBe(3);
  });

  it('the default is a safe start: 5.00 V, 0.100 A, output off, both cables unplugged', () => {
    expect(DEFAULT_BENCH_SUPPLY).toEqual({ volts: 5, limitAmps: 0.1, outputOn: false, terminals: { plus: null, minus: null } });
  });

  it('only a J1 pad or a test-point pad can take a supply cable', () => {
    const board = createLedCard();
    expect(isSupplyTerminal(board, 'J1:1')).toBe(true);
    expect(isSupplyTerminal(board, 'TP1:1')).toBe(true);
    expect(isSupplyTerminal(board, 'R1:1')).toBe(false);
    expect(isSupplyTerminal(board, 'T3')).toBe(false);
    expect(isSupplyTerminal(board, 'J1:9')).toBe(false);
  });
});

describe('bench supply link rules (which terminals the output can feed)', () => {
  const board = createDividerCard();
  const nets: Record<string, string> = { 'J1:1': 'VCC', 'J1:2': 'GND', 'TP1:1': 'OUT', 'TP2:1': 'VCC' };
  const netOf = (element: string) => nets[element];
  const on = (plus: string | null, minus: string | null) => supplyOn(5, 0.1, plus, minus);

  it('normal polarity with the output on is attached', () => {
    const link = benchLink(board, on('J1:1', 'J1:2'), netOf);
    expect(link).toMatchObject({ attached: true, status: 'cv', polarity: 'ok' });
  });

  it('the output off is not attached, even with both cables connected correctly', () => {
    const link = benchLink(board, { ...on('J1:1', 'J1:2'), outputOn: false }, netOf);
    expect(link).toMatchObject({ attached: false, status: 'output-off', polarity: 'ok' });
  });

  it('reversed polarity (+ on GND) is attached and shown as reversed, never as normal', () => {
    const link = benchLink(board, on('J1:2', 'J1:1'), netOf);
    expect(link).toMatchObject({ attached: true, status: 'reversed', polarity: 'reversed' });
    expect(link.message).toMatch(/Reversed polarity/);
  });

  it('both cables on the same net is refused as a short across the supply', () => {
    const link = benchLink(board, on('J1:1', 'TP2:1'), netOf);
    expect(link).toMatchObject({ attached: false, status: 'same-net' });
  });

  it('a − cable that is not on GND is refused: floating supplies are not modelled', () => {
    const link = benchLink(board, on('J1:1', 'TP1:1'), netOf);
    expect(link).toMatchObject({ attached: false, status: 'no-ground', polarity: 'no-ground' });
  });

  it('one cable missing is not connected', () => {
    expect(benchLink(board, on('J1:1', null), netOf)).toMatchObject({ attached: false, status: 'not-connected' });
  });

  it('a cable on a resistor pad is unsupported, and the reason says where a cable may go', () => {
    const link = benchLink(board, on('R1:1', 'J1:2'), netOf);
    expect(link).toMatchObject({ attached: false, status: 'unsupported' });
    expect(link.message).toMatch(/supply header pad \(J1\) or a test point/);
  });

  it('polarity from the nets: − on GND is ok, + on GND is reversed', () => {
    expect(benchPolarity('VCC', 'GND')).toBe('ok');
    expect(benchPolarity('GND', 'VCC')).toBe('reversed');
    expect(benchPolarity('VCC', 'OUT')).toBe('no-ground');
  });
});

describe('solver: bench supply feeds the divider card (analytic values)', () => {
  const divider = createDividerCard();

  it('constant voltage: 10 V across 2000.1 Ω loop gives 4.99975 mA and OUT = 4.99975 V', () => {
    const bench = supplyOn(10, 1, 'J1:1', 'J1:2');
    const solution = solvePcbBoard(divider, { supplyConnected: false, bench });
    expect(solution.bench).toMatchObject({ status: 'cv', limited: false });
    const expectedAmps = 10 / DIVIDER_LOOP;
    expect(solution.bench!.amps).toBeCloseTo(expectedAmps, 9);
    expect(solution.bench!.volts).toBeCloseTo(10, 6);
    expect(voltsBetween(divider, bench, 'OUT', 'GND')).toBeCloseTo(expectedAmps * 1000, 6);
  });

  it('the board sees the lead drops on both leads: VCC − GND = 10 − I × (0.05 + 0.05) Ω', () => {
    // The source's + lead drops the VCC side and the − lead raises the GND side, so the board's own supply is 0.1 Ω of drop.
    const bench = supplyOn(10, 1, 'J1:1', 'J1:2');
    const expectedAmps = 10 / DIVIDER_LOOP;
    expect(voltsBetween(divider, bench, 'VCC', 'GND')).toBeCloseTo(10 - expectedAmps * LEAD_TOTAL, 6);
  });

  it('changing the voltage changes the operating point: 4 V gives OUT = 4 × 1000 / 2000.1 V', () => {
    const bench = supplyOn(4, 1, 'J1:1', 'J1:2');
    expect(voltsBetween(divider, bench, 'OUT', 'GND')).toBeCloseTo((4 * 1000) / DIVIDER_LOOP, 6);
  });

  // Precision of the constant-current mode: the solver's current limit bisects the source voltage over 0–10 V in 16 steps,
  // so the voltage is resolved to 10 / 2^16 ≈ 0.15 mV. A current is therefore accurate to about 0.15 mV / loop ohms.
  // The tolerances below are that bound, not a looser check on the behaviour.
  it('constant current: a 2 mA limit below the 4.99975 mA CV current holds 2 mA and lowers the output to 4.0002 V', () => {
    const bench = supplyOn(10, 0.002, 'J1:1', 'J1:2');
    const solution = solvePcbBoard(divider, { supplyConnected: false, bench });
    expect(solution.bench).toMatchObject({ status: 'cc', limited: true });
    expect(solution.bench!.amps).toBeCloseTo(0.002, 6);
    // The terminal voltage in CC is the voltage that drives 2 mA through the loop: 0.002 A × 2000.1 Ω ≈ 4.0002 V.
    expect(solution.bench!.volts).toBeCloseTo(0.002 * DIVIDER_LOOP, 3);
    expect(voltsBetween(divider, bench, 'OUT', 'GND')).toBeCloseTo(0.002 * 1000, 3);
  });

  it('a limit above the CV current does not engage: the readout stays in CV', () => {
    const solution = solvePcbBoard(divider, { supplyConnected: false, bench: supplyOn(10, 1, 'J1:1', 'J1:2') });
    expect(solution.bench!.limited).toBe(false);
  });

  it('a short across the output (copper short 0.05 Ω) is current-limited: 1 A at 0.15 V across the loop', () => {
    const fault: PcbFault = { id: 'SHORT', kind: 'copper-short', a: { kind: 'pad', componentId: 'J1', padNumber: '1' }, b: { kind: 'pad', componentId: 'J1', padNumber: '2' }, ohms: 0.05 };
    const shorted = { ...divider, faults: [fault] };
    const solution = solvePcbBoard(shorted, { supplyConnected: false, bench: supplyOn(10, 1, 'J1:1', 'J1:2') });
    expect(solution.bench).toMatchObject({ status: 'cc', limited: true });
    // Loop resistance with the short: 0.1 Ω of leads plus 0.05 Ω of short. Terminal volts = 1 A × 0.15 Ω.
    // Bisection bound: 10 V / 2^16 ≈ 0.15 mV of voltage, which is 1 mA of current at 0.15 Ω.
    expect(solution.bench!.amps).toBeCloseTo(1, 2);
    expect(solution.bench!.volts).toBeCloseTo(0.15, 3);
  });

  it('the output off takes the source out of the circuit: OUT reads 0 V (no source, not a held node)', () => {
    const bench = { ...supplyOn(10, 1, 'J1:1', 'J1:2'), outputOn: false };
    expect(voltsBetween(divider, bench, 'OUT', 'GND')).toBeCloseTo(0, 9);
    expect(solvePcbBoard(divider, { supplyConnected: false, bench }).bench).toMatchObject({ status: 'output-off', amps: 0 });
  });

  it('reversed polarity: + on GND and − on VCC give OUT = −10 × 1000 / 2000.1 V and a reversed status', () => {
    const bench = supplyOn(10, 1, 'J1:2', 'J1:1');
    const solution = solvePcbBoard(divider, { supplyConnected: false, bench });
    expect(solution.bench).toMatchObject({ status: 'reversed' });
    expect(solution.bench!.amps).toBeCloseTo(10 / DIVIDER_LOOP, 9);
    expect(voltsBetween(divider, bench, 'OUT', 'GND')).toBeCloseTo(-(10 * 1000) / DIVIDER_LOOP, 6);
  });

  it('the header alone still gives the divider 2.5 V with a 5 V supply: the bench changes nothing when it is not used', () => {
    expect(voltsBetween(divider, null, 'OUT', 'GND')).toBeCloseTo(2.5, 6);
  });

  it('cables plugged in take the board supply from the header: a J1 toggle on with the output off leaves the board unpowered', () => {
    const bench = { ...supplyOn(5, 1, 'J1:1', 'J1:2'), outputOn: false };
    const solution = solvePcbBoard(divider, { supplyConnected: true, bench });
    expect(solution.compiled.supplyConnected).toBe(false);
    expect(voltsBetween(divider, bench, 'OUT', 'GND')).toBeCloseTo(0, 9);
  });
});

describe('store: the bench owns the board supply while it is used', () => {
  it('plugging a cable into a non-supply pad is refused and never stored', () => {
    resetPcbStoreForTests();
    const result = setPcbBenchTerminal('plus', 'R1:1');
    expect(result.ok).toBe(false);
    expect(solvePcbBoard(createDividerCard(), { supplyConnected: true, bench: null }).compiled.supplyConnected).toBe(true);
  });

  it('power state: the board is energised only while the output is on and attached', () => {
    resetPcbStoreForTests();
    setPcbBenchTerminal('plus', 'J1:1');
    setPcbBenchTerminal('minus', 'J1:2');
    expect(getPcbPowerState().supplyConnected).toBe(false);
    setPcbBench({ outputOn: true });
    expect(getPcbPowerState().supplyConnected).toBe(true);
    setPcbBench({ outputOn: false });
    expect(getPcbPowerState().supplyConnected).toBe(false);
    resetPcbStoreForTests();
  });

  it('discharge is refused while the bench output is on, and allowed once it is off', () => {
    resetPcbStoreForTests();
    setPcbBenchTerminal('plus', 'J1:1');
    setPcbBenchTerminal('minus', 'J1:2');
    setPcbBench({ outputOn: true });
    expect(dischargePcbStorage().ok).toBe(false);
    setPcbBench({ outputOn: false });
    // The LED card has no storage, so discharge reports that and succeeds.
    expect(dischargePcbStorage().ok).toBe(true);
    resetPcbStoreForTests();
  });
});

