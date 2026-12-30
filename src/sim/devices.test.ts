import { describe, expect, it } from 'vitest';
import { buildNetlist, getNetForPin } from './circuit';
import { makeComponent } from './library';
import { getComponentCurrent, getComponentVoltage, getPinVoltage, simulateCircuit } from './solver';
import type { Circuit, CircuitComponent, Wire } from './types';

const c = (id: string, type: CircuitComponent['type'], params: Record<string, string | number | boolean> = {}) => makeComponent(type, id, id, 0, 0, params);
const w = (id: string, a: [string, string], b: [string, string]): Wire => ({ id, from: { componentId: a[0], pin: a[1] }, to: { componentId: b[0], pin: b[1] } });
const makeCircuit = (components: CircuitComponent[], wires: Wire[]): Circuit => ({ id: 'device-reference', name: 'Device reference', components, wires });
const ground = () => c('GND', 'ground');

function diodeCircuit(temperature: number): Circuit {
  return makeCircuit([
    c('V1', 'dc-source', { voltage: 1 }), c('R1', 'resistor', { resistance: 1000 }),
    c('D1', 'diode', { temperature }), ground(),
  ], [w('w1', ['V1', '+'], ['R1', '1']), w('w2', ['R1', '2'], ['D1', '1']), w('w3', ['D1', '2'], ['GND', 'GND']), w('w4', ['V1', '-'], ['GND', 'GND'])]);
}

function bjtCircuit(earlyVoltage: number, temperature = 25): Circuit {
  return makeCircuit([
    c('VCC', 'dc-source', { voltage: 5 }), c('RC', 'resistor', { resistance: 100000 }),
    c('VB', 'dc-source', { voltage: 0.4 }), c('Q1', 'bjt-npn', { earlyVoltage, temperature }), ground(),
  ], [
    w('w1', ['VCC', '+'], ['RC', '1']), w('w2', ['RC', '2'], ['Q1', 'C']), w('w3', ['Q1', 'E'], ['GND', 'GND']),
    w('w4', ['VB', '+'], ['Q1', 'B']), w('w5', ['VB', '-'], ['GND', 'GND']), w('w6', ['VCC', '-'], ['GND', 'GND']),
  ]);
}

function mosfetCircuit(modulation: number): Circuit {
  return makeCircuit([
    c('VDD', 'dc-source', { voltage: 5 }), c('VG', 'dc-source', { voltage: 4 }),
    c('M1', 'mosfet-n', { channelLengthModulation: modulation }), ground(),
  ], [
    w('w1', ['VDD', '+'], ['M1', 'D']), w('w2', ['VG', '+'], ['M1', 'G']), w('w3', ['M1', 'S'], ['GND', 'GND']),
    w('w4', ['VDD', '-'], ['GND', 'GND']), w('w5', ['VG', '-'], ['GND', 'GND']),
  ]);
}

function opampCircuit(offset = 0, bias = 0): Circuit {
  return makeCircuit([
    c('VIN', 'dc-source', { voltage: 1 }), c('VCC', 'dc-source', { voltage: 5 }), c('VEE', 'dc-source', { voltage: -5 }),
    c('U1', 'opamp', { gain: 1000, inputOffsetVoltage: offset, inputBiasCurrent: bias }), ground(),
  ], [
    w('w1', ['VIN', '+'], ['U1', 'IN+']), w('w2', ['U1', 'OUT'], ['U1', 'IN-']),
    w('w3', ['VCC', '+'], ['U1', 'V+']), w('w4', ['VCC', '-'], ['GND', 'GND']),
    w('w5', ['VEE', '+'], ['U1', 'V-']), w('w6', ['VEE', '-'], ['GND', 'GND']), w('w7', ['VIN', '-'], ['GND', 'GND']),
  ]);
}

