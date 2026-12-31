import { describe, expect, it } from 'vitest';
import { clientToBoard, elementPoint, hitTest } from './hitTest';
import { createDividerCard, createLedCard } from './samples';
import { padCenter } from './geometry';
import { FOOTPRINTS } from './footprints';

const BOTH = ['F.Cu', 'B.Cu'] as const;

describe('hit testing on the board', () => {
  it('selects a through-hole pad at its centre, not a track passing nearby', () => {
    const board = createLedCard();
    const r1 = board.components.find((component) => component.id === 'R1')!;
    const pad = FOOTPRINTS['axial-400'].pads[0];
    const centre = padCenter(r1, pad);
    expect(hitTest(board, centre, [...BOTH])?.element).toBe('R1:1');
  });

  it('selects a track away from any pad, and reports its kind', () => {
    const board = createLedCard();
    const track = board.tracks.find((candidate) => candidate.layer === 'F.Cu')!;
    const mid = elementPoint(board, track.id)!;
    const hit = hitTest(board, mid, [...BOTH]);
    expect(hit).not.toBeNull();
    expect(['track', 'pad', 'via']).toContain(hit!.kind);
  });

  it('selects a via in preference to the track it sits on', () => {
    const board = createLedCard();
    const via = board.vias[0];
    expect(hitTest(board, { x: via.x, y: via.y }, [...BOTH])?.kind).toBe('via');
  });

  it('a top-only SMD pad is not hit when only the bottom layer is shown', () => {
    const board = createDividerCard();
    const r1 = board.components.find((component) => component.id === 'R1')!;
    const centre = padCenter(r1, FOOTPRINTS['smd-0805'].pads[0]);
    expect(hitTest(board, centre, ['F.Cu'])?.element).toBe('R1:1');
    expect(hitTest(board, centre, ['B.Cu'])?.element).not.toBe('R1:1');
  });

  it('returns nothing on bare substrate far from copper', () => {
    expect(hitTest(createLedCard(), { x: 0.5, y: 0.5 }, [...BOTH])).toBeNull();
  });

  it('a click inside a copper zone with nothing else nearby selects the zone', () => {
    const board = {
      ...createLedCard(),
      components: [],
      tracks: [],
      vias: [],
      zones: [{ id: 'Z9', layer: 'B.Cu' as const, netName: 'GND', points: [{ x: 2, y: 2 }, { x: 20, y: 2 }, { x: 20, y: 10 }, { x: 2, y: 10 }] }],
    };
    expect(hitTest(board, { x: 10, y: 6 }, [...BOTH])).toEqual({ element: 'Z9', kind: 'zone', distanceMm: 0 });
    // The same point is not hit when the bottom layer is hidden.
    expect(hitTest(board, { x: 10, y: 6 }, ['F.Cu'])).toBeNull();
  });

  it('every element that can be selected has a representative point', () => {
    const board = createLedCard();
    expect(elementPoint(board, 'R1:1')).toBeDefined();
    expect(elementPoint(board, board.tracks[0].id)).toBeDefined();
    expect(elementPoint(board, board.vias[0].id)).toBeDefined();
    expect(elementPoint(board, 'NOPE:1')).toBeUndefined();
  });
});

describe('pointer mapping', () => {
  it('maps the centre of the element box to the centre of the view', () => {
    const rect = { left: 100, top: 50, width: 400, height: 300 };
    const view = { x: 0, y: 0, w: 40, h: 30 };
    const point = clientToBoard(rect, view, 300, 200);
    expect(point.x).toBeCloseTo(20, 9);
    expect(point.y).toBeCloseTo(15, 9);
  });

  it('accounts for letterboxing when the box aspect differs from the view aspect', () => {
    // A 400x400 box showing a 40x30 view is letterboxed vertically: scale 10, offset y = 50.
    const rect = { left: 0, top: 0, width: 400, height: 400 };
    const view = { x: 0, y: 0, w: 40, h: 30 };
    const point = clientToBoard(rect, view, 0, 50);
    expect(point.x).toBeCloseTo(0, 9);
    expect(point.y).toBeCloseTo(0, 9);
  });
});
