import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useLab } from '../state/LabContext';
import { downloadText } from '../sim/measurements';
import { rewardForMission, playWorkshopCue } from '../game/career';
import { Badge, Button } from '../components/ui';
import { Icon, type IconName } from '../components/Icon';
import { ThermalScene } from './ThermalScene';
import { readMicroscopeRecord } from './microscopeStorage';
import {
  createThermalSession, isValidThermalSession, performThermalAction, thermalHint, thermalMission,
  thermalTargetForMission, THERMAL_MISSION_IDS, THERMAL_STATIONS, THERMAL_STATION_IDS,
  type ThermalAction, type ThermalMissionId, type ThermalSession, type ThermalStationId, type ThermalTool,
} from './thermal';

const STORAGE_KEY = 'eml:professional-thermal-v1';

function loadSession(): ThermalSession | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return null;
    const parsed: unknown = JSON.parse(saved);
    return isValidThermalSession(parsed) ? parsed : null;
  } catch { return null; }
}

const toolButtons: { id: ThermalTool; label: string; icon: IconName }[] = [
  { id: 'microscope', label: 'Microscope', icon: 'zoom' },
  { id: 'hot-air', label: 'Hot air', icon: 'thermal' },
  { id: 'iron', label: 'Soldering iron', icon: 'bolt' },
  { id: 'tweezers', label: 'Tweezers', icon: 'cursor' },
];

