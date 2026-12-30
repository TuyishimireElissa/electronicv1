import { describe, expect, it } from 'vitest';
import { DIAGNOSTIC_CASES, DIAGNOSTIC_CASE_MAP, candidateFaultIds, caseBoard, caseUnlocked, captureTrace, gradeCase, gradeRequirement, readMeasurement, siteForTarget, verifyCaseRepair, viewForSite, type EvidenceRecord } from './diagnosticCases';
import { activeFaults, applyFaults } from '../sim/repair';
import { examineSite, DEFAULT_VIEW } from '../lab/microscope';
import type { DiagnosisRecord } from './diagnosticCases';

const at = '2026-12-30T00:00:00.000Z';
const measured = (requirementId: string, value: number | null): EvidenceRecord => ({ requirementId, value, takenAt: at });
const item = (id: string) => DIAGNOSTIC_CASE_MAP[id];
const req = (caseId: string, requirementId: string) => item(caseId).def.requirements.find((candidate) => candidate.id === requirementId)!;

describe('diagnostic case catalogue', () => {
  it('ships four cases with distinct faults, in a fixed order', () => {
    expect(DIAGNOSTIC_CASES.map((candidate) => candidate.def.id)).toEqual(['case-divider-open', 'case-led-resistor-drift', 'case-load-short', 'case-amp-gain-runaway']);
    expect(new Set(DIAGNOSTIC_CASES.map((candidate) => candidate.def.faults[0].kind + candidate.def.faults[0].componentId + candidate.def.faults[0].wireId)).size).toBe(4);
    expect(DIAGNOSTIC_CASES.map((candidate) => candidate.def.order)).toEqual([1, 2, 3, 4]);
  });

  it('does not overlap the existing career order IDs', () => {
    const orders = ['mouse-indicator', 'speaker-no-sound', 'power-board-regulation'];
    for (const candidate of DIAGNOSTIC_CASES) expect(orders).not.toContain(candidate.def.id);
  });

  it('every case has its injected faults active on the faulty board and none on the known-good board', () => {
    for (const candidate of DIAGNOSTIC_CASES) {
      expect(activeFaults(candidate.mission, candidate.mission.circuit)).toHaveLength(candidate.def.faults.length);
      expect(activeFaults(candidate.mission, candidate.mission.healthyCircuit)).toHaveLength(0);
    }
  });

  it('verifies the known-good board and rejects the faulty one, for every case', () => {
    for (const candidate of DIAGNOSTIC_CASES) {
      expect(verifyCaseRepair(candidate, candidate.mission.healthyCircuit).passed).toBe(true);
      const faulty = verifyCaseRepair(candidate, candidate.mission.circuit);
      expect(faulty.passed).toBe(false);
      expect(faulty.remainingFaults).toBe(candidate.def.faults.length);
    }
  });

  it('lists every component and wire as a diagnosis candidate', () => {
    const ids = candidateFaultIds(item('case-divider-open').mission).map((candidate) => candidate.id);
    expect(ids).toContain('wire:W2');
    expect(ids).toContain('component:R2');
    expect(ids).not.toContain('component:GND');
  });
});

