import { beforeEach, describe, expect, it } from 'vitest';
import { compileBoard } from './compile';
import { faultStructureError } from './faults';
import { readPcb, type PcbReading, type ReadOptions } from './measure';
import { isValidPcbBoard, type PcbBoard } from './model';
import { createLedCard } from './samples';
import { elementOptions } from './inspect';
import {
  MISSIONS, LED_OPEN_TRACK_MISSION as MISSION, buildMissionBoard, completeIfVerified, expectationMet, faultElementIds, latestByCheck, missionFaultElements,
  netLookup, newRun, recordReadingRun, scoreRun, submitDiagnosisRun, applyRepairRun, acknowledgeRun, setSupplyRun, verificationStatus, noteInspectionRun,
  type MissionCheck, type PcbMissionRun, type ReadingInput,
} from './missions';
import {
  applyPcbMissionRepair, getPcbMissionStore, hydratePcbMission, leavePcbMission, loadPcbMissionStore, notePcbMissionInspection, PCB_MISSION_STORAGE_KEY,
  recordPcbMissionReading, requestPcbMissionHint, resetPcbMissionStoreForTests, sanitizePcbMissionStore, savePcbMissionStore, setPcbMissionSupply,
  startPcbMission, submitPcbMissionDiagnosis, acknowledgePcbMission, emptyPcbMissionStore,
} from './missionStore';
import { getPcbBoard, getPcbSupplyConnected, resetPcbStoreForTests, setPcbBoard, solvePcbBoard } from './store';

const NOW = '2026-12-30T10:00:00.000Z';
const healthy = (): PcbBoard => buildMissionBoard(MISSION, ['F1']);
const faulty = (): PcbBoard => buildMissionBoard(MISSION, []);

/** Measures one check on a board exactly as the meter does, with the supply state the check needs. */
function measureCheck(board: PcbBoard, check: MissionCheck, supplyConnected = check.mode !== 'resistance' && check.mode !== 'continuity' && check.mode !== 'diode') {
  const solution = solvePcbBoard(board, { supplyConnected });
  const options: ReadOptions = { supplyConnected };
  const reading: PcbReading = readPcb(board, solution.compiled, solution.simulation, check.mode, check.a, check.b, options);
  return { reading, value: reading.value, open: reading.value === Infinity };
}

