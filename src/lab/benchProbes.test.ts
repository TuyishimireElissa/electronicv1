import { describe, expect, it } from 'vitest';
import { readBoardProbes, boardSupportsMode } from './benchProbes';
import { breadboardToCircuit, emptyBoard, type BreadboardState } from './breadboard';
import { simulateCircuit } from '../sim/solver';
import { measureImpedance } from '../sim/measurements';
import { boardProbePair } from './benchProbes';

/** 1 kΩ / 1 kΩ divider across the 5 V source. R1: p-0-1 → t-10-0. R2: t-10-1 → p-2-1. Midpoint: row 10, left group. */
function dividerBoard(): BreadboardState {
  const board = emptyBoard(830);
  return {
    ...board,
    placements: [
      { id: 'source', kind: 'source', holes: ['p-0-0', 'p-2-0'], params: { voltage: 5 } } as BreadboardState['placements'][number],
      { id: 'r1', kind: 'resistor', holes: ['p-0-1', 't-10-0'], params: { resistance: 1000 } } as BreadboardState['placements'][number],
      { id: 'r2', kind: 'resistor', holes: ['t-10-1', 'p-2-1'], params: { resistance: 1000 } } as BreadboardState['placements'][number],
    ],
  };
}

function solve(board: BreadboardState) {
  const circuit = breadboardToCircuit(board);
  return { circuit, result: simulateCircuit(circuit, { analysis: 'dc' }) };
}

describe('dock multimeter on the breadboard bench', () => {
  const board = dividerBoard();
  const { circuit, result } = solve(board);

  it('reads the divider midpoint against the negative rail: 5 V × 1k / 2k = 2.5 V', () => {
    const reading = readBoardProbes(board, circuit, result, 'dcv', 't-10-0', 'p-2-0');
    expect(reading.value).toBeCloseTo(2.5, 6);
    expect(reading.unit).toBe('V');
  });

  it('reads the source voltage across the rails: 5 V', () => {
    const reading = readBoardProbes(board, circuit, result, 'dcv', 'p-0-0', 'p-2-0');
    expect(reading.value).toBeCloseTo(5, 6);
  });

  it('measures resistance across R1 with the source de-energised as a short: R1 ∥ R2 = 500 Ω', () => {
    // An unpowered ideal source is a short between its terminals, so R1 sees R2 in parallel through the rails.
    const reading = readBoardProbes(board, circuit, result, 'resistance', 'p-0-1', 't-10-0');
    expect(reading.value).toBeCloseTo(500, 0);
    expect(reading.unit).toBe('Ω');
  });

  it('does not invent AC voltage on the board', () => {
    expect(boardSupportsMode('acv')).toBe(false);
    const reading = readBoardProbes(board, circuit, result, 'acv', 't-10-0', 'p-2-0');
    expect(Number.isNaN(reading.value)).toBe(true);
    expect(reading.warning).toMatch(/not modelled on the breadboard bench/);
  });

  it('asks for both probes when one is not placed', () => {
    const reading = readBoardProbes(board, circuit, result, 'dcv', 't-10-0', null);
    expect(Number.isNaN(reading.value)).toBe(true);
    expect(reading.warning).toMatch(/Probe A and Probe B/);
  });

  it('reports a solver result that is missing for a voltage reading', () => {
    const reading = readBoardProbes(board, circuit, null, 'dcv', 't-10-0', 'p-2-0');
    expect(Number.isNaN(reading.value)).toBe(true);
    expect(reading.warning).toMatch(/has not produced a result/);
  });

  it('maps board holes to circuit probes and measures a 1 kΩ resistor on the board as 1 kΩ at 0°', () => {
    // A single resistor between two holes on different nets: no other parts, so the answer is exact.
    const single: BreadboardState = {
      ...emptyBoard(830),
      placements: [{ id: 'r1', kind: 'resistor', holes: ['t-10-0', 't-10-5'], params: { resistance: 1000 } } as BreadboardState['placements'][number]],
    };
    const solo = breadboardToCircuit(single);
    const pair = boardProbePair(single, solo, 't-10-0', 't-10-5');
    expect(pair.a).toEqual({ componentId: 'r1', pin: '1' });
    expect(pair.b).toEqual({ componentId: 'r1', pin: '2' });
    const lcr = measureImpedance(solo, pair.a!, pair.b!, 1000);
    expect(lcr.resistance).toBeCloseTo(1000, 0);
    expect(Math.abs(lcr.phase)).toBeLessThan(0.1);
  });

  it('returns no circuit probe for an empty hole', () => {
    expect(boardProbePair(dividerBoard(), breadboardToCircuit(dividerBoard()), null, 't-10-0')).toEqual({ a: null, b: { componentId: 'r1', pin: '2' } });
  });
});
