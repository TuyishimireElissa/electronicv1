import { describe, expect, it } from 'vitest';
import {
  breadboardToCircuit, createLedBoard, emptyBoard, getBoardHoles, isValidBoardState,
  ledRepairPasses, ledRepairReading, measureBoard,
} from './breadboard';
import { simulateCircuit } from '../sim/solver';

 describe('professional breadboard model', () => {
  it('generates exactly 830 and 400 physical holes', () => {
    expect(getBoardHoles(830)).toHaveLength(830);
    expect(getBoardHoles(400)).toHaveLength(400);
    expect(getBoardHoles(830).filter((hole) => hole.kind === 'terminal')).toHaveLength(630);
    expect(getBoardHoles(400).filter((hole) => hole.kind === 'rail')).toHaveLength(100);
  });

  it('connects five-hole rows but keeps the centre channel and rails distinct', () => {
    const holes = getBoardHoles(830);
    const byId = new Map(holes.map((hole) => [hole.id, hole]));
    expect(byId.get('t-0-0')?.net).toBe(byId.get('t-0-4')?.net);
    expect(byId.get('t-0-0')?.net).not.toBe(byId.get('t-0-5')?.net);
    expect(byId.get('p-0-0')?.net).toBe(byId.get('p-0-49')?.net);
    expect(byId.get('p-0-0')?.net).not.toBe(byId.get('p-1-0')?.net);
    expect(byId.get('p-0-0')?.x).not.toBe(byId.get('p-1-0')?.x);
    expect(byId.get('p-2-0')?.x).not.toBe(byId.get('p-3-0')?.x);
  });

  it('builds a working series LED circuit and solves real current', () => {
    const board = createLedBoard();
    const circuit = breadboardToCircuit(board);
    const result = simulateCircuit(circuit, { analysis: 'dc' });
    expect(result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toHaveLength(0);
    expect(Math.abs(result.operatingPoint.branchCurrents.source)).toBeGreaterThan(0.001);
    expect(ledRepairPasses(board).passed).toBe(true);
  });

  it('does not pass a broken LED repair while the open fault remains', () => {
    const board = createLedBoard(830, true);
    const result = simulateCircuit(breadboardToCircuit(board), { analysis: 'dc' });
    expect(Math.abs(result.operatingPoint.branchCurrents.source)).toBeLessThan(0.0001);
    expect(ledRepairPasses(board).passed).toBe(false);
    const evidence = ledRepairReading(board);
    expect(evidence.faultEvidence).toBe(true);
    expect(evidence.warning).toMatch(/No LED current/);
  });

  it('measures voltage and continuity from actual board nets', () => {
    const board = createLedBoard();
    const circuit = breadboardToCircuit(board);
    const result = simulateCircuit(circuit, { analysis: 'dc' });
    const voltage = measureBoard(board, circuit, result, 'dcv', 'p-0-0', 'p-2-0');
    expect(voltage.value).toBeCloseTo(5, 5);
    const continuity = measureBoard(board, circuit, result, 'continuity', 't-2-0', 't-2-4');
    expect(continuity.value).toBe(0);
    // Both holes have component terminals but are separated by R1.
    const open = measureBoard(board, circuit, result, 'continuity', 't-2-4', 't-2-6');
    expect(open.value).toBe(Number.POSITIVE_INFINITY);
  });

  it('provides solver-backed resistance and current measurements', () => {
    const board = createLedBoard();
    const circuit = breadboardToCircuit(board);
    const result = simulateCircuit(circuit, { analysis: 'dc' });
    const resistance = measureBoard(board, circuit, result, 'resistance', 't-2-4', 't-2-5');
    expect(resistance.value).toBeGreaterThan(900);
    expect(resistance.value).toBeLessThan(1100);
    const current = measureBoard(board, circuit, result, 'current', 'p-0-0', 'p-2-0');
    expect(current.value).toBeGreaterThan(0.001);
    expect(current.unit).toBe('A');
  });

  it('validates persisted board data without changing existing project format', () => {
    expect(isValidBoardState(createLedBoard(400))).toBe(true);
    expect(isValidBoardState(emptyBoard(400))).toBe(true);
    expect(isValidBoardState({ version: 1, size: 830, placements: [{ id: 'bad' }] })).toBe(false);
  });
});
