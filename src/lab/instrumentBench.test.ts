import { describe, expect, it } from 'vitest';
import { benchSupportFor, INSTRUMENT_BENCH } from './instrumentBench';

const DOCK_TABS = ['multimeter', 'oscilloscope', 'generator', 'power', 'logic', 'lcr', 'counter', 'thermal', 'tester', 'bode'];

describe('instrument bench registry', () => {
  it('classifies every dock instrument exactly once', () => {
    expect(Object.keys(INSTRUMENT_BENCH).sort()).toEqual([...DOCK_TABS].sort());
  });

  it('routes only the instruments that can measure the board, and keeps the rest studio-only', () => {
    const bench = Object.entries(INSTRUMENT_BENCH).filter(([, entry]) => entry.support === 'bench').map(([id]) => id).sort();
    expect(bench).toEqual(['lcr', 'multimeter', 'oscilloscope', 'power', 'thermal']);
  });

  it('gives every studio-only instrument a reason', () => {
    for (const [id, entry] of Object.entries(INSTRUMENT_BENCH)) {
      if (entry.support === 'studio') expect(entry.note.length, id).toBeGreaterThan(20);
    }
  });

  it('falls back to a studio-only statement for an unknown instrument', () => {
    expect(benchSupportFor('no-such-instrument').support).toBe('studio');
  });
});
