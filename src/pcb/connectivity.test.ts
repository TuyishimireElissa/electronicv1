import { describe, expect, it } from 'vitest';
import { buildConnectivity, buildCopper } from './connectivity';
import { createDividerCard, createLedCard } from './samples';
import type { PcbBoard } from './model';
import { PCB_SCHEMA_VERSION } from './model';

function netOf(board: PcbBoard, element: string) {
  const c = buildConnectivity(board);
  return c.padNet[element] ?? c.elementNets[element]?.[0];
}

function bareBoard(extra: Partial<PcbBoard>): PcbBoard {
  return {
    schemaVersion: PCB_SCHEMA_VERSION, id: 'test', name: 'Test', description: '', width: 40, height: 24,
    thicknessMm: 1.6, copperThicknessMm: 0.035, components: [], tracks: [], vias: [], zones: [], silk: [], faults: [], ...extra,
  };
}

describe('copper connectivity', () => {
  it('builds the LED card as three named nets with the expected pads', () => {
    const c = buildConnectivity(createLedCard());
    expect(c.nets.map((net) => net.name).sort()).toEqual(['GND', 'LED', 'VCC']);
    const byName = (name: string) => c.nets.find((net) => net.name === name)!;
    expect(byName('VCC').pads).toEqual(expect.arrayContaining(['J1:1', 'R1:1', 'TP1:1']));
    expect(byName('LED').pads).toEqual(expect.arrayContaining(['D1:1', 'R1:2', 'TP2:1']));
    expect(byName('GND').pads).toEqual(expect.arrayContaining(['J1:2', 'D1:2']));
    expect(c.diagnostics).toEqual([]);
  });

  it('builds the divider card with a midpoint net named OUT', () => {
    const c = buildConnectivity(createDividerCard());
    const out = c.nets.find((net) => net.name === 'OUT')!;
    expect(out.pads).toEqual(expect.arrayContaining(['R1:2', 'R2:1', 'TP1:1']));
    expect(out.pads).not.toContain('R2:2');
    expect(c.nets.find((net) => net.name === 'GND')!.pads).toEqual(expect.arrayContaining(['J1:2', 'R2:2']));
  });

  it('joins the cathode to the GND plane only through a via that changes layer', () => {
    const healthy = createLedCard();
    expect(netOf(healthy, 'D1:2')).toBe(netOf(healthy, 'J1:2'));
    const cracked = { ...healthy, faults: [{ id: 'F1', kind: 'damaged-via' as const, viaId: 'V1' }] };
    expect(netOf(cracked, 'D1:2')).not.toBe(netOf(cracked, 'J1:2'));
    // The GND plane still reaches the supply pad through V2.
    expect(netOf(cracked, 'J1:2')).toBe(netOf(healthy, 'J1:2'));
  });

  it('connects a pad to a track that passes through it, and not to one 3 mm away', () => {
    const pad = { id: 'R1', refdes: 'R1', footprint: 'axial-400' as const, value: '1k', x: 10, y: 10, rotation: 0 as const, part: null };
    const through = bareBoard({ components: [pad], tracks: [{ id: 'T1', layer: 'F.Cu', width: 0.6, from: { x: 0, y: 10 }, to: { x: 20, y: 10 } }] });
    expect(netOf(through, 'R1:1')).toBe(netOf(through, 'R1:2'));
    const far = bareBoard({ components: [pad], tracks: [{ id: 'T1', layer: 'F.Cu', width: 0.6, from: { x: 0, y: 13 }, to: { x: 20, y: 13 } }] });
    expect(netOf(far, 'R1:1')).not.toBe(netOf(far, 'T1'));
    expect(buildConnectivity(far).elementNets['T1']).toHaveLength(1);
    expect(netOf(far, 'R1:1')).not.toBe(netOf(far, 'T1'));
  });

  it('keeps copper on different layers apart: a top-only SMD pad ignores a bottom track beneath it', () => {
    const board = bareBoard({
      components: [{ id: 'R1', refdes: 'R1', footprint: 'smd-0805', value: '1k', x: 10, y: 10, rotation: 0, part: null }],
      tracks: [{ id: 'T1', layer: 'B.Cu', width: 0.6, from: { x: 0, y: 10 }, to: { x: 20, y: 10 } }],
    });
    expect(netOf(board, 'R1:1')).not.toBe(netOf(board, 'T1'));
  });

  it('does not let a zone reach copper on the other layer, but does reach a through-hole pad in the plane', () => {
    // A top-layer track ending on a top-only SMD pad sits over the B.Cu GND plane. It must stay separate.
    const top = bareBoard({
      components: [{ id: 'R1', refdes: 'R1', footprint: 'smd-0805', value: '1k', x: 5, y: 16, rotation: 0, part: null }],
      tracks: [{ id: 'T1', layer: 'F.Cu', width: 0.6, from: { x: 5, y: 16 }, to: { x: 15, y: 16 } }],
      zones: [{ id: 'Z1', layer: 'B.Cu', netName: 'GND', points: [{ x: 1, y: 13 }, { x: 39, y: 13 }, { x: 39, y: 21 }, { x: 1, y: 21 }] }],
    });
    const topNets = buildConnectivity(top);
    expect(topNets.nets.find((net) => net.name === 'GND')!.elements).not.toContain('T1');
    expect(topNets.padNet['R1:1']).not.toBe(topNets.nets.find((net) => net.name === 'GND')!.id);
    // The same track on B.Cu, inside the plane, does join the plane.
    const bottom = bareBoard({ ...top, tracks: [{ id: 'T1', layer: 'B.Cu', width: 0.6, from: { x: 5, y: 16 }, to: { x: 15, y: 16 } }] });
    expect(buildConnectivity(bottom).nets.find((net) => net.name === 'GND')!.elements).toContain('T1');
    // A through-hole pad is copper on both layers, so it does reach the plane.
    const thru = bareBoard({ ...top, components: [{ id: 'J2', refdes: 'J2', footprint: 'test-point', value: 'x', x: 5, y: 16, rotation: 0, part: null }], tracks: [] });
    expect(buildConnectivity(thru).nets.find((net) => net.name === 'GND')!.pads).toContain('J2:1');
  });

  it('reports two named nets that copper joins as a short', () => {
    const board = bareBoard({
      components: [
        { id: 'TPA', refdes: 'TPA', footprint: 'test-point', value: 'A', x: 0, y: 0, rotation: 0, part: null, netName: 'A' },
        { id: 'TPB', refdes: 'TPB', footprint: 'test-point', value: 'B', x: 5, y: -5, rotation: 0, part: null, netName: 'B' },
      ],
      tracks: [
        { id: 'T1', layer: 'F.Cu', width: 0.6, from: { x: 0, y: 0 }, to: { x: 10, y: 0 } },
        { id: 'T2', layer: 'F.Cu', width: 0.6, from: { x: 5, y: -5 }, to: { x: 5, y: 5 } },
      ],
    });
    const c = buildConnectivity(board);
    expect(c.nets.some((net) => net.shorted)).toBe(true);
    expect(c.diagnostics.join(' ')).toMatch(/"A" and "B" are joined by copper/);
  });

  it('splits a net when an open track is cut, and keeps the two sides as separate nets', () => {
    const healthy = createDividerCard();
    const open = { ...healthy, faults: [{ id: 'F1', kind: 'open-track' as const, trackId: 'T2', gapMm: 0.4 }] };
    expect(netOf(open, 'R1:2')).not.toBe(netOf(open, 'R2:1'));
    expect(netOf(healthy, 'R1:2')).toBe(netOf(healthy, 'R2:1'));
  });

  it('a cracked track keeps two halves that are not copper-connected', () => {
    const board = { ...createDividerCard(), faults: [{ id: 'F1', kind: 'resistive-track' as const, trackId: 'T2', ohms: 20 }] };
    const c = buildConnectivity(board);
    expect(c.elementNets['T2']).toHaveLength(2);
    expect(netOf(board, 'R1:2')).not.toBe(netOf(board, 'R2:1'));
  });

  it('a lifted pad has no copper, so its part pin is off the net', () => {
    const board = { ...createDividerCard(), faults: [{ id: 'F1', kind: 'lifted-pad' as const, componentId: 'R1', padNumber: '2' }] };
    const c = buildConnectivity(board);
    expect(c.padNet['R1:2']).toBeUndefined();
    expect(buildCopper(board).items.some((item) => item.id === 'pad:R1:2')).toBe(false);
  });
});
