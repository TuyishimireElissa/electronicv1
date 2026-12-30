import { MISSION_MAP } from '../data/missions';
import { cloneCircuit, validateCircuit } from '../sim/circuit';
import { getComponentDefinition } from '../sim/library';
import { replacementParameters, verifyMission, type RepairVerification } from '../sim/repair';
import type { Circuit, CircuitComponent, RepairMission, Wire } from '../sim/types';

export const THERMAL_MISSION_IDS = ['mouse-indicator', 'led-lamp-failure'] as const;
export const THERMAL_STATION_IDS = ['kada-878d', 'station-8586'] as const;
export type ThermalMissionId = typeof THERMAL_MISSION_IDS[number];
export type ThermalStationId = typeof THERMAL_STATION_IDS[number];
export type ThermalTool = 'microscope' | 'hot-air' | 'iron' | 'tweezers';
export type HeatTool = 'hot-air' | 'iron';
export type ThermalHypothesis = 'cold-joint' | 'open-component' | 'reversed-component';
export type ThermalSafetyKey = 'esdMat' | 'wristStrap' | 'fumeExtractor' | 'heatMat' | 'clamped';
export type ThermalJointState = 'faulty' | 'desoldered' | 'replacement-open' | 'repaired';

export interface ThermalStationProfile {
  id: ThermalStationId;
  name: string;
  shortName: string;
  description: string;
  hotAir: {
    minC: number; maxC: number; defaultC: number;
    minAirflow: number; maxAirflow: number; defaultAirflow: number;
    minDistance: number; maxDistance: number; defaultDistance: number;
    airTauS: number; jointTauS: number; damageC: number;
  };
  iron: { minC: number; maxC: number; defaultC: number; tauS: number; jointTauS: number; damageC: number };
}

/**
 * These are exercise envelopes, not manufacturer specifications. The two
 * profiles deliberately have different first-order response constants so the
 * station selector changes behavior without pretending to be a datasheet model.
 */
export const THERMAL_STATIONS: Record<ThermalStationId, ThermalStationProfile> = {
  'kada-878d': {
    id: 'kada-878d', name: 'KADA 878D++ rework station', shortName: 'KADA 878D',
    description: 'Hot-air removal/reflow plus a separate soldering-iron workflow.',
    hotAir: { minC: 100, maxC: 400, defaultC: 260, minAirflow: 20, maxAirflow: 100, defaultAirflow: 80, minDistance: 5, maxDistance: 25, defaultDistance: 8, airTauS: 1.1, jointTauS: 1.15, damageC: 280 },
    iron: { minC: 200, maxC: 450, defaultC: 320, tauS: 1.4, jointTauS: 1, damageC: 300 },
  },
  'station-8586': {
    id: 'station-8586', name: '8586 hot-air and soldering station', shortName: '8586',
    description: 'A second educational station with slower thermal response and lower exercise limits.',
    hotAir: { minC: 80, maxC: 350, defaultC: 260, minAirflow: 10, maxAirflow: 100, defaultAirflow: 80, minDistance: 5, maxDistance: 25, defaultDistance: 8, airTauS: 1.25, jointTauS: 1.25, damageC: 270 },
    iron: { minC: 200, maxC: 450, defaultC: 320, tauS: 1.5, jointTauS: 1.1, damageC: 290 },
  },
};

export interface ThermalProgress {
  version: 1;
  tool: ThermalTool;
  enclosureOpen: boolean;
  powerIsolated: boolean;
  esdMat: boolean;
  wristStrap: boolean;
  fumeExtractor: boolean;
  heatMat: boolean;
  clamped: boolean;
  microscopeZoom: number;
  microscopeFocus: number;
  inspected: boolean;
  inspectionEvidence: 'none' | 'cold-joint' | 'open-component' | 'healthy';
  baseline: RepairVerification | null;
  diagnosis: ThermalHypothesis | 'none';
  diagnosisConfirmed: boolean;
  jointState: ThermalJointState;
  replacementPlaced: boolean;
  orientation: 'normal' | 'reversed';
  airSetpointC: number;
  airflowPct: number;
  nozzleDistanceMm: number;
  ironSetpointC: number;
  solderWire: boolean;
  airTempC: number;
  ironTempC: number;
  jointTempC: number;
  peakJointTempC: number;
  reflowDwellS: number;
  lastPulseTool: HeatTool | null;
  lastPulseS: number;
  damage: boolean;
  completed: boolean;
  rewardClaimed: boolean;
  lastVerification: RepairVerification | null;
  hintsUsed: number;
  wrongAttempts: number;
  score: number;
}

