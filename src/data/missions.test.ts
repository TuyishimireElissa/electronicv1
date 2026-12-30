import { describe, expect, it } from 'vitest';
import { MISSIONS } from './missions';
import { activeFaults, isFaultActive, verifyMission } from '../sim/repair';
import { cloneCircuit } from '../sim/circuit';

describe('repair mission catalog', () => {
  it('contains at least fifteen missions', () => { expect(MISSIONS.length).toBeGreaterThanOrEqual(15); });
  it.each(MISSIONS.map((mission) => [mission.id, mission] as const))('%s rejects its injected fault', (_id, mission) => {
    const result = verifyMission(mission, mission.circuit);
    expect(result.faultActive).toBe(true);
    expect(result.passed).toBe(false);
    expect(result.referenceMatches).toBe(true);
    expect(result.expected).toBe(mission.verification.expected);
    expect(Math.abs(result.actual - result.expected)).toBeGreaterThan(mission.verification.tolerance);
  });
  it.each(MISSIONS.map((mission) => [mission.id, mission] as const))('%s verifies the known-good repair', (_id, mission) => {
    const result = verifyMission(mission, mission.healthyCircuit);
    expect(result.faultActive).toBe(false);
    expect(result.referenceMatches).toBe(true);
    expect(result.passed).toBe(true);
  });

  it('requires both independent divider faults to be cleared', () => {
    const mission = MISSIONS.find((candidate) => candidate.id === 'sensor-divider-dual-fault')!;
    expect(mission.additionalFaults).toHaveLength(1);
    expect(activeFaults(mission, mission.circuit)).toHaveLength(2);
    const resistorRepaired = cloneCircuit(mission.circuit);
    const healthyResistor = mission.healthyCircuit.components.find((component) => component.id === 'R1')!;
    resistorRepaired.components.find((component) => component.id === 'R1')!.params.resistance = healthyResistor.params.resistance;
    expect(activeFaults(mission, resistorRepaired)).toHaveLength(1);
    expect(verifyMission(mission, resistorRepaired).passed).toBe(false);
    const jointRepaired = cloneCircuit(mission.circuit);
    jointRepaired.wires = cloneCircuit(mission.healthyCircuit).wires;
    expect(activeFaults(mission, jointRepaired)).toHaveLength(1);
    expect(verifyMission(mission, jointRepaired).passed).toBe(false);
  });

  it('recognizes numeric replacement values entered with engineering notation', () => {
    const mission = MISSIONS.find((candidate) => candidate.id === 'speaker-no-sound')!;
    const repaired = cloneCircuit(mission.healthyCircuit);
    const resistor = repaired.components.find((component) => component.id === mission.fault.componentId)!;
    resistor.params.resistance = '10k';
    expect(isFaultActive(mission, repaired)).toBe(false);
  });

  it('uses reverse breakdown for the Zener regulator and detects its open fault', () => {
    const mission = MISSIONS.find((candidate) => candidate.id === 'power-board-regulation')!;
    const healthy = verifyMission(mission, mission.healthyCircuit);
    const faulty = verifyMission(mission, mission.circuit);
    expect(healthy.referenceActual).toBeGreaterThan(4.6);
    expect(healthy.referenceActual).toBeLessThan(5.6);
    expect(faulty.actual).toBeGreaterThan(5.5);
    expect(faulty.passed).toBe(false);
  });
});
