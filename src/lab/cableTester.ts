import { CABLE_COLORS, testCableWire, type CableState } from './models';

/**
 * Two-unit network cable tester model. Continuity uses the shared solver-backed
 * RJ45 model. The far-end wire map uses the destination pin for each wire.
 * Electrical continuity alone cannot distinguish an open wire from an uncrimped
 * one; a visual crimp inspection is required for that distinction.
 */

export const CABLE_VERDICTS = ['pass', 'open', 'uncrimped', 'miswired'] as const;
export type CableVerdict = (typeof CABLE_VERDICTS)[number];
export const VERDICT_LABELS: Record<CableVerdict, string> = {
  pass: 'Pass',
  open: 'Open (crimped, no continuity)',
  uncrimped: 'Uncrimped (no contact at crimp)',
  miswired: 'Miswired (far-end pin wrong)',
};

export interface CableScenario {
  id: string;
  label: string;
  description: string;
  state: CableState;
}

const straight = [0, 1, 2, 3, 4, 5, 6, 7];
const allCrimped = () => [true, true, true, true, true, true, true, true];
const noneOpen = () => [false, false, false, false, false, false, false, false];

/** Four fixed training cables; the expected map is identity (wire N lands on pin N). */
export const CABLE_SCENARIOS: CableScenario[] = [
  { id: 'cable-a', label: 'Cable A', description: 'One wire has no continuity although it is crimped.', state: { destinations: [...straight], open: [false, false, true, false, false, false, false, false], crimped: allCrimped() } },
  { id: 'cable-b', label: 'Cable B', description: 'Two wires have continuity but land on each other’s far-end pins.', state: { destinations: [0, 1, 3, 2, 4, 5, 6, 7], open: noneOpen(), crimped: allCrimped() } },
  { id: 'cable-c', label: 'Cable C', description: 'One wire is uncrimped and another is open; continuity alone cannot separate them.', state: { destinations: [...straight], open: [false, false, false, false, false, false, false, true], crimped: [true, true, true, true, true, false, true, true] } },
  { id: 'cable-d', label: 'Cable D', description: 'A known-good control cable. Reporting a fault here is a false call.', state: { destinations: [...straight], open: noneOpen(), crimped: allCrimped() } },
];

export function cableScenario(id: string): CableScenario | undefined {
  return CABLE_SCENARIOS.find((scenario) => scenario.id === id);
}

/** Ground-truth verdict for one wire. An uncrimped wire is reported as uncrimped even though it is also open. */
export function truthVerdict(state: CableState, index: number): CableVerdict {
  if (!state.crimped[index]) return 'uncrimped';
  if (state.open[index]) return 'open';
  if (state.destinations[index] !== index) return 'miswired';
  return 'pass';
}

export interface WireReading {
  index: number;
  colour: string;
  connected: boolean;
  ohms: number;
  farPin: number;
  mapOk: boolean;
}

/** Instrument readings that the bench is allowed to show: continuity and the far-end pin. */
export function readCable(state: CableState): WireReading[] {
  return state.destinations.map((destination, index) => {
    const reading = testCableWire(state, index);
    return { index, colour: CABLE_COLORS[index]!, connected: reading.connected, ohms: reading.value, farPin: destination + 1, mapOk: destination === index };
  });
}

export interface CableTesterSession {
  version: 1;
  scenarioId: string;
  tested: boolean;
  inspected: boolean[];
  answers: (CableVerdict | null)[];
  wrongSubmissions: number;
  submitted: boolean;
  completed: boolean;
  rewardClaimed: boolean;
  score: number;
}

export type CableTesterAction =
  | { type: 'test' }
  | { type: 'inspect'; index: number }
  | { type: 'answer'; index: number; verdict: CableVerdict }
  | { type: 'submit' }
  | { type: 'restart' };

export interface CableTesterResult {
  session: CableTesterSession;
  ok: boolean;
  message: string;
  correct?: number;
}

export function createCableTesterSession(scenarioId: string): CableTesterSession {
  if (!cableScenario(scenarioId)) throw new Error(`Unknown cable scenario ${scenarioId}.`);
  return { version: 1, scenarioId, tested: false, inspected: Array(8).fill(false), answers: Array(8).fill(null), wrongSubmissions: 0, submitted: false, completed: false, rewardClaimed: false, score: 0 };
}

