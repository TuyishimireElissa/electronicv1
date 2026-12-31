import { beforeEach, describe, expect, it } from 'vitest';
import { BREADBOARD_STORAGE_KEY, getBreadboardBoard, resetBreadboardStoreForTests, setBreadboardBoard } from './breadboardStore';
import { createLedBoard, emptyBoard } from './breadboard';

describe('shared breadboard store', () => {
  beforeEach(() => {
    localStorage.clear();
    resetBreadboardStoreForTests();
  });

  it('starts from the LED example when nothing is saved', () => {
    expect(getBreadboardBoard().placements.map((placement) => placement.id)).toEqual(createLedBoard().placements.map((placement) => placement.id));
  });

  it('keeps the existing storage key so boards saved by earlier versions still load', () => {
    expect(BREADBOARD_STORAGE_KEY).toBe('eml:professional-breadboard-v1');
    const saved = emptyBoard(400);
    localStorage.setItem(BREADBOARD_STORAGE_KEY, JSON.stringify(saved));
    resetBreadboardStoreForTests();
    expect(getBreadboardBoard()).toEqual(saved);
  });

  it('falls back to the LED example when the saved board is damaged', () => {
    localStorage.setItem(BREADBOARD_STORAGE_KEY, '{not json');
    resetBreadboardStoreForTests();
    expect(getBreadboardBoard().placements.length).toBeGreaterThan(0);
  });

  it('writes accepted updates to storage and accepts functional updaters', () => {
    setBreadboardBoard(emptyBoard(830));
    expect(getBreadboardBoard().placements).toHaveLength(0);
    setBreadboardBoard((board) => ({ ...board, size: 400 }));
    expect(getBreadboardBoard().size).toBe(400);
    expect(JSON.parse(localStorage.getItem(BREADBOARD_STORAGE_KEY) ?? 'null')?.size).toBe(400);
  });
});
