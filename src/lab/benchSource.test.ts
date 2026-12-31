import { describe, expect, it } from 'vitest';
import { benchSourceLabel, BENCH_SOURCE_KEY, loadBenchSource, parseBenchSource, resolveBenchCircuit, saveBenchSource } from './benchSource';
import { breadboardToCircuit, createLedBoard, emptyBoard, measureBoard, type BreadboardState } from './breadboard';
import { createDefaultCircuit } from '../data/projects';
import { simulateCircuit } from '../sim/solver';

/** A 1 kΩ / 1 kΩ divider on the 830-point board, across the 5 V source. The midpoint is row 10, left group. */
function dividerBoard(): BreadboardState {
  const board = emptyBoard(830);
  const part = (id: string, kind: BreadboardState['placements'][number]['kind'], holes: [string, string], params = {}) =>
    ({ id, kind, holes, params: { resistance: 1000, ...params } }) as BreadboardState['placements'][number];
  return {
    ...board,
    placements: [
      { id: 'source', kind: 'source', holes: ['p-0-0', 'p-2-0'], params: { voltage: 5 } } as BreadboardState['placements'][number],
      part('r1', 'resistor', ['p-0-1', 't-10-0']),
      part('r2', 'resistor', ['t-10-1', 'p-2-1']),
    ],
  };
}

describe('bench source', () => {
  it('parses only the two known sources and defaults to the studio schematic', () => {
    expect(parseBenchSource('breadboard')).toBe('breadboard');
    expect(parseBenchSource('studio')).toBe('studio');
    expect(parseBenchSource('anything else')).toBe('studio');
    expect(parseBenchSource(undefined)).toBe('studio');
  });

  it('persists the choice and survives a damaged value', () => {
    const storage = new Map<string, string>();
    const fake = { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); } };
    saveBenchSource('breadboard', fake);
    expect(storage.get(BENCH_SOURCE_KEY)).toBe('breadboard');
    expect(loadBenchSource(fake)).toBe('breadboard');
    storage.set(BENCH_SOURCE_KEY, '###');
    expect(loadBenchSource(fake)).toBe('studio');
  });

  it('returns the studio circuit object unchanged when the studio is selected', () => {
    const studio = createDefaultCircuit();
    expect(resolveBenchCircuit('studio', studio, createLedBoard())).toBe(studio);
  });

  it('resolves the breadboard source to the board circuit, not the studio schematic', () => {
    const studio = createDefaultCircuit();
    const resolved = resolveBenchCircuit('breadboard', studio, createLedBoard());
    expect(resolved.id).toBe('breadboard-830');
    expect(resolved.components.map((component) => component.id)).toEqual(breadboardToCircuit(createLedBoard()).components.map((component) => component.id));
  });

  it('measures the breadboard divider midpoint analytically: 5 V × 1k / (1k + 1k) = 2.5 V', () => {
    const board = dividerBoard();
    const circuit = breadboardToCircuit(board);
    const result = simulateCircuit(circuit, { analysis: 'dc' });
    const reading = measureBoard(board, circuit, result, 'dcv', 't-10-0', 'p-2-0');
    expect(reading.value).toBeCloseTo(2.5, 6);
  });

  it('labels the sources in plain words for the instrument notes', () => {
    expect(benchSourceLabel('studio')).toBe('Studio schematic');
    expect(benchSourceLabel('breadboard')).toBe('Breadboard board');
  });
});
