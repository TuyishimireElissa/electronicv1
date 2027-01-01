import { getComponentDefinition } from '../sim/library';
import type { SimulationResult } from '../sim/types';
import { netOfElement } from './connectivity';
import type { PcbCompiled } from './compile';
import { BRIDGE_OHMS, DEFAULT_CRACK_OHMS, DEFAULT_GAP_MM, elementRefLabel, faultStructureError, FAULT_KIND_INFO, type ElementRef, type PcbFault } from './faults';
import { FOOTPRINTS } from './footprints';
import { distance, padCenter, trackResistance } from './geometry';
import type { PcbBoard } from './model';
import { readPcb } from './measure';

export type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
/** A fault before it has an id. The board assigns the id when the fault is added. */
export type FaultDraft = DistributiveOmit<PcbFault, 'id'>;

export type ElementKind = 'pad' | 'test-point' | 'track' | 'via' | 'zone' | 'component';

export interface ElementOption {
  id: string;
  label: string;
  group: 'Pads' | 'Tracks' | 'Vias' | 'Zones';
}

/** Every element that can be chosen as a probe, shown in the element list. */
export function elementOptions(board: PcbBoard): ElementOption[] {
  const options: ElementOption[] = [];
  for (const component of board.components) {
    for (const pad of FOOTPRINTS[component.footprint].pads) {
      options.push({ id: `${component.id}:${pad.number}`, label: `${component.refdes} pad ${pad.number}${pad.label ? ` (${pad.label})` : ''}`, group: 'Pads' });
    }
  }
  for (const track of board.tracks) options.push({ id: track.id, label: `${track.id} · ${track.layer} track`, group: 'Tracks' });
  for (const via of board.vias) options.push({ id: via.id, label: `${via.id} · via`, group: 'Vias' });
  for (const zone of board.zones) options.push({ id: zone.id, label: `${zone.id} · ${zone.netName} zone (${zone.layer})`, group: 'Zones' });
  return options;
}

export interface ElementDetail {
  label: string;
  value: string;
}

export interface ElementInfo {
  id: string;
  kind: ElementKind;
  title: string;
  net: string | null;
  details: ElementDetail[];
  notes: string[];
}

/** Name of the GND net and one of its pads, used as the reference for voltage readings. */
export function groundElement(compiled: PcbCompiled): string | undefined {
  return compiled.connectivity.nets.find((net) => net.name === 'GND')?.pads[0];
}

function polygonArea(points: { x: number; y: number }[]): number {
  let twice = 0;
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    twice += a.x * b.y - b.x * a.y;
  }
  return Math.abs(twice) / 2;
}

export const COPPER_NOTE = 'Copper resistance uses resistivity 1.68e-8 Ω·m at 20 °C and the track length, width and copper thickness. It is a material estimate, not a manufacturer figure.';