describe('solver readings: faulty board versus known-good board', () => {
  it('divider: the output tap falls from 5 V to 0 V', () => {
    const spec = req('case-divider-open', 'meter-r2').spec as any;
    expect(Math.abs(readMeasurement(spec, item('case-divider-open').mission.circuit))).toBeLessThan(1e-6);
    expect(readMeasurement(spec, item('case-divider-open').mission.healthyCircuit)).toBeCloseTo(5, 3);
  });

  it('LED board: R1 reads 33 kΩ against a 330 Ω marking', () => {
    const spec = req('case-led-resistor-drift', 'meter-r1').spec as any;
    expect(readMeasurement(spec, item('case-led-resistor-drift').mission.circuit)).toBeCloseTo(33000, -1);
    expect(readMeasurement(spec, item('case-led-resistor-drift').mission.healthyCircuit)).toBeCloseTo(330, 0);
  });

  it('reference board: the shorted load drops the output to zero', () => {
    const spec = req('case-load-short', 'meter-r2').spec as any;
    expect(Math.abs(readMeasurement(spec, item('case-load-short').mission.circuit))).toBeLessThan(1e-3);
    expect(readMeasurement(spec, item('case-load-short').mission.healthyCircuit)).toBeCloseTo(5.114, 2);
  });

  it('amplifier: the clipped output swings to the rails, the healthy swing is about 2 V', () => {
    const spec = req('case-amp-gain-runaway', 'scope-vpp').spec as any;
    expect(readMeasurement(spec, item('case-amp-gain-runaway').mission.circuit)).toBeCloseTo(7, 1);
    expect(readMeasurement(spec, item('case-amp-gain-runaway').mission.healthyCircuit)).toBeCloseTo(2, 1);
    const peak = req('case-amp-gain-runaway', 'scope-peak').spec as any;
    expect(readMeasurement(peak, item('case-amp-gain-runaway').mission.healthyCircuit)).toBeCloseTo(1, 1);
  });

  it('refuses a transient that stopped early instead of reading a partial waveform', () => {
    // 100 kΩ feedback makes this solver stop after 0.4 ms, so no complete reading exists.
    const stalled = applyFaults(item('case-amp-gain-runaway').mission.healthyCircuit, [{ kind: 'wrong-value', componentId: 'R2', parameter: 'resistance', value: 100000, description: 'probe' }]);
    expect(readMeasurement({ instrument: 'scope', quantity: 'vpp', probe: { componentId: 'U1', pin: 'OUT' }, minDelta: 1, unit: 'V' }, stalled)).toBeNaN();
    expect(captureTrace(stalled, { componentId: 'U1', pin: 'OUT' }).values).toHaveLength(0);
  });

  it('every measured requirement separates the fault from the healthy board by its declared minimum', () => {
    for (const candidate of DIAGNOSTIC_CASES) {
      for (const requirement of candidate.def.requirements) {
        const spec = requirement.spec as any;
        if (spec.instrument !== 'multimeter' && spec.instrument !== 'scope') continue;
        const faulty = readMeasurement(spec, candidate.mission.circuit);
        const healthy = readMeasurement(spec, candidate.mission.healthyCircuit);
        expect(Number.isFinite(faulty) && Number.isFinite(healthy)).toBe(true);
        expect(Math.abs(faulty - healthy)).toBeGreaterThanOrEqual(spec.minDelta);
      }
    }
  });

  it('solver predictions match the healthy board within their tolerance', () => {
    const expected: Record<string, number> = { 'case-divider-open/solver-r2': 5, 'case-led-resistor-drift/solver-led': 2.13, 'case-load-short/solver-zener': 5.114, 'case-amp-gain-runaway/solver-vpp': 2 };
    for (const [key, value] of Object.entries(expected)) {
      const [caseId, requirementId] = key.split('/');
      const spec = req(caseId, requirementId).spec as any;
      expect(Math.abs(readMeasurement(spec, item(caseId).mission.healthyCircuit) - value)).toBeLessThan(0.02);
    }
  });

  it('a capture of the scope channel is a real transient trace', () => {
    const candidate = item('case-amp-gain-runaway');
    const trace = captureTrace(candidate.mission.circuit, { componentId: 'U1', pin: 'OUT' });
    expect(trace.values.length).toBeGreaterThan(100);
    expect(trace.times.length).toBe(trace.values.length);
    expect(Math.max(...trace.values) - Math.min(...trace.values)).toBeCloseTo(7, 0);
  });
});

describe('microscope evidence', () => {
  it('maps the divider fault to the W2 joint and the shorted load to its scorched body', () => {
    const divider = caseBoard(item('case-divider-open'));
    const joint = siteForTarget(divider, item('case-divider-open').mission, { wireId: 'W2' });
    expect(joint?.label).toMatch(/^W2 joint/);
    expect(joint?.defect).toBe('cold-joint');
    const body = caseBoard(item('case-load-short'));
    const resistor = siteForTarget(body, item('case-load-short').mission, { componentId: 'R2' });
    expect(resistor?.defect).toBe('scorched-body');
  });

  it('reveals the joint defect only at magnification, raking light, sharp focus, and enough intensity', () => {
    const candidate = item('case-divider-open');
    const board = caseBoard(candidate);
    const joint = siteForTarget(board, candidate.mission, { wireId: 'W2' })!;
    const good = viewForSite(joint, 4, 'raking', 60);
    expect(examineSite(board, good, joint.id).outcome).toBe('defect-visible');
    expect(examineSite(board, { ...good, zoom: 1 }, joint.id).outcome).not.toBe('defect-visible');
    expect(examineSite(board, { ...good, light: 'ring' }, joint.id).outcome).not.toBe('defect-visible');
    expect(examineSite(board, { ...good, focus: good.focus + 30 }, joint.id).reason).toBe('out-of-focus');
    expect(examineSite(board, { ...DEFAULT_VIEW, zoom: 4, light: 'raking', intensity: 60, focus: joint.focusCenter, centerX: joint.x + 900, centerY: joint.y }, joint.id).reason).toBe('out-of-view');
  });
});

