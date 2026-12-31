import { describe, expect, it } from 'vitest';
import { FOOTPRINTS } from '../pcb/footprints';
import { padCenter } from '../pcb/geometry';
import { SAMPLE_BOARDS } from '../pcb/samples';
import type { PcbBoard } from '../pcb/model';
import { buildBoardScene, padPosition } from './scene';

function boardById(id: string): PcbBoard {
  const sample = SAMPLE_BOARDS.find((item) => item.id === id);
  if (!sample) throw new Error(`no sample board ${id}`);
  return sample.create();
}

describe('3D bench scene from the board model', () => {
  it.each(SAMPLE_BOARDS.map((item) => item.id))('%s: one scene pad per footprint pad, with model identity', (id) => {
    const board = boardById(id);
    const scene = buildBoardScene(board);
    const expectedPads = board.components.reduce((count, component) => count + FOOTPRINTS[component.footprint].pads.length, 0);
    expect(scene.pads).toHaveLength(expectedPads);
    const ids = scene.pads.map((pad) => pad.elementId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const pad of scene.pads) {
      const component = board.components.find((item) => item.id === pad.componentId);
      expect(component, pad.elementId).toBeDefined();
      const footprintPad = FOOTPRINTS[component!.footprint].pads.find((item) => item.number === pad.padNumber);
      expect(footprintPad, pad.elementId).toBeDefined();
      const centre = padCenter(component!, footprintPad!);
      expect(pad.x).toBeCloseTo(centre.x, 9);
      expect(pad.y).toBeCloseTo(centre.y, 9);
      expect(padPosition(board, pad.elementId)).toEqual({ x: pad.x, y: pad.y });
    }
  });

  it.each(SAMPLE_BOARDS.map((item) => item.id))('%s: tracks and vias keep their model ids and endpoints', (id) => {
    const board = boardById(id);
    const scene = buildBoardScene(board);
    expect(scene.tracks.map((track) => track.elementId)).toEqual(board.tracks.map((track) => track.id));
    expect(scene.vias.map((via) => via.elementId)).toEqual(board.vias.map((via) => via.id));
    board.tracks.forEach((track, index) => {
      expect(scene.tracks[index].from).toEqual(track.from);
      expect(scene.tracks[index].to).toEqual(track.to);
      expect(scene.tracks[index].layer).toBe(track.layer);
    });
  });

  it('the LED card test points are flagged and their pads resolve to their board coordinates', () => {
    const scene = buildBoardScene(boardById('led-card'));
    const testPoints = scene.pads.filter((pad) => pad.isTestPoint).map((pad) => pad.elementId);
    expect(testPoints).toEqual(['TP1:1', 'TP2:1']);
    // TP1 sits at (6.92, 4) on the card and its pad is at the component origin, so the coordinates are the model's own.
    expect(scene.pads.find((pad) => pad.elementId === 'TP1:1')).toMatchObject({ x: 6.92, y: 4 });
  });

  it('a resistor pad ends where its track begins (copper and pad share one geometry)', () => {
    const board = boardById('led-card');
    const scene = buildBoardScene(board);
    // R1 at (12, 8), axial pad 1 at local x −5.08 gives (6.92, 8); track T1 starts at (3, 8) and ends at (6.92, 8).
    const pad = scene.pads.find((item) => item.elementId === 'R1:1');
    const t1 = scene.tracks.find((track) => track.elementId === 'T1');
    expect(pad).toMatchObject({ x: 6.92, y: 8 });
    expect(t1?.to).toEqual({ x: pad!.x, y: pad!.y });
  });

  it('moving a component moves its 3D pads by the same amount, and no others', () => {
    const board = boardById('led-card');
    const before = buildBoardScene(board);
    const moved: PcbBoard = {
      ...board,
      components: board.components.map((component) => (component.id === 'R1' ? { ...component, x: component.x + 1, y: component.y + 0.5 } : component)),
    };
    const after = buildBoardScene(moved);
    for (const pad of before.pads) {
      const next = after.pads.find((item) => item.elementId === pad.elementId)!;
      if (pad.componentId === 'R1') {
        expect(next.x - pad.x).toBeCloseTo(1, 9);
        expect(next.y - pad.y).toBeCloseTo(0.5, 9);
      } else {
        expect(next.x).toBe(pad.x);
        expect(next.y).toBe(pad.y);
      }
    }
  });

  it('rotating a component changes its pad offsets according to the model rotation rule', () => {
    const board = boardById('led-card');
    const rotated: PcbBoard = {
      ...board,
      components: board.components.map((component) => (component.id === 'R1' ? { ...component, rotation: 90 as const } : component)),
    };
    // Axial pad 1 is at local (−5.08, 0). At 90° the model rotates it to (0, −5.08), so it lands at (12, 2.92).
    expect(padPosition(rotated, 'R1:1')).toEqual({ x: 12, y: 8 - 5.08 });
  });

  it('unknown elements have no position', () => {
    const board = boardById('led-card');
    expect(padPosition(board, 'NOPE:1')).toBeUndefined();
    expect(padPosition(board, 'R1:9')).toBeUndefined();
    expect(padPosition(board, 'R1')).toBeUndefined();
  });
});

describe('elementAnchor', () => {
  it('finds pads, vias and tracks by their model ids, and rejects unknown ids', async () => {
    const { elementAnchor } = await import('./scene');
    const board = boardById('led-card');
    const scene = buildBoardScene(board);
    expect(elementAnchor(scene, 'TP2:1')).toEqual({ x: 17.08, y: 4 });
    expect(elementAnchor(scene, 'V1')).toEqual({ x: board.vias[0].x, y: board.vias[0].y });
    const t3 = board.tracks.find((track) => track.id === 'T3')!;
    expect(elementAnchor(scene, 'T3')).toEqual({ x: (t3.from.x + t3.to.x) / 2, y: (t3.from.y + t3.to.y) / 2 });
    expect(elementAnchor(scene, 'NOPE')).toBeUndefined();
    expect(elementAnchor(scene, null)).toBeUndefined();
  });
});
