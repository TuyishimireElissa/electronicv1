import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useLab } from '../state/LabContext';
import { downloadText } from '../sim/measurements';
import { Badge, Button } from '../components/ui';
import { Icon, type IconName } from '../components/Icon';
import { formatEngineering } from '../sim/circuit';
import type { BreadboardSize } from './breadboard';
import {
  createReworkSession, isValidReworkSession, performReworkAction,
  reworkCircuit, reworkJointMeasurement, reworkMeasurement, reworkSourceCurrent,
  type ReworkAction, type ReworkMeterMode, type ReworkSession, type ReworkTool,
} from './rework';
import { ReworkScene } from './ReworkScene';

const STORAGE_KEY = 'eml:professional-rework-v1';

function loadSession(): ReworkSession | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return null;
    const parsed: unknown = JSON.parse(saved);
    return isValidReworkSession(parsed) ? parsed : null;
  } catch { return null; }
}

function readingText(reading: ReturnType<typeof reworkMeasurement>): string {
  if (Number.isNaN(reading.value)) return '—';
  if (!Number.isFinite(reading.value) || reading.unit === 'Ω' && Math.abs(reading.value) > 1e6) return 'OL';
  return formatEngineering(reading.value, reading.unit, 4);
}

const toolButtons: { id: ReworkTool; label: string; icon: IconName }[] = [
  { id: 'inspect', label: 'Inspect', icon: 'search' },
  { id: 'screwdriver', label: 'Screwdriver', icon: 'repair' },
  { id: 'tweezers', label: 'Tweezers', icon: 'cursor' },
  { id: 'microscope', label: 'Microscope', icon: 'zoom' },
  { id: 'probe-a', label: 'Probe A', icon: 'cursor' },
  { id: 'probe-b', label: 'Probe B', icon: 'meter' },
  { id: 'meter', label: 'DT-830B meter', icon: 'instrument' },
  { id: 'desolder', label: 'Desolder pump', icon: 'repair' },
  { id: 'solder', label: 'Soldering iron', icon: 'bolt' },
];

