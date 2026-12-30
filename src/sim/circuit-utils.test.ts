import { describe, expect, it } from 'vitest';
import { snapCoordinate } from './circuit';

describe('canvas coordinate snapping', () => {
  it('snaps to the configured grid only when enabled', () => {
    expect(snapCoordinate(215, true)).toBe(220);
    expect(snapCoordinate(185, true)).toBe(190);
    expect(snapCoordinate(215, false)).toBe(215);
    expect(snapCoordinate(215, true, 25)).toBe(225);
  });

  it('leaves invalid or non-finite coordinates explicit', () => {
    expect(snapCoordinate(Number.NaN, true)).toBeNaN();
    expect(snapCoordinate(12, true, 0)).toBe(12);
  });
});
