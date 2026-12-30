import { simulateCircuit } from '../sim/solver';
import type { SimulationResult } from '../sim/types';
import {
  breadboardToCircuit, createLedBoard, defaultBoardParams, ledRepairPasses, measureBoard,
  type BoardMeasurement, type BoardPlacement, type BreadboardSize, type BreadboardState,
} from './breadboard';

export type ReworkTool = 'inspect' | 'screwdriver' | 'tweezers' | 'microscope' | 'probe-a' | 'probe-b' | 'meter' | 'desolder' | 'solder';
export type ReworkMeterMode = 'dcv' | 'resistance' | 'continuity' | 'diode' | 'current';
export type ReworkHypothesis = 'open-j2' | 'open-led' | 'reversed-led';

export interface ReworkEvidence {
  continuity: boolean;
  voltage: boolean;
  current: boolean;
}

export interface ReworkProgress {
  version: 1;
  activeTool: ReworkTool;
  enclosureOpen: boolean;
  screwdriverSet: 'none' | '31' | '115';
  screwdriverBit: 'none' | 'PH1' | 'flat';
  powerIsolated: boolean;
  esdMat: boolean;
  wristStrap: boolean;
  fumeExtractor: boolean;
  heatMat: boolean;
  clamped: boolean;
  microscopeUsed: boolean;
  jointInspected: boolean;
  probeA: string | null;
  probeB: string | null;
  meterMode: ReworkMeterMode;
  evidence: ReworkEvidence;
  diagnosis: ReworkHypothesis | 'none';
  diagnosisConfirmed: boolean;
  jointState: 'cold-open' | 'desoldered' | 'replacement-open' | 'soldered';
  replacementPlaced: boolean;
  sensorTemperatureC: number;
  sensorHumidityPct: number;
  sensorEnabled: boolean;
  sensorEvidence: boolean;
  solderWire: boolean;
  solderTemperatureC: number;
  completed: boolean;
  rewardClaimed: boolean;
  hintsUsed: number;
  wrongAttempts: number;
  score: number;
}

export interface ReworkSession {
  version: 1;
  board: BreadboardState;
  progress: ReworkProgress;
}

export interface ReworkActionResult {
  session: ReworkSession;
  message: string;
  ok: boolean;
  passed?: boolean;
  reading?: BoardMeasurement;
}

export type ReworkAction =
  | { type: 'tool'; tool: ReworkTool }
  | { type: 'screwdriver'; set: 'none' | '31' | '115'; bit: 'none' | 'PH1' | 'flat' }
  | { type: 'remove-screws' }
  | { type: 'power'; isolated: boolean }
  | { type: 'safety'; key: 'esdMat' | 'wristStrap' | 'fumeExtractor' | 'heatMat' | 'clamped'; value: boolean }
  | { type: 'configure'; patch: Partial<Pick<ReworkProgress, 'solderWire' | 'solderTemperatureC' | 'sensorTemperatureC' | 'sensorHumidityPct'>> }
  | { type: 'inspect' }
  | { type: 'probe'; which: 'A' | 'B'; hole: string }
  | { type: 'measure'; mode: ReworkMeterMode }
  | { type: 'diagnose'; hypothesis: ReworkHypothesis }
  | { type: 'desolder' }
  | { type: 'place-replacement'; holes: [string, string] }
  | { type: 'solder'; solderWire: boolean; temperatureC: number }
  | { type: 'sensor'; temperatureC: number; humidityPct: number; enabled: boolean }
  | { type: 'verify' }
  | { type: 'hint' };

const rowsFor = (size: BreadboardSize) => size === 830 ? 63 : 30;

/** The two physical holes occupied by the faulty J2 link in the mission board. */
export function reworkJointHoles(size: BreadboardSize): [string, string] {
  const firstRow = 2;
  const secondRow = Math.max(6, Math.floor(rowsFor(size) * 0.35));
  return [`t-${firstRow}-6`, `t-${secondRow}-0`];
}

/**
 * A mission-specific board keeps its own versioned save. The original
 * breadboard save is deliberately untouched. J2 is an open connection; D1 is
 * healthy, and S1 is a behavioral sensor/controller gate.
 */
