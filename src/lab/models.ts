import { measureResistance } from '../sim/measurements';
import { simulateCircuit } from '../sim/solver';
import type { Circuit } from '../sim/types';

export type PeripheralId = 'hc-sr501' | 'ds3231-rtc' | 'i2c-lcd-16x2' | 'oled-1-3' | 'tm1637-display' | 'keypad-4x5' | 'rfid-1356' | 'sim800l-gsm' | 'micro-sd-module' | 'load-cell-hx711';

export interface PeripheralState {
  motion: boolean;
  rtcSeconds: number;
  displayText: string;
  keypadKey: string;
  rfidTag: string;
  sdName: string;
  sdFiles: string[];
  loadKg: number;
}

export const DEFAULT_PERIPHERAL_STATE: PeripheralState = {
  motion: false,
  rtcSeconds: 0,
  displayText: 'TEMP 25.0 C',
  keypadKey: '',
  rfidTag: 'TAG-001',
  sdName: 'log.txt',
  sdFiles: ['log.txt'],
  loadKg: 0.5,
};

export function rtcDisplay(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.trunc(seconds)) : 0;
  const withinDay = safe % 86400;
  const hours = Math.floor(withinDay / 3600);
  const minutes = Math.floor((withinDay % 3600) / 60);
  const secs = withinDay % 60;
  return [hours, minutes, secs].map((value) => String(value).padStart(2, '0')).join(':');
}

export function displayLines(id: PeripheralId, text: string): string[] {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  if (id === 'tm1637-display') {
    const digits = text.replace(/[^0-9.-]/g, '').slice(-4);
    return [digits || '----'];
  }
  if (id === 'oled-1-3') return Array.from({ length: 4 }, (_, index) => (lines[index] ?? '').slice(0, 21)).map((line) => line || ' ');
  return Array.from({ length: 2 }, (_, index) => (lines[index] ?? '').slice(0, 16)).map((line) => line || ' ');
}

export const KEYPAD_KEYS = ['1', '2', '3', 'A', 'B', '4', '5', '6', 'C', 'D', '7', '8', '9', 'E', 'F', '*', '0', '#', 'G', 'H'] as const;

export function keypadPosition(key: string): { row: number; column: number } | null {
  const index = KEYPAD_KEYS.indexOf(key.toUpperCase() as typeof KEYPAD_KEYS[number]);
  return index < 0 ? null : { row: Math.floor(index / 5), column: index % 5 };
}

export function simulatedExternalReadout(id: 'rfid-1356' | 'sim800l-gsm', value: string): { status: string; detail: string } {
  if (id === 'rfid-1356') return { status: 'SIMULATED TAG', detail: `Offline behavioral tag ${value || 'TAG-001'}; no RF field or reader hardware.` };
  return { status: 'SIMULATED NETWORK', detail: `Offline behavioral session for ${value || 'device'}; no cellular service, SIM, or external request.` };
}

export function simulatedSdWrite(files: string[], name: string): string[] {
  const clean = name.trim().replace(/[^A-Za-z0-9._-]/g, '_');
  if (!clean) return files;
  return [...files.filter((file) => file !== clean), clean].slice(-20);
}

export function loadCellVoltage(loadKg: number): number {
  const safe = Number.isFinite(loadKg) ? Math.max(0, Math.min(1, loadKg)) : 0;
  // Explicit educational transfer only: 0–1 kg maps to 0–5 V at the behavioral ADC.
  return safe * 5;
}

export interface MotorInput { voltage: number; resistance: number; backEmf: number; driverEnabled: boolean; pwm: number }
export interface MotorResult { outputVoltage: number; current: number; power: number; pwm: number; driverEnabled: boolean }

