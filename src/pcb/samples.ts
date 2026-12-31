import { PCB_SCHEMA_VERSION, type PcbBoard, type PcbComponent, type PcbTrack, type PcbVia, type PcbZone } from './model';

/**
 * Two sample boards. Both are educational layouts written for this model, not copies of any product.
 * Their healthy designs are the reference for the tests in `samples.test.ts`.
 */
const TRACK_WIDTH = 0.6;

function track(id: string, from: [number, number], to: [number, number], layer: 'F.Cu' | 'B.Cu' = 'F.Cu'): PcbTrack {
  return { id, layer, width: TRACK_WIDTH, from: { x: from[0], y: from[1] }, to: { x: to[0], y: to[1] } };
}

function via(id: string, x: number, y: number): PcbVia {
  return { id, x, y, drill: 0.4, diameter: 0.8 };
}

/** A 2-pin supply header, labelled as an external 5 V connection. Pad + is at the top. */
function supplyHeader(id: string): PcbComponent {
  return { id, refdes: 'J1', footprint: 'header-2', value: '5 V supply', x: 3, y: 8, rotation: 0, part: { type: 'dc-source', params: { voltage: 5 } } };
}

/** The GND plane strip on B.Cu. It is placed clear of the through-hole pads that must not touch it. */
const GND_STRIP: PcbZone = { id: 'Z1', layer: 'B.Cu', netName: 'GND', points: [{ x: 1, y: 13 }, { x: 39, y: 13 }, { x: 39, y: 21 }, { x: 1, y: 21 }] };

export function createLedCard(): PcbBoard {
  const components: PcbComponent[] = [
    supplyHeader('J1'),
    { id: 'R1', refdes: 'R1', footprint: 'axial-400', value: '330 Ω', x: 12, y: 8, rotation: 0, part: { type: 'resistor', params: { resistance: 330, tolerance: 5 } } },
    { id: 'D1', refdes: 'D1', footprint: 'led-5mm', value: 'Red LED', x: 26, y: 8, rotation: 0, part: { type: 'led', params: { vf: 2, rd: 15, temperature: 25 } } },
    { id: 'TP1', refdes: 'TP1', footprint: 'test-point', value: 'VCC', x: 6.92, y: 4, rotation: 0, part: null, netName: 'VCC' },
    { id: 'TP2', refdes: 'TP2', footprint: 'test-point', value: 'LED', x: 17.08, y: 4, rotation: 0, part: null, netName: 'LED' },
  ];
  const tracks: PcbTrack[] = [
    track('T1', [3, 8], [6.92, 8]),
    track('T2', [6.92, 8], [6.92, 4]),
    track('T3', [17.08, 8], [24.73, 8]),
    track('T4', [17.08, 8], [17.08, 4]),
    track('T5', [27.27, 8], [27.27, 15]),
    track('T6', [3, 10.54], [3, 15]),
  ];
  return {
    schemaVersion: PCB_SCHEMA_VERSION,
    id: 'led-card',
    name: 'LED indicator card',
    description: 'A 5 V supply header drives a 330 Ω resistor and a red LED. The cathode returns to the GND plane on B.Cu through a via.',
    width: 40,
    height: 24,
    thicknessMm: 1.6,
    copperThicknessMm: 0.035,
    components,
    tracks,
    vias: [via('V1', 27.27, 15), via('V2', 3, 15)],
    zones: [GND_STRIP],
    silk: [{ id: 'S1', layer: 'F.SilkS', x: 2, y: 2.5, text: 'LED CARD 1.0', size: 1.6 }],
    faults: [],
  };
}

export function createDividerCard(): PcbBoard {
  const components: PcbComponent[] = [
    supplyHeader('J1'),
    { id: 'R1', refdes: 'R1', footprint: 'smd-0805', value: '1 kΩ', x: 12, y: 8, rotation: 0, part: { type: 'resistor', params: { resistance: 1000, tolerance: 1 } } },
    { id: 'R2', refdes: 'R2', footprint: 'smd-0805', value: '1 kΩ', x: 20, y: 8, rotation: 0, part: { type: 'resistor', params: { resistance: 1000, tolerance: 1 } } },
    { id: 'TP1', refdes: 'TP1', footprint: 'test-point', value: 'OUT', x: 14.5, y: 8, rotation: 0, part: null, netName: 'OUT' },
    { id: 'TP2', refdes: 'TP2', footprint: 'test-point', value: 'VCC', x: 7, y: 8, rotation: 0, part: null, netName: 'VCC' },
  ];
  const tracks: PcbTrack[] = [
    track('T1', [3, 8], [11.05, 8]),
    track('T2', [12.95, 8], [19.05, 8]),
    track('T3', [20.95, 8], [20.95, 15]),
    track('T4', [3, 10.54], [3, 15]),
  ];
  return {
    schemaVersion: PCB_SCHEMA_VERSION,
    id: 'divider-card',
    name: 'Divider card',
    description: 'Two equal 1 kΩ chip resistors divide the 5 V supply. The OUT test point sits on the track between the resistors, clear of the middle where a break would be cut. With no faults, OUT reads 2.5 V.',
    width: 40,
    height: 24,
    thicknessMm: 1.6,
    copperThicknessMm: 0.035,
    components,
    tracks,
    vias: [via('V1', 20.95, 15), via('V2', 3, 15)],
    zones: [{ ...GND_STRIP, id: 'Z1' }],
    silk: [{ id: 'S1', layer: 'F.SilkS', x: 2, y: 2.5, text: 'DIVIDER 1:1', size: 1.6 }],
    faults: [],
  };
}