export function ThermalWorkspace({ onOpenMicroscope }: { onOpenMicroscope?: (missionId: string) => void } = {}) {
  const { addXp, awardCareerRepair, completeMission, navigate, notify, replaceCircuit, profile, progress, missionMode, settings } = useLab();
  const [session, setSession] = useState<ThermalSession | null>(loadSession);
  const [missionId, setMissionId] = useState<ThermalMissionId>(session?.missionId ?? 'mouse-indicator');
  const [stationId, setStationId] = useState<ThermalStationId>(session?.stationId ?? 'kada-878d');
  const [pulseDuration, setPulseDuration] = useState(3);
  const [coolDuration, setCoolDuration] = useState(8);
  const [message, setMessage] = useState('Choose a station and an existing repair mission to begin.');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!session) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(session)); } catch { /* The bench remains usable without storage. */ }
  }, [session]);

  const dispatch = (action: ThermalAction) => {
    if (!session) return;
    const result = performThermalAction(session, action);
    let next = result.session;
    if (action.type === 'verify' && result.verification) {
      const id = session.missionId;
      const attempts = (progress.missions[id]?.attempts ?? 0) + 1;
      completeMission(id, {
        attempts, lastAttempt: result.message, verificationPassed: result.passed === true,
        diagnosisScore: next.progress.score, diagnosisPassed: next.progress.diagnosisConfirmed,
        ...(result.passed ? { solved: true } : {}),
      });
    }
    if (result.passed && !next.progress.rewardClaimed) {
      const id = session.missionId;
      const alreadySolved = Boolean(progress.missions[id]?.solved);
      if (!alreadySolved) addXp(200, 'thermal-rework-verified');
      if (missionMode === 'career' && !profile.completedOrders?.includes(id)) awardCareerRepair(id, rewardForMission(thermalMission(id)));
      next = { ...next, progress: { ...next.progress, rewardClaimed: true } };
      playWorkshopCue('success', settings.sound);
    }
    setSession(next);
    setMessage(result.message);
    notify(result.message, result.passed ? 'success' : result.ok ? 'info' : 'error');
  };

  const start = () => {
    const next = createThermalSession(missionId, stationId);
    setSession(next);
    setMessage(`Loaded ${thermalMission(missionId).title} on the ${THERMAL_STATIONS[stationId].shortName}. Run a powered diagnostic measurement before isolating the board.`);
    notify('Thermal repair mission loaded in an independent local save. Existing projects were not changed.', 'info');
  };
  const openSchematic = () => {
    if (!session) return;
    const circuit = { ...session.circuit, id: `thermal-rework-${session.missionId}-${Date.now()}`, name: `${thermalMission(session.missionId).device} · thermal rework` };
    replaceCircuit(circuit, { clearProject: true });
    navigate('studio');
    notify('Repaired mission netlist copied to a new schematic project. Existing saved projects are unchanged.', 'info');
  };
  const exportMission = () => {
    if (!session) return;
    downloadText(`thermal-rework-${session.missionId}-${session.stationId}.json`, JSON.stringify(session, null, 2), 'application/json');
  };
  const importMission = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!isValidThermalSession(parsed)) throw new Error('This is not a valid version-1 thermal rework mission.');
      setSession(parsed); setMissionId(parsed.missionId); setStationId(parsed.stationId); setMessage('Thermal mission restored from the local file.');
      notify('Thermal rework mission imported.', 'success');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not import the mission.', 'error'); }
    event.target.value = '';
  };

  if (!session) {
    const selectedMission = thermalMission(missionId);
    return <div className="thermal-workspace">
      <div className="lab-section-heading"><div><span className="eyebrow">PLAYABLE MILESTONE · THERMAL REWORK</span><h2>Heat with control. Inspect before you touch.</h2><p>Use two educational hot-air/soldering stations and a microscope on real repair-mission netlists. Every completion is checked by the existing circuit verifier.</p></div><Badge tone="accent">BEHAVIORAL + SOLVER</Badge></div>
      <div className="thermal-model-notice"><Icon name="info" size={16}/><div><strong>Exercise envelopes, not manufacturer ratings</strong><p>The station profiles use deterministic first-order heating/cooling and declared safety limits. They do not predict physical solder flow, fumes, ESD, component damage, or manufacturer performance. Only low-voltage training missions are included.</p></div></div>
      <section className="thermal-start-panel">
        <div className="thermal-start-copy"><span className="eyebrow">TWO GUIDED REPAIR MISSIONS</span><h2>Choose your bench</h2><p>Each mission reuses an existing hidden-fault repair circuit. Diagnose it, inspect the target, remove/replace it with safe thermal handling, then prove the repair with a fresh solve.</p><div className="thermal-start-features"><span>Hot-air removal + reflow</span><span>Iron + solder feed</span><span>Microscope zoom/focus</span><span>Persistent local progress</span></div></div>
        <div className="thermal-start-controls">
          <label>Station<select aria-label="Thermal station" value={stationId} onChange={(event) => setStationId(event.target.value as ThermalStationId)}>{THERMAL_STATION_IDS.map((id) => <option key={id} value={id}>{THERMAL_STATIONS[id].name}</option>)}</select></label>
          <p>{THERMAL_STATIONS[stationId].description} Exercise limits are simulation controls, not hardware specifications.</p>
          <label>Repair mission<select aria-label="Thermal repair mission" value={missionId} onChange={(event) => setMissionId(event.target.value as ThermalMissionId)}>{THERMAL_MISSION_IDS.map((id) => <option key={id} value={id}>{thermalMission(id).device} · {thermalMission(id).title}</option>)}</select></label>
          <div className="thermal-mission-preview"><Badge tone="warning">{selectedMission.difficulty}</Badge><strong>{selectedMission.device}</strong><p>{selectedMission.symptom}</p><small>Target and fault remain mission data; use inspection and measurement to investigate.</small></div>
          <Button variant="primary" icon="play" onClick={start}>Start thermal repair mission</Button>
        </div>
      </section>
    </div>;
  }

  const p = session.progress;
  const mission = thermalMission(session.missionId);
  const station = THERMAL_STATIONS[session.stationId];
  const target = thermalTargetForMission(mission);
  const verification = p.lastVerification ?? p.baseline;
  const steps = [
    { label: 'Measure', done: Boolean(p.baseline) },
    { label: 'Prepare & inspect', done: p.enclosureOpen && p.inspected },
    { label: 'Diagnose', done: p.diagnosisConfirmed },
    { label: 'Desolder', done: p.jointState !== 'faulty' },
    { label: 'Replace & reflow', done: p.replacementPlaced && p.jointState === 'repaired' },
    { label: 'Cool & verify', done: p.completed },
  ];
  const activeStep = steps.findIndex((step) => !step.done);
  const benchSurvey = readMicroscopeRecord(`mission:${session.missionId}`);
  return <div className="thermal-workspace">
    <div className="lab-section-heading"><div><span className="eyebrow">PLAYABLE MILESTONE · {station.shortName.toUpperCase()}</span><h2>{mission.device}: {mission.title}</h2><p>Inspect the actual mission target, control heat and airflow, handle only when cool, and verify the repaired netlist with the existing repair engine.</p></div><Badge tone={p.completed ? 'success' : p.damage ? 'danger' : 'accent'}>{p.completed ? 'MISSION VERIFIED' : p.damage ? 'THERMAL DAMAGE' : 'BEHAVIORAL + SOLVER'}</Badge></div>
    <div className="thermal-model-notice"><Icon name="info" size={16}/><div><strong>Safe simulated handling</strong><p>Power isolation, ESD, extraction, heat mat, clamp, microscope focus, cooling, and solder feed are mission interlocks—not physical safety certification. Station ranges are exercise envelopes only.</p></div></div>
    <ThermalScene session={session}/>
    <div className="thermal-step-track" aria-label="Thermal repair workflow">{steps.map((step, index) => <div key={step.label} className={step.done ? 'done' : index === activeStep ? 'active' : ''}><span>{step.done ? '✓' : index + 1}</span><strong>{step.label}</strong></div>)}</div>
    <div className="thermal-control-grid">
      <div className="thermal-main-controls">
        <section className="thermal-panel thermal-tools-panel"><div className="mini-panel-title"><span>TOOL CABINET & SAFE HANDLING</span><small>actions change mission state</small></div><div className="thermal-tool-grid">{toolButtons.map((tool) => <button key={tool.id} className={p.tool === tool.id ? 'active' : ''} aria-pressed={p.tool === tool.id} onClick={() => dispatch({ type: 'tool', tool: tool.id })}><Icon name={tool.icon} size={16}/><span>{tool.label}</span></button>)}</div>
          <div className="thermal-safety-grid">{([{ key: 'esdMat', label: 'ESD mat' }, { key: 'wristStrap', label: 'Wrist strap' }, { key: 'fumeExtractor', label: 'Fume extractor' }, { key: 'heatMat', label: 'Heat mat' }, { key: 'clamped', label: 'Board clamp' }] as const).map((item) => <label key={item.key}><input type="checkbox" checked={p[item.key]} onChange={(event) => dispatch({ type: 'safety', key: item.key, value: event.target.checked })}/><span>{item.label}</span></label>)}<label className="thermal-power-control"><input type="checkbox" checked={p.powerIsolated} onChange={(event) => dispatch({ type: 'power', isolated: event.target.checked })}/><span>Isolate circuit power</span></label></div>
          <div className="thermal-action-row"><Button size="small" variant="subtle" icon="repair" onClick={() => dispatch({ type: 'open-board' })}>Open mission board</Button><Button size="small" variant="ghost" icon="hint" onClick={() => dispatch({ type: 'hint' })}>Hint</Button></div>
        </section>

        <section className="thermal-panel thermal-microscope-panel"><div className="mini-panel-title"><span><Icon name="zoom" size={14}/> INSPECTION MICROSCOPE</span><small>simulated optical controls</small></div><div className="thermal-microscope-controls"><label>Microscope zoom <output>{p.microscopeZoom.toFixed(2)}×</output><input aria-label="Microscope zoom" type="range" min={1} max={4} step={0.25} value={p.microscopeZoom} onChange={(event) => dispatch({ type: 'configure', patch: { microscopeZoom: event.target.valueAsNumber } })}/></label><label>Microscope focus <output>{Math.round(p.microscopeFocus)}</output><input aria-label="Microscope focus" type="range" min={0} max={100} value={p.microscopeFocus} onChange={(event) => dispatch({ type: 'configure', patch: { microscopeFocus: event.target.valueAsNumber } })}/></label></div><Button size="small" variant="subtle" icon="search" onClick={() => dispatch({ type: 'inspect' })}>Inspect target</Button><p className={p.inspected ? 'evidence-good' : ''}>{p.inspected ? `Inspection evidence: ${p.inspectionEvidence.replace('-', ' ')}` : 'Zoom to at least 1.5× and focus within 35–65 before inspection.'}</p></section>

        <section className="thermal-panel thermal-station-panel"><div className="mini-panel-title"><span><Icon name="thermal" size={14}/> {station.shortName} CONTROLS</span><small>exercise envelope</small></div><div className="thermal-station-settings"><label>Hot-air setpoint (°C)<input aria-label="Hot-air setpoint" type="number" min={station.hotAir.minC} max={station.hotAir.maxC} step={5} value={p.airSetpointC} onChange={(event) => dispatch({ type: 'configure', patch: { airSetpointC: event.target.valueAsNumber } })}/></label><label>Airflow (%)<input aria-label="Airflow" type="range" min={station.hotAir.minAirflow} max={station.hotAir.maxAirflow} value={p.airflowPct} onChange={(event) => dispatch({ type: 'configure', patch: { airflowPct: event.target.valueAsNumber } })}/><output>{p.airflowPct}%</output></label><label>Nozzle distance (mm)<input aria-label="Nozzle distance" type="range" min={station.hotAir.minDistance} max={station.hotAir.maxDistance} step={1} value={p.nozzleDistanceMm} onChange={(event) => dispatch({ type: 'configure', patch: { nozzleDistanceMm: event.target.valueAsNumber } })}/><output>{p.nozzleDistanceMm} mm</output></label><label>Pulse duration (s)<select aria-label="Pulse duration" value={pulseDuration} onChange={(event) => setPulseDuration(Number(event.target.value))}>{[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value} s</option>)}</select></label></div><div className="thermal-pulse-actions"><Button size="small" variant="primary" icon="thermal" onClick={() => dispatch({ type: 'heat', method: 'hot-air', durationS: pulseDuration })}>Apply hot-air pulse</Button><Button size="small" variant="subtle" icon="reset" onClick={() => dispatch({ type: 'desolder' })}>Desolder target</Button></div>
          <div className="thermal-iron-settings"><label>Iron setpoint (°C)<input aria-label="Iron setpoint" type="number" min={station.iron.minC} max={station.iron.maxC} step={10} value={p.ironSetpointC} onChange={(event) => dispatch({ type: 'configure', patch: { ironSetpointC: event.target.valueAsNumber } })}/></label><label className="thermal-solder-feed"><input type="checkbox" checked={p.solderWire} onChange={(event) => dispatch({ type: 'configure', patch: { solderWire: event.target.checked } })}/>0.8 mm solder wire</label><Button size="small" variant="subtle" icon="bolt" onClick={() => dispatch({ type: 'heat', method: 'iron', durationS: pulseDuration })}>Apply iron pulse</Button><Button size="small" variant="primary" icon="check" onClick={() => dispatch({ type: 'reflow', method: 'iron' })}>Solder with iron</Button></div>
          <div className="thermal-reflow-row"><Button size="small" variant="subtle" icon="thermal" onClick={() => dispatch({ type: 'reflow', method: 'hot-air' })}>Reflow with hot air</Button><label>Cooling duration (s)<select aria-label="Cooling duration" value={coolDuration} onChange={(event) => setCoolDuration(Number(event.target.value))}>{[2, 4, 6, 8, 10].map((value) => <option key={value} value={value}>{value} s</option>)}</select></label><Button size="small" variant="ghost" icon="reset" onClick={() => dispatch({ type: 'cool', durationS: coolDuration })}>Cool / rest</Button></div>
        </section>

        <section className="thermal-panel thermal-replacement-panel"><div className="mini-panel-title"><span>REPLACEMENT & VERIFICATION</span><small>{target?.label ?? 'target'}</small></div><div className="thermal-replacement-controls"><label>Replacement orientation<select aria-label="Replacement orientation" value={p.orientation} onChange={(event) => dispatch({ type: 'configure', patch: { orientation: event.target.value as 'normal' | 'reversed' } })}><option value="normal">Normal polarity</option><option value="reversed">Reversed polarity</option></select></label><Button size="small" variant="subtle" icon="cursor" onClick={() => dispatch({ type: 'place-replacement' })}>Place replacement</Button></div><div className="thermal-diagnosis"><span className="eyebrow">EVIDENCE-SUPPORTED HYPOTHESIS</span><div><button className={p.diagnosis === 'cold-joint' ? 'active' : ''} onClick={() => dispatch({ type: 'diagnose', hypothesis: 'cold-joint' })}>Cold joint</button><button className={p.diagnosis === 'open-component' ? 'active' : ''} onClick={() => dispatch({ type: 'diagnose', hypothesis: 'open-component' })}>Open component</button><button className={p.diagnosis === 'reversed-component' ? 'active' : ''} onClick={() => dispatch({ type: 'diagnose', hypothesis: 'reversed-component' })}>Reversed component</button></div></div><div className="thermal-mission-buttons">{onOpenMicroscope && <Button variant="subtle" icon="zoom" onClick={() => onOpenMicroscope(session.missionId)}>Survey board under microscope</Button>}<Button variant="primary" icon="check" onClick={() => dispatch({ type: 'verify' })}>Verify repair</Button><Button variant="subtle" icon="circuit" onClick={openSchematic}>Open in schematic studio</Button><Button variant="ghost" icon="repair" onClick={() => navigate('repairs')}>Repair workshop</Button></div></section>
      </div>

      <aside className="thermal-side-column">
        <section className="thermal-panel thermal-readout-panel"><div className="mini-panel-title"><span>LIVE THERMAL READOUT</span><small>deterministic model</small></div><div className="thermal-readout-grid"><div><small>AIR OUTLET</small><strong>{p.airTempC.toFixed(1)} °C</strong></div><div><small>IRON TIP</small><strong>{p.ironTempC.toFixed(1)} °C</strong></div><div className={p.jointTempC >= 180 ? 'hot' : ''}><small>JOINT</small><strong>{p.jointTempC.toFixed(1)} °C</strong></div><div><small>PEAK JOINT</small><strong>{p.peakJointTempC.toFixed(1)} °C</strong></div></div><div className="thermal-dwell"><span>Reflow dwell <strong>{p.reflowDwellS.toFixed(2)} s</strong></span><span>Last pulse <strong>{p.lastPulseTool ? `${p.lastPulseTool} · ${p.lastPulseS.toFixed(2)} s` : 'none'}</strong></span></div><p className={p.damage ? 'damage-text' : ''}>{p.damage ? 'Damage limit exceeded. Start a new mission; verification is blocked.' : `Reflow window starts at 180 °C. Handle below 80 °C; simulated damage threshold is station-specific.`}</p></section>

        <section className="thermal-panel thermal-evidence-panel"><div className="mini-panel-title"><span><Icon name="meter" size={14}/> EXISTING REPAIR VERIFIER</span><small>{verification ? `${verification.remainingFaults}/${verification.totalFaults} faults` : 'not run'}</small></div><Button size="small" variant="subtle" icon="play" onClick={() => dispatch({ type: 'measure' })}>Run diagnostic measurement</Button><div className="thermal-verification-readout"><div><small>EXPECTED</small><strong>{verification ? `${verification.expected.toFixed(5)} ${mission.verification.unit}` : '—'}</strong></div><div><small>ACTUAL</small><strong>{verification && Number.isFinite(verification.actual) ? `${verification.actual.toFixed(5)} ${mission.verification.unit}` : '—'}</strong></div></div>{verification && <p className={verification.passed ? 'evidence-good' : 'evidence-warning'}>{verification.message}</p>}<div className="thermal-evidence-list"><span className={p.baseline ? 'done' : ''}>Powered baseline {p.baseline ? '✓' : '—'}</span><span className={p.inspected ? 'done' : ''}>Microscope {p.inspected ? '✓' : '—'}</span><span className={benchSurvey ? 'done' : ''}>Bench survey {benchSurvey ? `${benchSurvey.labelled}/${benchSurvey.sites} saved` : '—'}</span><span className={p.diagnosisConfirmed ? 'done' : ''}>Diagnosis {p.diagnosisConfirmed ? '✓' : '—'}</span><span className={p.replacementPlaced ? 'done' : ''}>Replacement {p.replacementPlaced ? '✓' : '—'}</span><span className={p.jointState === 'repaired' ? 'done' : ''}>Reflow {p.jointState === 'repaired' ? '✓' : '—'}</span><span className={p.completed ? 'done' : ''}>Fresh solve {p.completed ? '✓' : '—'}</span></div></section>

        <section className="thermal-panel thermal-score-panel"><div className="mini-panel-title"><span>MISSION SCORE</span><small>{p.score}/100</small></div><div className="thermal-score-track"><i style={{ width: `${p.score}%` }}/></div><p>Hints cost 5 points; unsupported hypotheses cost 2. Thermal damage costs 20. Completion requires the actual mission verifier to pass.</p><Button size="small" variant="ghost" icon="hint" onClick={() => dispatch({ type: 'hint' })}>Show next step</Button><p className="thermal-hint">{thermalHint(session)}</p></section>
      </aside>
    </div>
    <div className={`thermal-message ${p.completed ? 'success' : p.damage ? 'danger' : ''}`} role={p.completed ? 'status' : 'alert'}><Icon name={p.completed ? 'check' : p.damage ? 'warning' : 'info'} size={16}/><span>{message}</span></div>
    <div className="thermal-bottom-actions"><details className="thermal-netlist"><summary>Accessible circuit / netlist</summary><div className="thermal-netlist-table"><div><strong>Part / wire</strong><strong>Identity</strong><strong>State</strong></div>{session.circuit.components.filter((component) => component.type !== 'ground').map((component) => <div key={component.id}><span>{component.refdes}</span><span>{component.type}</span><span>{component.params.open ? 'OPEN' : 'INSTALLED'}</span></div>)}{session.circuit.wires.map((wire) => <div key={wire.id}><span>{wire.id}</span><span>{wire.from.componentId}.{wire.from.pin} → {wire.to.componentId}.{wire.to.pin}</span><span>CONNECTED</span></div>)}</div><p>The mission circuit is independent of saved projects. Schematic handoff creates a new circuit ID.</p></details><div><Button size="small" variant="ghost" icon="download" onClick={exportMission}>Export mission</Button><Button size="small" variant="ghost" icon="upload" onClick={() => fileRef.current?.click()}>Import mission</Button><input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={importMission}/><Button size="small" variant="ghost" icon="reset" onClick={start}>New mission</Button></div></div>
  </div>;
}