export function solveMotor(input: MotorInput): MotorResult {
  const voltage = Number.isFinite(input.voltage) ? Math.max(0, Math.min(24, input.voltage)) : 0;
  const resistance = Number.isFinite(input.resistance) ? Math.max(0.1, input.resistance) : 12;
  const backEmf = Number.isFinite(input.backEmf) ? input.backEmf : 0;
  const pwm = Number.isFinite(input.pwm) ? Math.max(0, Math.min(255, input.pwm)) : 0;
  const outputVoltage = input.driverEnabled ? voltage * pwm / 255 : 0;
  const circuit: Circuit = {
    id: 'behavioral-motor', name: 'Behavioral DC motor',
    components: [
      { id: 'motor-supply', refdes: 'V1', type: 'dc-source', x: 0, y: 0, rotation: 0, params: { voltage: outputVoltage, enabled: true, currentLimit: 0 } },
      { id: 'motor-load', refdes: 'M1', type: 'motor', x: 0, y: 0, rotation: 0, params: { resistance, backEmf } },
    ],
    wires: [
      { id: 'motor-w1', from: { componentId: 'motor-supply', pin: '+' }, to: { componentId: 'motor-load', pin: '1' } },
      { id: 'motor-w2', from: { componentId: 'motor-load', pin: '2' }, to: { componentId: 'motor-supply', pin: '-' } },
    ],
  };
  const result = simulateCircuit(circuit, { analysis: 'dc' });
  const current = Math.abs(result.operatingPoint.branchCurrents['motor-supply'] ?? 0);
  return { outputVoltage, current, power: Math.abs(outputVoltage * current), pwm, driverEnabled: input.driverEnabled };
}

export interface Mb102Input { inputVoltage: number; requestedOutput: 3.3 | 5; loadResistance: number }
export function solveMb102(input: Mb102Input): { outputVoltage: number; current: number; regulated: boolean; note: string } {
  const inputVoltage = Number.isFinite(input.inputVoltage) ? Math.max(0, input.inputVoltage) : 0;
  const load = Number.isFinite(input.loadResistance) ? Math.max(1, input.loadResistance) : 100;
  const dropout = 0.7;
  const regulated = inputVoltage >= input.requestedOutput + dropout;
  const outputVoltage = regulated ? input.requestedOutput : Math.max(0, inputVoltage - dropout);
  const current = outputVoltage / load;
  return { outputVoltage, current, regulated, note: regulated ? 'Behavioral 3.3/5 V regulation available.' : 'Insufficient input headroom; output is reduced by the educational dropout model.' };
}

export interface ConverterInput { inputVoltage: number; duty: number; loadResistance: number; efficiency: number }
export function solveBuck(input: ConverterInput): { outputVoltage: number; outputCurrent: number; inputCurrent: number; note: string } {
  const voltage = Number.isFinite(input.inputVoltage) ? Math.max(0, input.inputVoltage) : 0;
  const duty = Number.isFinite(input.duty) ? Math.max(0, Math.min(1, input.duty)) : 0;
  const load = Number.isFinite(input.loadResistance) ? Math.max(1, input.loadResistance) : 10;
  const efficiency = Number.isFinite(input.efficiency) ? Math.max(0.1, Math.min(1, input.efficiency)) : 0.9;
  const outputVoltage = voltage * duty;
  const outputCurrent = outputVoltage / load;
  const inputCurrent = voltage > 0 ? outputVoltage * outputCurrent / (voltage * efficiency) : 0;
  return { outputVoltage, outputCurrent, inputCurrent, note: 'Open-loop educational buck transfer; no regulation, ripple, thermal, or vendor efficiency curve.' };
}

export function solveBoost(input: ConverterInput): { outputVoltage: number; outputCurrent: number; inputCurrent: number; note: string } {
  const voltage = Number.isFinite(input.inputVoltage) ? Math.max(0, input.inputVoltage) : 0;
  const duty = Number.isFinite(input.duty) ? Math.max(0, Math.min(0.95, input.duty)) : 0;
  const load = Number.isFinite(input.loadResistance) ? Math.max(1, input.loadResistance) : 10;
  const efficiency = Number.isFinite(input.efficiency) ? Math.max(0.1, Math.min(1, input.efficiency)) : 0.85;
  const idealOutput = duty >= 0.95 ? 0 : voltage / (1 - duty);
  const outputVoltage = Math.min(24, idealOutput * efficiency);
  const outputCurrent = outputVoltage / load;
  const inputCurrent = voltage > 0 ? outputVoltage * outputCurrent / (voltage * efficiency) : 0;
  return { outputVoltage, outputCurrent, inputCurrent, note: 'Open-loop educational boost transfer with a 24 V display cap; not a regulated XL6009 model.' };
}