export interface ThermalSession {
  version: 1;
  missionId: ThermalMissionId;
  stationId: ThermalStationId;
  circuit: Circuit;
  progress: ThermalProgress;
}

export interface ThermalActionResult {
  session: ThermalSession;
  message: string;
  ok: boolean;
  passed?: boolean;
  verification?: RepairVerification;
}

export type ThermalAction =
  | { type: 'tool'; tool: ThermalTool }
  | { type: 'safety'; key: ThermalSafetyKey; value: boolean }
  | { type: 'power'; isolated: boolean }
  | { type: 'open-board' }
  | { type: 'configure'; patch: Partial<Pick<ThermalProgress, 'microscopeZoom' | 'microscopeFocus' | 'airSetpointC' | 'airflowPct' | 'nozzleDistanceMm' | 'ironSetpointC' | 'solderWire' | 'orientation'>> }
  | { type: 'measure' }
  | { type: 'inspect' }
  | { type: 'diagnose'; hypothesis: ThermalHypothesis }
  | { type: 'heat'; method: HeatTool; durationS: number }
  | { type: 'cool'; durationS: number }
  | { type: 'desolder' }
  | { type: 'place-replacement'; orientation?: 'normal' | 'reversed' }
  | { type: 'reflow'; method: HeatTool }
  | { type: 'verify' }
  | { type: 'hint' };

export type ThermalTarget =
  | { kind: 'wire'; id: string; label: string; healthyWire: Wire }
  | { kind: 'component'; id: string; label: string; healthyComponent: CircuitComponent };

const AMBIENT_C = 25;
const REFLOW_MIN_C = 180;
const SAFE_HANDLING_C = 80;
const IRON_MISSION_MIN_C = 300;
const IRON_MISSION_MAX_C = 360;

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function isRepairVerification(value: unknown): value is RepairVerification {
  if (!isRecord(value)) return false;
  return typeof value.passed === 'boolean' && typeof value.faultActive === 'boolean'
    && finite(value.totalFaults) && finite(value.remainingFaults)
    && finite(value.expected) && finite(value.actual) && finite(value.referenceActual)
    && typeof value.referenceMatches === 'boolean' && typeof value.message === 'string';
}

export function thermalMission(id: ThermalMissionId): RepairMission {
  const mission = MISSION_MAP[id];
  if (!mission) throw new Error(`Unknown thermal mission ${id}.`);
  return mission;
}

export function thermalTargetForMission(mission: RepairMission): ThermalTarget | null {
  const fault = mission.fault;
  if (fault.kind === 'broken-joint' && fault.wireId) {
    const healthyWire = mission.healthyCircuit.wires.find((wire) => wire.id === fault.wireId);
    return healthyWire ? { kind: 'wire', id: healthyWire.id, label: `${healthyWire.id} · ${healthyWire.from.componentId}.${healthyWire.from.pin} → ${healthyWire.to.componentId}.${healthyWire.to.pin}`, healthyWire } : null;
  }
  if (fault.componentId) {
    const healthyComponent = mission.healthyCircuit.components.find((component) => component.id === fault.componentId);
    return healthyComponent ? { kind: 'component', id: healthyComponent.id, label: `${healthyComponent.refdes} · ${healthyComponent.type.replace('-', ' ')}`, healthyComponent } : null;
  }
  return null;
}

export function initialThermalProgress(stationId: ThermalStationId): ThermalProgress {
  const station = THERMAL_STATIONS[stationId];
  const progress: ThermalProgress = {
    version: 1, tool: 'microscope', enclosureOpen: false, powerIsolated: false,
    esdMat: false, wristStrap: false, fumeExtractor: false, heatMat: false, clamped: false,
    microscopeZoom: 1, microscopeFocus: 50, inspected: false, inspectionEvidence: 'none', baseline: null,
    diagnosis: 'none', diagnosisConfirmed: false, jointState: 'faulty', replacementPlaced: false, orientation: 'normal',
    airSetpointC: station.hotAir.defaultC, airflowPct: station.hotAir.defaultAirflow, nozzleDistanceMm: station.hotAir.defaultDistance,
    ironSetpointC: station.iron.defaultC, solderWire: false,
    airTempC: AMBIENT_C, ironTempC: AMBIENT_C, jointTempC: AMBIENT_C, peakJointTempC: AMBIENT_C,
    reflowDwellS: 0, lastPulseTool: null, lastPulseS: 0, damage: false,
    completed: false, rewardClaimed: false, lastVerification: null, hintsUsed: 0, wrongAttempts: 0, score: 0,
  };
  progress.score = thermalScore(progress);
  return progress;
}

