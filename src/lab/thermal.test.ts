import { describe, expect, it } from 'vitest';
import { verifyMission } from '../sim/repair';
import {
  createThermalSession, initialThermalProgress, isValidThermalSession, performThermalAction,
  thermalHint, thermalScore, thermalTargetForMission, thermalMission,
  type ThermalAction, type ThermalSession,
} from './thermal';

function act(session: ThermalSession, action: ThermalAction): ThermalSession {
  const result = performThermalAction(session, action);
  expect(result.ok, result.message).toBe(true);
  return result.session;
}

function prepareDiagnosis(session: ThermalSession): ThermalSession {
  let next = act(session, { type: 'measure' });
  expect(next.progress.baseline?.remainingFaults).toBe(1);
  next = act(next, { type: 'power', isolated: true });
  next = act(next, { type: 'safety', key: 'esdMat', value: true });
  next = act(next, { type: 'safety', key: 'wristStrap', value: true });
  next = act(next, { type: 'open-board' });
  next = act(next, { type: 'tool', tool: 'microscope' });
  next = act(next, { type: 'configure', patch: { microscopeZoom: 2, microscopeFocus: 50 } });
  next = act(next, { type: 'inspect' });
  const hypothesis = next.progress.inspectionEvidence === 'cold-joint' ? 'cold-joint' : 'open-component';
  next = act(next, { type: 'diagnose', hypothesis });
  for (const key of ['fumeExtractor', 'heatMat', 'clamped'] as const) next = act(next, { type: 'safety', key, value: true });
  return next;
}

function heatAndDesolder(session: ThermalSession): ThermalSession {
  let next = act(session, { type: 'tool', tool: 'hot-air' });
  next = act(next, { type: 'heat', method: 'hot-air', durationS: 3 });
  expect(next.progress.jointTempC).toBeGreaterThanOrEqual(180);
  expect(next.progress.damage).toBe(false);
  next = act(next, { type: 'desolder' });
  expect(next.progress.jointState).toBe('desoldered');
  return act(next, { type: 'cool', durationS: 8 });
}

function placeReplacement(session: ThermalSession, orientation: 'normal' | 'reversed' = 'normal'): ThermalSession {
  let next = act(session, { type: 'tool', tool: 'tweezers' });
  next = act(next, { type: 'place-replacement', orientation });
  expect(next.progress.replacementPlaced).toBe(true);
  return next;
}

function finishWithHotAir(session: ThermalSession): ThermalSession {
  let next = act(session, { type: 'tool', tool: 'hot-air' });
  next = act(next, { type: 'heat', method: 'hot-air', durationS: 3 });
  next = act(next, { type: 'reflow', method: 'hot-air' });
  expect(next.progress.jointState).toBe('repaired');
  next = act(next, { type: 'cool', durationS: 8 });
  next = act(next, { type: 'power', isolated: false });
  return next;
}