export interface PcSelection { motherboard: string; cpu: string; ram: string; cooler: string; psu: string; case: string; gpu: string; ssd: string }
export const DEFAULT_PC_SELECTION: PcSelection = { motherboard: 'atx-generic', cpu: 'am4-generic', ram: 'ddr4-generic', cooler: 'tower-55', psu: '550w-generic', case: 'atx-case', gpu: 'pcie-generic', ssd: 'sata-ssd' };
export const PC_OPTIONS: Record<keyof PcSelection, { id: string; label: string; detail: string }[]> = {
  motherboard: [{ id: 'atx-generic', label: 'Generic ATX motherboard', detail: 'AM4 · DDR4 · SATA · ATX' }, { id: 'itx-generic', label: 'Generic ITX motherboard', detail: 'AM4 · DDR4 · SATA · ITX' }],
  cpu: [{ id: 'am4-generic', label: 'Generic AM4 CPU', detail: '65 W · AM4 socket' }, { id: 'intel-generic', label: 'Generic LGA CPU', detail: '95 W · LGA socket' }],
  ram: [{ id: 'ddr4-generic', label: 'Generic DDR4 RAM', detail: 'DDR4 · 2 × 8 GB' }, { id: 'ddr5-generic', label: 'Generic DDR5 RAM', detail: 'DDR5 · not compatible with the generic AM4 board' }],
  cooler: [{ id: 'tower-55', label: 'Generic tower cooler', detail: '55 mm clearance · AM4/LGA bracket' }, { id: 'low-25', label: 'Generic low-profile cooler', detail: '25 mm clearance' }],
  psu: [{ id: '550w-generic', label: 'Generic 550 W PSU', detail: 'Low-voltage assembly training only' }, { id: '350w-generic', label: 'Generic 350 W PSU', detail: 'Insufficient for the high-power selection' }],
  case: [{ id: 'atx-case', label: 'Generic ATX case', detail: 'ATX · 70 mm cooler clearance' }, { id: 'itx-case', label: 'Generic ITX case', detail: 'ITX · 45 mm cooler clearance' }],
  gpu: [{ id: 'pcie-generic', label: 'Generic PCIe GPU', detail: '150 W training load' }, { id: 'no-gpu', label: 'No discrete GPU', detail: 'Integrated graphics exercise' }],
  ssd: [{ id: 'sata-ssd', label: 'Generic SATA SSD', detail: 'SATA data/power exercise' }, { id: 'nvme-ssd', label: 'Generic NVMe SSD', detail: 'M.2 slot identification only' }],
};