function scoreFor(session: Pick<CableTesterSession, 'completed' | 'wrongSubmissions'>): number {
  return session.completed ? Math.max(0, 100 - session.wrongSubmissions * 10) : 0;
}

export function performCableTesterAction(session: CableTesterSession, action: CableTesterAction): CableTesterResult {
  const scenario = cableScenario(session.scenarioId);
  if (!scenario) return { session, ok: false, message: 'Unknown cable scenario.' };
  const state = scenario.state;
  const fail = (message: string): CableTesterResult => ({ session, ok: false, message });
  const withPatch = (patch: Partial<CableTesterSession>): CableTesterSession => {
    const next = { ...session, ...patch };
    next.score = scoreFor(next);
    return next;
  };
  switch (action.type) {
    case 'test':
      return { session: withPatch({ tested: true }), ok: true, message: 'Continuity and far-end map read for all eight wires.' };
    case 'inspect': {
      if (!Number.isInteger(action.index) || action.index < 0 || action.index > 7) return fail('Select a wire from 1 to 8.');
      const inspected = [...session.inspected];
      inspected[action.index] = true;
      const crimp = state.crimped[action.index] ? 'crimp is sound' : 'the conductor is not gripped by the crimp';
      return { session: withPatch({ inspected }), ok: true, message: `Visual inspection of wire ${action.index + 1}: ${crimp}.` };
    }
    case 'answer': {
      if (!Number.isInteger(action.index) || action.index < 0 || action.index > 7) return fail('Select a wire from 1 to 8.');
      if (!CABLE_VERDICTS.includes(action.verdict)) return fail('Choose a verdict from the list.');
      if (!session.tested) return fail('Run the continuity test before classifying wires.');
      const answers = [...session.answers];
      answers[action.index] = action.verdict;
      return { session: withPatch({ answers, submitted: false }), ok: true, message: `Wire ${action.index + 1} marked ${VERDICT_LABELS[action.verdict].toLowerCase()}.` };
    }
    case 'submit': {
      if (!session.tested) return fail('Run the continuity test before submitting a report.');
      if (session.answers.some((answer) => answer === null)) return fail('Classify all eight wires before submitting.');
      const wrong = session.answers.filter((answer, index) => answer !== truthVerdict(state, index)).length;
      const correct = 8 - wrong;
      if (wrong === 0) {
        return { session: withPatch({ submitted: true, completed: true }), ok: true, correct, message: 'Report verified: all eight wires classified correctly.' };
      }
      // Identify the first wrong call without revealing the correct class.
      const firstWrong = session.answers.findIndex((answer, index) => answer !== truthVerdict(state, index));
      const noContinuity = state.open[firstWrong] || !state.crimped[firstWrong];
      const needsInspection = noContinuity && !session.inspected[firstWrong];
      const hint = needsInspection ? ' Inspect the crimp of a wire with no continuity before deciding between open and uncrimped.' : '';
      return { session: withPatch({ submitted: true, wrongSubmissions: session.wrongSubmissions + 1 }), ok: false, correct, message: `${correct}/8 classifications match the measurements. Recheck wire ${firstWrong + 1}.${hint}` };
    }
    case 'restart':
      return { session: createCableTesterSession(session.scenarioId), ok: true, message: `${scenario.label} restarted with the same fault.` };
    default:
      return fail('Unknown cable tester action.');
  }
}

/** Validate a persisted cable-tester session before it can replace the bench state. */
export function isValidCableTesterSession(value: unknown): value is CableTesterSession {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  if (v.version !== 1 || typeof v.scenarioId !== 'string' || !cableScenario(v.scenarioId)) return false;
  if (typeof v.tested !== 'boolean' || typeof v.submitted !== 'boolean' || typeof v.completed !== 'boolean' || typeof v.rewardClaimed !== 'boolean') return false;
  if (!Array.isArray(v.inspected) || v.inspected.length !== 8 || !v.inspected.every((item) => typeof item === 'boolean')) return false;
  if (!Array.isArray(v.answers) || v.answers.length !== 8 || !v.answers.every((item) => item === null || CABLE_VERDICTS.includes(item as CableVerdict))) return false;
  if (typeof v.wrongSubmissions !== 'number' || !Number.isInteger(v.wrongSubmissions) || v.wrongSubmissions < 0) return false;
  if (typeof v.score !== 'number' || !Number.isFinite(v.score) || v.score < 0 || v.score > 100) return false;
  return true;
}