/**
 * Second board: a low-side NPN transistor switch that drives the LED. Its topology is different from the LED card:
 * the LED current is set by the base drive through the transistor, not by a direct supply path.
 *
 * Analytic design values (fault-free, 25 °C, library NPN defaults β = 100, V_sat = 0.2 V, I_S = 1e-14 A, V_T = 25 mV):
 * - Base drive: (5 V − V_BE) / 10 kΩ, with V_BE from the base-emitter diode equation. V_BE ≈ 0.613 V, I_B ≈ 0.439 mA.
 * - LED path: 5 V = 330 Ω · I + (2 V + 15 Ω · I) + V_CE, with V_CE = 0.2 V · I / (β · I_B) in saturation.
 *   So I ≈ 8.58 mA, V_CE ≈ 0.039 V, and the LED anode sits at about 2.17 V.
 * Layout: 50 × 26 mm, two layers. The GND plane is on B.Cu and avoids every through-hole pad that is not ground.
 */
export function createTransistorCard(): PcbBoard {
  const components: PcbComponent[] = [
    supplyHeader('J1'),
    { id: 'R1', refdes: 'R1', footprint: 'axial-400', value: '330 Ω', x: 14, y: 8, rotation: 0, part: { type: 'resistor', params: { resistance: 330, tolerance: 5 } } },
    { id: 'D1', refdes: 'D1', footprint: 'led-5mm', value: 'Red LED', x: 30, y: 8, rotation: 0, part: { type: 'led', params: { vf: 2, rd: 15, temperature: 25 } } },
    { id: 'R2', refdes: 'R2', footprint: 'axial-400', value: '10 kΩ', x: 14, y: 12, rotation: 0, part: { type: 'resistor', params: { resistance: 10000, tolerance: 5 } } },
    { id: 'Q1', refdes: 'Q1', footprint: 'to-92', value: 'NPN switch', x: 40, y: 14, rotation: 0, part: { type: 'bjt-npn', params: { beta: 100, saturation: 0.2, earlyVoltage: 100, temperature: 25 } } },
    { id: 'TP1', refdes: 'TP1', footprint: 'test-point', value: 'VCC', x: 6.92, y: 8, rotation: 0, part: null, netName: 'VCC' },
    { id: 'TP2', refdes: 'TP2', footprint: 'test-point', value: 'BASE', x: 30, y: 12, rotation: 0, part: null, netName: 'BASE' },
    { id: 'TP3', refdes: 'TP3', footprint: 'test-point', value: 'COLLECTOR', x: 42.54, y: 8, rotation: 0, part: null, netName: 'COLLECTOR' },
  ];
  const tracks: PcbTrack[] = [
    track('T1', [3, 8], [6.92, 8]),
    track('T2', [6.92, 8], [8.92, 8]),
    track('T3', [8.92, 8], [8.92, 12]),
    track('T4', [19.08, 8], [28.73, 8]),
    track('T5', [31.27, 8], [42.54, 8]),
    track('T6', [42.54, 8], [42.54, 14]),
    track('T7', [19.08, 12], [30, 12]),
    track('T8', [30, 12], [40, 12]),
    track('T9', [40, 12], [40, 14]),
    track('T10', [37.46, 14], [37.46, 22.5]),
    track('T11', [3, 10.54], [3, 22]),
  ];
  const ground: PcbZone = { id: 'Z1', layer: 'B.Cu', netName: 'GND', points: [{ x: 1, y: 21.5 }, { x: 49, y: 21.5 }, { x: 49, y: 25 }, { x: 1, y: 25 }] };
  return {
    schemaVersion: PCB_SCHEMA_VERSION,
    id: 'transistor-card',
    name: 'Transistor switch card',
    description: 'A 5 V supply drives a 10 kΩ base resistor into an NPN transistor. The transistor switches a 330 Ω series resistor and a red LED to GND. The base drive sets the LED current.',
    width: 50,
    height: 26,
    thicknessMm: 1.6,
    copperThicknessMm: 0.035,
    components,
    tracks,
    vias: [via('V1', 37.46, 22.5), via('V2', 3, 22)],
    zones: [ground],
    silk: [{ id: 'S1', layer: 'F.SilkS', x: 2, y: 2.5, text: 'SWITCH CARD 1.0', size: 1.6 }],
    faults: [],
  };
}

export const SAMPLE_BOARDS: { id: string; create: () => PcbBoard }[] = [
  { id: 'led-card', create: createLedCard },
  { id: 'divider-card', create: createDividerCard },
  { id: 'transistor-card', create: createTransistorCard },
];
