import { describe, expect, it } from 'vitest';
import { compileBoard } from './compile';
import { FAULT_KIND_INFO, faultStructureError } from './faults';
import { readPcb, type PcbReading, type PcbMeterMode } from './measure';
import { isValidPcbBoard, type PcbBoard } from './model';
import { createLedCard } from './samples';
import { solvePcbBoard } from './store';
import {
  acknowledgePcbMission, getPcbMissionStore, resetPcbMissionStoreForTests, sanitizePcbMissionStore, startPcbMission,
} from './missionStore';
import { getPcbBoard, resetPcbStoreForTests } from './store';
import {
  MISSIONS, acknowledgeRun, applyRepairRun, buildMissionBoard, completeIfVerified, expectationMet, latestByCheck, missionById, missionFaultElements,
  netLookup, newRun, noteInspectionRun, recordReadingRun, submitDiagnosisRun, verificationStatus, type MissionCheck, type MissionDef, type PcbMissionRun,
} from './missions';

const NOW = '2026-12-30T10:00:00.000Z';

/** Measures one check on a board, with the supply state that the mission uses for that mode. */
function measureCheck(board: PcbBoard, check: MissionCheck): { value: number; open: boolean; reading: PcbReading } {
  const supplyConnected = check.mode === 'dcv' || check.mode === 'current';
  const solution = solvePcbBoard(board, { supplyConnected });
  const reading = readPcb(board, solution.compiled, solution.simulation, check.mode as PcbMeterMode, check.a, check.b, { supplyConnected });
  return { value: reading.value, open: reading.value === Infinity, reading };
}

function readingFor(board: PcbBoard, check: MissionCheck) {
  const { value, open } = measureCheck(board, check);
  return { mode: check.mode, a: check.a, b: check.b, value: Number.isFinite(value) ? value : open ? Infinity : NaN, unit: '', open };
}

/** A complete, careful run of a mission, driven through the same pure rules the store uses. */
function perfectRun(mission: MissionDef): PcbMissionRun {
  let run = newRun(mission, 'assessment', 1, NOW, null);
  run = acknowledgeRun(mission, run, true, NOW).run;
  for (const area of mission.inspectionAreas) for (const element of area.elements) run = noteInspectionRun(run, element, NOW);
  const faulty = buildMissionBoard(mission, []);
  const faultyNet = netLookup(compileBoard(faulty).connectivity);
  for (const check of mission.checks.filter((item) => item.phase === 'diagnostic')) {
    const reading = readingFor(faulty, check);
    run = recordReadingRun(mission, run, reading, faultyNet, NOW).run;
  }
  run = submitDiagnosisRun(mission, run, mission.correct.kind, mission.correct.elementId, NOW).run;
  run = applyRepairRun(mission, run, mission.correct.kind, mission.correct.elementId, NOW).run;
  const healthy = buildMissionBoard(mission, [mission.fault.id]);
  const healthyNet = netLookup(compileBoard(healthy).connectivity);
  for (const check of mission.checks.filter((item) => item.phase === 'verification')) {
    run = recordReadingRun(mission, run, readingFor(healthy, check), healthyNet, NOW).run;
  }
  return completeIfVerified(mission, run, NOW);
}