describe('hot-air and microscope repair model', () => {
  it('loads existing broken-joint and open-component missions with measurable faults', () => {
    for (const id of ['mouse-indicator', 'led-lamp-failure'] as const) {
      const session = createThermalSession(id, id === 'mouse-indicator' ? 'kada-878d' : 'station-8586');
      const mission = thermalMission(id);
      const initial = verifyMission(mission, session.circuit);
      if (id === 'mouse-indicator') expect(session.circuit.wires.some((wire) => wire.id === 'W2')).toBe(false);
      expect(initial.passed).toBe(false);
      expect(initial.remainingFaults).toBe(1);
      expect(thermalTargetForMission(mission)?.id).toBe(id === 'mouse-indicator' ? 'W2' : 'D1');
      expect(isValidThermalSession(session)).toBe(true);
    }
  });

  it('requires microscope zoom/focus, safety, and a powered baseline before rework', () => {
    let session = createThermalSession();
    expect(performThermalAction(session, { type: 'inspect' }).ok).toBe(false);
    session = act(session, { type: 'tool', tool: 'microscope' });
    expect(performThermalAction(session, { type: 'inspect' }).ok).toBe(false);
    session = act(session, { type: 'measure' });
    session = act(session, { type: 'power', isolated: true });
    session = act(session, { type: 'safety', key: 'esdMat', value: true });
    session = act(session, { type: 'safety', key: 'wristStrap', value: true });
    session = act(session, { type: 'open-board' });
    expect(performThermalAction(session, { type: 'inspect' }).ok).toBe(false);
    session = act(session, { type: 'configure', patch: { microscopeZoom: 2 } });
    session = act(session, { type: 'inspect' });
    expect(performThermalAction(session, { type: 'heat', method: 'hot-air', durationS: 3 }).ok).toBe(false);
    expect(thermalHint(session)).toMatch(/diagnosis|evidence/i);
  });

  it('completes the KADA broken-joint workflow through hot-air removal and reflow', () => {
    let session = prepareDiagnosis(createThermalSession('mouse-indicator', 'kada-878d'));
    session = heatAndDesolder(session);
    expect(session.circuit.wires.some((wire) => wire.id === 'W2')).toBe(false);
    session = placeReplacement(session);
    session = finishWithHotAir(session);
    expect(session.circuit.wires.some((wire) => wire.id === 'W2')).toBe(true);
    const unsafe = act(session, { type: 'safety', key: 'esdMat', value: false });
    expect(performThermalAction(unsafe, { type: 'verify' }).ok).toBe(false);
    session = act(unsafe, { type: 'safety', key: 'esdMat', value: true });
    const result = performThermalAction(session, { type: 'verify' });
    expect(result.passed, result.message).toBe(true);
    expect(result.session.progress.completed).toBe(true);
    expect(result.session.progress.score).toBe(100);
    expect(result.verification?.actual).toBeGreaterThan(0.006);
    expect(isValidThermalSession(result.session)).toBe(true);
  });

  it('completes the 8586 failed-LED workflow with iron, solder feed, and orientation checks', () => {
    let session = prepareDiagnosis(createThermalSession('led-lamp-failure', 'station-8586'));
    session = heatAndDesolder(session);
    expect(session.circuit.components.some((component) => component.id === 'D1')).toBe(false);
    session = placeReplacement(session);
    session = act(session, { type: 'tool', tool: 'iron' });
    session = act(session, { type: 'configure', patch: { solderWire: true, ironSetpointC: 320 } });
    expect(performThermalAction(session, { type: 'reflow', method: 'iron' }).ok).toBe(false);
    session = act(session, { type: 'heat', method: 'iron', durationS: 3 });
    session = act(session, { type: 'reflow', method: 'iron' });
    expect(session.circuit.components.find((component) => component.id === 'D1')?.params.open).not.toBe(true);
    session = act(session, { type: 'cool', durationS: 8 });
    session = act(session, { type: 'power', isolated: false });
    const result = performThermalAction(session, { type: 'verify' });
    expect(result.passed, result.message).toBe(true);
    expect(result.session.progress.completed).toBe(true);
    expect(result.verification?.actual).toBeGreaterThan(0.006);
  });

  it('rejects hot handling, excessive heat, and reversed replacement without false completion', () => {
    let session = prepareDiagnosis(createThermalSession());
    session = act(session, { type: 'tool', tool: 'hot-air' });
    session = act(session, { type: 'configure', patch: { airSetpointC: 400, airflowPct: 100, nozzleDistanceMm: 5 } });
    session = act(session, { type: 'heat', method: 'hot-air', durationS: 5 });
    expect(session.progress.damage).toBe(true);
    expect(performThermalAction(session, { type: 'desolder' }).ok).toBe(false);

    let reversed = prepareDiagnosis(createThermalSession('led-lamp-failure', 'station-8586'));
    reversed = heatAndDesolder(reversed);
    reversed = placeReplacement(reversed, 'reversed');
    reversed = act(reversed, { type: 'tool', tool: 'iron' });
    reversed = act(reversed, { type: 'configure', patch: { solderWire: true } });
    reversed = act(reversed, { type: 'heat', method: 'iron', durationS: 3 });
    reversed = act(reversed, { type: 'reflow', method: 'iron' });
    reversed = act(reversed, { type: 'cool', durationS: 8 });
    reversed = act(reversed, { type: 'power', isolated: false });
    const result = performThermalAction(reversed, { type: 'verify' });
    expect(result.passed).toBe(false);
    expect(result.session.progress.completed).toBe(false);
    expect(result.verification?.actual).not.toBe(result.verification?.expected);
  });

  it('models airflow and nozzle standoff and rejects invalid settings without mutation', () => {
    const base = prepareDiagnosis(createThermalSession());
    let low = act(base, { type: 'tool', tool: 'hot-air' });
    low = act(low, { type: 'configure', patch: { airflowPct: 20, nozzleDistanceMm: 25 } });
    let high = act(base, { type: 'tool', tool: 'hot-air' });
    high = act(high, { type: 'configure', patch: { airflowPct: 100, nozzleDistanceMm: 5 } });
    low = act(low, { type: 'heat', method: 'hot-air', durationS: 3 });
    high = act(high, { type: 'heat', method: 'hot-air', durationS: 3 });
    expect(high.progress.jointTempC).toBeGreaterThan(low.progress.jointTempC);
    expect(high.progress.airTempC).toBeGreaterThan(low.progress.airTempC);
    const invalid = performThermalAction(low, { type: 'configure', patch: { airSetpointC: 999 } });
    expect(invalid.ok).toBe(false);
    expect(invalid.session).toBe(low);
    const invalidNumber = performThermalAction(low, { type: 'configure', patch: { airSetpointC: Number.NaN } });
    expect(invalidNumber.ok).toBe(false);
    expect(invalidNumber.session).toBe(low);
    let repeated = prepareDiagnosis(createThermalSession());
    repeated = act(repeated, { type: 'tool', tool: 'hot-air' });
    repeated = act(repeated, { type: 'heat', method: 'hot-air', durationS: 1 });
    const firstOutletTemp = repeated.progress.airTempC;
    repeated = act(repeated, { type: 'heat', method: 'hot-air', durationS: 1 });
    expect(repeated.progress.airTempC).toBeGreaterThan(firstOutletTemp);
    const cooled = act(high, { type: 'cool', durationS: 4 });
    expect(cooled.progress.jointTempC).toBeLessThan(high.progress.jointTempC);
  });

  it('validates saved sessions and keeps scores deterministic', () => {
    const session = createThermalSession();
    expect(isValidThermalSession({ ...session, version: 2 })).toBe(false);
    expect(isValidThermalSession({ ...session, circuit: { ...session.circuit, wires: 'bad' } })).toBe(false);
    expect(isValidThermalSession({ ...session, progress: { ...session.progress, version: 2 } })).toBe(false);
    expect(isValidThermalSession({ ...session, progress: { ...session.progress, baseline: { passed: false } } })).toBe(false);
    const progress = initialThermalProgress('kada-878d');
    expect(thermalScore(progress)).toBe(0);
    expect(thermalScore({ ...progress, baseline: verifyMission(thermalMission('mouse-indicator'), session.circuit) })).toBe(15);
  });
});