describe('LED open-track mission: data', () => {
  it('has a valid, active fault on the sample board and no fault is marked as repaired', () => {
    const board = faulty();
    expect(isValidPcbBoard(board)).toBe(true);
    expect(faultStructureError(board, MISSION.fault)).toBeNull();
    const compiled = compileBoard(board);
    expect(compiled.faults.map((status) => [status.faultId, status.active])).toEqual([['F1', true]]);
    expect(compiled.links).toHaveLength(0);
  });

  it('the repaired board is the same sample design with no faults', () => {
    expect(healthy().faults).toEqual([]);
    expect({ ...healthy(), faults: [] }).toEqual({ ...createLedCard(), name: MISSION.boardName, faults: [] });
  });

  it('the assignment never names the fault, its kind or its element', () => {
    const text = JSON.stringify({ ...MISSION.assignment, safetyChecklist: MISSION.safetyChecklist, title: MISSION.title, summary: MISSION.summary, areaLabels: MISSION.inspectionAreas.map((area) => area.label), checkLabels: MISSION.checks.map((check) => check.label) });
    expect(text).not.toMatch(/open-track|open track|T3|gap|0\.4 mm|Open track|R1 to the LED anode'/i);
    expect(text).not.toMatch(/Track T3/i);
  });

  it('every mission has a fault id, correct answer and checks that point at real board elements', () => {
    for (const mission of MISSIONS) {
      const board = buildMissionBoard(mission, []);
      expect(faultStructureError(board, mission.fault)).toBeNull();
      expect(missionFaultElements(mission)).toContain(mission.correct.elementId);
      // Each check must name elements that exist on this mission's own board, not on the LED card.
      const elements = new Set(elementOptions(board).map((option) => option.id));
      for (const check of mission.checks) {
        expect(elements.has(check.a), `${mission.id}: ${check.a}`).toBe(true);
        expect(elements.has(check.b), `${mission.id}: ${check.b}`).toBe(true);
      }
    }
  });

  it('the analytical LED values are what the design implies: 3 V over 345 Ω, and the node sits 330 Ω × that current above GND', () => {
    const current = 3 / 345;
    expect(current).toBeCloseTo(0.0086957, 6);
    expect(5 - 330 * current).toBeCloseTo(2.13043, 4);
  });
});

describe('LED open-track mission: the board produces the expected readings', () => {
  it('each diagnostic check reproduces its expected value on the faulty board', () => {
    const board = faulty();
    for (const check of MISSION.checks.filter((item) => item.phase === 'diagnostic')) {
      const { value, open, reading } = measureCheck(board, check);
      expect(Number.isNaN(reading.value), `${check.id} was refused: ${reading.warning}`).toBe(false);
      expect(expectationMet(check.expect, { value: Number.isFinite(value) ? value : null, open }), `${check.id} read ${value}`).toBe(true);
    }
  });

  it('the symptom checks read the symptom, and the healthy board reads differently', () => {
    const symptoms = MISSION.checks.filter((check) => check.symptom && check.phase === 'diagnostic');
    expect(symptoms.map((check) => check.id)).toEqual(['led-node', 'anode', 'series-current', 'link-continuity']);
    for (const check of symptoms) {
      const bad = measureCheck(faulty(), check);
      const good = measureCheck(healthy(), check);
      expect(expectationMet(check.expect, { value: Number.isFinite(bad.value) ? bad.value : null, open: bad.open })).toBe(true);
      expect(expectationMet(check.expect, { value: Number.isFinite(good.value) ? good.value : null, open: good.open })).toBe(false);
    }
  });

  it('the faulty board reads the analytical symptom: LED node 5 V, anode isolated at 0 V, no current, open continuity', () => {
    const board = faulty();
    const led = measureCheck(board, MISSION.checks.find((check) => check.id === 'led-node')!);
    expect(led.value).toBeCloseTo(5, 3);
    const anode = measureCheck(board, MISSION.checks.find((check) => check.id === 'anode')!);
    expect(anode.value).toBeCloseTo(0, 3);
    const current = measureCheck(board, MISSION.checks.find((check) => check.id === 'series-current')!);
    expect(Math.abs(current.value as number)).toBeLessThan(1e-9);
    const link = measureCheck(board, MISSION.checks.find((check) => check.id === 'link-continuity')!);
    expect(link.open).toBe(true);
    const resistance = measureCheck(board, MISSION.checks.find((check) => check.id === 'r1-resistance')!);
    expect(resistance.value).toBeCloseTo(330, 0);
  });

  it('the repaired board reproduces every verification value within tolerance: 5 V, 2.13 V, 8.70 mA, continuity', () => {
    const board = healthy();
    for (const check of MISSION.checks.filter((item) => item.phase === 'verification')) {
      const { value, open, reading } = measureCheck(board, check);
      expect(Number.isNaN(reading.value), `${check.id} was refused: ${reading.warning}`).toBe(false);
      expect(expectationMet(check.expect, { value: Number.isFinite(value) ? value : null, open }), `${check.id} read ${value}`).toBe(true);
    }
    expect(measureCheck(board, MISSION.checks.find((check) => check.id === 'v-current')!).value).toBeCloseTo(3 / 345, 5);
    expect(measureCheck(board, MISSION.checks.find((check) => check.id === 'v-led-node')!).value).toBeCloseTo(5 - 330 * (3 / 345), 2);
  });

  it('the solver result changes when the repair is applied: the fault is removed from the model, not hidden', () => {
    const before = solvePcbBoard(faulty()).simulation!.operatingPoint.branchCurrents;
    const after = solvePcbBoard(healthy()).simulation!.operatingPoint.branchCurrents;
    expect(JSON.stringify(before)).not.toEqual(JSON.stringify(after));
    expect(solvePcbBoard(healthy()).compiled.faults).toEqual([]);
  });
});

describe('power isolation and supply', () => {
  it('a disconnected supply is left out of the solver circuit; a connected one is not', () => {
    const connected = compileBoard(healthy(), { supplyConnected: true });
    const isolated = compileBoard(healthy(), { supplyConnected: false });
    expect(connected.circuit.components.some((component) => component.id === 'J1')).toBe(true);
    expect(isolated.circuit.components.some((component) => component.id === 'J1')).toBe(false);
    expect(compileBoard(healthy()).circuit.components.some((component) => component.id === 'J1')).toBe(true);
  });

  it('resistance, continuity and diode are refused while the supply is connected, on the bench and in a mission alike', () => {
    for (const mode of ['resistance', 'continuity', 'diode'] as const) {
      const solution = solvePcbBoard(healthy(), { supplyConnected: true });
      const refused = readPcb(healthy(), solution.compiled, solution.simulation, mode, 'R1:1', 'R1:2', { supplyConnected: true });
      expect(Number.isNaN(refused.value), mode).toBe(true);
      expect(refused.warning).toMatch(/Energised: disconnect the 5 V supply/i);
    }
  });

  it('a connected supply with no options still refuses passive modes: the default is the compiled, energised state', () => {
    const solution = solvePcbBoard(healthy(), { supplyConnected: true });
    const refused = readPcb(healthy(), solution.compiled, solution.simulation, 'resistance', 'R1:1', 'R1:2');
    expect(Number.isNaN(refused.value)).toBe(true);
  });

  it('resistance on the isolated board reads the 330 Ω part', () => {
    const solution = solvePcbBoard(healthy(), { supplyConnected: false });
    const reading = readPcb(healthy(), solution.compiled, solution.simulation, 'resistance', 'R1:1', 'R1:2', { supplyConnected: false });
    expect(reading.value).toBeCloseTo(330, 0);
    expect(reading.warning).toBeUndefined();
  });

  it('voltage and current are allowed while the supply is connected, and read zero when it is disconnected', () => {
    const on = solvePcbBoard(healthy(), { supplyConnected: true });
    expect(readPcb(healthy(), on.compiled, on.simulation, 'dcv', 'TP1:1', 'J1:2', { supplyConnected: true }).value).toBeCloseTo(5, 3);
    const off = solvePcbBoard(healthy(), { supplyConnected: false });
    expect(readPcb(healthy(), off.compiled, off.simulation, 'dcv', 'TP1:1', 'J1:2', { supplyConnected: false }).value).toBeCloseTo(0, 3);
  });
});

describe('run rules: stages, refusals and repairs', () => {
  const at = (stage: 'receive' | 'inspect' | 'diagnose' | 'repair' | 'verify'): PcbMissionRun => {
    let run = newRun(MISSION, 'independent', 1, NOW, null);
    if (stage === 'receive') return run;
    run = acknowledgeRun(MISSION, run, true, NOW).run;
    if (stage === 'inspect') return run;
    run = recordReadingRun(MISSION, run, { mode: 'dcv', a: 'TP1:1', b: 'J1:2', value: 5, unit: 'V', open: false }, netLookup(compileBoard(faulty()).connectivity), NOW).run;
    if (stage === 'diagnose') return run;
    run = submitDiagnosisRun(MISSION, run, 'open-track', 'T3', NOW).run;
    if (stage === 'repair') return run;
    run = applyRepairRun(MISSION, run, 'open-track', 'T3', NOW).run;
    return run;
  };

  it('acknowledgement needs every safety item ticked', () => {
    const run = newRun(MISSION, 'independent', 1, NOW, null);
    expect(acknowledgeRun(MISSION, run, false, NOW).ok).toBe(false);
    expect(acknowledgeRun(MISSION, run, true, NOW).run.stage).toBe('inspect');
  });

  it('a diagnosis is refused before any electrical reading, and a repair is refused before a correct diagnosis', () => {
    expect(submitDiagnosisRun(MISSION, at('inspect'), 'open-track', 'T3', NOW).ok).toBe(false);
    expect(applyRepairRun(MISSION, at('diagnose'), 'open-track', 'T3', NOW).ok).toBe(false);
  });

  it('a wrong diagnosis is not accepted and stays in the diagnosis stage', () => {
    const result = submitDiagnosisRun(MISSION, at('diagnose'), 'open-track', 'T4', NOW);
    expect(result.ok).toBe(false);
    expect(result.run.stage).toBe('diagnose');
    expect(result.run.diagnoses[0].correct).toBe(false);
  });

  it('a repair on the wrong element fails, says nothing changed, and the fault stays on the board', () => {
    const result = applyRepairRun(MISSION, at('repair'), 'open-track', 'T4', NOW);
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/No change/);
    expect(result.run.resolvedFaultIds).toEqual([]);
    expect(result.run.stage).toBe('repair');
    expect(buildMissionBoard(MISSION, result.run.resolvedFaultIds).faults).toHaveLength(1);
  });

  it('a repair with the wrong method on the right element also fails', () => {
    const result = applyRepairRun(MISSION, at('repair'), 'copper-short', 'T3', NOW);
    expect(result.ok).toBe(false);
  });

  it('the correct repair removes the fault from the board and moves to verification', () => {
    const result = applyRepairRun(MISSION, at('repair'), 'open-track', 'T3', NOW);
    expect(result.ok).toBe(true);
    expect(result.run.stage).toBe('verify');
    expect(result.run.resolvedFaultIds).toEqual(['F1']);
    expect(buildMissionBoard(MISSION, result.run.resolvedFaultIds).faults).toEqual([]);
  });

  it('a stale reading in the verify stage is not enough: verification needs readings after the repair', () => {
    const run = at('verify');
    expect(verificationStatus(MISSION, run).passed).toBe(false);
    expect(verificationStatus(MISSION, run).pending).toHaveLength(4);
  });

  it('a reading with no value is refused and counted, not recorded as a measurement', () => {
    const run = at('diagnose');
    const result = recordReadingRun(MISSION, run, { mode: 'resistance', a: 'R1:1', b: 'R1:2', value: NaN, unit: 'Ω', open: false, warning: 'Energised: refused' }, netLookup(compileBoard(faulty()).connectivity), NOW);
    expect(result.ok).toBe(false);
    expect(result.run.refusals).toBe(run.refusals + 1);
    expect(result.run.readings).toHaveLength(run.readings.length);
  });

  it('a reading on a faulty board matches its diagnostic check and records the net names', () => {
    const board = faulty();
    const netOf = netLookup(compileBoard(board).connectivity);
    const { value, open } = measureCheck(board, MISSION.checks.find((check) => check.id === 'led-node')!);
    const result = recordReadingRun(MISSION, at('diagnose'), { mode: 'dcv', a: 'TP2:1', b: 'J1:2', value: value as number, unit: 'V', open }, netOf, NOW);
    const reading = result.run.readings[result.run.readings.length - 1];
    expect(reading.checkId).toBe('led-node');
    expect(reading.matched).toBe(true);
    expect(reading.netA).toBeTruthy();
  });
});