describe('mission catalogue', () => {
  it('has six scenarios with unique ids: five on the LED card and one on the transistor switch card', () => {
    expect(MISSIONS.map((mission) => mission.id)).toEqual(['led-open-track', 'led-copper-short', 'led-wrong-value', 'led-failed-led', 'led-cracked-track', 'transistor-open-base']);
    expect(new Set(MISSIONS.slice(0, 5).map((mission) => mission.fault.kind)).size).toBe(5);
    expect(missionById('led-cracked-track')?.fault.kind).toBe('resistive-track');
    expect(missionById('transistor-open-base')?.base().name).toBe('Transistor switch card');
  });

  for (const mission of MISSIONS) {
    describe(mission.id, () => {
      it('the fault is structurally valid, active on the faulty board and absent from the repaired board', () => {
        const faulty = buildMissionBoard(mission, []);
        expect(isValidPcbBoard(faulty)).toBe(true);
        expect(faultStructureError(faulty, mission.fault)).toBeNull();
        const statuses = compileBoard(faulty).faults;
        expect(statuses.map((status) => [status.faultId, status.active])).toEqual([[mission.fault.id, true]]);
        const repaired = buildMissionBoard(mission, [mission.fault.id]);
        expect(repaired.faults).toEqual([]);
        expect(compileBoard(repaired).faults).toEqual([]);
      });

      it('the repaired board is the same sample design with the fault removed', () => {
        expect(buildMissionBoard(mission, [mission.fault.id])).toEqual({ ...mission.base(), name: mission.boardName, faults: [] });
      });

      it('the correct answer names an element the fault touches', () => {
        expect(missionFaultElements(mission)).toContain(mission.correct.elementId);
      });

      it('the assignment does not reveal the fault kind or its track', () => {
        const label = FAULT_KIND_INFO[mission.fault.kind].label;
        const text = JSON.stringify({ title: mission.title, summary: mission.summary, assignment: mission.assignment, safety: mission.safetyChecklist, areas: mission.inspectionAreas.map((area) => area.label), checks: mission.checks.map((check) => check.label) });
        expect(text.toLowerCase()).not.toContain(label.toLowerCase());
        if (mission.fault.kind === 'open-track' || mission.fault.kind === 'resistive-track') expect(text).not.toContain(mission.fault.trackId);
      });

      it('every check names real board elements and each diagnostic check reads what its expectation says', () => {
        const faulty = buildMissionBoard(mission, []);
        const healthy = buildMissionBoard(mission, [mission.fault.id]);
        const elements = new Set(faulty.components.flatMap((component) => ['1', '2'].map((pad) => `${component.id}:${pad}`)).concat(faulty.tracks.map((track) => track.id), faulty.vias.map((via) => via.id)));
        for (const check of mission.checks) {
          expect(elements.has(check.a) || check.a.startsWith('J1') || check.a.startsWith('TP')).toBe(true);
          expect(elements.has(check.b) || check.b.startsWith('J1')).toBe(true);
          const onFaulty = expectationMet(check.expect, readingFor(faulty, check));
          const onHealthy = expectationMet(check.expect, readingFor(healthy, check));
          if (check.phase === 'verification') {
            expect(onHealthy, `${check.id} on the repaired board`).toBe(true);
          } else if (check.symptom) {
            expect(onFaulty, `${check.id} shows the symptom`).toBe(true);
            expect(onHealthy, `${check.id} differs on the repaired board`).toBe(false);
          } else {
            expect(onHealthy, `${check.id} control on the repaired board`).toBe(true);
          }
        }
      });

      it('verification fails on the faulty board, so it cannot pass by accident', () => {
        const faulty = buildMissionBoard(mission, []);
        const verifications = mission.checks.filter((check) => check.phase === 'verification');
        expect(verifications.some((check) => !expectationMet(check.expect, readingFor(faulty, check)))).toBe(true);
      });

      it('a correct diagnosis and repair completes the mission at 100 points', () => {
        const run = perfectRun(mission);
        expect(run.status).toBe('complete');
        expect(run.score?.total).toBe(100);
        expect(verificationStatus(mission, run).passed).toBe(true);
      });

      it('a wrong kind of failure is not accepted, even on the right element', () => {
        const base = perfectRun(mission);
        let run: PcbMissionRun = { ...base, stage: 'diagnose', status: 'active', completedAt: null, score: null, diagnoses: [], repairs: [], resolvedFaultIds: [] };
        const wrongKind = mission.correct.kind === 'open-track' ? 'copper-short' : 'open-track';
        const result = submitDiagnosisRun(mission, run, wrongKind, mission.correct.elementId, NOW);
        expect(result.ok).toBe(false);
        expect(result.run.stage).toBe('diagnose');
        run = result.run;
        expect(run.diagnoses[run.diagnoses.length - 1].correct).toBe(false);
      });

      it('an element the fault does not touch is not accepted for the diagnosis or the repair', () => {
        const elsewhere = mission.fault.kind === 'open-track' ? 'T1' : 'V2';
        const base = perfectRun(mission);
        const diagnosing: PcbMissionRun = { ...base, stage: 'diagnose', status: 'active', completedAt: null, score: null, diagnoses: [], repairs: [], resolvedFaultIds: [] };
        expect(submitDiagnosisRun(mission, diagnosing, mission.correct.kind, elsewhere, NOW).ok).toBe(false);
        const repairing: PcbMissionRun = { ...diagnosing, stage: 'repair' };
        const repair = applyRepairRun(mission, repairing, mission.correct.kind, elsewhere, NOW);
        expect(repair.ok).toBe(false);
        expect(repair.run.resolvedFaultIds).toEqual([]);
      });
    });
  }
});

describe('part faults accept any pad of the part', () => {
  it('a damaged LED accepts either pad, and a wrong-value R1 accepts either pad', () => {
    const led = missionById('led-failed-led')!;
    expect(missionFaultElements(led).sort()).toEqual(['D1:1', 'D1:2']);
    const resistor = missionById('led-wrong-value')!;
    expect(missionFaultElements(resistor).sort()).toEqual(['R1:1', 'R1:2']);
  });
});

