import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PC_SELECTION, INITIAL_CABLE_STATE, evaluateCable, evaluatePcAssembly, displayLines,
  keypadPosition, loadCellVoltage, repairCableWire, rtcDisplay, solveBuck, solveBoost, solveMb102,
  solveMotor, simulatedExternalReadout, simulatedSdWrite, testCableWire,
} from './models';

describe('professional peripheral and exercise models', () => {
  it('formats behavioral RTC, display, keypad, SD, and load-cell state', () => {
    expect(rtcDisplay(3661)).toBe('01:01:01');
    expect(displayLines('i2c-lcd-16x2', 'TEMP 25.0 C\nHUM 50 %')).toEqual(['TEMP 25.0 C', 'HUM 50 %']);
    expect(displayLines('tm1637-display', 'temperature 31.5')).toEqual(['31.5']);
    expect(displayLines('oled-1-3', 'HELLO\nWORLD')).toHaveLength(4);
    expect(displayLines('oled-1-3', 'HELLO\nWORLD')[0]).toContain('HELLO');
    expect(simulatedExternalReadout('rfid-1356', 'TAG-42').status).toBe('SIMULATED TAG');
    expect(simulatedExternalReadout('rfid-1356', 'TAG-42').detail).toMatch(/no RF/);
    expect(simulatedExternalReadout('sim800l-gsm', 'device').status).toBe('SIMULATED NETWORK');
    expect(keypadPosition('A')).toEqual({ row: 0, column: 3 });
    expect(keypadPosition('H')).toEqual({ row: 3, column: 4 });
    expect(keypadPosition('?')).toBeNull();
    expect(simulatedSdWrite(['a.txt'], 'new log.txt')).toContain('new_log.txt');
    expect(simulatedSdWrite(['log.txt'], 'log.txt')).toEqual(['log.txt']);
    expect(loadCellVoltage(0.5)).toBe(2.5);
  });

  it('solves motor current from the existing circuit solver', () => {
    const motor = solveMotor({ voltage: 5, resistance: 12, backEmf: 0, driverEnabled: true, pwm: 255 });
    expect(motor.outputVoltage).toBe(5);
    expect(motor.current).toBeCloseTo(5 / 12, 5);
    expect(motor.power).toBeCloseTo(25 / 12, 5);
    expect(solveMotor({ voltage: 5, resistance: 12, backEmf: 0, driverEnabled: false, pwm: 255 }).current).toBeLessThan(1e-6);
    for (const voltage of [3, 24]) {
      const rated = solveMotor({ voltage, resistance: 12, backEmf: 0, driverEnabled: true, pwm: 255 });
      expect(rated.outputVoltage).toBe(voltage);
      expect(rated.current).toBeCloseTo(voltage / 12, 5);
    }
  });

  it('checks educational power-module equations and headroom limits', () => {
    const mb = solveMb102({ inputVoltage: 9, requestedOutput: 5, loadResistance: 100 });
    expect(mb.outputVoltage).toBe(5);
    expect(mb.current).toBeCloseTo(0.05, 6);
    expect(solveMb102({ inputVoltage: 5, requestedOutput: 5, loadResistance: 100 }).regulated).toBe(false);
    const buck = solveBuck({ inputVoltage: 12, duty: 0.5, loadResistance: 10, efficiency: 0.9 });
    expect(buck.outputVoltage).toBe(6);
    expect(buck.outputCurrent).toBeCloseTo(0.6, 6);
    expect(buck.inputCurrent).toBeCloseTo((6 * 0.6) / (12 * 0.9), 6);
    const boost = solveBoost({ inputVoltage: 5, duty: 0.5, loadResistance: 10, efficiency: 0.8 });
    expect(boost.outputVoltage).toBeCloseTo(8, 6);
  });

  it('requires real compatibility evidence before simulated PC assembly passes', () => {
    const ready = evaluatePcAssembly(DEFAULT_PC_SELECTION);
    expect(ready.ready).toBe(true);
    expect(ready.boot).toContain('SIMULATED POST PASS');
    const incompatible = evaluatePcAssembly({ ...DEFAULT_PC_SELECTION, ram: 'ddr5-generic', psu: '350w-generic' });
    expect(incompatible.ready).toBe(false);
    expect(incompatible.checks.find((check) => check.id === 'memory')?.passed).toBe(false);
    expect(incompatible.boot).toContain('BLOCKED');
  });

  it('uses solver-backed cable continuity and repairs the actual wire state', () => {
    const initial = evaluateCable(INITIAL_CABLE_STATE);
    expect(initial.passed).toBe(false);
    expect(initial.incorrect).toEqual([2, 3, 6, 7]);
    expect(initial.open).toEqual([6]);
    expect(testCableWire(INITIAL_CABLE_STATE, 6).connected).toBe(false);
    expect(testCableWire(INITIAL_CABLE_STATE, 0).connected).toBe(true);
    const uncrimped = { ...INITIAL_CABLE_STATE, crimped: INITIAL_CABLE_STATE.crimped.map((value, index) => index === 0 ? false : value) };
    expect(testCableWire(uncrimped, 0).connected).toBe(false);
    let repaired = INITIAL_CABLE_STATE;
    for (const index of [2, 3, 6, 7]) repaired = repairCableWire(repaired, index);
    expect(evaluateCable(repaired).passed).toBe(true);
    expect(testCableWire(repaired, 6).value).toBeLessThan(1);
  });
});