export function evaluatePcAssembly(selection: PcSelection): { checks: { id: string; label: string; passed: boolean; detail: string }[]; ready: boolean; boot: string } {
  const motherboard = PC_OPTIONS.motherboard.find((item) => item.id === selection.motherboard);
  const cpu = PC_OPTIONS.cpu.find((item) => item.id === selection.cpu);
  const ram = PC_OPTIONS.ram.find((item) => item.id === selection.ram);
  const cooler = PC_OPTIONS.cooler.find((item) => item.id === selection.cooler);
  const psu = PC_OPTIONS.psu.find((item) => item.id === selection.psu);
  const computerCase = PC_OPTIONS.case.find((item) => item.id === selection.case);
  const gpuWatts = selection.gpu === 'no-gpu' ? 0 : 150;
  const cpuWatts = selection.cpu === 'intel-generic' ? 95 : 65;
  const checks = [
    { id: 'socket', label: 'CPU socket', passed: (selection.motherboard === 'atx-generic' || selection.motherboard === 'itx-generic') && selection.cpu === 'am4-generic', detail: 'The generic ATX/ITX exercise board uses the AM4-compatible exercise socket.' },
    { id: 'memory', label: 'Memory type', passed: ram?.id === 'ddr4-generic', detail: 'DDR4 is required by this generic exercise board; DDR5 is intentionally incompatible.' },
    { id: 'form', label: 'Case form factor', passed: selection.motherboard === 'atx-generic' && selection.case === 'atx-case' || selection.motherboard === 'itx-generic' && selection.case === 'itx-case', detail: 'Motherboard and case form factors must match.' },
    { id: 'clearance', label: 'Cooler clearance', passed: selection.cooler === 'low-25' || selection.case === 'atx-case', detail: 'The ATX exercise case has 70 mm clearance; the ITX case has 45 mm.' },
    { id: 'power', label: 'Training power budget', passed: (psu?.id === '550w-generic') && cpuWatts + gpuWatts + 50 <= 550, detail: 'Educational wattage budget only; no physical PSU qualification.' },
    { id: 'storage', label: 'Storage identification', passed: selection.ssd === 'sata-ssd' || selection.ssd === 'nvme-ssd', detail: 'SATA and NVMe are identified as different exercise interfaces; no boot firmware is executed.' },
  ];
  const ready = checks.every((check) => check.passed) && Boolean(motherboard && cpu && cooler && computerCase);
  return { checks, ready, boot: ready ? 'SIMULATED POST PASS · no hardware boot' : 'SIMULATED POST BLOCKED · resolve compatibility checks' };
}

export const CABLE_COLORS = ['white/orange', 'orange', 'white/green', 'blue', 'white/blue', 'green', 'white/brown', 'brown'] as const;
export interface CableState { destinations: number[]; open: boolean[]; crimped: boolean[] }
export const INITIAL_CABLE_STATE: CableState = { destinations: [0, 1, 3, 2, 4, 5, 7, 6], open: [false, false, false, false, false, false, true, false], crimped: [true, true, true, true, true, true, true, true] };

export function cableCircuit(state: CableState): Circuit {
  return {
    id: 'rj45-continuity', name: 'RJ45 behavioral continuity',
    components: state.destinations.map((_, index) => ({ id: `wire-${index}`, refdes: `W${index + 1}`, type: 'connector' as const, x: 0, y: 0, rotation: 0 as const, params: { resistance: 0.05, open: state.open[index] || !state.crimped[index] } })),
    wires: [],
  };
}

export function testCableWire(state: CableState, index: number): { value: number; unit: string; connected: boolean; warning?: string } {
  if (index < 0 || index >= state.destinations.length) return { value: Number.NaN, unit: 'Ω', connected: false, warning: 'Select a valid wire.' };
  const circuit = cableCircuit(state);
  const reading = measureResistance(circuit, { componentId: `wire-${index}`, pin: '1' }, { componentId: `wire-${index}`, pin: '2' });
  const connected = Number.isFinite(reading.value) && Math.abs(reading.value) < 1;
  return { value: reading.value, unit: 'Ω', connected, warning: connected ? 'Continuity · low resistance' : 'Open or excessive resistance · check the wire map.' };
}

export function repairCableWire(state: CableState, index: number): CableState {
  if (index < 0 || index >= state.destinations.length) return state;
  const destinations = [...state.destinations]; destinations[index] = index;
  const open = [...state.open]; open[index] = false;
  const crimped = [...state.crimped]; crimped[index] = true;
  return { destinations, open, crimped };
}

export function evaluateCable(state: CableState): { passed: boolean; incorrect: number[]; open: number[]; uncrimped: number[] } {
  const incorrect = state.destinations.map((destination, index) => destination === index ? -1 : index).filter((index) => index >= 0);
  const open = state.open.map((value, index) => value ? index : -1).filter((index) => index >= 0);
  const uncrimped = state.crimped.map((value, index) => value ? -1 : index).filter((index) => index >= 0);
  return { passed: incorrect.length === 0 && open.length === 0 && uncrimped.length === 0, incorrect, open, uncrimped };
}
