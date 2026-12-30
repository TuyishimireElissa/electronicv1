import { describe, expect, it } from 'vitest';
import { DEFAULT_ENVIRONMENT, FIRMWARE_EXAMPLES, FirmwareMachine, runFirmwareSample } from './firmware';
import { BOARD_PROFILES } from './boards';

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

  it('uses board-specific maps without silently substituting the Uno pinout', () => {
    const mega = runFirmwareSample('void setup() { pinMode(13, OUTPUT); analogWrite(44, 128); Serial.println(analogRead(A15)); } void loop() {}', DEFAULT_ENVIRONMENT, 1, BOARD_PROFILES.mega);
    expect(mega.error).toBeNull();
    expect(mega.pwm['44']).toBe(128);
    const esp32 = runFirmwareSample('void setup() { pinMode(23, OUTPUT); analogWrite(18, 100); Serial.println(analogRead(A7)); } void loop() {}', DEFAULT_ENVIRONMENT, 1, BOARD_PROFILES.esp32);
    expect(esp32.error).toBeNull();
    expect(esp32.pwm['18']).toBe(100);
    const unsupported = runFirmwareSample('void setup() { analogWrite(9, 100); } void loop() {}', DEFAULT_ENVIRONMENT, 1, BOARD_PROFILES.esp32);
    expect(unsupported.error).toMatch(/not supported.*behavioral pwm map/);
    const esp8266 = runFirmwareSample('void setup() { Serial.println(analogRead(A1)); } void loop() {}', DEFAULT_ENVIRONMENT, 1, BOARD_PROFILES.wemos);
    expect(esp8266.error).toMatch(/not supported|Unknown identifier/);
    const numericAnalog = runFirmwareSample('void setup() { Serial.println(analogRead(0)); } void loop() {}', { ...DEFAULT_ENVIRONMENT, distanceCm: 100 }, 1, BOARD_PROFILES.esp32);
    expect(numericAnalog.error).toBeNull();
    expect(numericAnalog.serial).toContain('4095');
    const unsupportedAnalog = runFirmwareSample('void setup() { Serial.println(analogRead(1)); } void loop() {}', DEFAULT_ENVIRONMENT, 1, BOARD_PROFILES.wemos);
    expect(unsupportedAnalog.error).toMatch(/not supported.*behavioral analog map/);
    const digitalZero = runFirmwareSample('void setup() { pinMode(0, OUTPUT); digitalWrite(0, HIGH); } void loop() {}', DEFAULT_ENVIRONMENT, 1, BOARD_PROFILES.esp32);
    expect(digitalZero.error).toBeNull();
    expect(digitalZero.digital['0']).toBe(1);
    const esp8266Aliases = runFirmwareSample('void setup() { pinMode(2, OUTPUT); digitalWrite(2, HIGH); analogWrite(5, 100); Serial.println(D1); } void loop() {}', DEFAULT_ENVIRONMENT, 1, BOARD_PROFILES.wemos);
    expect(esp8266Aliases.error).toBeNull();
    expect(esp8266Aliases.digital.D4).toBe(1);
    expect(esp8266Aliases.pwm.D1).toBe(100);
    expect(esp8266Aliases.serial).toContain('D1');
    const unsupportedD0Pwm = runFirmwareSample('void setup() { analogWrite(D0, 100); } void loop() {}', DEFAULT_ENVIRONMENT, 1, BOARD_PROFILES.wemos);
    expect(unsupportedD0Pwm.error).toMatch(/not supported.*behavioral pwm map/);
  });

  it('uses A0 as the single demonstrated distance channel on shared-ADC ESP8266 profiles', () => {
    const snapshot = runFirmwareSample('void setup() { Serial.println(analogRead(A0)); } void loop() {}', { ...DEFAULT_ENVIRONMENT, distanceCm: 100, temperatureC: 125 }, 1, BOARD_PROFILES.wemos);
    expect(snapshot.error).toBeNull();
    expect(snapshot.serial).toContain('1023');
  });

  it('reports unsupported functions instead of executing them as JavaScript', () => {
    const machine = new FirmwareMachine('void setup() { eval("digitalWrite(13, HIGH)"); } void loop() {}');
    const snapshot = machine.runSetup();
    expect(snapshot.error).toMatch(/Unsupported function/);
    const valid = runFirmwareSample('void setup() { pinMode(13, OUTPUT); } void loop() { digitalWrite(13, HIGH); }', DEFAULT_ENVIRONMENT, 1);
    expect(valid.digital['13']).toBe(1);
  });
});