describe('scoring', () => {
  /** A complete, careful attempt, driven through the same pure rules the store uses. */
  function perfectRun(): PcbMissionRun {
    let run = newRun(MISSION, 'assessment', 1, NOW, null);
    run = acknowledgeRun(MISSION, run, true, NOW).run;
    for (const area of MISSION.inspectionAreas) for (const element of area.elements) run = noteInspectionRun(run, element, NOW);
    const faultyNet = netLookup(compileBoard(faulty()).connectivity);
    for (const check of MISSION.checks.filter((item) => item.phase === 'diagnostic')) {
      const { value, open } = measureCheck(faulty(), check);
      run = recordReadingRun(MISSION, run, { mode: check.mode, a: check.a, b: check.b, value: Number.isFinite(value) ? value : (open ? Infinity : NaN), unit: '', open }, faultyNet, NOW).run;
    }
    run = submitDiagnosisRun(MISSION, run, 'open-track', 'T3', NOW).run;
    run = applyRepairRun(MISSION, run, 'open-track', 'T3', NOW).run;
    const healthyNet = netLookup(compileBoard(healthy()).connectivity);
    for (const check of MISSION.checks.filter((item) => item.phase === 'verification')) {
      const { value, open } = measureCheck(healthy(), check);
      run = recordReadingRun(MISSION, run, { mode: check.mode, a: check.a, b: check.b, value: Number.isFinite(value) ? value : (open ? Infinity : NaN), unit: '', open }, healthyNet, NOW).run;
    }
    return completeIfVerified(MISSION, run, NOW);
  }

  it('a careful attempt that checks everything scores 100 and completes the mission', () => {
    const run = perfectRun();
    expect(run.status).toBe('complete');
    expect(run.stage).toBe('complete');
    expect(run.score!.total).toBe(100);
    expect(run.score!.categories.map((category) => category.id)).toEqual(['preparation', 'inspection', 'instruments', 'accuracy', 'diagnosis', 'repair', 'verification', 'efficiency']);
  });

  it('a repair that fails first costs points, but the success is still credited', () => {
    let run = perfectRun();
    run = { ...run, repairs: [{ at: NOW, kind: 'copper-short', elementId: 'T3', ok: false, message: 'x' }, ...run.repairs] };
    const repair = scoreRun(MISSION, run).categories.find((category) => category.id === 'repair')!;
    expect(repair.points).toBe(12);
  });

  it('a correct diagnosis made without supporting readings is not scored as full marks', () => {
    let run = newRun(MISSION, 'independent', 1, NOW, null);
    run = acknowledgeRun(MISSION, run, true, NOW).run;
    run = recordReadingRun(MISSION, run, { mode: 'dcv', a: 'TP1:1', b: 'J1:2', value: 5, unit: 'V', open: false }, netLookup(compileBoard(faulty()).connectivity), NOW).run;
    run = submitDiagnosisRun(MISSION, run, 'open-track', 'T3', NOW).run;
    const diagnosis = scoreRun(MISSION, run).categories.find((category) => category.id === 'diagnosis')!;
    expect(diagnosis.points).toBe(10);
    expect(diagnosis.points).toBeLessThan(15);
  });

  it('measuring the healthy board for the symptom checks costs accuracy', () => {
    let run = perfectRun();
    const readingsHealthy = run.readings.filter((reading) => reading.phase === 'diagnostic').map((reading) => ({ ...reading, matched: false }));
    run = { ...run, readings: [...readingsHealthy, ...run.readings.filter((reading) => reading.phase === 'verification')] };
    const accuracy = scoreRun(MISSION, run).categories.find((category) => category.id === 'accuracy')!;
    expect(accuracy.points).toBe(0);
  });

  it('over the reading budget, efficiency drops', () => {
    let run = perfectRun();
    const extra = Array.from({ length: 10 }, (_, index) => ({ ...run.readings[0], id: `X${index}` }));
    run = { ...run, readings: [...run.readings, ...extra] };
    const efficiency = scoreRun(MISSION, run).categories.find((category) => category.id === 'efficiency')!;
    expect(efficiency.points).toBeLessThan(5);
    expect(efficiency.points).toBeGreaterThanOrEqual(0);
  });

  it('the latest diagnostic reading decides a check, so a corrected measurement counts', () => {
    const run = perfectRun();
    const first = run.readings.find((reading) => reading.checkId === 'led-node')!;
    const latest = latestByCheck(run.readings, 'diagnostic').get('led-node')!;
    expect(latest.id).toBe(first.id);
  });
});

