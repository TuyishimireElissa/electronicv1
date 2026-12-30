import { describe, expect, it } from 'vitest';
import { BOARD_IDS, BOARD_PROFILES } from './boards';
import { DEFAULT_ENVIRONMENT, FirmwareMachine, runFirmwareSample } from './firmware';

const literal = (pin: string) => /^\d+$/.test(pin) ? pin : JSON.stringify(pin);

describe('declared behavioral board profiles', () => {
  it.each(BOARD_IDS)('%s supports its declared GPIO, PWM, analog, and ADC limit', (id) => {
    const profile = BOARD_PROFILES[id];
    const digital = profile.digitalPins[0];
    const pwm = profile.pwmPins[0];
    const analog = profile.analogPins[0];
    expect(digital).toBeDefined();
    expect(pwm).toBeDefined();
    expect(analog).toBeDefined();
    const maximum = 2 ** profile.adcBits - 1;
    const machine = new FirmwareMachine(`void setup() { pinMode(${literal(digital)}, OUTPUT); analogWrite(${literal(pwm)}, 100); Serial.println(analogRead(${literal(analog)})); } void loop() {}`, DEFAULT_ENVIRONMENT, profile);
    machine.setAnalogInput(analog, maximum + 1000);
    const snapshot = machine.runSetup();
    expect(snapshot.error).toBeNull();
    expect(snapshot.pwm[pwm]).toBe(100);
    expect(snapshot.serial).toContain(String(maximum));
    expect(profile.reference).toMatch(/https?:\/\//);
  });

  it.each(BOARD_IDS)('%s rejects a digital pin without declared PWM support', (id) => {
    const profile = BOARD_PROFILES[id];
    const unsupported = profile.digitalPins.find((pin) => !profile.pwmPins.includes(pin));
    expect(unsupported).toBeDefined();
    const snapshot = runFirmwareSample(`void setup() { analogWrite(${literal(unsupported!)}, 100); } void loop() {}`, DEFAULT_ENVIRONMENT, 1, profile);
    expect(snapshot.error).toMatch(/not supported.*behavioral pwm map/);
  });

  it.each(['wemos', 'nodemcu'] as const)('%s accepts every declared raw GPIO alias', (id) => {
    const profile = BOARD_PROFILES[id];
    for (const [alias, canonical] of Object.entries(profile.pinAliases ?? {})) {
      const snapshot = runFirmwareSample(`void setup() { pinMode(${literal(alias)}, OUTPUT); digitalWrite(${literal(alias)}, HIGH); } void loop() {}`, DEFAULT_ENVIRONMENT, 1, profile);
      expect(snapshot.error, `${alias} → ${canonical}`).toBeNull();
      expect(snapshot.digital[canonical], `${alias} → ${canonical}`).toBe(1);
    }
  });

  it.each(BOARD_IDS.filter((id) => BOARD_PROFILES[id].analogAliasBase !== null))('%s accepts its declared numeric analog aliases', (id) => {
    const profile = BOARD_PROFILES[id];
    const base = profile.analogAliasBase!;
    const numericPin = base + profile.analogPins.length - 1;
    const snapshot = runFirmwareSample(`void setup() { Serial.println(analogRead(${numericPin})); } void loop() {}`, DEFAULT_ENVIRONMENT, 1, profile);
    expect(snapshot.error).toBeNull();
  });

  it.each(BOARD_IDS)('%s rejects an undeclared analog alias', (id) => {
    const snapshot = runFirmwareSample('void setup() { Serial.println(analogRead(A99)); } void loop() {}', DEFAULT_ENVIRONMENT, 1, BOARD_PROFILES[id]);
    expect(snapshot.error).toMatch(/not supported.*behavioral analog map/);
  });
});
