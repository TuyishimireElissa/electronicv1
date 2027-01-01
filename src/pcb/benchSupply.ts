import { FOOTPRINTS } from './footprints';
import type { PcbBoard } from './model';

/**
 * The virtual laboratory bench DC power supply: its settings, its output cables and the rules that decide whether it is
 * connected to the board. Pure functions only. The electrical effect is built in `compile.ts` and solved by the existing
 * solver; this file holds no circuit.
 *
 * Model (a teaching model, not a manufacturer specification):
 * - Output range 0 to 30 V and 0 to 3 A. Voltage and current limit are set independently.
 * - Constant voltage (CV) or constant current (CC). In CC the solver lowers the output voltage until the delivered
 *   current equals the limit (`dc-source` with `currentLimit`, see `src/sim/solver.ts`).
 * - Each output lead adds `leadOhms` in series. The value is a modelling assumption, not a measured cable.
 * - No reverse-polarity protection is modelled. A reversed connection is shown as a warning, not treated as normal.
 * - The output is isolated when it is off: the source and its leads are left out of the circuit.
 * - A supply with its − cable off the board's GND net is refused, because the solver has no floating-supply model.
 */

export const BENCH_SUPPLY_MODEL = {
  maxVolts: 30,
  maxAmps: 3,
  /** Voltage and current resolution of the front-panel knobs and the keyboard steps. */
  voltStep: 0.01,
  ampStep: 0.01,
  defaultVolts: 5,
  /** A low, safe default limit. The learner raises it on purpose. */
  defaultLimitAmps: 0.1,
  /** Series resistance of each output lead, in ohms. A modelling assumption. */
  leadOhms: 0.05,
} as const;

/** The PCB terminals the output cables are plugged into. A pad element id (`component:pad`), or null when unplugged. */
export interface BenchTerminals {
  plus: string | null;
  minus: string | null;
}

export interface BenchSupplyState {
  volts: number;
  limitAmps: number;
  outputOn: boolean;
  terminals: BenchTerminals;
}

export const DEFAULT_BENCH_SUPPLY: BenchSupplyState = {
  volts: BENCH_SUPPLY_MODEL.defaultVolts,
  limitAmps: BENCH_SUPPLY_MODEL.defaultLimitAmps,
  outputOn: false,
  terminals: { plus: null, minus: null },
};

const round = (value: number, step: number): number => Math.round(value / step) * step;

export function clampVolts(value: number): number {
  if (!Number.isFinite(value)) return BENCH_SUPPLY_MODEL.defaultVolts;
  return Math.min(BENCH_SUPPLY_MODEL.maxVolts, Math.max(0, round(value, BENCH_SUPPLY_MODEL.voltStep)));
}

export function clampLimit(value: number): number {
  if (!Number.isFinite(value)) return BENCH_SUPPLY_MODEL.defaultLimitAmps;
  return Math.min(BENCH_SUPPLY_MODEL.maxAmps, Math.max(0, round(value, BENCH_SUPPLY_MODEL.ampStep)));
}

/** Whether a board element can take a supply cable: a pad of the supply header (J1) or of a test point. */
export function isSupplyTerminal(board: PcbBoard, elementId: string | null): boolean {
  if (!elementId) return false;
  const index = elementId.lastIndexOf(':');
  if (index < 0) return false;
  const componentId = elementId.slice(0, index);
  const padNumber = elementId.slice(index + 1);
  const component = board.components.find((candidate) => candidate.id === componentId);
  if (!component) return false;
  if (component.footprint !== 'header-2' && component.footprint !== 'test-point') return false;
  return FOOTPRINTS[component.footprint].pads.some((pad) => pad.number === padNumber);
}

export type BenchPolarity = 'ok' | 'reversed' | 'no-ground';

/**
 * Polarity from the nets the two cables land on. The board's reference is its net named GND.
 * − on GND is the normal connection. + on GND is a reversed connection. Neither on GND cannot be solved here.
 */
export function benchPolarity(plusNet: string | undefined, minusNet: string | undefined): BenchPolarity {
  if (minusNet === 'GND') return 'ok';
  if (plusNet === 'GND') return 'reversed';
  return 'no-ground';
}

export const BENCH_POLARITY_MESSAGE: Record<BenchPolarity, string> = {
  ok: 'Polarity normal: + on the board supply, − on GND.',
  reversed: 'Reversed polarity: the + cable is on GND and the − cable is on the supply net. The board sees a negative supply. No reverse protection is modelled.',
  'no-ground': 'The − cable must be on GND. This solver has no floating-supply model, so the output stays off until the black cable is on GND.',
};

/** What the front panel and the readouts show. Computed from the state and the board, never stored. */
export type BenchStatus = 'output-off' | 'not-connected' | 'unsupported' | 'same-net' | 'no-ground' | 'reversed' | 'cv' | 'cc';

export interface BenchLinkResult {
  /** True when the output feeds the circuit: output on, both cables on supported terminals on different nets, and grounded. */
  attached: boolean;
  status: BenchStatus;
  message: string;
  polarity: BenchPolarity | null;
}

/**
 * The link decision from the board and the supply state, with the nets the terminals land on. `netOf` returns the net
 * name of a terminal element, or undefined when it has no copper. Used by the compiler and by the front panel.
 */
export function benchLink(board: PcbBoard, state: BenchSupplyState, netOf: (elementId: string) => string | undefined): BenchLinkResult {
  const { plus, minus } = state.terminals;
  if (!plus && !minus) {
    return { attached: false, status: state.outputOn ? 'not-connected' : 'output-off', message: state.outputOn ? 'Output is on but no cable is connected to the board.' : 'Output is off.', polarity: null };
  }
  if (!plus || !minus) {
    return { attached: false, status: 'not-connected', message: 'Connect both the red (+) and the black (−) cable to the board.', polarity: null };
  }
  if (!isSupplyTerminal(board, plus) || !isSupplyTerminal(board, minus)) {
    return { attached: false, status: 'unsupported', message: 'A supply cable can only be connected to a supply header pad (J1) or a test point.', polarity: null };
  }
  const plusNet = netOf(plus);
  const minusNet = netOf(minus);
  if (!plusNet || !minusNet) {
    return { attached: false, status: 'unsupported', message: 'A cable is on a pad with no copper (lifted or missing). It cannot carry current.', polarity: null };
  }
  if (plusNet === minusNet) {
    return { attached: false, status: 'same-net', message: 'Both cables are on the same copper net. That is a short across the supply, so the output is refused.', polarity: null };
  }
  const polarity = benchPolarity(plusNet, minusNet);
  if (polarity === 'no-ground') {
    return { attached: false, status: 'no-ground', message: BENCH_POLARITY_MESSAGE['no-ground'], polarity };
  }
  if (!state.outputOn) {
    return { attached: false, status: 'output-off', message: 'Cables connected. Turn the output on to energise the board.', polarity };
  }
  return { attached: true, status: polarity === 'reversed' ? 'reversed' : 'cv', message: BENCH_POLARITY_MESSAGE[polarity], polarity };
}
