import { PCB_METER_MODES, type PcbMeterMode } from '../pcb/measure';

/**
 * Physical layout of the 3D multimeter. Dial positions and terminals are geometry only: the mode decides
 * which measurement runs, and the measurement itself is always `readPcb` in the store. Angles are in
 * degrees on a 270° sweep, clockwise from the top, with the first mode at the left stop.
 */

export interface DialPosition {
  mode: PcbMeterMode;
  label: string;
  /** Pointer angle in degrees. */
  angleDeg: number;
}

const SWEEP_DEG = 270;

/** One dial position per instrument mode, in the instrument's own order, evenly spaced across the sweep. */
export const MULTIMETER_DIAL: DialPosition[] = PCB_METER_MODES.map((entry, index) => ({
  mode: entry.id,
  label: entry.label,
  angleDeg: -SWEEP_DEG / 2 + (index * SWEEP_DEG) / (PCB_METER_MODES.length - 1),
}));

export function dialPosition(mode: PcbMeterMode): DialPosition {
  const found = MULTIMETER_DIAL.find((item) => item.mode === mode);
  if (!found) throw new Error(`no dial position for mode ${mode}`);
  return found;
}

/**
 * Input terminals on the meter body, in millimetres from the body centre (x to the right, z towards the viewer).
 * Convention: probe A (the voltage, resistance and diode lead) goes to VΩ, probe B goes to COM.
 */
export const MULTIMETER_TERMINALS = {
  vOhm: { x: -4, z: 13 },
  com: { x: 4, z: 13 },
} as const;

/** Probe-to-terminal convention: which terminal each probe's lead attaches to. */
export const PROBE_TERMINAL = { a: 'vOhm', b: 'com' } as const;

/** Body size in millimetres (width, height, depth), used for the 3D box and tests. */
export const MULTIMETER_BODY_MM = { width: 60, height: 16, depth: 30 } as const;