export function createReworkBoard(size: BreadboardSize = 830): BreadboardState {
  const base = createLedBoard(size);
  return {
    version: 1,
    size,
    placements: base.placements.map((placement): BoardPlacement => {
      if (placement.id === 'source') return { ...placement, id: 'uno-supply', params: { ...placement.params, voltage: 5, enabled: true, currentLimit: 0.2 } };
      if (placement.id === 'j2') return { ...placement, params: { ...placement.params, open: true } };
      if (placement.id === 'd1') return { ...placement, params: { ...placement.params, open: false } };
      if (placement.id === 's1') return { ...placement, params: { ...placement.params, closed: false } };
      return placement;
    }),
  };
}

export function initialReworkProgress(): ReworkProgress {
  return {
    version: 1,
    activeTool: 'inspect',
    enclosureOpen: false,
    screwdriverSet: 'none',
    screwdriverBit: 'none',
    powerIsolated: false,
    esdMat: false,
    wristStrap: false,
    fumeExtractor: false,
    heatMat: false,
    clamped: false,
    microscopeUsed: false,
    jointInspected: false,
    probeA: null,
    probeB: null,
    meterMode: 'continuity',
    evidence: { continuity: false, voltage: false, current: false },
    diagnosis: 'none',
    diagnosisConfirmed: false,
    jointState: 'cold-open',
    replacementPlaced: false,
    sensorTemperatureC: 25,
    sensorHumidityPct: 50,
    sensorEnabled: false,
    sensorEvidence: false,
    solderWire: false,
    solderTemperatureC: 320,
    completed: false,
    rewardClaimed: false,
    hintsUsed: 0,
    wrongAttempts: 0,
    score: 0,
  };
}

export function createReworkSession(size: BreadboardSize = 830): ReworkSession {
  return { version: 1, board: createReworkBoard(size), progress: initialReworkProgress() };
}

export function isValidReworkSession(value: unknown): value is ReworkSession {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<ReworkSession>;
  if (candidate.version !== 1 || !candidate.board || !candidate.progress) return false;
  const board = candidate.board;
  if (board.version !== 1 || (board.size !== 400 && board.size !== 830) || !Array.isArray(board.placements)) return false;
  const p = candidate.progress;
  if (p.version !== 1 || typeof p.enclosureOpen !== 'boolean' || typeof p.powerIsolated !== 'boolean' || typeof p.completed !== 'boolean') return false;
  if (!Array.isArray(board.placements) || !board.placements.every((placement) => placement && typeof placement.id === 'string' && Array.isArray(placement.holes) && placement.holes.length === 2 && placement.params && typeof placement.params === 'object')) return false;
  return true;
}

export function reworkCircuit(board: BreadboardState) {
  return breadboardToCircuit(board);
}

export function reworkSolve(board: BreadboardState): { result: SimulationResult | null; error: string | null } {
  try { return { result: simulateCircuit(reworkCircuit(board), { analysis: 'dc' }), error: null }; }
  catch (error) { return { result: null, error: error instanceof Error ? error.message : 'The mission circuit could not be solved.' }; }
}

export function reworkSourceCurrent(board: BreadboardState): number {
  const source = board.placements.find((placement) => placement.id === 'uno-supply' || placement.kind === 'source');
  const { result } = reworkSolve(board);
  return source && result ? Math.abs(result.operatingPoint.branchCurrents[source.id] ?? 0) : 0;
}

export function reworkMeasurement(board: BreadboardState, mode: ReworkMeterMode, probeA: string | null, probeB: string | null): BoardMeasurement {
  const circuit = reworkCircuit(board);
  const { result, error } = reworkSolve(board);
  if (error || !result) return { value: Number.NaN, unit: mode === 'current' ? 'A' : mode === 'resistance' || mode === 'continuity' ? 'Ω' : 'V', label: mode, warning: error ?? 'Solver unavailable.' };
  return measureBoard(board, circuit, result, mode, probeA, probeB);
}

export function reworkJointMeasurement(board: BreadboardState, mode: ReworkMeterMode = 'resistance'): BoardMeasurement {
  const [a, b] = reworkJointHoles(board.size);
  return reworkMeasurement(board, mode, a, b);
}

function withBoard(session: ReworkSession, board: BreadboardState): ReworkSession {
  // Any circuit/sensor edit invalidates a previous completion. The reward
  // flag remains true so repeating a repair cannot farm XP.
  return { ...session, board, progress: { ...session.progress, completed: false } };
}

