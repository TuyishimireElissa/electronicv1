export type BoardId = 'uno' | 'nano' | 'mega' | 'leonardo' | 'micro' | 'esp32' | 'wemos' | 'nodemcu';

export interface BoardProfile {
  id: BoardId;
  name: string;
  family: 'Arduino' | 'ESP32' | 'ESP8266';
  logicVoltage: string;
  adcBits: number;
  /** Numeric pins are normalized to strings without a D prefix. */
  digitalPins: string[];
  analogPins: string[];
  pwmPins: string[];
  interruptPins: string[];
  motionPin: string;
  /** Numeric values in this range are treated as analog aliases. */
  analogAliasBase: number | null;
  /** Optional silkscreen/raw-GPIO aliases; keys and values are uppercase canonical pins. */
  pinAliases?: Record<string, string>;
  environmentalPins: { distance: string; temperature: string; humidity: string; light: string; load: string; motion: string };
  reference: string;
  limitations: string;
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => String(from + index));
const analog = (count: number) => Array.from({ length: count }, (_, index) => `A${index}`);
const standardEnvironment = { distance: 'A0', temperature: 'A1', humidity: 'A2', light: 'A3', load: 'A4', motion: 'A5' };

const unoDigital = range(0, 13);
const unoPwm = ['3', '5', '6', '9', '10', '11'];
const esp8266Digital = [...range(0, 8).map((pin) => `D${pin}`), 'TX', 'RX'];
const esp8266Pwm = range(1, 8).map((pin) => `D${pin}`);
const esp8266PinAliases: Record<string, string> = {
  '16': 'D0', GPIO16: 'D0', '5': 'D1', GPIO5: 'D1', '4': 'D2', GPIO4: 'D2',
  '0': 'D3', GPIO0: 'D3', '2': 'D4', GPIO2: 'D4', '14': 'D5', GPIO14: 'D5',
  '12': 'D6', GPIO12: 'D6', '13': 'D7', GPIO13: 'D7', '15': 'D8', GPIO15: 'D8',
  '1': 'TX', GPIO1: 'TX', '3': 'RX', GPIO3: 'RX',
};