export function createThermalSession(missionId: ThermalMissionId = 'mouse-indicator', stationId: ThermalStationId = 'kada-878d'): ThermalSession {
  const mission = thermalMission(missionId);
  if (!thermalTargetForMission(mission)) throw new Error(`Mission ${missionId} does not have a supported thermal target.`);
  const circuit = cloneCircuit(mission.circuit);
  circuit.name = `${mission.device} · ${THERMAL_STATIONS[stationId].shortName} thermal rework`;
  circuit.description = 'Existing repair-mission netlist used by the educational hot-air and microscope bench.';
  return { version: 1, missionId, stationId, circuit, progress: initialThermalProgress(stationId) };
}

function validCircuitShape(value: unknown): value is Circuit {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.name !== 'string' || !Array.isArray(value.components) || !Array.isArray(value.wires)) return false;
  return value.components.every((component) => isRecord(component) && typeof component.id === 'string' && typeof component.refdes === 'string' && typeof component.type === 'string' && isRecord(component.params))
    && value.wires.every((wire) => isRecord(wire) && typeof wire.id === 'string' && isRecord(wire.from) && isRecord(wire.to) && typeof wire.from.componentId === 'string' && typeof wire.from.pin === 'string' && typeof wire.to.componentId === 'string' && typeof wire.to.pin === 'string');
}

/** Validate the complete persisted shape before an imported mission can replace state. */
export function isValidThermalSession(value: unknown): value is ThermalSession {
  if (!isRecord(value) || value.version !== 1 || !THERMAL_MISSION_IDS.includes(value.missionId as ThermalMissionId) || !THERMAL_STATION_IDS.includes(value.stationId as ThermalStationId) || !validCircuitShape(value.circuit) || !isRecord(value.progress)) return false;
  try {
    if (validateCircuit(value.circuit).some((diagnostic) => diagnostic.severity === 'error')) return false;
  } catch { return false; }
  const p = value.progress;
  if (p.version !== 1) return false;
  const booleans = ['enclosureOpen', 'powerIsolated', 'esdMat', 'wristStrap', 'fumeExtractor', 'heatMat', 'clamped', 'inspected', 'diagnosisConfirmed', 'replacementPlaced', 'solderWire', 'damage', 'completed', 'rewardClaimed'] as const;
  const numbers = ['microscopeZoom', 'microscopeFocus', 'airSetpointC', 'airflowPct', 'nozzleDistanceMm', 'ironSetpointC', 'airTempC', 'ironTempC', 'jointTempC', 'peakJointTempC', 'reflowDwellS', 'lastPulseS', 'hintsUsed', 'wrongAttempts', 'score'] as const;
  if (!booleans.every((key) => typeof p[key] === 'boolean') || !numbers.every((key) => finite(p[key]))) return false;
  if (!['microscope', 'hot-air', 'iron', 'tweezers'].includes(String(p.tool)) || !['faulty', 'desoldered', 'replacement-open', 'repaired'].includes(String(p.jointState)) || !['normal', 'reversed'].includes(String(p.orientation))) return false;
  if (!['none', 'cold-joint', 'open-component', 'healthy'].includes(String(p.inspectionEvidence)) || !['none', 'cold-joint', 'open-component', 'reversed-component'].includes(String(p.diagnosis))) return false;
  if (p.lastPulseTool !== null && !['hot-air', 'iron'].includes(String(p.lastPulseTool))) return false;
  if (p.baseline !== null && !isRepairVerification(p.baseline)) return false;
  if (p.lastVerification !== null && !isRepairVerification(p.lastVerification)) return false;
  return true;
}

export function thermalScore(progress: ThermalProgress): number {
  let score = 0;
  if (progress.baseline) score += 15;
  if (progress.inspected) score += 15;
  if (progress.diagnosisConfirmed) score += 15;
  if (progress.jointState !== 'faulty') score += 15;
  if (progress.replacementPlaced) score += 10;
  if (progress.jointState === 'repaired') score += 15;
  if (progress.completed) score += 15;
  if (progress.damage) score -= 20;
  return Math.max(0, Math.min(100, score - progress.hintsUsed * 5 - progress.wrongAttempts * 2));
}

