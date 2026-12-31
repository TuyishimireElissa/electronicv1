import { describe, expect, it } from 'vitest';
import {
  PULLDOWN_OHMS, SWITCH_DRILL_STORAGE_KEY, buildSwitchCircuit, challengeStatus, emptySwitchProgress, loadSwitchProgress,
  recordChallengeAttempt, sanitizeSwitchProgress, saveSwitchProgress, solveSwitchStage, type SwitchStageInput,
} from './switchStage';

const base: SwitchStageInput = { device: 'npn-2n2222a', supplyVoltage: 5, loadResistance: 100, driveVoltage: 5, driveResistance: 4700, pressed: true };
const solve = (patch: Partial<SwitchStageInput>) => solveSwitchStage({ ...base, ...patch });

class MemoryStorage {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

describe('transistor and MOSFET switching stage (solver-backed)', () => {
  it('builds a netlist with the push button and pull-down that the readings depend on', () => {
    const circuit = buildSwitchCircuit(base);
    const types = circuit.components.map((component) => component.type);
    expect(types).toEqual(expect.arrayContaining(['dc-source', 'resistor', 'bjt-npn', 'switch']));
    const pulldown = circuit.components.find((component) => component.id === 'rpd');
    expect(pulldown?.params.resistance).toBe(PULLDOWN_OHMS);
    expect(circuit.components.find((component) => component.id === 'push')?.params.closed).toBe(true);
  });

  it('saturates the 2N2222A-style load with a strong base drive and a small channel drop', () => {
    const result = solve({ driveResistance: 1000 });
    expect(result.region).toBe('saturated');
    expect(result.channelVoltage).toBeLessThan(0.25);
    expect(result.loadCurrent).toBeGreaterThan(0.045);
    expect(result.loadCurrent).toBeLessThan(0.05);
  });

  it('keeps the load current consistent with the transistor gain and Early effect in the active region', () => {
    // Analytic check: Ic = beta * Ib * (1 + Vce / Va), with beta 150 and Va 100 V from the preset.
    const result = solve({ driveVoltage: 1, driveResistance: 10000 });
    expect(result.region).toBe('active');
    const predicted = 150 * result.controlCurrent * (1 + result.channelVoltage / 100);
    expect(Math.abs(result.loadCurrent - predicted) / predicted).toBeLessThan(0.02);
  });

  it('separates the drive-resistor current from the base current by the pull-down share', () => {
    // The emitter is the ground net, so the base voltage equals Vbe. The pull-down carries Vbe / RPD.
    const result = solve({ driveResistance: 4700 });
    expect(result.controlVoltage).toBeGreaterThan(0.5);
    expect(result.driveCurrent - result.controlCurrent).toBeCloseTo(result.controlVoltage / PULLDOWN_OHMS, 9);
    expect(result.controlCurrent).toBeGreaterThan(0);
  });

  it('switches off when the push button is released, leaving the load at the supply voltage', () => {
    const result = solve({ pressed: false });
    expect(result.region).toBe('off');
    expect(Math.abs(result.controlCurrent)).toBeLessThan(1e-9);
    expect(result.outputVoltage).toBeCloseTo(5, 3);
    expect(result.hint).toMatch(/push button is released/);
  });

  it('models the MOSFET gate as insulated and reads the pull-down divider on the gate', () => {
    // The gate sits at Vin × RPD / (RB + RPD) = 5 × 10k / 11k.
    const result = solve({ device: 'nmos-irf3710', driveVoltage: 5, driveResistance: 1000 });
    expect(result.controlCurrent).toBe(0);
    expect(result.controlVoltage).toBeCloseTo(5 * PULLDOWN_OHMS / (1000 + PULLDOWN_OHMS), 2);
    expect(result.region).toBe('ohmic');
    expect(result.channelVoltage).toBeLessThan(1.5);
  });

  it('keeps the MOSFET off below threshold and reports the constant-current region at a low load', () => {
    expect(solve({ device: 'nmos-irf3710', driveVoltage: 1, driveResistance: 1000 }).region).toBe('off');
    expect(solve({ device: 'nmos-irf3710', loadResistance: 10, driveVoltage: 5, driveResistance: 1000 }).region).toBe('constant-current');
  });

  it('clamps invalid input so the solver never receives a value the readout does not show', () => {
    const result = solve({ supplyVoltage: Number.NaN, loadResistance: 1e9, driveVoltage: 99, driveResistance: -4 });
    const circuit = buildSwitchCircuit({ ...base, supplyVoltage: Number.NaN, loadResistance: 1e9, driveVoltage: 99, driveResistance: -4 });
    expect(circuit.components.find((component) => component.id === 'vcc')?.params.voltage).toBe(5);
    expect(circuit.components.find((component) => component.id === 'load')?.params.resistance).toBe(10000);
    expect(circuit.components.find((component) => component.id === 'vdrv')?.params.voltage).toBe(12);
    expect(circuit.components.find((component) => component.id === 'rb')?.params.resistance).toBe(100);
    expect(Number.isFinite(result.loadCurrent)).toBe(true);
  });
});

describe('switch drill challenge and saved progress', () => {
  it('passes the advanced challenge only when saturated with base current within 1 mA', () => {
    expect(challengeStatus(solve({ driveResistance: 4700 })).passed).toBe(true);
    expect(challengeStatus(solve({ driveResistance: 1000 })).passed).toBe(false);
    expect(challengeStatus(solve({ device: 'nmos-irf3710', driveResistance: 1000 })).applicable).toBe(false);
  });

  it('keeps the lowest passing base current as the saved best and never regresses it', () => {
    let progress = emptySwitchProgress();
    progress = recordChallengeAttempt(progress, solve({ driveResistance: 1000 }));
    expect(progress.attempts).toBe(1);
    expect(progress.completed).toBe(false);
    progress = recordChallengeAttempt(progress, solve({ driveResistance: 10000, driveVoltage: 5 }));
    progress = recordChallengeAttempt(progress, solve({ driveResistance: 4700 }));
    expect(progress.completed).toBe(true);
    expect(progress.bestControlMicroamps).not.toBeNull();
    expect(progress.bestControlMicroamps!).toBeLessThanOrEqual(1000);
    const later = recordChallengeAttempt(progress, solve({ driveResistance: 3300 }));
    expect(later.bestControlMicroamps!).toBeLessThanOrEqual(progress.bestControlMicroamps!);
  });

  it('ignores MOSFET attempts for the bipolar challenge', () => {
    const progress = emptySwitchProgress();
    expect(recordChallengeAttempt(progress, solve({ device: 'nmos-irf3710' }))).toEqual(progress);
  });

  it('rejects corrupt stored progress rather than trusting it', () => {
    expect(sanitizeSwitchProgress(null)).toEqual(emptySwitchProgress());
    expect(sanitizeSwitchProgress({ version: 2, attempts: 3 })).toEqual(emptySwitchProgress());
    expect(sanitizeSwitchProgress({ version: 1, attempts: -4, completed: true, bestControlMicroamps: null })).toEqual({ version: 1, attempts: 0, completed: false, bestControlMicroamps: null });
    expect(sanitizeSwitchProgress({ version: 1, attempts: 2, completed: true, bestControlMicroamps: 850 })).toEqual({ version: 1, attempts: 2, completed: true, bestControlMicroamps: 850 });
  });

  it('round-trips progress through storage and recovers from unreadable storage', () => {
    const storage = new MemoryStorage();
    const progress = { version: 1 as const, attempts: 2, completed: true, bestControlMicroamps: 870.5 };
    saveSwitchProgress(progress, storage);
    expect(storage.getItem(SWITCH_DRILL_STORAGE_KEY)).toContain('870.5');
    expect(loadSwitchProgress(storage)).toEqual(progress);
    storage.setItem(SWITCH_DRILL_STORAGE_KEY, '{not json');
    expect(loadSwitchProgress(storage)).toEqual(emptySwitchProgress());
    expect(loadSwitchProgress(undefined)).toEqual(emptySwitchProgress());
  });
});
