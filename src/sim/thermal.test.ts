import { describe, expect, it } from 'vitest';
import { getProject } from '../data/projects';
import { cloneCircuit } from './circuit';
import { getPinVoltage, simulateCircuit } from './solver';
import { junctionTemperatureFactor, junctionThermalVoltage, linearTemperatureSensor, thermistorResistance } from './thermal';

describe('documented temperature models', () => {
  it('uses an exact 25 °C reference and the stated bandgap equation', () => {
    expect(junctionTemperatureFactor(25)).toBe(1);
    const kelvin = 85 + 273.15;
    const expected = (kelvin / 298.15) ** 3 * Math.exp(1.12 / 8.617333262e-5 * (1 / 298.15 - 1 / kelvin));
    expect(junctionTemperatureFactor(85)).toBeCloseTo(expected, 12);
    expect(junctionThermalVoltage(0.025, 25)).toBe(0.025);
    expect(junctionThermalVoltage(0.025, 85)).toBeCloseTo(0.025 * kelvin / 298.15, 12);
  });

  it('matches the beta equation and linear sensor transfer function', () => {
    const expectedResistance = 10000 * Math.exp(3950 * (1 / 358.15 - 1 / 298.15));
    expect(thermistorResistance(10000, 3950, 85)).toBeCloseTo(expectedResistance, 8);
    expect(linearTemperatureSensor(85, 0.05, 0)).toBeCloseTo(4.25, 12);
  });

  it('solves the thermistor divider against an independent circuit equation', () => {
    const circuit = cloneCircuit(getProject('thermistor-divider')!.circuit);
    circuit.components.find((component) => component.id === 'RT1')!.params.temperature = 85;
    const result = simulateCircuit(circuit, { analysis: 'dc' });
    const resistance = 10000 * Math.exp(3950 * (1 / 358.15 - 1 / 298.15));
    const expectedVoltage = 5 * resistance / (10000 + resistance);
    expect(getPinVoltage(result, circuit, { componentId: 'RT1', pin: '1' })).toBeCloseTo(expectedVoltage, 7);
  });
});