function withProgress(session: ThermalSession, patch: Partial<ThermalProgress>): ThermalSession {
  const progress = { ...session.progress, ...patch };
  progress.score = thermalScore(progress);
  return { ...session, progress };
}

function withCircuit(session: ThermalSession, circuit: Circuit): ThermalSession {
  return { ...session, circuit, progress: { ...session.progress, completed: false, lastVerification: null } };
}

function setPower(circuit: Circuit, isolated: boolean): Circuit {
  let found = false;
  const components = circuit.components.map((component) => {
    if (!['dc-source', 'ac-source', 'pulse-source', 'current-source', 'usb'].includes(component.type) || !('enabled' in component.params)) return component;
    found = true;
    return { ...component, params: { ...component.params, enabled: !isolated } };
  });
  return found ? { ...circuit, components } : circuit;
}

function requireRework(p: ThermalProgress): string | null {
  if (p.damage) return 'Simulated thermal damage is present. Start a new mission before attempting another repair.';
  if (!p.enclosureOpen) return 'Open the mission board before rework.';
  if (!p.powerIsolated) return 'Isolate circuit power before handling the board.';
  if (!p.esdMat || !p.wristStrap || !p.fumeExtractor || !p.heatMat || !p.clamped) return 'Enable ESD mat, wrist strap, fume extractor, heat mat, and board clamp before rework.';
  return null;
}

function validConfiguration(p: ThermalProgress, station: ThermalStationProfile): string | null {
  if (![p.airSetpointC, p.airflowPct, p.nozzleDistanceMm, p.ironSetpointC].every(finite)) return 'Thermal settings must be finite numbers.';
  const air = station.hotAir;
  if (p.airSetpointC < air.minC || p.airSetpointC > air.maxC) return `Hot-air setpoint must be within the ${air.minC}–${air.maxC} °C exercise envelope.`;
  if (p.airflowPct < air.minAirflow || p.airflowPct > air.maxAirflow) return `Airflow must be within ${air.minAirflow}–${air.maxAirflow}%.`;
  if (p.nozzleDistanceMm < air.minDistance || p.nozzleDistanceMm > air.maxDistance) return `Nozzle distance must be within ${air.minDistance}–${air.maxDistance} mm.`;
  if (p.ironSetpointC < station.iron.minC || p.ironSetpointC > station.iron.maxC) return `Iron setpoint must be within the ${station.iron.minC}–${station.iron.maxC} °C exercise envelope.`;
  return null;
}

function heatPulse(session: ThermalSession, method: HeatTool, durationS: number): ThermalSession {
  const p = session.progress;
  const station = THERMAL_STATIONS[session.stationId];
  const isAir = method === 'hot-air';
  const settings = isAir ? station.hotAir : station.iron;
  const target = isAir ? p.airSetpointC : p.ironSetpointC;
  const airflow = isAir ? clamp(p.airflowPct / 100, 0.05, 1) : 1;
  const distanceFactor = isAir ? clamp(1.15 - p.nozzleDistanceMm * 0.02, 0.35, 1) : 1;
  const coupling = isAir ? clamp(airflow * distanceFactor, 0.2, 1) : 0.65;
  const airTau = isAir ? station.hotAir.airTauS / (0.55 + airflow * 0.45) : station.iron.tauS;
  const jointTau = isAir ? station.hotAir.jointTauS : station.iron.jointTauS;
  // Continue from the current tool temperature so consecutive pulses integrate
  // real elapsed exposure instead of repeatedly restarting from ambient.
  const nextAir = isAir ? p.airTempC + (target - p.airTempC) * (1 - Math.exp(-durationS / airTau)) : p.airTempC;
  const nextIron = !isAir ? p.ironTempC + (target - p.ironTempC) * (1 - Math.exp(-durationS / airTau)) : p.ironTempC;
  const jointTarget = AMBIENT_C + (target - AMBIENT_C) * coupling;
  const nextJoint = p.jointTempC + (jointTarget - p.jointTempC) * (1 - Math.exp(-durationS / jointTau));
  const peak = Math.max(p.peakJointTempC, nextJoint);
  const dwell = p.reflowDwellS + (nextJoint >= REFLOW_MIN_C ? durationS : 0);
  const damage = p.damage || nextJoint > settings.damageC || dwell > 8;
  return withProgress(session, {
    airTempC: nextAir, ironTempC: nextIron, jointTempC: nextJoint, peakJointTempC: peak,
    reflowDwellS: dwell, lastPulseTool: method, lastPulseS: durationS, damage,
  });
}