export const BOARD_PROFILES: Record<BoardId, BoardProfile> = {
  uno: {
    id: 'uno', name: 'Arduino Uno R3', family: 'Arduino', logicVoltage: '5 V behavioral', adcBits: 10,
    digitalPins: unoDigital, analogPins: analog(6), pwmPins: unoPwm, interruptPins: ['2', '3'], motionPin: '2', analogAliasBase: 14,
    environmentalPins: standardEnvironment,
    reference: 'Arduino UNO R3 documentation and A000066 full pinout: https://docs.arduino.cc/hardware/uno-rev3/ and https://docs.arduino.cc/resources/pinouts/A000066-full-pinout.pdf; ATmega328P datasheet DS40002061.',
    limitations: 'Behavioral D0–D13/A0–A5 subset only; no AVR binary emulation, validated ATmega328P electrical model, or full analog-as-digital header map.',
  },
  nano: {
    id: 'nano', name: 'Arduino Nano', family: 'Arduino', logicVoltage: '5 V behavioral', adcBits: 10,
    digitalPins: range(0, 19), analogPins: analog(8), pwmPins: unoPwm, interruptPins: ['2', '3'], motionPin: '2', analogAliasBase: 14,
    environmentalPins: standardEnvironment,
    reference: 'Arduino classic Nano documentation and A000005 full pinout: https://docs.arduino.cc/hardware/nano/ and https://docs.arduino.cc/resources/pinouts/A000005-full-pinout.pdf.',
    limitations: 'Behavioral D0–D19/A0–A7 map only; no Nano variant identification, AVR binary emulation, or validated electrical model. Exact board revision must be confirmed.',
  },
  mega: {
    id: 'mega', name: 'Arduino Mega 2560', family: 'Arduino', logicVoltage: '5 V behavioral', adcBits: 10,
    digitalPins: range(0, 53), analogPins: analog(16), pwmPins: [...range(2, 13), '44', '45', '46'], interruptPins: ['2', '3', '18', '19', '20', '21'], motionPin: '2', analogAliasBase: 54,
    environmentalPins: standardEnvironment,
    reference: 'Arduino Mega 2560 Rev3 documentation and A000067 full pinout: https://docs.arduino.cc/hardware/mega-2560/ and https://docs.arduino.cc/resources/pinouts/A000067-full-pinout.pdf.',
    limitations: 'Behavioral D0–D53/A0–A15 map and interpreter only; no AVR binary emulation, timer-peripheral fidelity, or hardware validation.',
  },
  leonardo: {
    id: 'leonardo', name: 'Arduino Leonardo', family: 'Arduino', logicVoltage: '5 V behavioral', adcBits: 10,
    digitalPins: [...range(0, 13), ...range(18, 23)], analogPins: analog(12), pwmPins: ['3', '5', '6', '9', '10', '11', '13'], interruptPins: ['0', '1', '2', '3', '7'], motionPin: '2', analogAliasBase: 18,
    environmentalPins: standardEnvironment,
    reference: 'Arduino Leonardo documentation and A000057 full pinout: https://docs.arduino.cc/hardware/leonardo/ and https://docs.arduino.cc/resources/pinouts/A000057-full-pinout.pdf.',
    limitations: 'Behavioral D0–D13/D18–D23 and A0–A11 map; no native USB, ATmega32U4, or vendor peripheral emulation. A6–A11 share physical digital pins and are not independent headers.',
  },
  micro: {
    id: 'micro', name: 'Arduino Micro', family: 'Arduino', logicVoltage: '5 V behavioral', adcBits: 10,
    digitalPins: [...range(0, 13), ...range(18, 23)], analogPins: analog(12), pwmPins: ['3', '5', '6', '9', '10', '11', '13'], interruptPins: ['0', '1', '2', '3', '7'], motionPin: '2', analogAliasBase: 18,
    environmentalPins: standardEnvironment,
    reference: 'Arduino Micro documentation and A000053 full pinout: https://docs.arduino.cc/hardware/micro/ and https://docs.arduino.cc/resources/pinouts/A000053-full-pinout.pdf.',
    limitations: 'Behavioral D0–D13/D18–D23 and A0–A11 map; no native USB or ATmega32U4 emulation. Exact board revision must be confirmed; shared analog/digital pins are not independent headers.',
  },
  esp32: {
    id: 'esp32', name: 'ESP32 development board', family: 'ESP32', logicVoltage: '3.3 V behavioral', adcBits: 12,
    digitalPins: ['0', '2', '4', '5', '12', '13', '14', '15', '16', '17', '18', '19', '21', '22', '23', '25', '26', '27', '32', '33'],
    analogPins: analog(8), pwmPins: ['2', '4', '12', '13', '14', '15', '16', '17', '18', '19'], interruptPins: ['0', '2', '4', '12', '13', '14', '15', '21', '22', '23', '25', '26', '27', '32', '33'], motionPin: '2', analogAliasBase: 0,
    environmentalPins: standardEnvironment,
    reference: 'Espressif ESP32-DevKitC user guide: https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32/esp32-devkitc/user_guide.html; ESP32-WROOM-32E datasheet: https://www.espressif.com/sites/default/files/documentation/esp32-wroom-32e_esp32-wroom-32ue_datasheet_en.pdf.',
    limitations: 'No ESP32 binary, Wi-Fi/Bluetooth, ADC calibration, or peripheral emulation. A0–A7 are behavioral ADC aliases, not claimed physical GPIO/header numbers; use the official DevKitC header map for hardware.',
  },
  wemos: {
    id: 'wemos', name: 'WeMos D1 ESP8266', family: 'ESP8266', logicVoltage: '3.3 V behavioral', adcBits: 10,
    digitalPins: esp8266Digital, analogPins: ['A0'], pwmPins: esp8266Pwm, interruptPins: [...esp8266Pwm, 'TX', 'RX'], motionPin: 'D4', analogAliasBase: null, pinAliases: esp8266PinAliases,
    environmentalPins: { ...standardEnvironment, temperature: 'A0', humidity: 'A0', light: 'A0', load: 'A0', motion: 'A0' },
    reference: 'WEMOS D1 mini documentation: https://github.com/wemos/docs/blob/master/docs/en/d1/d1_mini_pro.rst; Espressif ESP8266EX datasheet: https://www.espressif.com/sites/default/files/documentation/0a-esp8266ex_datasheet_en.pdf. Exact board revision must be confirmed.',
    limitations: 'Behavioral D0–D8/TX/RX labels and raw-GPIO aliases only; D0 has no interrupt/PWM in this subset and A0 is the sole analog input. No ESP8266 binary, Wi-Fi, boot/strap, or calibrated ADC model; shared environmental aliases are not independent sensors.',
  },
  nodemcu: {
    id: 'nodemcu', name: 'ESP8266 NodeMCU V3', family: 'ESP8266', logicVoltage: '3.3 V behavioral', adcBits: 10,
    digitalPins: esp8266Digital, analogPins: ['A0'], pwmPins: esp8266Pwm, interruptPins: [...esp8266Pwm, 'TX', 'RX'], motionPin: 'D4', analogAliasBase: null, pinAliases: esp8266PinAliases,
    environmentalPins: { ...standardEnvironment, temperature: 'A0', humidity: 'A0', light: 'A0', load: 'A0', motion: 'A0' },
    reference: 'NodeMCU v3 common silkscreen reference: https://www.hardwarebook.info/NodeMCU_v3 (not a manufacturer datasheet); Espressif ESP8266EX datasheet: https://www.espressif.com/sites/default/files/documentation/0a-esp8266ex_datasheet_en.pdf. Exact board revision and schematic must be confirmed.',
    limitations: 'Behavioral D0–D8/TX/RX labels and raw-GPIO aliases only; D0 has no interrupt/PWM in this subset and A0 is the sole analog input. No ESP8266 binary, Wi-Fi, boot/strap, or calibrated ADC model; environmental aliases are not independent physical channels.',
  },
};

export const BOARD_IDS = Object.keys(BOARD_PROFILES) as BoardId[];

export function isBoardId(value: unknown): value is BoardId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(BOARD_PROFILES, value);
}

export function boardDigitalLabel(pin: string): string {
  return /^\d+$/.test(pin) ? `D${pin}` : pin;
}

export function boardSupportsPin(profile: BoardProfile, pin: string, kind: 'digital' | 'analog' | 'pwm' | 'interrupt' = 'digital'): boolean {
  if (kind === 'analog') return profile.analogPins.includes(pin);
  if (kind === 'pwm') return profile.digitalPins.includes(pin) && profile.pwmPins.includes(pin);
  if (kind === 'interrupt') return profile.digitalPins.includes(pin) && profile.interruptPins.includes(pin);
  return profile.digitalPins.includes(pin);
}
