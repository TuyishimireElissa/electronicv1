import { measureVoltage } from '../sim/measurements';
import { simulateCircuit } from '../sim/solver';
import type { Circuit, CircuitComponent, Probe } from '../sim/types';

/**
 * Transistor and MOSFET switching stage. Every reading comes from the shared
 * DC solver on a real netlist: supply, load resistor, transistor, drive
 * resistor, momentary push button, and base/gate pull-down. The device presets
 * are generic educational settings, not manufacturer datasheet models.
 */

export type SwitchDevice = 'npn-2n2222a' | 'npn-2n3904' | 'nmos-irf3710';

export interface SwitchDevicePreset {
  id: SwitchDevice;
  label: string;
  type: 'bjt-npn' | 'mosfet-n';
  params: Record<string, number>;
  note: string;
}

export const SWITCH_DEVICE_PRESETS: SwitchDevicePreset[] = [
  {
    id: 'npn-2n2222a', label: '2N2222A-style NPN (generic preset)', type: 'bjt-npn',
    params: { beta: 150, saturation: 0.2, earlyVoltage: 100, temperature: 25 },
    note: 'Generic NPN preset with an assumed current gain of 150. It is not the 2N2222A datasheet; package, variant, and ratings are not applied.',
  },
  {
    id: 'npn-2n3904', label: '2N3904-style NPN (generic preset)', type: 'bjt-npn',
    params: { beta: 100, saturation: 0.2, earlyVoltage: 100, temperature: 25 },
    note: 'Generic NPN preset with an assumed current gain of 100. It is not the 2N3904 datasheet.',
  },
  {
    id: 'nmos-irf3710', label: 'IRF3710-style N-MOSFET (generic preset)', type: 'mosfet-n',
    params: { threshold: 2, transconductance: 0.02, channelLengthModulation: 0.01 },
    note: 'Generic square-law preset with a 2 V threshold and 20 mA/V². It is not the IRF3710 datasheet; RDS(on), switching speed, and thermal limits are not modeled.',
  },
];

export interface SwitchStageInput {
  device: SwitchDevice;
  supplyVoltage: number;
  loadResistance: number;
  driveVoltage: number;
  driveResistance: number;
  pressed: boolean;
}

export type SwitchRegion = 'off' | 'active' | 'saturated' | 'ohmic' | 'constant-current';

export interface SwitchStageResult {
  device: SwitchDevice;
  region: SwitchRegion;
  regionLabel: string;
  /** Base-emitter or gate-source voltage. */
  controlVoltage: number;
  /** Current through the drive resistor, including any pull-down share. */
  driveCurrent: number;
  /** Current that enters the base; a MOSFET gate draws none in this model. */
  controlCurrent: number;
  /** Load current through the load resistor. */
  loadCurrent: number;
  /** Collector or drain voltage. */
  outputVoltage: number;
  /** Collector-emitter or drain-source voltage. */
  channelVoltage: number;
  hint: string;
}

/** Base or gate pull-down. It keeps the control terminal low when the push button is released. */
export const PULLDOWN_OHMS = 10000;

const clamp = (value: number, min: number, max: number, fallback: number) => (Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback);

export function presetFor(device: SwitchDevice): SwitchDevicePreset {
  return SWITCH_DEVICE_PRESETS.find((preset) => preset.id === device) ?? SWITCH_DEVICE_PRESETS[0]!;
}