describe('mission store: persistence, bench restore and reload', () => {
  beforeEach(() => {
    localStorage.clear();
    resetPcbStoreForTests();
    resetPcbMissionStoreForTests();
  });

  it('starting the mission loads the faulty board, and leaving restores the bench board exactly', () => {
    const bench = { ...createLedCard(), name: 'My bench card', description: 'unsaved bench edit' };
    setPcbBoard(bench);
    expect(startPcbMission(MISSION.id, 'independent', NOW).ok).toBe(true);
    expect(getPcbBoard().faults).toHaveLength(1);
    expect(getPcbBoard().name).toBe(MISSION.boardName);
    expect(leavePcbMission(NOW).ok).toBe(true);
    expect(getPcbBoard()).toEqual(bench);
    expect(getPcbMissionStore().runs[MISSION.id].status).toBe('paused');
  });

  it('a reload rebuilds the mission board and the supply state from the saved run', () => {
    startPcbMission(MISSION.id, 'beginner', NOW);
    acknowledgePcbMission(true, NOW);
    setPcbMissionSupply(false, NOW);
    const saved = JSON.parse(localStorage.getItem(PCB_MISSION_STORAGE_KEY)!);
    resetPcbStoreForTests();
    resetPcbMissionStoreForTests();
    localStorage.setItem(PCB_MISSION_STORAGE_KEY, JSON.stringify(saved));
    hydratePcbMission();
    expect(getPcbBoard().faults.map((fault) => fault.id)).toEqual(['F1']);
    expect(getPcbSupplyConnected()).toBe(false);
    expect(getPcbMissionStore().runs[MISSION.id].stage).toBe('inspect');
  });

  it('a second mission cannot start while one is active', () => {
    startPcbMission(MISSION.id, 'independent', NOW);
    expect(startPcbMission('another', 'independent', NOW).ok).toBe(false);
  });

  /** Sets the supply the way a learner would for this check, then takes the reading through the store. */
  function takeCheck(check: MissionCheck): void {
    const passive = check.mode === 'resistance' || check.mode === 'continuity' || check.mode === 'diode';
    setPcbMissionSupply(!passive, NOW);
    const { value, open, reading } = measureCheck(getPcbBoard(), check, getPcbSupplyConnected());
    const input: ReadingInput = { mode: check.mode, a: check.a, b: check.b, value: open ? Infinity : (Number.isFinite(value) ? value : NaN), unit: reading.unit, open, warning: reading.warning };
    recordPcbMissionReading(input, NOW);
  }

  it('a completed mission cannot be restarted by accident; a new attempt keeps the best score', () => {
    startPcbMission(MISSION.id, 'assessment', NOW);
    acknowledgePcbMission(true, NOW);
    for (const element of MISSION.inspectionAreas.flatMap((area) => area.elements)) notePcbMissionInspection(element, NOW);
    for (const check of MISSION.checks.filter((item) => item.phase === 'diagnostic')) takeCheck(check);
    submitPcbMissionDiagnosis('open-track', 'T3', NOW);
    applyPcbMissionRepair('open-track', 'T3', NOW);
    for (const check of MISSION.checks.filter((item) => item.phase === 'verification')) takeCheck(check);
    leavePcbMission(NOW);
    const store = getPcbMissionStore();
    expect(store.runs[MISSION.id].status).toBe('complete');
    expect(store.history[MISSION.id].bestScore).toBeGreaterThan(0);
    expect(startPcbMission(MISSION.id, 'assessment', NOW).ok).toBe(false);
    expect(startPcbMission(MISSION.id, 'assessment', NOW, { newAttempt: true }).ok).toBe(true);
    expect(getPcbMissionStore().runs[MISSION.id].attempt).toBe(2);
  });

  it('a mission progress save survives the sanitiser unchanged, so backups and reloads keep it', () => {
    startPcbMission(MISSION.id, 'independent', NOW);
    acknowledgePcbMission(true, NOW);
    const store = getPcbMissionStore();
    const restored = sanitizePcbMissionStore(JSON.parse(JSON.stringify(store)));
    expect(restored).toEqual(store);
  });

  it('a damaged run is dropped; unknown fault ids and unknown missions are dropped', () => {
    const store = emptyPcbMissionStore();
    const run = newRun(MISSION, 'independent', 1, NOW, null);
    const raw = JSON.parse(JSON.stringify({ version: 1, activeId: null, runs: { [MISSION.id]: { ...run, stage: 'hacked', resolvedFaultIds: ['F1'] }, unknown: run }, history: {} }));
    expect(sanitizePcbMissionStore(raw).runs[MISSION.id]).toBeUndefined();
    expect(sanitizePcbMissionStore(raw).runs.unknown).toBeUndefined();
    const withFault = JSON.parse(JSON.stringify({ version: 1, activeId: null, runs: { [MISSION.id]: { ...run, resolvedFaultIds: ['F1', 'F99'] } }, history: {} }));
    expect(sanitizePcbMissionStore(withFault).runs[MISSION.id].resolvedFaultIds).toEqual(['F1']);
    expect(store.runs).toEqual({});
  });

  it('a corrupt saved store loads as an empty store, so the lab still opens', () => {
    localStorage.setItem(PCB_MISSION_STORAGE_KEY, '{not json');
    expect(loadPcbMissionStore()).toEqual(emptyPcbMissionStore());
  });

  it('hints follow the learning mode: none in independent practice, one in assessment, unlimited in beginner', () => {
    startPcbMission(MISSION.id, 'independent', NOW);
    expect(requestPcbMissionHint(NOW).ok).toBe(false);
    leavePcbMission(NOW);
    resetPcbMissionStoreForTests();
    localStorage.clear();
    startPcbMission(MISSION.id, 'assessment', NOW);
    acknowledgePcbMission(true, NOW);
    expect(requestPcbMissionHint(NOW).ok).toBe(true);
    expect(requestPcbMissionHint(NOW).ok).toBe(false);
    leavePcbMission(NOW);
    localStorage.clear();
    resetPcbMissionStoreForTests();
    startPcbMission(MISSION.id, 'beginner', NOW);
    acknowledgePcbMission(true, NOW);
    expect(requestPcbMissionHint(NOW).ok).toBe(true);
    expect(requestPcbMissionHint(NOW).ok).toBe(true);
  });

  it('the store save helper writes under the mission key', () => {
    savePcbMissionStore(emptyPcbMissionStore());
    expect(localStorage.getItem(PCB_MISSION_STORAGE_KEY)).toContain('"version":1');
  });

  it('supply changes are refused before the assignment is accepted', () => {
    startPcbMission(MISSION.id, 'independent', NOW);
    expect(setPcbMissionSupply(false, NOW).ok).toBe(false);
  });

  it('setSupplyRun reports an already-set state without changing the run', () => {
    const run = acknowledgeRun(MISSION, newRun(MISSION, 'independent', 1, NOW, null), true, NOW).run;
    expect(setSupplyRun(run, true, NOW).run).toBe(run);
  });
});

describe('board and reading helpers', () => {
  it('the mission board is rebuilt from the mission and changes only when a fault is repaired', () => {
    expect(buildMissionBoard(MISSION, []).faults).toEqual([MISSION.fault]);
    expect(buildMissionBoard(MISSION, ['F1']).faults).toEqual([]);
  });

  it('expectationMet handles values, open and connected', () => {
    expect(expectationMet({ kind: 'value', value: 5, tolerance: 0.05 }, { value: 5.04, open: false })).toBe(true);
    expect(expectationMet({ kind: 'value', value: 5, tolerance: 0.05 }, { value: 5.2, open: false })).toBe(false);
    expect(expectationMet({ kind: 'value', value: 5, tolerance: 0.05 }, { value: null, open: true })).toBe(false);
    expect(expectationMet({ kind: 'open' }, { value: null, open: true })).toBe(true);
    expect(expectationMet({ kind: 'connected' }, { value: 0, open: false })).toBe(true);
  });
});
