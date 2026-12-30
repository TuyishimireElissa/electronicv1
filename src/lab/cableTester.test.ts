import { describe, expect, it } from 'vitest';
import { evaluateCable, INITIAL_CABLE_STATE, testCableWire } from './models';
import {
  CABLE_SCENARIOS, cableScenario, createCableTesterSession, isValidCableTesterSession, performCableTesterAction,
  readCable, truthVerdict, type CableTesterAction, type CableTesterSession, type CableVerdict,
} from './cableTester';

function act(session: CableTesterSession, action: CableTesterAction): CableTesterSession {
  const result = performCableTesterAction(session, action);
  expect(result.ok, result.message).toBe(true);
  return result.session;
}

function answerAll(session: CableTesterSession, verdicts: CableVerdict[]): CableTesterSession {
  let next = session;
  verdicts.forEach((verdict, index) => { next = act(next, { type: 'answer', index, verdict }); });
  return next;
}

describe('network cable tester model', () => {
  it('uses the shared continuity model and distinguishes continuity from the far-end wire map', () => {
    const cableB = cableScenario('cable-b')!.state;
    const readings = readCable(cableB);
    expect(readings.filter((reading) => reading.connected)).toHaveLength(8);
    expect(readings[2]).toMatchObject({ mapOk: false, farPin: 4 });
    expect(readings[3]).toMatchObject({ mapOk: false, farPin: 3 });
    expect(testCableWire(cableB, 2).connected).toBe(true);
  });

  it('classifies open, uncrimped, miswired, and control wires as ground truth', () => {
    const cableA = cableScenario('cable-a')!.state;
    expect(truthVerdict(cableA, 2)).toBe('open');
    expect(truthVerdict(cableA, 0)).toBe('pass');
    const cableC = cableScenario('cable-c')!.state;
    expect(truthVerdict(cableC, 5)).toBe('uncrimped');
    expect(truthVerdict(cableC, 7)).toBe('open');
    expect(truthVerdict(cableScenario('cable-b')!.state, 2)).toBe('miswired');
    expect(CABLE_SCENARIOS.filter((scenario) => evaluateCable(scenario.state).passed).map((scenario) => scenario.id)).toEqual(['cable-d']);
    expect(evaluateCable(cableScenario('cable-d')!.state).passed).toBe(true);
    expect(evaluateCable(INITIAL_CABLE_STATE).passed).toBe(false);
  });

  it('requires a continuity test and complete classification before any submission', () => {
    let session = createCableTesterSession('cable-a');
    expect(performCableTesterAction(session, { type: 'answer', index: 0, verdict: 'pass' }).ok).toBe(false);
    session = act(session, { type: 'test' });
    expect(performCableTesterAction(session, { type: 'submit' }).ok).toBe(false);
    expect(performCableTesterAction(session, { type: 'answer', index: 9, verdict: 'pass' }).ok).toBe(false);
    expect(performCableTesterAction(session, { type: 'answer', index: 0, verdict: 'bogus' as CableVerdict }).ok).toBe(false);
  });

  it('counts wrong submissions, hints the crimp check, and verifies a complete correct report', () => {
    let session = act(createCableTesterSession('cable-c'), { type: 'test' });
    const truth = cableScenario('cable-c')!.state;
    const wrongAnswers: CableVerdict[] = Array.from({ length: 8 }, (_, index) => (index === 5 ? 'open' : index === 7 ? 'open' : 'pass'));
    session = answerAll(session, wrongAnswers);
    const wrong = performCableTesterAction(session, { type: 'submit' });
    expect(wrong.ok).toBe(false);
    expect(wrong.message).toMatch(/Recheck wire 6/);
    expect(wrong.message).toMatch(/Inspect the crimp/);
    session = wrong.session;
    expect(session.wrongSubmissions).toBe(1);
    expect(session.completed).toBe(false);

    session = act(session, { type: 'inspect', index: 5 });
    expect(session.inspected[5]).toBe(true);
    const correct = Array.from({ length: 8 }, (_, index) => truthVerdict(truth, index));
    session = answerAll(session, correct);
    const verified = performCableTesterAction(session, { type: 'submit' });
    expect(verified.ok).toBe(true);
    expect(verified.session.completed).toBe(true);
    expect(verified.session.score).toBe(90);
  });

  it('does not award a completed control cable for reporting faults that are absent', () => {
    let session = act(createCableTesterSession('cable-d'), { type: 'test' });
    session = answerAll(session, ['pass', 'pass', 'pass', 'pass', 'pass', 'pass', 'pass', 'open']);
    const result = performCableTesterAction(session, { type: 'submit' });
    expect(result.ok).toBe(false);
    expect(result.session.completed).toBe(false);
    expect(result.session.score).toBe(0);
  });

  it('validates persisted sessions and keeps restart scoped to one cable', () => {
    const session = createCableTesterSession('cable-a');
    expect(isValidCableTesterSession(session)).toBe(true);
    expect(isValidCableTesterSession({ ...session, scenarioId: 'nope' })).toBe(false);
    expect(isValidCableTesterSession({ ...session, answers: ['pass'] })).toBe(false);
    expect(isValidCableTesterSession({ ...session, score: 150 })).toBe(false);
    const restarted = performCableTesterAction(act(session, { type: 'test' }), { type: 'restart' }).session;
    expect(restarted.tested).toBe(false);
    expect(restarted.scenarioId).toBe('cable-a');
  });
});