/** Physical and electrical facts about one board element, for the inspector. */
export function describeElement(board: PcbBoard, compiled: PcbCompiled, simulation: SimulationResult | null, element: string): ElementInfo | null {
  const net = netOfElement(compiled.connectivity, element) ?? null;
  const netName = net ? compiled.connectivity.nets.find((candidate) => candidate.id === net)?.name ?? net : null;
  const voltageDetail = (): ElementDetail[] => {
    const ground = groundElement(compiled);
    if (!ground || !simulation) return [];
    const reading = readPcb(board, compiled, simulation, 'dcv', element, ground);
    return [{ label: 'DC voltage vs GND (simulated)', value: formatMeasurement(reading.value, 'V') }];
  };

  const index = element.lastIndexOf(':');
  if (index >= 0) {
    const componentId = element.slice(0, index);
    const padNumber = element.slice(index + 1);
    const component = board.components.find((candidate) => candidate.id === componentId);
    const pad = component && FOOTPRINTS[component.footprint].pads.find((candidate) => candidate.number === padNumber);
    if (component && pad) {
      const centre = padCenter(component, pad);
      const isTestPoint = component.footprint === 'test-point';
      const details: ElementDetail[] = [
        { label: 'Part', value: `${component.refdes} · ${FOOTPRINTS[component.footprint].name}` },
        { label: 'Pad', value: `${pad.number}${pad.label ? ` · ${pad.label}` : ''}` },
        { label: 'Copper layers', value: pad.layers.join(' + ') },
        { label: 'Position', value: `${centre.x.toFixed(2)}, ${centre.y.toFixed(2)} mm` },
        { label: 'Solver pin', value: pad.pin ?? 'none (copper only)' },
        ...voltageDetail(),
      ];
      if (pad.drill) details.splice(3, 0, { label: 'Drill', value: `${pad.drill.toFixed(2)} mm` });
      const notes = net ? [] : ['This pad has no copper: it is lifted, or the part is missing.'];
      return { id: element, kind: isTestPoint ? 'test-point' : 'pad', title: `${component.refdes} pad ${pad.number}`, net: netName, details, notes };
    }
  }

  const track = board.tracks.find((candidate) => candidate.id === element);
  if (track) {
    const length = distance(track.from, track.to);
    return {
      id: element,
      kind: 'track',
      title: `Track ${track.id}`,
      net: netName,
      details: [
        { label: 'Layer', value: track.layer },
        { label: 'Width', value: `${track.width.toFixed(2)} mm` },
        { label: 'Length', value: `${length.toFixed(2)} mm` },
        { label: 'DC resistance (estimate)', value: formatMeasurement(trackResistance(length, track.width, board.copperThicknessMm), 'Ω') },
        ...voltageDetail(),
      ],
      notes: [COPPER_NOTE],
    };
  }

  const via = board.vias.find((candidate) => candidate.id === element);
  if (via) {
    return {
      id: element,
      kind: 'via',
      title: `Via ${via.id}`,
      net: netName,
      details: [
        { label: 'Joins', value: 'F.Cu and B.Cu (plated through)' },
        { label: 'Drill', value: `${via.drill.toFixed(2)} mm` },
        { label: 'Pad diameter', value: `${via.diameter.toFixed(2)} mm` },
        ...voltageDetail(),
      ],
      notes: ['A via carries current between layers only while it is intact. A damaged via is a fault, not a missing item.'],
    };
  }

  const zone = board.zones.find((candidate) => candidate.id === element);
  if (zone) {
    return {
      id: element,
      kind: 'zone',
      title: `Zone ${zone.id}`,
      net: netName ?? zone.netName,
      details: [
        { label: 'Layer', value: zone.layer },
        { label: 'Net name', value: zone.netName },
        { label: 'Area', value: `${polygonArea(zone.points).toFixed(1)} mm²` },
      ],
      notes: ['A zone is copper poured on one layer. It joins only the copper it touches on that layer.'],
    };
  }

  const component = board.components.find((candidate) => candidate.id === element);
  if (component) {
    const footprint = FOOTPRINTS[component.footprint];
    const details: ElementDetail[] = [
      { label: 'Footprint', value: footprint.name },
      { label: 'Designed value', value: component.value },
      { label: 'Origin', value: `${component.x.toFixed(2)}, ${component.y.toFixed(2)} mm · rotation ${component.rotation}°` },
    ];
    if (component.part) {
      details.push({ label: 'Part type', value: getComponentDefinition(component.part.type).name });
    } else {
      details.push({ label: 'Part', value: 'none (test point or mechanical item)' });
    }
    return { id: element, kind: 'component', title: component.refdes, net: null, details, notes: [] };
  }
  return null;
}