export function ReworkWorkspace() {
  const { addXp, navigate, notify, replaceCircuit } = useLab();
  const [session, setSession] = useState<ReworkSession | null>(loadSession);
  const [size, setSize] = useState<BreadboardSize>(session?.board.size ?? 830);
  const [pendingHole, setPendingHole] = useState<string | null>(null);
  const [message, setMessage] = useState('Start the mission to load the faulty J2 connection.');
  const [sensorGateDraft, setSensorGateDraft] = useState(session?.progress.sensorEnabled ?? false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!session) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(session)); } catch { /* The mission remains usable without storage. */ }
  }, [session]);
  useEffect(() => { setSensorGateDraft(session?.progress.sensorEnabled ?? false); }, [session?.progress.sensorEnabled]);

  const current = session ? reworkSourceCurrent(session.board) : 0;
  const jointReading = useMemo(() => session ? reworkJointMeasurement(session.board, 'resistance') : null, [session]);
  const liveReading = useMemo(() => session ? reworkMeasurement(session.board, session.progress.meterMode, session.progress.probeA, session.progress.probeB) : null, [session]);
  const p = session?.progress;

  const dispatch = (action: ReworkAction) => {
    if (!session) return;
    const result = performReworkAction(session, action);
    const rewarded = Boolean(result.passed && !result.session.progress.rewardClaimed);
    const next = rewarded ? { ...result.session, progress: { ...result.session.progress, rewardClaimed: true } } : result.session;
    setSession(next);
    setMessage(result.message);
    if (action.type === 'tool') setPendingHole(null);
    if (rewarded) addXp(250, 'Arduino Uno open-joint repair verified');
    notify(result.message, result.ok || result.passed ? 'success' : 'error');
  };
  const start = (nextSize: BreadboardSize) => {
    setSize(nextSize);
    setSession(createReworkSession(nextSize));
    setPendingHole(null);
    setMessage('Mission loaded: J2 is open, D1 is healthy, and the behavioral sensor gate is open. Begin with the correct screwdriver.');
    notify('Arduino rework mission loaded. Existing breadboard and project saves were not changed.', 'info');
  };
  const handleHole = (hole: string) => {
    if (!session || !p) return;
    if (p.activeTool === 'probe-a' || p.activeTool === 'probe-b') {
      dispatch({ type: 'probe', which: p.activeTool === 'probe-a' ? 'A' : 'B', hole });
      return;
    }
    if (p.activeTool === 'tweezers' && p.jointState === 'desoldered') {
      if (!pendingHole) { setPendingHole(hole); setMessage(`First replacement pad ${hole} selected. Click the second J2 pad.`); return; }
      if (pendingHole === hole) { setPendingHole(null); setMessage('Choose two different J2 pads.'); return; }
      dispatch({ type: 'place-replacement', holes: [pendingHole, hole] });
      setPendingHole(null);
      return;
    }
    setMessage('Select a tool first: Probe A/B for measurement, tweezers for replacement placement, or microscope for inspection.');
  };
  const openSchematic = () => {
    if (!session) return;
    const circuit = { ...reworkCircuit(session.board), id: `arduino-rework-${session.board.size}-${Date.now()}`, name: `Arduino Uno rework · ${session.board.size}-point breadboard` };
    replaceCircuit(circuit, { clearProject: true });
    navigate('studio');
    notify('Mission netlist sent to a new schematic project. Existing saved projects are unchanged.', 'info');
  };
  const exportMission = () => {
    if (!session) return;
    downloadText(`arduino-rework-${session.board.size}.json`, JSON.stringify(session, null, 2), 'application/json');
  };
  const importMission = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!isValidReworkSession(parsed)) throw new Error('This is not a valid version-1 Arduino rework mission.');
      setSession(parsed); setSize(parsed.board.size); setPendingHole(null); setMessage('Mission restored from the local file.');
      notify('Arduino rework mission imported.', 'success');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not import the mission.', 'error'); }
    event.target.value = '';
  };

  const steps = p ? [
    { label: 'Open & isolate', done: p.enclosureOpen && p.powerIsolated },
    { label: 'Inspect & measure', done: p.jointInspected && p.evidence.continuity },
    { label: 'Diagnose', done: p.diagnosisConfirmed },
    { label: 'Desolder & place', done: p.replacementPlaced },
    { label: 'Solder & verify', done: p.jointState === 'soldered' && p.completed },
  ] : [];

  return <div className="rework-workspace">
    <div className="lab-section-heading"><div><span className="eyebrow">PLAYABLE MILESTONE · ARDUINO UNO REWORK</span><h2>Find the open joint. Prove the repair.</h2><p>A premium virtual repair bench with original 2.5D artwork, real breadboard nets, tool interlocks, behavioral sensor input, and solver-backed completion evidence.</p></div><Badge tone={p?.completed ? 'success' : 'accent'}>{p?.completed ? 'MISSION VERIFIED' : 'BEHAVIORAL + SOLVER'}</Badge></div>
    <div className="rework-model-notice"><Icon name="info" size={16}/><div><strong>Simplified models, real circuit state</strong><p>The Uno is a behavioral 5 V controller/supply, not AVR emulation. The DHT11-style sensor drives an explicitly behavioral S1 gate. LED current and J2 continuity come from the existing MNA solver. Physical soldering, ESD, and sensor calibration still require real equipment.</p></div></div>

    {!session ? <section className="rework-start-panel"><div><span className="eyebrow">MISSION 01 · OPEN CONNECTION</span><h2>Arduino Uno sensor indicator</h2><p>Open the enclosure with PH1, isolate power, inspect J2 with the microscope, measure it with the DT-830B-style meter, desolder and replace the link with tweezers, solder it, then verify the repaired sensor/LED circuit.</p><div className="rework-start-meta"><span>830 or 400 holes</span><span>PH1 · tweezers · microscope</span><span>Desolder · solder · verify</span></div></div><div className="rework-start-actions"><label>Mission board size<select aria-label="Rework mission board size" value={size} onChange={(event) => setSize(Number(event.target.value) as BreadboardSize)}><option value={830}>830 points</option><option value={400}>400 points</option></select></label><Button variant="primary" icon="play" onClick={() => start(size)}>Start Arduino rework mission</Button></div></section> : <>
      <ReworkScene session={session} onHole={handleHole} pendingHole={pendingHole}/>
      <div className="rework-step-track" aria-label="Arduino repair workflow">{steps.map((step, index) => <div key={step.label} className={step.done ? 'done' : index === steps.findIndex((candidate) => !candidate.done) ? 'active' : ''}><span>{step.done ? '✓' : index + 1}</span><strong>{step.label}</strong></div>)}</div>
      <div className="rework-control-grid">
        <section className="rework-action-panel"><div className="mini-panel-title"><span>TOOL CABINET & SAFE REWORK</span><small>actions change mission state</small></div><div className="rework-tool-grid">{toolButtons.map((tool) => <button key={tool.id} className={p?.activeTool === tool.id ? 'active' : ''} aria-pressed={p?.activeTool === tool.id} onClick={() => dispatch({ type: 'tool', tool: tool.id })}><Icon name={tool.icon} size={16}/><span>{tool.label}</span></button>)}</div>
          <div className="rework-tool-settings"><label>Screwdriver set<select aria-label="Screwdriver set" value={p?.screwdriverSet ?? 'none'} onChange={(event) => dispatch({ type: 'screwdriver', set: event.target.value as 'none' | '31' | '115', bit: p?.screwdriverBit ?? 'none' })}><option value="none">Not selected</option><option value="31">31-in-1 set</option><option value="115">115-in-1 precision set</option></select></label><label>Bit<select aria-label="Screwdriver bit" value={p?.screwdriverBit ?? 'none'} onChange={(event) => dispatch({ type: 'screwdriver', set: p?.screwdriverSet ?? 'none', bit: event.target.value as 'none' | 'PH1' | 'flat' })}><option value="none">Select bit</option><option value="PH1">PH1 precision</option><option value="flat">Flat / wrong</option></select></label></div>
          <div className="rework-safety-grid">{([{ key: 'esdMat', label: 'ESD mat' }, { key: 'wristStrap', label: 'Wrist strap' }, { key: 'fumeExtractor', label: 'Fume extractor' }, { key: 'heatMat', label: 'Heat mat' }, { key: 'clamped', label: 'Helping hands' }] as const).map((item) => <label key={item.key}><input type="checkbox" checked={p?.[item.key] ?? false} onChange={(event) => dispatch({ type: 'safety', key: item.key, value: event.target.checked })}/><span>{item.label}</span></label>)}<label className="rework-power-control"><input type="checkbox" checked={p?.powerIsolated ?? false} onChange={(event) => dispatch({ type: 'power', isolated: event.target.checked })}/><span>5 V isolated</span></label></div>
          <div className="rework-action-buttons"><Button size="small" variant="subtle" icon="repair" onClick={() => dispatch({ type: 'remove-screws' })}>Remove enclosure screws</Button><Button size="small" variant="subtle" icon="zoom" onClick={() => dispatch({ type: 'inspect' })}>Inspect J2 joint</Button><Button size="small" variant="danger" icon="repair" onClick={() => dispatch({ type: 'desolder' })}>Desolder J2</Button></div>
          <div className="rework-solder-settings"><label><input type="checkbox" checked={p?.solderWire ?? false} onChange={(event) => dispatch({ type: 'configure', patch: { solderWire: event.target.checked } })}/>0.8 mm solder wire</label><label>Iron temperature (°C)<input aria-label="Soldering temperature" type="number" min={300} max={360} step={10} value={p?.solderTemperatureC ?? 320} onChange={(event) => dispatch({ type: 'configure', patch: { solderTemperatureC: event.target.valueAsNumber } })}/></label><Button size="small" variant="primary" icon="bolt" onClick={() => dispatch({ type: 'solder', solderWire: p?.solderWire ?? false, temperatureC: p?.solderTemperatureC ?? 320 })}>Solder J2</Button></div>
          <div className="rework-diagnosis"><span className="eyebrow">EVIDENCE-BASED HYPOTHESIS</span><div><button className={p?.diagnosis === 'open-j2' ? 'active' : ''} onClick={() => dispatch({ type: 'diagnose', hypothesis: 'open-j2' })}>Open J2 connection</button><button className={p?.diagnosis === 'open-led' ? 'active' : ''} onClick={() => dispatch({ type: 'diagnose', hypothesis: 'open-led' })}>Open LED</button><button className={p?.diagnosis === 'reversed-led' ? 'active' : ''} onClick={() => dispatch({ type: 'diagnose', hypothesis: 'reversed-led' })}>Reversed LED</button></div></div>
          <div className="rework-mission-buttons"><Button variant="ghost" icon="hint" onClick={() => dispatch({ type: 'hint' })}>Hint</Button><Button variant="primary" icon="check" onClick={() => dispatch({ type: 'verify' })}>Verify repair</Button><Button variant="subtle" icon="circuit" onClick={openSchematic}>Open in schematic studio</Button></div>
        </section>

        <div className="rework-side-column">
          <section className="rework-meter-panel"><div className="mini-panel-title"><span><Icon name="meter" size={14}/> DT-830B-STYLE METER</span><small>actual solver readings</small></div><div className="rework-meter-modes">{([{ id: 'dcv', label: 'DC V' }, { id: 'resistance', label: 'Ω' }, { id: 'continuity', label: 'Continuity' }, { id: 'diode', label: 'Diode' }, { id: 'current', label: 'mA/A' }] as { id: ReworkMeterMode; label: string }[]).map((mode) => <button key={mode.id} className={p?.meterMode === mode.id ? 'active' : ''} onClick={() => dispatch({ type: 'measure', mode: mode.id })}>{mode.label}</button>)}</div><div className="rework-probe-buttons"><Button size="small" variant="subtle" onClick={() => dispatch({ type: 'tool', tool: 'probe-a' })}>Place probe A</Button><Button size="small" variant="subtle" onClick={() => dispatch({ type: 'tool', tool: 'probe-b' })}>Place probe B</Button></div><div className="rework-meter-display" data-rework-meter><strong>{liveReading ? readingText(liveReading) : '—'}</strong><span>{liveReading?.unit ?? ''}</span></div><p>{liveReading?.warning ?? liveReading?.label ?? 'Start the mission to use the meter.'}</p><div className="rework-probe-labels"><span>A · {p?.probeA ?? 'not placed'}</span><span>B · {p?.probeB ?? 'not placed'}</span></div><p className="rework-meter-help">For the fault: probe the two labeled J2 pads, then choose Continuity or Ω. OL is evidence of the open connection.</p></section>
          <section className="rework-sensor-panel"><div className="mini-panel-title"><span><Icon name="thermal" size={14}/> DHT11-STYLE SENSOR GATE</span><small>behavioral input</small></div><div className="rework-sensor-inputs"><label>Temperature (°C)<input aria-label="Mission sensor temperature" type="number" min={-40} max={125} step={0.5} value={p?.sensorTemperatureC ?? 25} onChange={(event) => dispatch({ type: 'configure', patch: { sensorTemperatureC: event.target.valueAsNumber } })}/></label><label>Humidity (%)<input aria-label="Mission sensor humidity" type="number" min={0} max={100} step={0.5} value={p?.sensorHumidityPct ?? 50} onChange={(event) => dispatch({ type: 'configure', patch: { sensorHumidityPct: event.target.valueAsNumber } })}/></label></div><label className="rework-sensor-gate"><input type="checkbox" checked={sensorGateDraft} onChange={(event) => setSensorGateDraft(event.target.checked)}/><span>Enable behavioral controller gate</span></label><Button size="small" variant="subtle" icon="thermal" onClick={() => dispatch({ type: 'sensor', temperatureC: p?.sensorTemperatureC ?? 25, humidityPct: p?.sensorHumidityPct ?? 50, enabled: sensorGateDraft })}>Read sensor / update gate</Button><p>The sensor reading closes S1 only when enabled. It is not a calibrated DHT11 measurement or a physical bus model.</p></section>
          <section className="rework-evidence-panel"><div className="mini-panel-title"><span>EVIDENCE & COMPLETION</span><small>{p?.score ?? 0}/100</small></div><div className="rework-score-track"><i style={{ width: `${p?.score ?? 0}%` }}/></div><div className="rework-evidence-list"><span className={p?.jointInspected ? 'done' : ''}>Inspection {p?.jointInspected ? '✓' : '—'}</span><span className={p?.evidence.continuity ? 'done' : ''}>Open continuity {p?.evidence.continuity ? '✓' : '—'}</span><span className={p?.diagnosisConfirmed ? 'done' : ''}>Diagnosis {p?.diagnosisConfirmed ? '✓' : '—'}</span><span className={p?.replacementPlaced ? 'done' : ''}>Replacement {p?.replacementPlaced ? '✓' : '—'}</span><span className={p?.sensorEvidence ? 'done' : ''}>Sensor gate {p?.sensorEvidence ? '✓' : '—'}</span><span className={p?.completed ? 'done' : ''}>Fresh solve {p?.completed ? '✓' : '—'}</span></div><p>Current: <strong>{current > 0.001 ? `${(current * 1000).toFixed(2)} mA` : 'no useful current'}</strong> · J2: <strong>{jointReading && Number.isFinite(jointReading.value) && Math.abs(jointReading.value) <= 1e6 ? `${jointReading.value.toFixed(3)} Ω` : 'OL'}</strong></p><p className="rework-score-note">Hints cost 5 points each; unsupported hypotheses cost 2. Completion requires the actual repaired circuit and sensor gate, not appearance.</p></section>
        </div>
      </div>
      <div className={`rework-message ${p?.completed ? 'success' : ''}`} role={p?.completed ? 'status' : 'alert'}><Icon name={p?.completed ? 'check' : 'info'} size={16}/><span>{message}</span></div>
      <div className="rework-bottom-actions"><details className="rework-netlist"><summary>Accessible schematic / netlist</summary><div className="rework-netlist-table"><div><strong>Part</strong><strong>Holes / connection</strong><strong>State</strong></div>{session.board.placements.map((part) => <div key={part.id}><span>{part.id} · {part.kind}</span><span>{part.holes.join(' → ')}</span><span>{part.params.open ? 'OPEN' : part.id === 's1' ? part.params.closed ? 'CLOSED' : 'OPEN GATE' : 'INSTALLED'}</span></div>)}</div><p>Open in schematic studio to edit this as a new saved project; the mission save is independent.</p></details><div><Button size="small" variant="ghost" icon="download" onClick={exportMission}>Export mission</Button><Button size="small" variant="ghost" icon="upload" onClick={() => fileRef.current?.click()}>Import mission</Button><input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={importMission}/><Button size="small" variant="ghost" icon="reset" onClick={() => start(session.board.size)}>New mission</Button></div></div>
    </>}
  </div>;
}