/** The netlist is built from the clamped input so the drill can never show a value the solver did not see. */
export function buildSwitchCircuit(input: SwitchStageInput): Circuit {
  const preset = presetFor(input.device);
  const bjt = preset.type === 'bjt-npn';
  const component = (id: string, refdes: string, type: CircuitComponent['type'], params: Record<string, number | boolean>): CircuitComponent =>
    ({ id, refdes, type, x: 0, y: 0, rotation: 0, params });
  const wire = (id: string, fromId: string, fromPin: string, toId: string, toPin: string) =>
    ({ id, from: { componentId: fromId, pin: fromPin }, to: { componentId: toId, pin: toPin } });
  return {
    id: 'switch-stage', name: 'Transistor switching stage',
    components: [
      component('vcc', 'VCC', 'dc-source', { voltage: clamp(input.supplyVoltage, 0, 24, 5), enabled: true, currentLimit: 0 }),
      component('load', 'RL', 'resistor', { resistance: clamp(input.loadResistance, 1, 10000, 100) }),
      component('q', 'Q1', preset.type, preset.params),
      component('vdrv', 'VIN', 'dc-source', { voltage: clamp(input.driveVoltage, 0, 12, 0), enabled: true, currentLimit: 0 }),
      component('push', 'S1', 'switch', { closed: Boolean(input.pressed), resistance: 0.05, period: 0, duty: 50, phase: 0 }),
      component('rb', 'RB', 'resistor', { resistance: clamp(input.driveResistance, 100, 1000000, 10000) }),
      component('rpd', 'RPD', 'resistor', { resistance: PULLDOWN_OHMS }),
    ],
    wires: [
      wire('w-supply-load', 'vcc', '+', 'load', '1'),
      wire('w-load-channel', 'load', '2', 'q', bjt ? 'C' : 'D'),
      wire('w-channel-ground', 'q', bjt ? 'E' : 'S', 'vcc', '-'),
      wire('w-drive-push', 'vdrv', '+', 'push', '1'),
      wire('w-push-rb', 'push', '2', 'rb', '1'),
      wire('w-rb-control', 'rb', '2', 'q', bjt ? 'B' : 'G'),
      wire('w-pulldown', 'rpd', '1', 'q', bjt ? 'B' : 'G'),
      wire('w-pulldown-ground', 'rpd', '2', 'vcc', '-'),
      wire('w-drive-ground', 'vdrv', '-', 'vcc', '-'),
    ],
  };
}

export function solveSwitchStage(input: SwitchStageInput): SwitchStageResult {
  const preset = presetFor(input.device);
  const bjt = preset.type === 'bjt-npn';
  const circuit = buildSwitchCircuit(input);
  const result = simulateCircuit(circuit, { analysis: 'dc' });
  const ground: Probe = { componentId: 'vcc', pin: '-' };
  const volts = (componentId: string, pin: string) => measureVoltage(result, circuit, { componentId, pin }, ground).value;
  const loadResistance = clamp(input.loadResistance, 1, 10000, 100);
  const driveResistance = clamp(input.driveResistance, 100, 1000000, 10000);

  const outputVoltage = volts('load', '2');
  const supplyAtLoad = volts('load', '1');
  const loadCurrent = (supplyAtLoad - outputVoltage) / loadResistance;
  const controlVoltage = volts('q', bjt ? 'B' : 'G') - volts('q', bjt ? 'E' : 'S');
  const driveCurrent = (volts('rb', '1') - volts('rb', '2')) / driveResistance;
  // The pull-down RPD carries V(base)/RPD, so the base receives only the rest. A MOSFET gate is insulated and draws none.
  const controlCurrent = bjt ? driveCurrent - volts('q', 'B') / PULLDOWN_OHMS : 0;
  const channelVoltage = volts('q', bjt ? 'C' : 'D') - volts('q', bjt ? 'E' : 'S');

  const threshold = bjt ? 0.5 : preset.params.threshold ?? 2;
  let region: SwitchRegion;
  let regionLabel: string;
  if (bjt ? controlCurrent < 1e-6 : controlVoltage < threshold) {
    region = 'off'; regionLabel = 'Off (cutoff)';
  } else if (bjt) {
    if (channelVoltage <= (preset.params.saturation ?? 0.2) + 0.05) { region = 'saturated'; regionLabel = 'Saturated (fully on)'; }
    else { region = 'active'; regionLabel = 'Active (partly on)'; }
  } else if (channelVoltage < controlVoltage - threshold) {
    region = 'ohmic'; regionLabel = 'Ohmic (fully on, channel acts as a resistance)';
  } else {
    region = 'constant-current'; regionLabel = 'Constant-current (partly on)';
  }

  const hint = region === 'off'
    ? (input.pressed
      ? (bjt ? 'Almost no base current flows, so the base-emitter junction is not yet forward-biased (about 0.5–0.6 V is needed). Raise the drive voltage or lower the base resistor.' : 'The gate is below threshold. Raise the drive voltage.')
      : 'The push button is released, so the pull-down holds the control terminal low. Press the button to drive the switch.')
    : region === 'active' || region === 'constant-current'
      ? 'The device conducts but the load is not fully on. Lower the base or gate resistor, or raise the drive voltage, to finish switching.'
      : 'The load receives nearly the full supply. The device is a switch: the channel drop is small.';

  return {
    device: input.device, region, regionLabel,
    controlVoltage, driveCurrent, controlCurrent, loadCurrent, outputVoltage, channelVoltage, hint,
  };
}

