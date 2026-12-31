import type { SimulationResult } from '../sim/types';
import type { PcbCompiled } from './compile';
import { readPcb, type PcbMeterMode, type PcbReading, type ReadOptions } from './measure';
import type { PcbBoard } from './model';

/**
 * The meter's lead state, checked before any measurement. A lead must be plugged into its required socket and its
 * probe must touch a board element. Only then does the existing board meter, `readPcb`, compute the reading, so the
 * instrument never uses a second calculation. The sockets are VΩ for the red lead (A) and COM for the black lead (B)
 * in every mode. This model has no separate current socket, so DC current uses the same two sockets.
 */

export type LeadSocket = 'vOhm' | 'com';
export type LeadKey = 'a' | 'b';

export interface LeadInput {
  /** The socket the lead is plugged into, or null when unplugged. */
  socket: LeadSocket | null;
  /** The board element the probe touches, or null when the tip is in the air. */
  contact: string | null;
}

export interface MeterInput {
  a: LeadInput;
  b: LeadInput;
}

/**
 * `reading`: a value (or OL) is shown. `lead`: a lead is unplugged or in the wrong socket. `contact`: a probe touches
 * nothing. `refused`: the meter state is not allowed (for example, resistance on an energised board).
 */
export type MeterStatus = 'reading' | 'lead' | 'contact' | 'refused';

export interface MeterOutcome extends PcbReading {
  status: MeterStatus;
}

const SOCKET_NAME: Record<LeadSocket, string> = { vOhm: 'VΩ', com: 'COM' };
const LEAD_NAME: Record<LeadKey, string> = { a: 'Red lead (probe A)', b: 'Black lead (probe B)' };
const REQUIRED_SOCKET: Record<LeadKey, LeadSocket> = { a: 'vOhm', b: 'com' };

function leadProblem(key: LeadKey, lead: LeadInput): string | null {
  const required = REQUIRED_SOCKET[key];
  if (lead.socket === null) return `${LEAD_NAME[key]} is unplugged. Plug it into ${SOCKET_NAME[required]}.`;
  if (lead.socket !== required) {
    return `${LEAD_NAME[key]} is in ${SOCKET_NAME[lead.socket]}. Move it to ${SOCKET_NAME[required]}.`;
  }
  return null;
}

export function readMeter(
  board: PcbBoard,
  compiled: PcbCompiled,
  simulation: SimulationResult | null,
  mode: PcbMeterMode,
  input: MeterInput,
  options: ReadOptions = {},
): MeterOutcome {
  const unit = mode === 'dcv' || mode === 'diode' ? 'V' : mode === 'current' ? 'A' : 'Ω';
  for (const key of ['a', 'b'] as const) {
    const problem = leadProblem(key, input[key]);
    if (problem) return { value: Number.NaN, unit, label: 'Lead check', warning: problem, status: 'lead' };
  }
  for (const key of ['a', 'b'] as const) {
    if (input[key].contact === null) {
      return {
        value: Number.NaN,
        unit,
        label: 'No contact',
        warning: `${key === 'a' ? 'Probe A' : 'Probe B'} is not touching a point: no electrical contact. Move the tip onto a pad, test point, track or via.`,
        status: 'contact',
      };
    }
  }
  const reading = readPcb(board, compiled, simulation, mode, input.a.contact, input.b.contact, options);
  const status: MeterStatus = Number.isNaN(reading.value) ? 'refused' : 'reading';
  return { ...reading, status };
}
