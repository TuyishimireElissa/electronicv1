import { describe, expect, it } from 'vitest';
import { MISSION_MAP } from '../data/missions';
import { cloneCircuit } from './circuit';
import { evaluateDiagnosis } from './diagnosis';
import { applyFault, activeFaults, faultKey, randomizeMissionFault, verifyMission } from './repair';

const mission = MISSION_MAP['power-board-short'];
const correctIds = () => activeFaults(mission, mission.circuit).map(faultKey);
const reasoning = 'The measured supply current and output voltage indicate two independent faults; I will verify both after replacement.';

describe('multi-fault repair training', () => {
  it('randomizes from the healthy reference and selects a declared variant deterministically', () => {
    const randomized = randomizeMissionFault(mission, () => 0.5);
    expect(randomized.fault.componentId).toBe('R1');
    expect(randomized.circuit).not.toBe(mission.healthyCircuit);
    expect(randomized.healthyCircuit).toBe(mission.healthyCircuit);
    expect(activeFaults(randomized, randomized.circuit)).toHaveLength(2);
    expect(verifyMission(randomized, randomized.healthyCircuit).passed).toBe(true);
  });

  it('builds valid alternate boards for every declared fault pool', () => {
    const randomizedMissions = Object.values(MISSION_MAP).filter((candidate) => candidate.faultVariants?.length);
    expect(randomizedMissions.length).toBeGreaterThanOrEqual(4);
    for (const candidate of randomizedMissions) {
      for (const random of [0, 0.5, 0.999]) {
        const randomized = randomizeMissionFault(candidate, () => random);
        expect(activeFaults(randomized, randomized.circuit)).toHaveLength(1 + (candidate.additionalFaults?.length ?? 0));
        const faulty = verifyMission(randomized, randomized.circuit);
        expect(faulty.faultActive).toBe(true);
        expect(faulty.passed).toBe(false);
        expect(faulty.referenceMatches).toBe(true);
        expect(verifyMission(randomized, randomized.healthyCircuit).passed).toBe(true);
      }
    }
  });

  it('requires every independent fault to be cleared before verification passes', () => {
    const partial = applyFault(cloneCircuit(mission.healthyCircuit), mission.fault);
    const result = verifyMission(mission, partial);
    expect(result.totalFaults).toBe(2);
    expect(result.remainingFaults).toBe(1);
    expect(result.passed).toBe(false);
    expect(verifyMission(mission, mission.healthyCircuit).remainingFaults).toBe(0);
    expect(verifyMission(mission, mission.healthyCircuit).passed).toBe(true);
  });

  it('awards a passing diagnosis only for complete identification and measured reasoning', () => {
    const result = evaluateDiagnosis(mission, {
      faultIds: correctIds(), method: 'both', evidence: [5.1, 0.0069], reasoning,
    });
    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
    expect(result.missedFaultIds).toEqual([]);
  });

  it('reports missed faults, false positives, and unsupported evidence', () => {
    const missed = evaluateDiagnosis(mission, {
      faultIds: [correctIds()[0]], method: 'measurement', evidence: [5.1], reasoning,
    });
    expect(missed.passed).toBe(false);
    expect(missed.missedFaultIds).toHaveLength(1);
    const falsePositive = evaluateDiagnosis(mission, {
      faultIds: [...correctIds(), 'component:R1'], method: 'measurement', evidence: [5.1], reasoning,
    });
    expect(falsePositive.passed).toBe(false);
    expect(falsePositive.falsePositiveIds).toEqual(['component:R1']);
    const noEvidence = evaluateDiagnosis(mission, {
      faultIds: correctIds(), method: 'measurement', evidence: [Number.NaN], reasoning,
    });
    expect(noEvidence.passed).toBe(false);
    expect(noEvidence.hasMeasurementEvidence).toBe(false);
  });
});
