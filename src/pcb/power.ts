import type { PcbBoard } from './model';

/**
 * One power-state model for the PCB bench and the PCB missions. Pure functions only.
 *
 * - Supply: the board's 5 V supply (J1) is connected or disconnected. Connected means energised.
 * - Stored charge: a board with capacitors keeps charge after the supply is disconnected, until it is discharged.
 *
 * Passive meter modes (resistance, continuity, diode) inject the meter's own test signal. They are allowed only
 * when the board is isolated: de-energised with no stored charge. Every other state refuses them with a reason.
 * The rule is the same on the bench and in a mission, so a reading never comes from a hidden circuit.
 */

export type ChargeState = 'charged' | 'discharged';

export interface PowerState {
  supplyConnected: boolean;
  /** Only meaningful when the board has storage (a capacitor). */
  charge: ChargeState;
}

/** Displayed power status. `isolated` is the only state where passive readings are allowed. */
export type PowerStatus = 'energised' | 'isolated-charged' | 'isolated';

export const POWER_STATUS_LABEL: Record<PowerStatus, string> = {
  energised: 'Energised · supply connected',
  'isolated-charged': 'Isolated · stored charge',
  isolated: 'Isolated · de-energised, discharged',
};

export const ENERGISED_REFUSAL = 'Energised: disconnect the 5 V supply (J1) first. Resistance, continuity and diode readings are refused while the board is energised.';
export const CHARGED_REFUSAL = 'Stored charge: discharge the capacitors first (Discharge button). Resistance, continuity and diode readings are refused while charge is stored.';

/** Whether the board has any element that can store charge. Currently capacitors only. */
export function boardHasStorage(board: PcbBoard): boolean {
  return board.components.some((component) => component.part?.type === 'capacitor');
}

/** Charge after the supply state changes. Connecting the supply charges storage. Disconnecting keeps the charge. */
export function chargeAfterSupply(supplyConnected: boolean, previous: ChargeState): ChargeState {
  return supplyConnected ? 'charged' : previous;
}

export function powerStatus(state: PowerState, hasStorage: boolean): PowerStatus {
  if (state.supplyConnected) return 'energised';
  if (hasStorage && state.charge === 'charged') return 'isolated-charged';
  return 'isolated';
}

/** The reason passive readings are refused, or null when they are allowed. */
export function passiveRefusal(state: PowerState, hasStorage: boolean): string | null {
  const status = powerStatus(state, hasStorage);
  if (status === 'energised') return ENERGISED_REFUSAL;
  if (status === 'isolated-charged') return CHARGED_REFUSAL;
  return null;
}
