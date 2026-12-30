import { describe, expect, it } from 'vitest';
import {
  createReworkBoard, createReworkSession, performReworkAction, reworkJointMeasurement,
  reworkHint, reworkScore, reworkSourceCurrent, type ReworkSession,
} from './rework';
import { breadboardToCircuit } from './breadboard';
import { simulateCircuit } from '../sim/solver';

function act(session: ReworkSession, action: Parameters<typeof performReworkAction>[1]) {
  const result = performReworkAction(session, action);
  expect(result.ok, result.message).toBe(true);
  return result.session;
}

function reachDiagnosis(session: ReworkSession): ReworkSession {
  let next = act(session, { type: 'screwdriver', set: '115', bit: 'PH1' });
  next = act(next, { type: 'tool', tool: 'screwdriver' });
  next = act(next, { type: 'remove-screws' });
  next = act(next, { type: 'power', isolated: true });
  next = act(next, { type: 'tool', tool: 'microscope' });
  next = act(next, { type: 'inspect' });
  next = act(next, { type: 'tool', tool: 'probe-a' });
  next = act(next, { type: 'probe', which: 'A', hole: 't-2-6' });
  next = act(next, { type: 'tool', tool: 'probe-b' });
  next = act(next, { type: 'probe', which: 'B', hole: 't-22-0' });
  next = act(next, { type: 'measure', mode: 'continuity' });
  next = act(next, { type: 'diagnose', hypothesis: 'open-j2' });
  return next;
}

describe('Arduino rework mission model', () => {
  it('starts with an open J2 connection but a healthy LED and a real open solve', () => {
    const board = createReworkBoard();
    const result = simulateCircuit(breadboardToCircuit(board), { analysis: 'dc' });
    expect(board.placements.find((part) => part.id === 'j2')?.params.open).toBe(true);
    expect(board.placements.find((part) => part.id === 'd1')?.params.open).toBe(false);
    expect(reworkSourceCurrent(board)).toBeLessThan(1e-6);
    expect(reworkJointMeasurement(board).value).toBeGreaterThan(1e6);
    expect(reworkJointMeasurement(board, 'continuity').value).toBe(Number.POSITIVE_INFINITY);
  });

  it('requires the correct screwdriver and evidence before rework', () => {
    let session = createReworkSession();
    expect(performReworkAction(session, { type: 'remove-screws' }).ok).toBe(false);
    session = act(session, { type: 'screwdriver', set: '115', bit: 'flat' });
    session = act(session, { type: 'tool', tool: 'screwdriver' });
    expect(performReworkAction(session, { type: 'remove-screws' }).ok).toBe(false);
    expect(session.progress.enclosureOpen).toBe(false);
    session = act(session, { type: 'screwdriver', set: '31', bit: 'PH1' });
    expect(performReworkAction(session, { type: 'remove-screws' }).ok).toBe(false);
    expect(session.progress.enclosureOpen).toBe(false);
  });

  it('requires the helping-hands clamp before desoldering', () => {
    let session = reachDiagnosis(createReworkSession());
    for (const key of ['esdMat', 'wristStrap', 'fumeExtractor', 'heatMat'] as const) session = act(session, { type: 'safety', key, value: true });
    session = act(session, { type: 'tool', tool: 'desolder' });
    const result = performReworkAction(session, { type: 'desolder' });
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/helping hands/i);
    expect(reworkHint(session.progress)).toMatch(/helping hands/i);
    expect(session.board.placements.some((part) => part.id === 'j2')).toBe(true);
  });

  it('completes the full tool, placement, sensor, and solver workflow', () => {
    let session = reachDiagnosis(createReworkSession());
    expect(session.progress.evidence.continuity).toBe(true);
    for (const [key, value] of [['esdMat', true], ['wristStrap', true], ['fumeExtractor', true], ['heatMat', true], ['clamped', true]] as const) {
      session = act(session, { type: 'safety', key, value });
    }
    session = act(session, { type: 'tool', tool: 'desolder' });
    session = act(session, { type: 'desolder' });
    expect(session.board.placements.some((part) => part.id === 'j2')).toBe(false);
    session = act(session, { type: 'tool', tool: 'tweezers' });
    session = act(session, { type: 'place-replacement', holes: ['t-2-6', 't-22-0'] });
    expect(session.board.placements.find((part) => part.id === 'j2')?.params.open).toBe(true);
    session = act(session, { type: 'tool', tool: 'solder' });
    expect(performReworkAction(session, { type: 'solder', solderWire: false, temperatureC: 320 }).ok).toBe(false);
    expect(performReworkAction(session, { type: 'solder', solderWire: true, temperatureC: 290 }).ok).toBe(false);
    expect(session.board.placements.find((part) => part.id === 'j2')?.params.open).toBe(true);
    session = act(session, { type: 'solder', solderWire: true, temperatureC: 320 });
    expect(session.board.placements.find((part) => part.id === 'j2')?.params.open).toBe(false);
    session = act(session, { type: 'sensor', temperatureC: 31.5, humidityPct: 62, enabled: true });
    const result = performReworkAction(session, { type: 'verify' });
    expect(result.passed).toBe(true);
    expect(result.session.progress.completed).toBe(true);
    expect(result.session.progress.score).toBeGreaterThanOrEqual(90);
    expect(reworkSourceCurrent(result.session.board)).toBeGreaterThan(0.001);
    expect(reworkJointMeasurement(result.session.board).value).toBeLessThan(1);
  });

  it('does not verify while the joint or sensor gate remains open', () => {
    let session = reachDiagnosis(createReworkSession());
    const failed = performReworkAction(session, { type: 'verify' });
    expect(failed.passed).toBe(false);
    expect(failed.session.progress.completed).toBe(false);
    expect(reworkScore(session.progress)).toBeGreaterThan(0);
  });

  it('supports the 400-point geometry and rejects invalid replacement holes', () => {
    const session = createReworkSession(400);
    expect(session.board.size).toBe(400);
    expect(performReworkAction(session, { type: 'place-replacement', holes: ['t-0-0', 't-1-0'] }).ok).toBe(false);
  });
});
