import { boardProbeForHole, measureBoard, type BoardMeasurement, type BreadboardState } from './breadboard';
import type { Probe } from '../sim/types';
import type { Circuit, SimulationResult } from '../sim/types';

/** Modes of the dock Multimeter. */
export type DockMeterMode = 'dcv' | 'acv' | 'dca' | 'resistance' | 'continuity' | 'diode';

/** Modes of the board's measurement model in `measureBoard`. */
type BoardMode = 'dcv' | 'resistance' | 'continuity' | 'diode' | 'current';

const BOARD_MODE: Partial<Record<DockMeterMode, BoardMode>> = {
  dcv: 'dcv',
  dca: 'current',
  resistance: 'resistance',
  continuity: 'continuity',
  diode: 'diode',
};

/** Whether the breadboard bench models this dock mode. AC voltage is not modelled on the board. */
export function boardSupportsMode(mode: DockMeterMode): boolean {
  return mode in BOARD_MODE;
}

/**
 * Reads the dock Multimeter's current mode from the two probe holes on the breadboard.
 * Every value comes from the same board netlist and DC solution that the workbench uses.
 * Unsupported modes return NaN with a warning rather than an invented number.
 */
export function readBoardProbes(
  board: BreadboardState,
  circuit: Circuit,
  simulation: SimulationResult | null,
  mode: DockMeterMode,
  holeA: string | null,
  holeB: string | null,
): BoardMeasurement {
  const boardMode = BOARD_MODE[mode];
  if (!boardMode) {
    return {
      value: Number.NaN,
      unit: 'V',
      label: 'AC voltage',
      warning: 'AC voltage is not modelled on the breadboard bench. Use the Studio schematic for AC measurements.',
    };
  }
  if (!holeA || !holeB) {
    return { value: Number.NaN, unit: boardMode === 'current' ? 'A' : boardMode === 'dcv' || boardMode === 'diode' ? 'V' : 'Ω', label: 'Place both probes', warning: 'Choose Probe A and Probe B on the Breadboard workbench (Probe tools), then return here.' };
  }
  if (!simulation && boardMode !== 'resistance' && boardMode !== 'continuity' && boardMode !== 'diode') {
    return { value: Number.NaN, unit: 'V', label: 'Waiting for solver', warning: 'The breadboard solver has not produced a result for this board.' };
  }
  return measureBoard(board, circuit, simulation as SimulationResult, boardMode, holeA, holeB);
}

/** Maps the two board probe holes onto circuit probes, so circuit instruments (LCR, etc.) can measure the board. */
export function boardProbePair(
  board: BreadboardState,
  circuit: Circuit,
  holeA: string | null,
  holeB: string | null,
): { a: Probe | null; b: Probe | null } {
  return {
    a: holeA ? boardProbeForHole(board, circuit, holeA) : null,
    b: holeB ? boardProbeForHole(board, circuit, holeB) : null,
  };
}