export const SWITCH_CHALLENGE = {
  id: 'saturate-with-1ma',
  title: 'Advanced challenge: fully on with at most 1 mA of drive',
  maxControlCurrent: 0.001,
} as const;

/** The challenge applies to bipolar presets only: a MOSFET gate draws no current in this model, so the test would be trivial. */
export function challengeStatus(result: SwitchStageResult): { applicable: boolean; passed: boolean; note: string } {
  if (presetFor(result.device).type !== 'bjt-npn') {
    return { applicable: false, passed: false, note: 'The challenge uses base current, so it applies to the bipolar presets. A MOSFET gate draws no current in this model.' };
  }
  const passed = result.region === 'saturated' && result.controlCurrent <= SWITCH_CHALLENGE.maxControlCurrent;
  return {
    applicable: true, passed,
    note: passed ? 'Passed: saturated with base current within the limit.' : `Needs saturation with base current at most ${SWITCH_CHALLENGE.maxControlCurrent * 1000} mA.`,
  };
}

export interface SwitchDrillProgress {
  version: 1;
  attempts: number;
  completed: boolean;
  /** Lowest base current, in microamps, at which the challenge was passed. */
  bestControlMicroamps: number | null;
}

export const SWITCH_DRILL_STORAGE_KEY = 'eml:switch-drill-v1';

export function emptySwitchProgress(): SwitchDrillProgress {
  return { version: 1, attempts: 0, completed: false, bestControlMicroamps: null };
}

/** Validates stored progress; anything unexpected resets to an empty record rather than trusting it. */
export function sanitizeSwitchProgress(value: unknown): SwitchDrillProgress {
  if (!value || typeof value !== 'object') return emptySwitchProgress();
  const record = value as Record<string, unknown>;
  if (record.version !== 1) return emptySwitchProgress();
  const attempts = Number.isInteger(record.attempts) && (record.attempts as number) >= 0 ? record.attempts as number : 0;
  const best = typeof record.bestControlMicroamps === 'number' && Number.isFinite(record.bestControlMicroamps) && record.bestControlMicroamps >= 0
    ? record.bestControlMicroamps : null;
  return { version: 1, attempts, completed: best !== null && record.completed === true, bestControlMicroamps: best };
}

/** Records a challenge attempt. The best result is the lowest passing base current, so progress never regresses. */
export function recordChallengeAttempt(progress: SwitchDrillProgress, result: SwitchStageResult): SwitchDrillProgress {
  const status = challengeStatus(result);
  if (!status.applicable) return progress;
  const next: SwitchDrillProgress = { ...progress, attempts: progress.attempts + 1 };
  if (!status.passed) return next;
  const microamps = Math.round(result.controlCurrent * 1e6 * 10) / 10;
  const best = progress.bestControlMicroamps === null ? microamps : Math.min(progress.bestControlMicroamps, microamps);
  return { ...next, completed: true, bestControlMicroamps: best };
}

export function loadSwitchProgress(storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): SwitchDrillProgress {
  try {
    const raw = storage?.getItem(SWITCH_DRILL_STORAGE_KEY);
    return raw ? sanitizeSwitchProgress(JSON.parse(raw)) : emptySwitchProgress();
  } catch {
    return emptySwitchProgress();
  }
}

export function saveSwitchProgress(progress: SwitchDrillProgress, storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): void {
  try { storage?.setItem(SWITCH_DRILL_STORAGE_KEY, JSON.stringify(progress)); } catch { /* storage may be full or blocked; the drill still works */ }
}
