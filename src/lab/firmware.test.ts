import { describe, expect, it } from 'vitest';
import { DEFAULT_ENVIRONMENT, FIRMWARE_EXAMPLES, FirmwareMachine, runFirmwareSample } from './firmware';

describe('behavioral Arduino-like firmware runtime', () => {
  it('executes setup and loop with real GPIO and simulated time', () => {
    const snapshot = runFirmwareSample(FIRMWARE_EXAMPLES[0].code, DEFAULT_ENVIRONMENT, 1);
    expect(snapshot.error).toBeNull();
    expect(snapshot.timeMs).toBe(1000);
    expect(snapshot.digital['13']).toBe(0);
    expect(snapshot.serial).toContain('LED on');
    expect(snapshot.serial).toContain('LED off');
  });

  it('reads environmental controls through analog inputs', () => {
    const machine = new FirmwareMachine(FIRMWARE_EXAMPLES[2].code, { ...DEFAULT_ENVIRONMENT, temperatureC: 30, humidityPct: 60 });
    let snapshot = machine.runSetup();
    snapshot = machine.stepLoop();
    expect(snapshot.error).toBeNull();
    expect(snapshot.serial).toContain('Temperature: 30');
    expect(snapshot.serial).toContain('humidity: 60');
  });

  it('supports PWM, loops, and serial output', () => {
    const snapshot = runFirmwareSample(FIRMWARE_EXAMPLES[3].code, DEFAULT_ENVIRONMENT, 1);
    expect(snapshot.error).toBeNull();
    expect(snapshot.pwm['9']).toBe(255);
    // Six iterations (0, 51, 102, 153, 204, 255), each with a 250 ms delay.
    expect(snapshot.timeMs).toBe(1500);
    expect(snapshot.serialLines.length).toBeGreaterThan(1);
  });

  it('dispatches a real input interrupt when motion changes', () => {
    const machine = new FirmwareMachine(FIRMWARE_EXAMPLES[4].code, DEFAULT_ENVIRONMENT);
    machine.runSetup();
    machine.setEnvironmental({ motion: true });
    const snapshot = machine.snapshot();
    expect(snapshot.error).toBeNull();
    expect(snapshot.interruptCount).toBe(1);
    expect(snapshot.digital['13']).toBe(1);
    expect(snapshot.serial).toContain('Motion detected');
  });

  it('formats non-integer serial values with educational two-decimal precision', () => {
    const snapshot = runFirmwareSample('void setup() { Serial.begin(9600); } void loop() { Serial.println(1.23456); }', DEFAULT_ENVIRONMENT, 1);
    expect(snapshot.serial).toContain('1.23');
    expect(snapshot.serial).not.toContain('1.23456');
  });

  it('reports unsupported functions instead of executing them as JavaScript', () => {
    const machine = new FirmwareMachine('void setup() { eval("digitalWrite(13, HIGH)"); } void loop() {}');
    const snapshot = machine.runSetup();
    expect(snapshot.error).toMatch(/Unsupported function/);
    const valid = runFirmwareSample('void setup() { pinMode(13, OUTPUT); } void loop() { digitalWrite(13, HIGH); }', DEFAULT_ENVIRONMENT, 1);
    expect(valid.digital['13']).toBe(1);
  });
});
