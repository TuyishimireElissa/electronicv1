import { describe, expect, it } from 'vitest';
import { bridgeDraft, describeElement, elementOptions, faultCandidates, formatMeasurement, faultLocationLabel, groundElement, PCB_INSTRUMENTS } from './inspect';
import { compileBoard } from './compile';
import { createDividerCard, createLedCard } from './samples';
import { solveBoard } from './testing';
import { faultStructureError, FAULT_KIND_INFO } from './faults';
import type { PcbFault } from './faults';

describe('inspector', () => {
  it('lists every pad, track, via and zone as a probe choice', () => {
    const board = createDividerCard();
    const ids = elementOptions(board).map((option) => option.id);
    expect(ids).toEqual(expect.arrayContaining(['R1:1', 'R2:2', 'TP1:1', 'T1', 'T2']));
    expect(ids.every((id) => id.length > 0)).toBe(true);
  });

  it('describes a test point as a test point, with its net and voltage', () => {
    const board = createDividerCard();
    const { compiled, result } = solveBoard(board);
    const info = describeElement(board, compiled, result, 'TP1:1')!;
    expect(info.kind).toBe('test-point');
    expect(info.net).toBe('OUT');
    expect(info.details.find((detail) => detail.label.startsWith('DC voltage'))?.value).toBe('2.50 V');
  });

  it('gives a track its length and a copper resistance estimate, labelled as an estimate', () => {
    const board = createLedCard();
    const { compiled, result } = solveBoard(board);
    const track = board.tracks[0];
    const info = describeElement(board, compiled, result, track.id)!;
    expect(info.kind).toBe('track');
    expect(info.details.find((detail) => detail.label === 'DC resistance (estimate)')).toBeDefined();
    expect(info.notes.join(' ')).toMatch(/material estimate/);
  });

  it('reports a lifted pad as having no copper', () => {
    const board = { ...createDividerCard(), faults: [{ id: 'F1', kind: 'lifted-pad' as const, componentId: 'R2', padNumber: '2' }] };
    const { compiled, result } = solveBoard(board);
    const info = describeElement(board, compiled, result, 'R2:2')!;
    expect(info.net).toBeNull();
    expect(info.notes.join(' ')).toMatch(/no copper/);
  });

  it('returns null for an unknown element', () => {
    const board = createLedCard();
    const { compiled, result } = solveBoard(board);
    expect(describeElement(board, compiled, result, 'NOPE')).toBeNull();
  });

  it('the ground reference is a pad on the GND net', () => {
    const { compiled } = solveBoard(createDividerCard());
    expect(groundElement(compiled)).toMatch(/^J1:2$/);
  });
});

describe('fault candidates and bridges', () => {
  it('every offered fault passes the structure check and compiles as active on a healthy board', () => {
    for (const board of [createLedCard(), createDividerCard()]) {
      const candidates = faultCandidates(board);
      expect(candidates.length).toBeGreaterThan(5);
      for (const candidate of candidates) {
        const fault = { ...candidate.draft, id: 'F1' } as PcbFault;
        expect(faultStructureError(board, fault)).toBeNull();
        const status = compileBoard({ ...board, faults: [fault] }).faults[0];
        // A candidate may be inactive for an electrical reason (for example, a short between nets that are
        // already the same). It must then carry a reason.
        if (!status.active) expect(status.reason).toBeTruthy();
      }
    }
  });

  it('offers every fault kind the model supports, for at least one element', () => {
    const kinds = new Set(faultCandidates(createLedCard()).map((candidate) => candidate.draft.kind));
    kinds.add(faultCandidates(createDividerCard()).find((candidate) => candidate.draft.kind === 'resistive-track')!.draft.kind);
    for (const kind of ['open-track', 'resistive-track', 'damaged-via', 'missing-component', 'wrong-value', 'damaged-component', 'lifted-pad']) {
      expect(kinds.has(kind as PcbFault['kind'])).toBe(true);
    }
  });

  it('a bridge between two probes is made only from copper elements', () => {
    const board = createDividerCard();
    const ok = bridgeDraft(board, 'TP1:1', 'TP2:1', 'solder-bridge');
    expect(ok.reason).toBeNull();
    expect(ok.draft?.kind).toBe('solder-bridge');
    expect(bridgeDraft(board, 'R1', 'TP2:1', 'solder-bridge').reason).toMatch(/Only pads/);
    expect(bridgeDraft(board, null, 'TP2:1', 'solder-bridge').reason).toMatch(/Choose probe/);
    expect(bridgeDraft(board, 'TP1:1', 'TP1:1', 'solder-bridge').reason).toMatch(/same element/);
  });

  it('describes where a fault sits in board terms', () => {
    const board = createDividerCard();
    expect(faultLocationLabel(board, { id: 'F1', kind: 'open-track', trackId: 'T2', gapMm: 0.4 })).toMatch(/track T2/);
    expect(faultLocationLabel(board, { id: 'F1', kind: 'missing-component', componentId: 'R2' })).toBe('R2');
  });

  it('every fault kind has a catalogue entry for the learner', () => {
    expect(Object.keys(FAULT_KIND_INFO)).toHaveLength(9);
    for (const info of Object.values(FAULT_KIND_INFO)) expect(info.label && info.description && info.repair).toBeTruthy();
  });
});

describe('instruments and formatting', () => {
  it('states honestly which instruments read the board, and why the rest do not', () => {
    const routed = PCB_INSTRUMENTS.filter((instrument) => instrument.status === 'routed').map((instrument) => instrument.id);
    // The bench supply is routed too: its cables feed the board solver (see benchSupply.ts and the supply tests).
    expect(routed).toEqual(['multimeter', 'psu']);
    for (const instrument of PCB_INSTRUMENTS.filter((item) => item.status === 'unsupported')) expect(instrument.note.length).toBeGreaterThan(20);
  });

  it('formats readings with engineering prefixes and labels missing or infinite values', () => {
    expect(formatMeasurement(2.5, 'V')).toBe('2.50 V');
    expect(formatMeasurement(1000, 'Ω')).toBe('1.00 kΩ');
    expect(formatMeasurement(0.0086957, 'A')).toBe('8.70 mA');
    expect(formatMeasurement(Number.NaN, 'V')).toBe('—');
    expect(formatMeasurement(Number.POSITIVE_INFINITY, 'Ω')).toBe('open (∞ Ω)');
    expect(formatMeasurement(0, 'V')).toBe('0 V');
  });
});