function withProgress(session: ReworkSession, patch: Partial<ReworkProgress>): ReworkSession {
  const progress = { ...session.progress, ...patch };
  progress.score = reworkScore(progress);
  return { ...session, progress };
}

function sourceWithPower(board: BreadboardState, enabled: boolean): BreadboardState {
  return { ...board, placements: board.placements.map((placement) => placement.id === 'uno-supply' || placement.kind === 'source' ? { ...placement, params: { ...placement.params, enabled } } : placement) };
}

function buttonWithSensor(board: BreadboardState, enabled: boolean): BreadboardState {
  return { ...board, placements: board.placements.map((placement) => placement.id === 's1' ? { ...placement, params: { ...placement.params, closed: enabled } } : placement) };
}

function replacementPlacement(size: BreadboardSize, holes: [string, string]): BoardPlacement {
  return { id: 'j2', kind: 'jumper', holes, params: { ...defaultBoardParams('jumper'), open: true } };
}

function sameHoles(actual: [string, string], expected: [string, string]): boolean {
  return (actual[0] === expected[0] && actual[1] === expected[1]) || (actual[0] === expected[1] && actual[1] === expected[0]);
}

export function reworkScore(progress: ReworkProgress): number {
  let score = 0;
  if (progress.enclosureOpen) score += 5;
  if (progress.jointInspected) score += 10;
  if (progress.evidence.continuity) score += 20;
  if (progress.diagnosisConfirmed) score += 15;
  if (progress.replacementPlaced) score += 10;
  if (progress.jointState === 'soldered') score += 15;
  if (progress.sensorEvidence) score += 10;
  if (progress.completed) score += 15;
  return Math.max(0, Math.min(100, score - progress.hintsUsed * 5 - progress.wrongAttempts * 2));
}

export function reworkHint(progress: ReworkProgress): string {
  if (!progress.enclosureOpen) return 'Select the 115-in-1 precision set and PH1 bit, choose Screwdriver, then remove the enclosure screws.';
  if (!progress.powerIsolated) return 'Isolate the Uno 5 V supply before handling the joint. Rework is a low-voltage virtual procedure.';
  if (!progress.jointInspected) return 'Choose the microscope and inspect J2. Look for a missing/cold fillet while the LED remains installed.';
  if (!progress.evidence.continuity) return 'Place both DT-830B probes on the two J2 pads and select Continuity or resistance. OL supports an open connection.';
  if (!progress.diagnosisConfirmed) return 'The evidence points to J2: choose “Open J2 connection”. The LED itself is not the fault.';
  if (progress.jointState === 'cold-open') return 'Keep power isolated and enable ESD mat, wrist strap, heat mat, fume extractor, and helping hands before choosing the desoldering pump.';
  if (!progress.replacementPlaced) return 'Choose tweezers, then click the two J2 pads in the scene to place a known-good replacement jumper.';
  if (progress.jointState !== 'soldered') return 'Keep the helping-hands clamp and all other safety items enabled; select the soldering iron, enable 0.8 mm solder, use 300–360 °C, and solder J2.';
  if (!progress.sensorEvidence) return 'Read the DHT11-style sensor and enable its behavioral controller gate so S1 can close.';
  if (!progress.completed) return 'Restore power and run Verify repair. Completion requires fresh solver current and continuity, not just a good-looking joint.';
  return 'Mission complete. The circuit is verified; physical soldering and sensor calibration still require real equipment.';
}

