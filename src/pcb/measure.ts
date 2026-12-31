import { getComponentDefinition } from '../sim/library';
import { measureDiode, measureResistance, measureVoltage } from '../sim/measurements';
import type { MeasurementResult, SimulationResult } from '../sim/types';
import { FOOTPRINTS } from './footprints';
import { compileBoard, netProbe, type PcbCompiled } from './compile';
import { netOfElement } from './connectivity';
import type { PcbBoard } from './model';

/**
 * Multimeter readings on a board. Probes are board elements: a pad, a test point, a track or a via.
 * Voltage, resistance and diode readings use the same solver measurement functions as the studio
 * and breadboard meters, applied to the nets the probes touch.
 *
 * DC current is read from the solver's terminal currents of one part, with the two probes on its
 * two pads. An ammeter cannot be placed across a live branch without changing it, so the meter
 * does not insert a shunt on the board. Any other pair reports the reason instead of a number.
 */
export type PcbMeterMode = 'dcv' | 'resistance' | 'continuity' | 'diode' | 'current';

export const PCB_METER_MODES: { id: PcbMeterMode; label: string }[] = [
  { id: 'dcv', label: 'DC volts' },
  { id: 'resistance', label: 'Resistance' },
  { id: 'continuity', label: 'Continuity' },
  { id: 'diode', label: 'Diode' },
  { id: 'current', label: 'DC current' },
];

export interface PcbReading extends MeasurementResult {
  netA?: string;
  netB?: string;
}

/** Parses a pad element id `componentId:padNumber`, or returns undefined for other elements. */
export function parsePadElement(board: PcbBoard, element: string): { componentId: string; padNumber: string } | undefined {
  const index = element.lastIndexOf(':');
  if (index < 0) return undefined;
  const componentId = element.slice(0, index);
  const padNumber = element.slice(index + 1);
  const component = board.components.find((candidate) => candidate.id === componentId);
  if (!component || !FOOTPRINTS[component.footprint].pads.some((pad) => pad.number === padNumber)) return undefined;
  return { componentId, padNumber };
}

/** Modes that inject the meter's own test signal, so the board must be unpowered first. */
export const PASSIVE_METER_MODES: readonly PcbMeterMode[] = ['resistance', 'continuity', 'diode'];
export const ISOLATION_WARNING = 'Power isolation: disconnect the 5 V supply (J1) first. Resistance, continuity and diode readings are refused while the board is powered.';

export interface ReadOptions {
  /**
   * Enforce power isolation: passive modes are refused while the supply is connected. The mission flow sets this.
   * The bench leaves it off, so its existing readings are unchanged. Those readings already exclude the supply.
   */
  enforceIsolation?: boolean;
  /** Whether the supply is connected. Only read when `enforceIsolation` is set. */
  supplyConnected?: boolean;
}

/**
 * Simulated beep threshold. Real meters differ and the threshold depends on range, so this value is a
 * labelled model assumption, not a specification of any meter.
 */
export const CONTINUITY_BEEP_OHMS = 30;

/**
 * Continuity follows the simulated circuit, not only the copper. Probes on one copper net read 0 Ω.
 * Otherwise the resistance between the two nets is measured on the unpowered board, so a modelled short
 * or crack beeps or does not beep according to its resistance. The board is always compiled without its
 * supply here: a continuity test on a powered board would measure a disabled source as a short.
 */
function readContinuity(board: PcbBoard, netA: string, netB: string, sameNet: boolean): MeasurementResult {
  if (sameNet) return { value: 0, unit: 'Ω', label: 'Continuity', warning: 'Beep · same net' };
  let ohms: number;
  try {
    const unpowered = compileBoard(board, { supplyConnected: false });
    ohms = measureResistance(unpowered.circuit, netProbe(netA), netProbe(netB)).value;
  } catch (error) {
    return { value: Number.NaN, unit: 'Ω', label: 'Continuity', warning: error instanceof Error ? error.message : 'Continuity test failed.' };
  }
  if (!Number.isFinite(ohms) || ohms > 1e9) return { value: Number.POSITIVE_INFINITY, unit: 'Ω', label: 'Continuity', warning: 'No continuity · open circuit' };
  const shown = ohms < 10 ? ohms.toFixed(2) : ohms.toFixed(0);
  return ohms <= CONTINUITY_BEEP_OHMS
    ? { value: ohms, unit: 'Ω', label: 'Continuity', warning: `Beep · ${shown} Ω, below the ${CONTINUITY_BEEP_OHMS} Ω simulated threshold` }
    : { value: ohms, unit: 'Ω', label: 'Continuity', warning: `No beep · ${shown} Ω, above the ${CONTINUITY_BEEP_OHMS} Ω simulated threshold` };
}