describe('evidence grading from simulated state', () => {
  it('accepts a reading that equals the faulty board, and rejects one taken on the repaired board', () => {
    const candidate = item('case-divider-open');
    const requirement = req('case-divider-open', 'meter-r2');
    const faultyValue = readMeasurement(requirement.spec as any, candidate.mission.circuit);
    expect(gradeRequirement(candidate, requirement, measured(requirement.id, faultyValue)).status).toBe('accepted');
    const repairedValue = readMeasurement(requirement.spec as any, candidate.mission.healthyCircuit);
    const late = gradeRequirement(candidate, requirement, measured(requirement.id, repairedValue));
    expect(late.status).toBe('rejected');
    expect(late.message).toMatch(/does not match the faulty board/);
  });

  it('rejects a forged reading, a missing reading, and a non-finite reading', () => {
    const candidate = item('case-led-resistor-drift');
    const requirement = req('case-led-resistor-drift', 'meter-r1');
    expect(gradeRequirement(candidate, requirement, undefined).status).toBe('missing');
    expect(gradeRequirement(candidate, requirement, measured(requirement.id, 330)).status).toBe('rejected');
    expect(gradeRequirement(candidate, requirement, measured(requirement.id, null)).status).toBe('rejected');
  });

  it('rejects a measurement that does not separate the fault from a healthy board', () => {
    const candidate = item('case-divider-open');
    const requirement = req('case-divider-open', 'meter-r2');
    const strict = { ...requirement, spec: { ...(requirement.spec as any), minDelta: 10 } };
    const faultyValue = readMeasurement(requirement.spec as any, candidate.mission.circuit);
    const result = gradeRequirement(candidate, strict, measured(requirement.id, faultyValue));
    expect(result.status).toBe('rejected');
    expect(result.message).toMatch(/does not separate/);
  });

  it('accepts a solver prediction within tolerance and rejects one outside it', () => {
    const candidate = item('case-divider-open');
    const requirement = req('case-divider-open', 'solver-r2');
    expect(gradeRequirement(candidate, requirement, measured(requirement.id, 5.1)).status).toBe('accepted');
    expect(gradeRequirement(candidate, requirement, measured(requirement.id, 4.2)).status).toBe('rejected');
  });

  it('accepts a microscope observation only at the target site with the right defect revealed', () => {
    const candidate = item('case-load-short');
    const board = caseBoard(candidate);
    const requirement = req('case-load-short', 'scope-body');
    const site = siteForTarget(board, candidate.mission, { componentId: 'R2' })!;
    const view = viewForSite(site, 2, 'coaxial', 60);
    const entry: EvidenceRecord = { requirementId: requirement.id, value: null, siteId: site.id, view, takenAt: at };
    expect(gradeRequirement(candidate, requirement, entry).status).toBe('accepted');
    expect(gradeRequirement(candidate, requirement, { ...entry, view: { ...view, zoom: 1 } }).status).toBe('rejected');
    expect(gradeRequirement(candidate, requirement, { ...entry, siteId: 'some-other-site' }).status).toBe('rejected');
  });
});

describe('case grading and stages', () => {
  const candidate = item('case-divider-open');
  const allEvidence: EvidenceRecord[] = [
    measured('meter-r2', readMeasurement(req('case-divider-open', 'meter-r2').spec as any, candidate.mission.circuit)),
    { requirementId: 'scope-joint', value: null, siteId: siteForTarget(caseBoard(candidate), candidate.mission, { wireId: 'W2' })!.id, view: viewForSite(siteForTarget(caseBoard(candidate), candidate.mission, { wireId: 'W2' })!, 4, 'raking', 60), takenAt: at },
    measured('solver-r2', 5),
  ];
  const correct: DiagnosisRecord = { faultIds: ['wire:W2'], method: 'both', reasoning: 'The output reads 0 V while the supply is 10 V, so the divider joint is open.', submittedAt: at };

  it('starts at evidence and stays there until every item is accepted', () => {
    expect(gradeCase(candidate, [], null, false, false).stage).toBe('evidence');
    expect(gradeCase(candidate, allEvidence.slice(0, 2), correct, false, false).stage).toBe('evidence');
  });

  it('moves to diagnosis, repair, and award as each stage is passed', () => {
    expect(gradeCase(candidate, allEvidence, null, false, false).stage).toBe('diagnose');
    expect(gradeCase(candidate, allEvidence, correct, false, false).stage).toBe('repair');
    expect(gradeCase(candidate, allEvidence, correct, true, false).stage).toBe('award');
    expect(gradeCase(candidate, allEvidence, correct, true, true).stage).toBe('complete');
  });

  it('fails a wrong fault and fails a diagnosis made without measured evidence', () => {
    const wrong = gradeCase(candidate, allEvidence, { ...correct, faultIds: ['component:R1'] }, false, false);
    expect(wrong.diagnosisPassed).toBe(false);
    expect(wrong.diagnosis?.falsePositiveIds).toContain('component:R1');
    const visualOnly = gradeCase(candidate, allEvidence, { ...correct, method: 'visual' }, false, false);
    expect(visualOnly.diagnosisPassed).toBe(false);
  });

  it('does not pass a diagnosis while evidence is incomplete', () => {
    const grade = gradeCase(candidate, allEvidence.slice(0, 1), correct, false, false);
    expect(grade.diagnosisPassed).toBe(false);
    expect(grade.stage).toBe('evidence');
  });

  it('unlocks cases in order', () => {
    expect(caseUnlocked(0, [])).toBe(true);
    expect(caseUnlocked(1, [])).toBe(false);
    expect(caseUnlocked(1, ['case-divider-open'])).toBe(true);
    expect(caseUnlocked(3, ['case-divider-open'])).toBe(false);
  });

  it('a trace-only view always keeps the view inside the microscope limits', () => {
    const site = caseBoard(candidate).sites[0];
    const view = viewForSite(site, 999, 'ring', 500);
    expect(view.zoom).toBeLessThanOrEqual(20);
    expect(view.intensity).toBeLessThanOrEqual(100);
  });
});