function coolDown(session: ThermalSession, durationS: number): ThermalSession {
  const p = session.progress;
  const jointTau = session.stationId === 'kada-878d' ? 1.25 : 1.4;
  const factor = Math.exp(-durationS / jointTau);
  return withProgress(session, {
    airTempC: AMBIENT_C + (p.airTempC - AMBIENT_C) * factor,
    ironTempC: AMBIENT_C + (p.ironTempC - AMBIENT_C) * factor,
    jointTempC: AMBIENT_C + (p.jointTempC - AMBIENT_C) * factor,
    lastPulseTool: null, lastPulseS: 0,
  });
}

function repairedCircuit(session: ThermalSession): Circuit {
  const mission = thermalMission(session.missionId);
  const target = thermalTargetForMission(mission);
  if (!target) return session.circuit;
  const circuit = session.circuit;
  if (target.kind === 'wire') {
    const wire: Wire = { ...target.healthyWire, from: { ...target.healthyWire.from }, to: { ...target.healthyWire.to } };
    return { ...circuit, wires: [...circuit.wires.filter((candidate) => candidate.id !== target.id), wire] };
  }
  const reference = target.healthyComponent;
  const existing = circuit.components.find((component) => component.id === target.id);
  const base = existing ?? reference;
  const reversed = session.progress.orientation === 'reversed';
  const replacement: CircuitComponent = {
    ...reference,
    params: replacementParameters(base, reference),
    rotation: ((reference.rotation + (reversed ? 180 : 0)) % 360) as CircuitComponent['rotation'],
  };
  const components = circuit.components.some((component) => component.id === target.id)
    ? circuit.components.map((component) => component.id === target.id ? replacement : component)
    : [...circuit.components, replacement];
  let wires = circuit.wires.filter((wire) => wire.from.componentId !== target.id && wire.to.componentId !== target.id);
  const pins = getComponentDefinition(reference.type).pins.map((pin) => pin.name);
  for (const referenceWire of mission.healthyCircuit.wires.filter((wire) => wire.from.componentId === target.id || wire.to.componentId === target.id)) {
    let restored: Wire = { ...referenceWire, from: { ...referenceWire.from }, to: { ...referenceWire.to } };
    if (reversed && pins.length === 2) {
      const swap = (endpoint: Wire['from']): Wire['from'] => endpoint.componentId === target.id ? { ...endpoint, pin: endpoint.pin === pins[0] ? pins[1] : pins[0] } : endpoint;
      restored = { ...restored, from: swap(restored.from), to: swap(restored.to) };
    }
    if (!wires.some((wire) => wire.id === restored.id)) wires.push(restored);
  }
  return { ...circuit, components, wires };
}

export function thermalHint(session: ThermalSession): string {
  const p = session.progress;
  if (!p.baseline) return 'Run the diagnostic measurement while power is connected. Compare actual and expected readings before isolating the board.';
  if (!p.enclosureOpen) return 'Isolate power, enable ESD mat and wrist strap, then open the mission board.';
  if (!p.inspected) return 'Select Microscope, set zoom to at least 1.5× and focus near 50, then inspect the highlighted target.';
  if (!p.diagnosisConfirmed) return p.inspectionEvidence === 'cold-joint' ? 'Record the evidence-supported Cold joint hypothesis.' : 'Record the evidence-supported Open component hypothesis.';
  if (p.jointState === 'faulty') return 'Use Hot air with the default exercise settings and a 3 s pulse. Keep power isolated and all safety items enabled.';
  if (p.jointState === 'desoldered' && p.jointTempC > SAFE_HANDLING_C) return 'Cool the joint below 80 °C before selecting tweezers.';
  if (!p.replacementPlaced) return 'Select Tweezers and place a known-good replacement in normal orientation.';
  if (p.jointState === 'replacement-open') return p.lastPulseTool === 'iron' || p.ironTempC > p.airTempC ? 'Use a fresh hot-air pulse or heat the iron, then reflow/solder and cool before testing.' : 'Apply a fresh hot-air pulse for reflow, or select the iron, enable solder wire, and use a 300–360 °C setting.';
  if (p.powerIsolated) return 'Cool below 80 °C, restore circuit power, then run Verify repair.';
  if (!p.completed) return 'Run Verify repair. The existing repair verifier must clear the fault and match the known-good measurement.';
  return 'Mission complete. This is a behavioral thermal model, not manufacturer validation or physical repair qualification.';
}