export function readPcb(
  board: PcbBoard,
  compiled: PcbCompiled,
  simulation: SimulationResult | null,
  mode: PcbMeterMode,
  elementA: string | null,
  elementB: string | null,
  options: ReadOptions = {},
): PcbReading {
  const unit = mode === 'dcv' || mode === 'diode' ? 'V' : mode === 'current' ? 'A' : 'Ω';
  if (!elementA || !elementB) {
    return { value: Number.NaN, unit, label: 'Place both probes', warning: 'Choose two pads, test points, tracks or vias for the probes.' };
  }
  if (options.enforceIsolation && options.supplyConnected && PASSIVE_METER_MODES.includes(mode)) {
    return { value: Number.NaN, unit, label: mode === 'continuity' ? 'Continuity' : mode === 'diode' ? 'Diode' : 'Resistance', warning: ISOLATION_WARNING };
  }
  const netA = netOfElement(compiled.connectivity, elementA);
  const netB = netOfElement(compiled.connectivity, elementB);
  const names = (id: string | undefined) => compiled.connectivity.nets.find((net) => net.id === id)?.name;
  const base = { netA: names(netA), netB: names(netB) };
  if (!netA || !netB) {
    const lifted = !netA ? elementA : elementB;
    return { ...base, value: Number.NaN, unit, label: mode, warning: `${lifted} has no copper: the pad is lifted or the part is missing.` };
  }

  if (mode === 'current') return readCurrent(board, compiled, simulation, elementA, elementB, base);
  const a = netProbe(netA);
  const b = netProbe(netB);
  if (mode === 'continuity') return { ...base, ...readContinuity(board, netA, netB, netA === netB) };
  try {
    if (mode === 'dcv') {
      if (!simulation) return { ...base, value: Number.NaN, unit, label: 'DC volts', warning: 'The board solver has not produced a result.' };
      return { ...base, ...measureVoltage(simulation, compiled.circuit, a, b, 'dc') };
    }
    if (mode === 'resistance') return { ...base, ...measureResistance(compiled.circuit, a, b) };
    const diode = measureDiode(compiled.circuit, a, b);
    // No forward conduction at the 1 mA test current is what an open device looks like on a meter: OL.
    if (!Number.isFinite(diode.value)) return { ...base, value: Number.POSITIVE_INFINITY, unit: 'V', label: 'Diode', warning: 'No forward conduction at the 1 mA test current: reads OL (open).' };
    return { ...base, ...diode };
  } catch (error) {
    return { ...base, value: Number.NaN, unit, label: mode, warning: error instanceof Error ? error.message : 'Measurement failed.' };
  }
}

function readCurrent(
  board: PcbBoard,
  compiled: PcbCompiled,
  simulation: SimulationResult | null,
  elementA: string,
  elementB: string,
  base: { netA?: string; netB?: string },
): PcbReading {
  const unsupported = (warning: string): PcbReading => ({ ...base, value: Number.NaN, unit: 'A', label: 'DC current', warning });
  const padA = parsePadElement(board, elementA);
  const padB = parsePadElement(board, elementB);
  if (!padA || !padB || padA.componentId !== padB.componentId || padA.padNumber === padB.padNumber) {
    return unsupported('Current is read through one part: place the two probes on its two pads. The board meter does not insert a shunt on a live branch.');
  }
  if (!simulation) return unsupported('The board solver has not produced a result.');
  const component = board.components.find((candidate) => candidate.id === padA.componentId)!;
  if (!component.part) return unsupported(`${component.refdes} is not fitted, so no current flows through it.`);
  const solved = compiled.circuit.components.find((candidate) => candidate.id === component.id);
  const currents = simulation.operatingPoint.componentCurrents[component.id];
  if (!solved || !currents) return unsupported(`${component.refdes} has no solved current (it may be missing or faulty).`);
  const definition = getComponentDefinition(component.part.type);
  const pinOf = (padNumber: string) => FOOTPRINTS[component.footprint].pads.find((pad) => pad.number === padNumber)?.pin;
  const pinA = pinOf(padA.padNumber);
  const pinB = pinOf(padB.padNumber);
  const indexA = definition.pins.findIndex((pin) => pin.name === pinA);
  const indexB = definition.pins.findIndex((pin) => pin.name === pinB);
  if (indexA < 0 || indexB < 0 || indexA === indexB) return unsupported(`${component.refdes}: these pads are not two different terminals of the part.`);
  // Solver terminal currents are positive into the terminal, so the current entering at pad A and
  // leaving at pad B is the solver's current into terminal A. Sign is checked by the unit tests.
  const value = currents[indexA];
  return { ...base, value: Number.isFinite(value) ? value : Number.NaN, unit: 'A', label: `DC current through ${component.refdes}` };
}