/** Tells the learner where a fault sits, in board terms. */
export function faultLocationLabel(board: PcbBoard, fault: PcbFault): string {
  const refName = (ref: ElementRef) => elementRefLabel(ref);
  switch (fault.kind) {
    case 'open-track': return `track ${fault.trackId} (${fault.gapMm.toFixed(2)} mm gap at the midpoint)`;
    case 'resistive-track': return `track ${fault.trackId} (crack at the midpoint)`;
    case 'damaged-via': return `via ${fault.viaId}`;
    case 'solder-bridge': case 'copper-short': return `${refName(fault.a)} ↔ ${refName(fault.b)}`;
    case 'missing-component': case 'wrong-value': case 'damaged-component': {
      const component = board.components.find((candidate) => candidate.id === fault.componentId);
      return component ? component.refdes : fault.componentId;
    }
    case 'lifted-pad': {
      const component = board.components.find((candidate) => candidate.id === fault.componentId);
      return `${component?.refdes ?? fault.componentId} pad ${fault.padNumber}`;
    }
  }
}

/** A short, plain description of a fault kind, from the fault catalogue. */
export function faultKindLabel(fault: PcbFault): string {
  return FAULT_KIND_INFO[fault.kind].label;
}

/** Practice faults the learner can add to this board. Only candidates that pass the structure check are offered. */
export interface FaultCandidate {
  key: string;
  group: 'Tracks' | 'Vias' | 'Parts' | 'Pads';
  label: string;
  draft: FaultDraft;
}

export function faultCandidates(board: PcbBoard): FaultCandidate[] {
  const candidates: FaultCandidate[] = [];
  const add = (key: string, group: FaultCandidate['group'], label: string, draft: FaultDraft) => {
    const error = faultStructureError(board, { ...draft, id: 'probe' } as PcbFault);
    if (!error) candidates.push({ key, group, label, draft });
  };
  for (const track of board.tracks) {
    add(`open:${track.id}`, 'Tracks', `Open track ${track.id} (${DEFAULT_GAP_MM} mm gap)`, { kind: 'open-track', trackId: track.id, gapMm: DEFAULT_GAP_MM });
    add(`crack:${track.id}`, 'Tracks', `Cracked track ${track.id} (${DEFAULT_CRACK_OHMS} Ω)`, { kind: 'resistive-track', trackId: track.id, ohms: DEFAULT_CRACK_OHMS });
  }
  for (const via of board.vias) add(`via:${via.id}`, 'Vias', `Damaged via ${via.id}`, { kind: 'damaged-via', viaId: via.id });
  for (const component of board.components) {
    if (!component.part) continue;
    const type = component.part.type;
    add(`missing:${component.id}`, 'Parts', `${component.refdes} missing`, { kind: 'missing-component', componentId: component.id });
    if (type === 'resistor' && typeof component.part.params.resistance === 'number') {
      const designed = component.part.params.resistance;
      add(`value:${component.id}`, 'Parts', `${component.refdes} wrong value (${(designed * 3).toPrecision(3)} Ω, designed ${designed} Ω)`, { kind: 'wrong-value', componentId: component.id, parameter: 'resistance', value: designed * 3 });
      add(`damaged-short:${component.id}`, 'Parts', `${component.refdes} damaged (shorted)`, { kind: 'damaged-component', componentId: component.id, mode: 'short' });
      add(`damaged-open:${component.id}`, 'Parts', `${component.refdes} damaged (open)`, { kind: 'damaged-component', componentId: component.id, mode: 'open' });
    }
    if (type === 'led' || type === 'diode') {
      add(`damaged-open:${component.id}`, 'Parts', `${component.refdes} damaged (open)`, { kind: 'damaged-component', componentId: component.id, mode: 'open' });
    }
    for (const pad of FOOTPRINTS[component.footprint].pads) {
      if (pad.pin) add(`lift:${component.id}:${pad.number}`, 'Pads', `${component.refdes} pad ${pad.number} lifted`, { kind: 'lifted-pad', componentId: component.id, padNumber: pad.number });
    }
  }
  return candidates;
}