describe('scenario readings from the solver', () => {
  it('copper short: the short beeps at about 1 Ω and the node is pulled to 15 mV', () => {
    const board = buildMissionBoard(missionById('led-copper-short')!, []);
    const beep = measureCheck(board, { id: 'x', label: '', phase: 'diagnostic', mode: 'continuity', a: 'TP2:1', b: 'J1:2', expect: { kind: 'connected' }, symptom: true });
    expect(beep.value).toBeCloseTo(1, 2);
    expect(beep.reading.warning).toContain('Beep');
    const node = measureCheck(board, { id: 'x', label: '', phase: 'diagnostic', mode: 'dcv', a: 'TP2:1', b: 'J1:2', expect: { kind: 'connected' }, symptom: true });
    expect(node.value).toBeCloseTo(5 / 331, 4);
  });

  it('failed LED: the diode test across D1 reads OL, not a solver error', () => {
    const board = buildMissionBoard(missionById('led-failed-led')!, []);
    const diode = measureCheck(board, { id: 'x', label: '', phase: 'diagnostic', mode: 'diode', a: 'D1:1', b: 'D1:2', expect: { kind: 'open' }, symptom: true });
    expect(diode.open).toBe(true);
    expect(diode.reading.warning).toContain('OL');
    expect(diode.reading.label).not.toBe('');
    const anode = measureCheck(board, { id: 'x', label: '', phase: 'diagnostic', mode: 'dcv', a: 'D1:1', b: 'J1:2', expect: { kind: 'connected' }, symptom: true });
    expect(anode.value).toBeCloseTo(5, 6);
  });

  it('cracked return track: 60 Ω across the crack is not an open circuit and does not beep', () => {
    const board = buildMissionBoard(missionById('led-cracked-track')!, []);
    const across = measureCheck(board, { id: 'x', label: '', phase: 'diagnostic', mode: 'continuity', a: 'D1:2', b: 'V1', expect: { kind: 'connected' }, symptom: true });
    expect(across.open).toBe(false);
    expect(across.value).toBeCloseTo(60, 3);
    expect(across.reading.warning).toContain('No beep');
    const cathode = measureCheck(board, { id: 'x', label: '', phase: 'diagnostic', mode: 'dcv', a: 'D1:2', b: 'J1:2', expect: { kind: 'connected' }, symptom: true });
    expect(cathode.value).toBeCloseTo((60 * 3) / 405, 4);
  });

  it('wrong value: R1 measures 1000 Ω with the supply off, and the current is 3 / 1015 A', () => {
    const board = buildMissionBoard(missionById('led-wrong-value')!, []);
    expect(measureCheck(board, { id: 'x', label: '', phase: 'diagnostic', mode: 'resistance', a: 'R1:1', b: 'R1:2', expect: { kind: 'connected' }, symptom: true }).value).toBeCloseTo(1000, 3);
    expect(measureCheck(board, { id: 'x', label: '', phase: 'diagnostic', mode: 'current', a: 'R1:1', b: 'R1:2', expect: { kind: 'connected' }, symptom: true }).value).toBeCloseTo(3 / 1015, 6);
  });

  it('a healthy LED card reads a 0 Ω continuity between the LED node and the anode on the same net', () => {
    const board = buildMissionBoard(missionById('led-open-track')!, [missionById('led-open-track')!.fault.id]);
    const same = measureCheck(board, { id: 'x', label: '', phase: 'diagnostic', mode: 'continuity', a: 'TP2:1', b: 'D1:1', expect: { kind: 'connected' }, symptom: false });
    expect(same.value).toBe(0);
    expect(same.reading.warning).toContain('same net');
  });
});

describe('each check gets its own reading when two checks measure the same nets', () => {
  it('failed LED: the LED node and the anode share a net, and both checks are matched by their own readings', () => {
    const mission = missionById('led-failed-led')!;
    const faulty = buildMissionBoard(mission, []);
    const netOf = netLookup(compileBoard(faulty).connectivity);
    let run = newRun(mission, 'assessment', 1, NOW, null);
    run = acknowledgeRun(mission, run, true, NOW).run;
    const node = mission.checks.find((check) => check.id === 'led-node')!;
    const anode = mission.checks.find((check) => check.id === 'anode')!;
    run = recordReadingRun(mission, run, readingFor(faulty, node), netOf, NOW).run;
    run = recordReadingRun(mission, run, readingFor(faulty, anode), netOf, NOW).run;
    const latest = latestByCheck(run.readings, 'diagnostic');
    expect(latest.get('led-node')?.matched).toBe(true);
    expect(latest.get('anode')?.matched).toBe(true);
    expect(run.readings.map((reading) => reading.checkId)).toEqual(['led-node', 'anode']);
  });
});

describe('scenario persistence', () => {
  it('a started run for each scenario survives the sanitiser and rebuilds its faulty board', () => {
    for (const mission of MISSIONS) {
      // Each scenario starts from empty storage. Otherwise a mission left active by the previous one refuses the start,
      // and the board check would pass on the old board.
      localStorage.clear();
      resetPcbMissionStoreForTests();
      resetPcbStoreForTests();
      expect(startPcbMission(mission.id, 'independent', NOW).ok).toBe(true);
      acknowledgePcbMission(true, NOW);
      const store = getPcbMissionStore();
      expect(sanitizePcbMissionStore(JSON.parse(JSON.stringify(store)))).toEqual(store);
      expect(getPcbBoard().name).toBe(mission.boardName);
      expect(getPcbBoard().faults.map((fault) => fault.id)).toEqual(['F1']);
    }
    resetPcbMissionStoreForTests();
    resetPcbStoreForTests();
  });

  it('a scenario run is complete and its repaired board has no fault (board rebuilt from the mission)', () => {
    for (const mission of MISSIONS) {
      const run = perfectRun(mission);
      expect(buildMissionBoard(mission, run.resolvedFaultIds).faults).toEqual([]);
      expect(latestByCheck(run.readings, 'verification').size).toBe(mission.checks.filter((check) => check.phase === 'verification').length);
    }
  });
});