/** Apply one tool action to a copy of the mission. Invalid actions do not mutate the circuit. */
export function performReworkAction(session: ReworkSession, action: ReworkAction): ReworkActionResult {
  const p = session.progress;
  const fail = (message: string): ReworkActionResult => ({ session, message, ok: false });
  const succeed = (next: ReworkSession, message: string, reading?: BoardMeasurement): ReworkActionResult => ({ session: next, message, ok: true, reading });

  switch (action.type) {
    case 'tool': return succeed(withProgress(session, { activeTool: action.tool }), `${action.tool} tool selected.`);
    case 'screwdriver': return succeed(withProgress(session, { screwdriverSet: action.set, screwdriverBit: action.bit }), action.set === 'none' || action.bit === 'none' ? 'Screwdriver selection cleared.' : `${action.set === '31' ? '31-in-1' : '115-in-1'} set · ${action.bit} bit selected.`);
    case 'remove-screws': {
      if (p.activeTool !== 'screwdriver') return fail('Select the screwdriver tool first.');
      if (p.screwdriverBit !== 'PH1' || p.screwdriverSet !== '115') return fail('This enclosure uses PH1 screws. Select the 115-in-1 precision set and PH1 bit; the 31-in-1 set and flat bit will not seat.');
      if (p.enclosureOpen) return succeed(session, 'Enclosure screws are already removed.');
      return succeed(withProgress(session, { enclosureOpen: true }), 'PH1 screws removed. The Uno and training breadboard are exposed.');
    }
    case 'power': {
      const board = sourceWithPower(session.board, !action.isolated);
      return succeed(withProgress(withBoard(session, board), { powerIsolated: action.isolated }), action.isolated ? 'Uno 5 V output isolated for virtual rework.' : 'Uno 5 V output restored for a powered test.');
    }
    case 'safety': return succeed(withProgress(session, { [action.key]: action.value }), `${action.key} ${action.value ? 'enabled' : 'disabled'}.`);
    case 'configure': return succeed(withProgress(session, action.patch), 'Mission settings updated.');
    case 'inspect': {
      if (p.activeTool !== 'microscope') return fail('Select the inspection microscope before examining the joint.');
      if (!p.enclosureOpen) return fail('Open the enclosure before inspecting the board.');
      return succeed(withProgress(session, { jointInspected: true, microscopeUsed: true }), 'Microscope evidence: J2 has a missing/cold solder fillet; D1 is present and oriented anode → cathode.');
    }
    case 'probe': {
      if (p.activeTool !== `probe-${action.which.toLowerCase()}` && p.activeTool !== 'meter') return fail(`Select probe ${action.which} before placing it.`);
      return succeed(withProgress(session, action.which === 'A' ? { probeA: action.hole } : { probeB: action.hole }), `Probe ${action.which} placed on ${action.hole}.`);
    }
    case 'measure': {
      if (!p.probeA || !p.probeB) return fail('Place both meter probes before taking a reading.');
      const reading = reworkMeasurement(session.board, action.mode, p.probeA, p.probeB);
      const isJoint = sameHoles([p.probeA, p.probeB], reworkJointHoles(session.board.size));
      const evidence = { ...p.evidence };
      const openResistance = !Number.isFinite(reading.value) || Math.abs(reading.value) > 1e6;
      if (isJoint && (action.mode === 'continuity' || action.mode === 'resistance') && openResistance) evidence.continuity = true;
      if (action.mode === 'dcv' && Number.isFinite(reading.value) && Math.abs(reading.value) >= 4.5) evidence.voltage = true;
      if (action.mode === 'current' && Number.isFinite(reading.value) && Math.abs(reading.value) > 0.001) evidence.current = true;
      const next = withProgress(session, { meterMode: action.mode, evidence });
      return succeed(next, reading.warning ?? `${reading.label}: ${Number.isFinite(reading.value) ? reading.value.toFixed(3) : 'OL'} ${reading.unit}`, reading);
    }
    case 'diagnose': {
      if (!p.jointInspected || !p.evidence.continuity) return fail('Inspect J2 and record an open-continuity reading before choosing a hypothesis.');
      if (action.hypothesis !== 'open-j2') {
        const next = withProgress(session, { diagnosis: action.hypothesis, wrongAttempts: p.wrongAttempts + 1 });
        return { session: next, message: `Not supported by the evidence: ${action.hypothesis === 'open-led' ? 'the isolated LED is present and oriented correctly' : 'the LED orientation is correct'}. Recheck the J2 pads.`, ok: false };
      }
      return succeed(withProgress(session, { diagnosis: action.hypothesis, diagnosisConfirmed: true, wrongAttempts: p.wrongAttempts + (action.hypothesis === 'open-j2' ? 0 : 1) }), 'Diagnosis recorded: open J2 connection. The LED model itself is healthy.');
    }
    case 'desolder': {
      if (p.activeTool !== 'desolder') return fail('Select the desoldering pump before removing the joint.');
      if (!p.enclosureOpen || !p.powerIsolated || !p.esdMat || !p.wristStrap || !p.fumeExtractor || !p.heatMat || !p.clamped) return fail('Rework interlock: open the enclosure, isolate power, and enable ESD mat, wrist strap, heat mat, fume extraction, and helping hands.');
      if (!p.diagnosisConfirmed) return fail('Record the J2 diagnosis before rework.');
      const board = { ...session.board, placements: session.board.placements.filter((placement) => placement.id !== 'j2') };
      return succeed(withProgress(withBoard(session, board), { jointState: 'desoldered', replacementPlaced: false }), 'Old J2 joint desoldered and the link lifted. Place a replacement with tweezers.');
    }
    case 'place-replacement': {
      if (p.activeTool !== 'tweezers') return fail('Select tweezers before placing the replacement jumper.');
      if (p.jointState !== 'desoldered') return fail('Desolder the old joint before placing the replacement.');
      if (!sameHoles(action.holes, reworkJointHoles(session.board.size))) return fail('Place the replacement across the two J2 pads shown in the mission instructions.');
      const board = { ...session.board, placements: [...session.board.placements, replacementPlacement(session.board.size, action.holes)] };
      return succeed(withProgress(withBoard(session, board), { replacementPlaced: true, jointState: 'replacement-open' }), 'Known-good J2 jumper placed with tweezers. It remains open until soldered.');
    }
    case 'solder': {
      if (p.activeTool !== 'solder') return fail('Select the soldering iron before soldering J2.');
      if (!p.replacementPlaced || p.jointState !== 'replacement-open') return fail('Place the replacement jumper before soldering.');
      if (!p.powerIsolated || !p.esdMat || !p.wristStrap || !p.fumeExtractor || !p.heatMat || !p.clamped) return fail('Soldering interlock: isolate power and enable ESD, wrist strap, heat mat, fume extraction, and helping hands.');
      if (!action.solderWire) return fail('Select 0.8 mm solder wire before reflowing the joint.');
      if (!Number.isFinite(action.temperatureC) || action.temperatureC < 300 || action.temperatureC > 360) return fail('Use the documented educational soldering range of 300–360 °C.');
      const board = { ...session.board, placements: session.board.placements.map((placement) => placement.id === 'j2' ? { ...placement, params: { ...placement.params, open: false } } : placement) };
      return succeed(withProgress(withBoard(session, board), { jointState: 'soldered', solderWire: action.solderWire, solderTemperatureC: action.temperatureC }), 'J2 solder joint reflowed. Inspect the fillet, then perform a fresh powered verification.');
    }
    case 'sensor': {
      const valid = Number.isFinite(action.temperatureC) && action.temperatureC >= -40 && action.temperatureC <= 125 && Number.isFinite(action.humidityPct) && action.humidityPct >= 0 && action.humidityPct <= 100;
      const enabled = action.enabled && valid;
      const board = buttonWithSensor(session.board, enabled);
      return succeed(withProgress(withBoard(session, board), { sensorTemperatureC: action.temperatureC, sensorHumidityPct: action.humidityPct, sensorEnabled: enabled, sensorEvidence: enabled }), enabled ? `DHT11-style reading recorded: ${action.temperatureC.toFixed(1)} °C, ${action.humidityPct.toFixed(1)}% RH. Behavioral S1 gate closed.` : 'Sensor gate open. Enter a valid reading and enable the behavioral controller gate.');
    }
    case 'verify': {
      const board = sourceWithPower(session.board, true);
      const solved = reworkSolve(board);
      const current = reworkSourceCurrent(board);
      const joint = reworkJointMeasurement(board, 'resistance');
      const legacyPass = ledRepairPasses(board).passed;
      const passed = Boolean(solved.result && legacyPass && p.diagnosisConfirmed && p.replacementPlaced && p.jointState === 'soldered' && p.sensorEvidence && current > 0.001 && Number.isFinite(joint.value) && joint.value < 1);
      const next = withProgress(withBoard(session, board), { powerIsolated: false, completed: passed });
      const message = passed ? `Repair verified: ${(current * 1000).toFixed(2)} mA source current; J2 continuity ${joint.value.toFixed(3)} Ω. Sensor gate and fresh solve both passed.` : `Verification failed: ${current <= 0.001 ? 'no useful LED current' : 'required mission evidence or a repaired joint is incomplete'}. Required evidence: ${JSON.stringify({ diagnosis: p.diagnosisConfirmed, replacement: p.replacementPlaced, joint: p.jointState, sensor: p.sensorEvidence })}.`;
      return { session: next, message, ok: passed, passed, reading: joint };
    }
    case 'hint': return succeed(withProgress(session, { hintsUsed: p.hintsUsed + 1 }), reworkHint(p));
    default: return fail('Unknown rework action.');
  }
}