describe('semiconductor and op-amp model references', () => {
  it('shows the expected junction-temperature shift at a fixed supply', () => {
    const coldCircuit = diodeCircuit(25);
    const hotCircuit = diodeCircuit(85);
    const cold = simulateCircuit(coldCircuit, { analysis: 'dc' });
    const hot = simulateCircuit(hotCircuit, { analysis: 'dc' });
    expect(getComponentCurrent(hot, 'D1')).toBeGreaterThan(getComponentCurrent(cold, 'D1'));
    expect(getComponentVoltage(hot, hotCircuit, 'D1')).toBeLessThan(getComponentVoltage(cold, coldCircuit, 'D1'));
  });

  it('includes BJT Early-effect output conductance in forward active operation', () => {
    const withoutEarlyCircuit = bjtCircuit(0);
    const withEarlyCircuit = bjtCircuit(100);
    const withoutEarly = simulateCircuit(withoutEarlyCircuit, { analysis: 'dc' });
    const withEarly = simulateCircuit(withEarlyCircuit, { analysis: 'dc' });
    expect(getComponentCurrent(withEarly, 'Q1')).toBeGreaterThan(getComponentCurrent(withoutEarly, 'Q1') * 1.001);
  });

  it('matches analytical BJT junction current at two temperatures', () => {
    const coldCircuit = bjtCircuit(0, 25);
    const hotCircuit = bjtCircuit(0, 85);
    const cold = simulateCircuit(coldCircuit, { analysis: 'dc' });
    const hot = simulateCircuit(hotCircuit, { analysis: 'dc' });
    const vbe = 0.4;
    const coldExpected = 1e-14 * (Math.exp(vbe / 0.025) - 1);
    const hotThermal = 0.025 * (358.15 / 298.15);
    const temperatureFactor = (358.15 / 298.15) ** 3 * Math.exp(1.12 / 8.617333262e-5 * (1 / 298.15 - 1 / 358.15));
    const hotExpected = 1e-14 * temperatureFactor * (Math.exp(vbe / hotThermal) - 1);
    const coldActual = cold.operatingPoint.componentCurrents.Q1[1];
    const hotActual = hot.operatingPoint.componentCurrents.Q1[1];
    expect(Math.abs(coldActual / coldExpected - 1)).toBeLessThan(1e-3);
    expect(Math.abs(hotActual / hotExpected - 1)).toBeLessThan(1e-3);
    expect(hotActual).toBeGreaterThan(coldActual);
  });

  it('includes MOSFET channel-length modulation in saturation', () => {
    const withoutModulationCircuit = mosfetCircuit(0);
    const withModulationCircuit = mosfetCircuit(0.01);
    const withoutModulation = simulateCircuit(withoutModulationCircuit, { analysis: 'dc' });
    const withModulation = simulateCircuit(withModulationCircuit, { analysis: 'dc' });
    expect(getComponentCurrent(withModulation, 'M1')).toBeCloseTo(getComponentCurrent(withoutModulation, 'M1') * 1.05, 3);
  });

  it('applies op-amp input offset and reports input bias current', () => {
    const circuit = opampCircuit(0.1, 0.000001);
    const result = simulateCircuit(circuit, { analysis: 'dc' });
    expect(getPinVoltage(result, circuit, { componentId: 'U1', pin: 'OUT' })).toBeCloseTo(1.1, 2);
    expect(result.operatingPoint.componentCurrents.U1[0]).toBeCloseTo(0.000001, 8);
  });

  it('removes small-signal output response while an ideal op-amp is saturated', () => {
    const circuit = makeCircuit([
      c('VIN', 'ac-source', { amplitude: 0.1, dc: 1 }), c('VCC', 'dc-source', { voltage: 5 }), c('VEE', 'dc-source', { voltage: -5 }),
      c('U1', 'opamp'), c('R1', 'resistor', { resistance: 1000 }), ground(),
    ], [
      w('w1', ['VIN', '+'], ['U1', 'IN+']), w('w2', ['U1', 'IN-'], ['GND', 'GND']),
      w('w3', ['U1', 'OUT'], ['R1', '1']), w('w4', ['R1', '2'], ['GND', 'GND']),
      w('w5', ['VCC', '+'], ['U1', 'V+']), w('w6', ['VCC', '-'], ['GND', 'GND']),
      w('w7', ['VEE', '+'], ['U1', 'V-']), w('w8', ['VEE', '-'], ['GND', 'GND']), w('w9', ['VIN', '-'], ['GND', 'GND']),
    ]);
    const result = simulateCircuit(circuit, { analysis: 'ac', frequencies: [1000] });
    const net = getNetForPin(buildNetlist(circuit), { componentId: 'U1', pin: 'OUT' });
    const output = net ? result.ac?.points[0]?.nodes[net] : undefined;
    expect(output?.magnitude).toBeLessThan(1e-6);
  });
});