function refForElement(board: PcbBoard, element: string): ElementRef | null {
  const index = element.lastIndexOf(':');
  if (index >= 0) {
    const componentId = element.slice(0, index);
    const padNumber = element.slice(index + 1);
    if (board.components.some((candidate) => candidate.id === componentId && FOOTPRINTS[candidate.footprint].pads.some((pad) => pad.number === padNumber))) {
      return { kind: 'pad', componentId, padNumber };
    }
  }
  if (board.tracks.some((candidate) => candidate.id === element)) return { kind: 'track', trackId: element };
  if (board.vias.some((candidate) => candidate.id === element)) return { kind: 'via', viaId: element };
  if (board.zones.some((candidate) => candidate.id === element)) return { kind: 'zone', zoneId: element };
  return null;
}

/**
 * A solder bridge (or copper short) between the two probe elements. Returns the draft fault, or a
 * reason it cannot be made, for example when a probe is not copper or a part body is chosen.
 */
export function bridgeDraft(board: PcbBoard, a: string | null, b: string | null, kind: 'solder-bridge' | 'copper-short'): { draft: FaultDraft | null; reason: string | null } {
  if (!a || !b) return { draft: null, reason: 'Choose probe A and probe B first.' };
  const refA = refForElement(board, a);
  const refB = refForElement(board, b);
  if (!refA || !refB) return { draft: null, reason: 'Only pads, tracks, vias and zones can be bridged.' };
  const ohms = kind === 'solder-bridge' ? BRIDGE_OHMS : 1;
  const draft = { kind, a: refA, b: refB, ohms } as FaultDraft;
  const error = faultStructureError(board, { ...draft, id: 'probe' } as PcbFault);
  return error ? { draft: null, reason: error } : { draft, reason: null };
}

export interface InstrumentStatus {
  id: string;
  label: string;
  status: 'routed' | 'unsupported';
  note: string;
}

/** Honest status of each bench instrument for the PCB board. */
export const PCB_INSTRUMENTS: InstrumentStatus[] = [
  { id: 'multimeter', label: 'Multimeter', status: 'routed', note: 'DC volts, resistance, continuity and diode from the board solver. DC current only through one part, with the probes on its two pads.' },
  { id: 'oscilloscope', label: 'Oscilloscope', status: 'unsupported', note: 'The board solver computes a DC operating point only. There is no time-domain waveform for the board yet.' },
  { id: 'lcr', label: 'LCR meter', status: 'unsupported', note: 'The board has no AC or impedance analysis. The LCR meter reads studio and breadboard parts only.' },
  { id: 'thermal', label: 'Thermal camera', status: 'unsupported', note: 'The board has no thermal model for copper or parts. The thermal workspace is separate and is not driven by this board.' },
  { id: 'psu', label: 'Bench power supply', status: 'routed', note: 'Simulated low-voltage DC source. Its two cables to the board supply the board and its output feeds the solver. Ranges are teaching-model choices, not manufacturer specifications. Without bench cables the board uses its own J1 source.' },
  { id: 'generator', label: 'Function generator', status: 'unsupported', note: 'No AC source on the board. Its signal is not modelled here.' },
  { id: 'logic', label: 'Logic analyser and frequency counter', status: 'unsupported', note: 'No digital timing on the board. These instruments need a time-domain model.' },
];

/** Formats a measurement with an engineering prefix. Infinite and missing values are labelled, not invented. */
export function formatMeasurement(value: number, unit: string): string {
  if (Number.isNaN(value)) return '—';
  if (value === Number.POSITIVE_INFINITY) return unit === 'Ω' ? 'open (∞ Ω)' : `∞ ${unit}`;
  if (value === Number.NEGATIVE_INFINITY) return `−∞ ${unit}`;
  if (value === 0) return `0 ${unit}`;
  const abs = Math.abs(value);
  const steps: [number, string][] = [[1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ']];
  for (const [scale, prefix] of steps) {
    if (abs >= scale) {
      const scaled = value / scale;
      return `${Math.abs(scaled) >= 100 ? scaled.toFixed(1) : scaled.toFixed(2)} ${prefix}${unit}`;
    }
  }
  return `${(value * 1e9).toFixed(1)} n${unit}`;
}

/** Simulated readings are always labelled as simulated, never as hardware-validated. */
export const SIMULATED_LABEL = 'Simulated · board solver';
