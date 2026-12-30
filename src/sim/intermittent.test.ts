import { describe, expect, it } from 'vitest';
import { MISSION_MAP } from '../data/missions';
import { cloneCircuit, parseEngineering } from './circuit';
import { makeComponent } from './library';
import { waveformMetrics } from './measurements';
import { applyFault, isFaultActive, replacementParameters, verifyMission } from './repair';
import { getPinVoltage, simulateCircuit } from './solver';
import type { Circuit, CircuitComponent, Wire } from './types';

const component = (id: string, type: CircuitComponent['type'], params: Record<string, string | number | boolean> = {}) => makeComponent(type, id, id.toUpperCase(), 0, 0, params);
const wire = (id: string, from: [string, string], to: [string, string]): Wire => ({ id, from: { componentId: from[0], pin: from[1] }, to: { componentId: to[0], pin: to[1] } });

function switchedCircuit(overrides: Record<string, string | number | boolean> = {}): Circuit {
  return {
    id: 'intermittent-test', name: 'Intermittent test',
    components: [
      component('V1', 'dc-source', { voltage: 5 }),
      component('S1', 'switch', { closed: true, resistance: 0.05, period: 0.001, duty: 25, phase: 0, ...overrides }),
      component('R1', 'resistor', { resistance: 1000 }), component('GND', 'ground'),
    ],
    wires: [
      wire('w1', ['V1', '+'], ['S1', '1']), wire('w2', ['S1', '2'], ['R1', '1']),
      wire('w3', ['R1', '2'], ['GND', 'GND']), wire('w4', ['V1', '-'], ['GND', 'GND']),
    ],
  };
}

describe('time-varying switch contacts', () => {
  it('accepts engineering time values for contact periods', () => {
    expect(parseEngineering('1ms')).toBeCloseTo(0.001, 12);
    expect(parseEngineering('250us')).toBeCloseTo(0.00025, 12);
    expect(parseEngineering('10ns')).toBeCloseTo(1e-8, 12);
  });

  it('keeps the manual DC operating point and AC small-signal stamp unchanged', () => {
    const periodic = switchedCircuit();
    const dc = simulateCircuit(periodic, { analysis: 'dc' });
    expect(getPinVoltage(dc, periodic, { componentId: 'R1', pin: '1' })).toBeCloseTo(4.99975, 4);

    const acCircuit = { ...periodic, components: periodic.components.map((item) => item.id === 'V1' ? component('V1', 'ac-source', { amplitude: 1, frequency: 1000, dc: 0 }) : item) };
    const manual = cloneCircuit(acCircuit);
    const manualSwitch = manual.components.find((item) => item.id === 'S1')!;
    delete manualSwitch.params.period;
    const periodicAc = simulateCircuit(acCircuit, { analysis: 'ac', frequencies: [1000] });
    const manualAc = simulateCircuit(manual, { analysis: 'ac', frequencies: [1000] });
    const magnitudes = (result: typeof periodicAc) => Object.values(result.ac?.points[0]?.nodes ?? {}).map((node) => node.magnitude);
    expect(magnitudes(periodicAc)).toEqual(magnitudes(manualAc));
    expect(Math.max(...magnitudes(periodicAc))).toBeGreaterThan(0.9);
  });

  it('produces the expected periodic output and true RMS over four cycles', () => {
    const circuit = switchedCircuit();
    const result = simulateCircuit(circuit, { analysis: 'tran', duration: 0.004, step: 0.000002, maxPoints: 2000 });
    const times = result.transient?.times ?? [];
    const signal = result.transient?.signals['pin:R1:1'] ?? [];
    const high = 5 * 1000 / 1000.05;
    expect(times.length).toBeGreaterThanOrEqual(2001);
    expect(Math.max(...signal)).toBeCloseTo(high, 3);
    expect(Math.min(...signal)).toBeLessThan(0.01);
    // A 25% duty cycle has RMS high*sqrt(0.25), not average high*0.25.
    expect(Math.abs(waveformMetrics(times, signal).rms - high * Math.sqrt(0.25))).toBeLessThan(0.03);
  });

  it('warns when the timestep cannot resolve a periodic contact', () => {
    const result = simulateCircuit(switchedCircuit({ period: 0.000001 }), { analysis: 'tran', duration: 0.00001, step: 0.00001, maxPoints: 20 });
    expect(result.diagnostics.some((diagnostic) => diagnostic.severity === 'warning' && diagnostic.message.includes('reduce the timestep'))).toBe(true);
  });

  it('honors the phase offset in cycles', () => {
    const result = simulateCircuit(switchedCircuit({ phase: 0.5 }), { analysis: 'tran', duration: 0.001, step: 0.0001, maxPoints: 20 });
    const signal = result.transient?.signals['pin:R1:1'] ?? [];
    expect(signal[0]).toBeLessThan(0.1);
    expect(signal[5]).toBeGreaterThan(4.9);
  });
});

describe('intermittent repair verification', () => {
  it('supports RMS verification of a switch component without an explicit pin', () => {
    const mission = MISSION_MAP['keyboard-intermittent-backlight'];
    const expectedSwitchDrop = 12 * 0.05 / (20 + 0.05);
    const switchMission = { ...mission, verification: { componentId: 'S1', quantity: 'rms' as const, expected: expectedSwitchDrop, tolerance: 0.01, unit: 'V' } };
    const healthy = verifyMission(switchMission, mission.healthyCircuit);
    expect(healthy.passed).toBe(true);
    expect(healthy.referenceActual).toBeCloseTo(expectedSwitchDrop, 3);
    const faulty = verifyMission(switchMission, mission.circuit);
    expect(faulty.passed).toBe(false);
    expect(faulty.actual).toBeGreaterThan(8);
  });

  it('treats legacy switch boards without periodic fields as manual contacts', () => {
    const original = MISSION_MAP['keyboard-backlight'];
    const healthyCircuit = cloneCircuit(original.healthyCircuit);
    const faultyCircuit = cloneCircuit(original.circuit);
    for (const circuit of [healthyCircuit, faultyCircuit]) {
      const switchComponent = circuit.components.find((item) => item.id === 'S1')!;
      delete switchComponent.params.period;
      delete switchComponent.params.duty;
      delete switchComponent.params.phase;
    }
    const legacyMission = { ...original, healthyCircuit };
    expect(isFaultActive(legacyMission, faultyCircuit)).toBe(true);
    expect(verifyMission(legacyMission, healthyCircuit).passed).toBe(true);
  });

  it('rejects the faulty board and passes after a known-good switch replacement', () => {
    const mission = MISSION_MAP['keyboard-intermittent-backlight'];
    const faulty = verifyMission(mission, mission.circuit);
    expect(faulty.faultActive).toBe(true);
    expect(faulty.passed).toBe(false);
    expect(faulty.actual).toBeLessThan(8);
    expect(verifyMission(mission, mission.healthyCircuit).passed).toBe(true);

    const repaired = applyFault(cloneCircuit(mission.healthyCircuit), mission.fault);
    const faultySwitch = repaired.components.find((item) => item.id === 'S1')!;
    const healthySwitch = mission.healthyCircuit.components.find((item) => item.id === 'S1')!;
    expect(faultySwitch.params.period).toBe(0.001);
    repaired.components = repaired.components.map((item) => item.id === 'S1' ? { ...item, params: replacementParameters(item, healthySwitch) } : item);
    const verification = verifyMission(mission, repaired);
    expect(verification.faultActive).toBe(false);
    expect(verification.passed).toBe(true);
    expect(verification.referenceMatches).toBe(true);
  });
});