/** Apply a deterministic action without mutating the input session. */
export function performThermalAction(session: ThermalSession, action: ThermalAction): ThermalActionResult {
  const p = session.progress;
  const fail = (message: string): ThermalActionResult => ({ session, message, ok: false });
  const succeed = (next: ThermalSession, message: string, verification?: RepairVerification, passed?: boolean): ThermalActionResult => ({ session: next, message, ok: passed ?? true, passed, verification });
  const station = THERMAL_STATIONS[session.stationId];
  const mission = thermalMission(session.missionId);
  const target = thermalTargetForMission(mission);

  switch (action.type) {
    case 'tool': return succeed(withProgress(session, { tool: action.tool }), `${action.tool === 'hot-air' ? 'Hot air' : action.tool === 'iron' ? 'Soldering iron' : action.tool === 'tweezers' ? 'Tweezers' : 'Microscope'} selected.`);
    case 'safety': return succeed(withProgress(session, { [action.key]: action.value }), `${action.key} ${action.value ? 'enabled' : 'disabled'}.`);
    case 'power': {
      if (!action.isolated && p.jointTempC > SAFE_HANDLING_C) return fail(`Let the joint cool below ${SAFE_HANDLING_C} °C before restoring power.`);
      const circuit = setPower(session.circuit, action.isolated);
      if (circuit === session.circuit) return fail('This mission has no controllable power source.');
      return succeed(withProgress(withCircuit(session, circuit), { powerIsolated: action.isolated }), action.isolated ? 'Circuit power isolated for virtual handling.' : 'Circuit power restored for a fresh diagnostic or verification solve.');
    }
    case 'open-board': {
      if (p.enclosureOpen) return succeed(session, 'Mission board is already exposed.');
      if (!p.powerIsolated || !p.esdMat || !p.wristStrap) return fail('Isolate power and enable ESD mat and wrist strap before opening the board.');
      return succeed(withProgress(session, { enclosureOpen: true }), 'Mission board exposed on the heat-resistant mat.');
    }
    case 'configure': {
      const numericKeys = ['microscopeZoom', 'microscopeFocus', 'airSetpointC', 'airflowPct', 'nozzleDistanceMm', 'ironSetpointC'] as const;
      if (numericKeys.some((key) => action.patch[key] !== undefined && !finite(action.patch[key]))) return fail('Numeric controls require finite values.');
      const next = withProgress(session, action.patch);
      const configurationError = validConfiguration(next.progress, station);
      if (configurationError) return fail(configurationError);
      if (action.patch.microscopeZoom !== undefined && (action.patch.microscopeZoom < 1 || action.patch.microscopeZoom > 4)) return fail('Microscope zoom must be between 1× and 4×.');
      if (action.patch.microscopeFocus !== undefined && (action.patch.microscopeFocus < 0 || action.patch.microscopeFocus > 100)) return fail('Microscope focus must be between 0 and 100.');
      return succeed(next, 'Thermal or optical controls updated.');
    }
    case 'measure': {
      if (p.powerIsolated) return fail('Restore power before taking a diagnostic measurement; isolation is for handling only.');
      const verification = verifyMission(mission, session.circuit);
      const next = withProgress(session, { baseline: verification, lastVerification: verification });
      return succeed(next, `Diagnostic solve: ${verification.remainingFaults}/${verification.totalFaults} declared faults remain; actual ${Number.isFinite(verification.actual) ? verification.actual.toFixed(5) : '—'} ${mission.verification.unit}, expected ${verification.expected.toFixed(5)} ${mission.verification.unit}.`, verification);
    }
    case 'inspect': {
      if (p.tool !== 'microscope') return fail('Select the microscope before inspecting the target.');
      if (!p.enclosureOpen) return fail('Open the mission board before microscope inspection.');
      if (p.microscopeZoom < 1.5) return fail('Increase microscope zoom to at least 1.5× for a useful inspection.');
      if (p.microscopeFocus < 35 || p.microscopeFocus > 65) return fail('Adjust microscope focus into the 35–65 inspection window.');
      const evidence: ThermalProgress['inspectionEvidence'] = target?.kind === 'wire'
        ? session.circuit.wires.some((wire) => wire.id === target.id) ? 'healthy' : 'cold-joint'
        : target?.kind === 'component' ? session.circuit.components.find((component) => component.id === target.id)?.params.open ? 'open-component' : 'healthy' : 'none';
      const next = withProgress(session, { inspected: true, inspectionEvidence: evidence });
      return succeed(next, evidence === 'healthy' ? 'Microscope evidence: the target joint/component appears intact; compare the electrical evidence.' : evidence === 'cold-joint' ? `Microscope evidence: ${target?.label} has a cold/open fillet and a visible gap.` : `Microscope evidence: ${target?.label} has an open/damaged component body; inspect its pads and polarity.`);
    }
    case 'diagnose': {
      if (!p.inspected || !p.baseline) return fail('Inspect the target and record a powered diagnostic measurement before choosing a hypothesis.');
      const expected: ThermalHypothesis = target?.kind === 'wire' ? 'cold-joint' : 'open-component';
      if (action.hypothesis !== expected) {
        const next = withProgress(session, { diagnosis: action.hypothesis, wrongAttempts: p.wrongAttempts + 1 });
        return { session: next, message: `Not supported by the evidence. Recheck ${target?.label ?? 'the target'} and the measured fault.`, ok: false };
      }
      return succeed(withProgress(session, { diagnosis: action.hypothesis, diagnosisConfirmed: true }), `Diagnosis recorded: ${expected === 'cold-joint' ? 'cold joint' : 'open component'} at ${target?.label ?? 'target'}.`);
    }
    case 'heat': {
      if (p.tool !== action.method) return fail(`Select ${action.method === 'hot-air' ? 'Hot air' : 'Soldering iron'} before applying this pulse.`);
      if (!p.diagnosisConfirmed) return fail('Record the evidence-supported diagnosis before heating the mission target.');
      const interlock = requireRework(p);
      if (interlock) return fail(interlock);
      if (p.jointState !== 'faulty' && p.jointState !== 'replacement-open') return fail('The target is not ready for a heating pulse.');
      if (!finite(action.durationS) || action.durationS < 0.25 || action.durationS > 5) return fail('Pulse duration must be between 0.25 and 5 seconds.');
      const next = heatPulse(session, action.method, action.durationS);
      const configurationError = validConfiguration(next.progress, station);
      if (configurationError) return fail(configurationError);
      const damageThreshold = action.method === 'hot-air' ? station.hotAir.damageC : station.iron.damageC;
      const message = next.progress.damage && !p.damage ? `Thermal warning: joint or exposure exceeded the simulated damage limit (${damageThreshold} °C exercise threshold). Start a new mission.` : `Applied ${action.durationS.toFixed(2)} s ${action.method === 'hot-air' ? 'hot-air' : 'iron'} pulse. Joint ${next.progress.jointTempC.toFixed(1)} °C; air ${next.progress.airTempC.toFixed(1)} °C; iron ${next.progress.ironTempC.toFixed(1)} °C.`;
      return succeed(next, message);
    }
    case 'cool': {
      if (!finite(action.durationS) || action.durationS < 0.5 || action.durationS > 10) return fail('Cooling duration must be between 0.5 and 10 seconds.');
      const next = coolDown(session, action.durationS);
      return succeed(next, `Cooling/rest ${action.durationS.toFixed(1)} s complete. Joint ${next.progress.jointTempC.toFixed(1)} °C; handling threshold ${SAFE_HANDLING_C} °C.`);
    }
    case 'desolder': {
      const interlock = requireRework(p);
      if (interlock) return fail(interlock);
      if (p.tool !== 'hot-air') return fail('Select Hot air for the SMD-style desoldering workflow.');
      if (p.jointState !== 'faulty') return fail('The target has already been desoldered or repaired.');
      if (p.lastPulseTool !== 'hot-air' || p.lastPulseS < 0.75 || p.jointTempC < REFLOW_MIN_C || p.reflowDwellS < 0.75) return fail(`Heat the target with hot air to at least ${REFLOW_MIN_C} °C and accumulate 0.75 s in the reflow range before desoldering.`);
      let circuit = session.circuit;
      if (target?.kind === 'component') circuit = { ...circuit, components: circuit.components.filter((component) => component.id !== target.id), wires: circuit.wires.filter((wire) => wire.from.componentId !== target.id && wire.to.componentId !== target.id) };
      const next = withProgress(withCircuit(session, circuit), { jointState: 'desoldered', replacementPlaced: false, lastPulseTool: null, lastPulseS: 0 });
      return succeed(next, `${target?.label ?? 'Target'} desoldered. Let it cool below ${SAFE_HANDLING_C} °C before placing a replacement.`);
    }
    case 'place-replacement': {
      const interlock = requireRework(p);
      if (interlock) return fail(interlock);
      if (p.tool !== 'tweezers') return fail('Select Tweezers before placing the replacement.');
      if (p.jointState !== 'desoldered') return fail('Desolder the faulty target before placing a replacement.');
      if (p.jointTempC > SAFE_HANDLING_C) return fail(`Wait for the joint to cool below ${SAFE_HANDLING_C} °C before handling the replacement.`);
      const orientation = action.orientation ?? p.orientation;
      return succeed(withProgress(session, { replacementPlaced: true, jointState: 'replacement-open', orientation }), `Known-good replacement placed in ${orientation} orientation. Heat and reflow/solder it before verification.`);
    }
    case 'reflow': {
      const interlock = requireRework(p);
      if (interlock) return fail(interlock);
      if (!p.replacementPlaced || p.jointState !== 'replacement-open') return fail('Place the replacement before reflow or soldering.');
      if (p.tool !== action.method) return fail(`Select ${action.method === 'hot-air' ? 'Hot air' : 'Soldering iron'} for this reflow method.`);
      if (p.lastPulseTool !== action.method || p.lastPulseS < 0.75 || p.jointTempC < REFLOW_MIN_C) return fail(`Apply a fresh ${action.method === 'hot-air' ? 'hot-air' : 'iron'} pulse to at least ${REFLOW_MIN_C} °C before ${action.method === 'hot-air' ? 'reflow' : 'soldering'}.`);
      if (action.method === 'iron' && (!p.solderWire || p.ironSetpointC < IRON_MISSION_MIN_C || p.ironSetpointC > IRON_MISSION_MAX_C)) return fail(`Enable 0.8 mm solder wire and use the educational ${IRON_MISSION_MIN_C}–${IRON_MISSION_MAX_C} °C iron range.`);
      if (p.jointTempC > (action.method === 'hot-air' ? station.hotAir.damageC : 260)) return fail('Joint is above the safe reflow window; cool and start a new mission if damage occurred.');
      const circuit = repairedCircuit(session);
      const next = withProgress(withCircuit(session, circuit), { jointState: 'repaired', lastPulseTool: null, lastPulseS: 0 });
      return succeed(next, `${target?.label ?? 'Target'} ${action.method === 'hot-air' ? 'reflowed with hot air' : 'soldered with the iron'}. Cool below ${SAFE_HANDLING_C} °C, restore power, and verify the actual circuit.`);
    }
    case 'verify': {
      if (p.damage) return fail('Thermal damage prevents verification. Start a new mission.');
      if (!p.enclosureOpen || !p.esdMat || !p.wristStrap || !p.fumeExtractor || !p.heatMat || !p.clamped) return fail('Keep the mission board exposed and all ESD, extraction, heat-mat, and clamp safety items enabled before verification.');
      if (!p.baseline || !p.inspected || !p.diagnosisConfirmed || !p.replacementPlaced || p.jointState !== 'repaired') return fail('Complete inspection, diagnosis, replacement, and reflow before verification.');
      if (p.powerIsolated) return fail('Restore circuit power before verification.');
      if (p.jointTempC > SAFE_HANDLING_C) return fail(`Cool below ${SAFE_HANDLING_C} °C before powered verification.`);
      const verification = verifyMission(mission, session.circuit);
      const passed = verification.passed;
      const next = withProgress(session, { completed: passed, lastVerification: verification });
      return { session: next, message: passed ? `Repair verified by the existing mission solver: ${verification.message} Actual ${verification.actual.toFixed(5)} ${mission.verification.unit}.` : `Verification failed: ${verification.message}`, ok: passed, passed, verification };
    }
    case 'hint': return succeed(withProgress(session, { hintsUsed: p.hintsUsed + 1 }), thermalHint(session));
    default: return fail('Unknown thermal action.');
  }
}
