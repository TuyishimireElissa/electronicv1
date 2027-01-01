import { useEffect, useMemo, useState } from 'react';
import { Badge, Button } from '../components/ui';
import { Icon } from '../components/Icon';
import { SAMPLE_BOARDS } from '../pcb/samples';
import { usePcbBoard, usePcbBench, usePcbPowerState, usePcbProbes, usePcbSolution, usePcbSupplySwitch, setPcbBoard, setPcbBench, setPcbBenchTerminal, resetPcbBench, setPcbProbe, setPcbSupplyConnected, dischargePcbStorage } from '../pcb/store';
import { POWER_STATUS_LABEL, boardHasStorage, powerStatus } from '../pcb/power';
import { injectFault, clearFaults, nextFaultId, replaceComponent, resolveFault } from '../pcb/repair';
import { PCB_METER_MODES, type PcbMeterMode, type ReadOptions } from '../pcb/measure';
import { readMeter } from '../pcb/meterLeads';
import { missionById } from '../pcb/missions';
import { hydratePcbMission, notePcbMissionInspection, recordPcbMissionReading, setPcbMissionSupply, usePcbMissionStore } from '../pcb/missionStore';
import { PcbMissionPanel } from './PcbMissionPanel';
import { traceConnection } from '../pcb/trace';
import {
  bridgeDraft, describeElement, elementOptions, faultCandidates, faultKindLabel, faultLocationLabel, formatMeasurement,
  PCB_INSTRUMENTS, SIMULATED_LABEL, type FaultDraft,
} from '../pcb/inspect';
import type { CopperLayer, PcbBoard } from '../pcb/model';
import type { PcbFault } from '../pcb/faults';
import { PcbBoardView } from './PcbBoardView';
import { PcbBench3D } from '../pcb3d/PcbBench3D';
import { BenchSupplyPanel } from '../pcb3d/BenchSupplyPanel';
import { restSupplyPlacement, supplyDisplay, type SupplyPlacement, type SupplyTerminal } from '../pcb3d/supply';
import { plugSocket, restInstrument, type InstrumentState } from '../pcb3d/bench';
import './pcb.css';

/**
 * PCB workspace in the Virtual lab. The board is one shared model: its copper, parts and faults are
 * compiled to the solver, and every reading here comes from that solved board. Faults are stored
 * on the board, so removing one restores the design exactly. Readings are simulated, not
 * hardware-validated.
 */

type ViewMode = 'both' | 'top' | 'bottom';
const VIEW_LAYERS: Record<ViewMode, CopperLayer[]> = { both: ['F.Cu', 'B.Cu'], top: ['F.Cu'], bottom: ['B.Cu'] };
const VIEW_LABEL: Record<ViewMode, string> = { both: 'Both layers', top: 'Top (F.Cu)', bottom: 'Bottom (B.Cu)' };

const sameBoard = (a: PcbBoard, b: PcbBoard) => JSON.stringify(a) === JSON.stringify(b);

export function PcbWorkspace() {
  const board = usePcbBoard();
  const { compiled, simulation, error, bench: benchReadout } = usePcbSolution();
  const bench = usePcbBench();
  /** Physical placement of the bench supply and its free connectors (session state, like the meter's pose). */
  const [supplyPlacement, setSupplyPlacement] = useState<SupplyPlacement>(() => restSupplyPlacement(board));
  const probes = usePcbProbes();
  const [view3d, setView3d] = useState(false);
  const [activeProbe, setActiveProbe] = useState<'a' | 'b'>('a');
  /** Physical instrument state: meter pose, lead plugs and free probe tips. Session state, like the probes. */
  const [instrument, setInstrument] = useState<InstrumentState>(() => restInstrument(board));
  const missionStore = usePcbMissionStore();
  // Bench and mission share one power state. Passive meter modes are allowed only when the board is isolated.
  const power = usePcbPowerState();
  // The J1 switch's own setting. The energised state (power) also depends on the bench, so the button reads the switch.
  const switchOn = usePcbSupplySwitch();
  const activeRun = missionStore.activeId ? missionStore.runs[missionStore.activeId] : undefined;
  const activeMission = activeRun ? missionById(activeRun.missionId) : undefined;
  const readOptions: ReadOptions = { supplyConnected: power.supplyConnected, charge: power.charge };
  const hasStorage = boardHasStorage(board);
  // The bench supply is not available during a mission: the mission uses its own J1 switch and its run stores that state.
  const supplyLocked = Boolean(activeRun);
  const benchCablesPlugged = Boolean(bench.terminals.plus || bench.terminals.minus);
  const supplyShown = supplyDisplay(bench, compiled.bench, benchReadout);
  const status = powerStatus(power, hasStorage);
  /** The supply switch. During a mission it also updates the saved run, so a reload keeps the same supply state. */
  const toggleSupply = () => {
    const next = !switchOn;
    if (activeRun) {
      const result = setPcbMissionSupply(next, new Date().toISOString());
      setNotice(result.message);
      return;
    }
    setPcbSupplyConnected(next);
    setNotice(next ? 'Supply connected to J1. The board is energised.' : 'Supply disconnected from J1. The board is de-energised.');
  };
  /** Bench supply handlers. Each one sets the store value the 3D controls also set, so both views agree. */
  const supplySettings = (update: Parameters<typeof setPcbBench>[0]) => {
    if (supplyLocked) { setNotice('The bench supply is not available during a mission.'); return; }
    setPcbBench(update);
  };
  const supplyCable = (which: SupplyTerminal, element: string | null, quiet = false) => {
    if (supplyLocked) { setNotice('The bench supply is not available during a mission.'); return { ok: false, message: 'Not available during a mission.' }; }
    const result = setPcbBenchTerminal(which, element);
    if (!quiet) setNotice(result.message);
    return result;
  };
  const resetSupply = () => {
    if (supplyLocked) { setNotice('The bench supply is not available during a mission.'); return; }
    resetPcbBench();
    setSupplyPlacement(restSupplyPlacement(board));
    setNotice('Bench supply reset: output off, cables unplugged, settings back to the start values.');
  };
  const discharge = () => {
    const result = dischargePcbStorage();
    setNotice(result.message);
  };
  useEffect(() => { hydratePcbMission(); }, []);
  // A mission start resets the bench supply in the store, so its physical placement goes back to the rest position too.
  const missionKey = missionStore.activeId;
  useEffect(() => { setSupplyPlacement(restSupplyPlacement(board)); }, [missionKey]);
  const [viewMode, setViewMode] = useState<ViewMode>('both');
  const [showSilk, setShowSilk] = useState(true);
  const [showZones, setShowZones] = useState(true);
  const [showFaults, setShowFaults] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  /** Selecting an element is an inspection during a mission. On the bench it only selects. */
  const select = (id: string | null) => {
    setSelected(id);
    if (id && activeRun) notePcbMissionInspection(id, new Date().toISOString());
  };
  const [meterMode, setMeterMode] = useState<PcbMeterMode>('dcv');
  const [candidateKey, setCandidateKey] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingSample, setPendingSample] = useState<string | null>(null);

  const layers = VIEW_LAYERS[viewMode];
  const options = useMemo(() => elementOptions(board), [board]);
  const candidates = useMemo(() => faultCandidates(board), [board]);
  const info = selected ? describeElement(board, compiled, simulation, selected) : null;
  // The reading is computed from the same state the bench shows: plug sockets, probe contacts, mode and power.
  const reading = readMeter(board, compiled, simulation, meterMode, {
    a: { socket: plugSocket(instrument.plugs.a), contact: probes.a },
    b: { socket: plugSocket(instrument.plugs.b), contact: probes.b },
  }, readOptions);
  const trace = probes.a && probes.b ? traceConnection(compiled, probes.a, probes.b) : null;
  const nameOf = (id: string | undefined) => (id ? compiled.connectivity.nets.find((net) => net.id === id)?.name ?? id : '—');
  const elementName = (element: string | null) => (element ? describeElement(board, compiled, simulation, element)?.title ?? element : 'none');

  const applyDraft = (draft: FaultDraft) => {
    const result = injectFault(board, { ...draft, id: nextFaultId(board) } as PcbFault);
    if (result.error) { setNotice(result.error); return; }
    setPcbBoard(result.board);
    setNotice(`Added ${nextFaultId(board)}: ${faultKindLabel({ ...draft, id: 'x' } as PcbFault)} at ${faultLocationLabel(board, { ...draft, id: 'x' } as PcbFault)}.`);
  };
  const injectCandidate = () => {
    const candidate = candidates.find((item) => item.key === candidateKey);
    if (!candidate) { setNotice('Choose a fault first.'); return; }
    applyDraft(candidate.draft);
  };
  const bridge = (kind: 'solder-bridge' | 'copper-short') => {
    const result = bridgeDraft(board, probes.a, probes.b, kind);
    if (!result.draft) { setNotice(result.reason); return; }
    applyDraft(result.draft);
  };
  const removeFault = (fault: PcbFault) => {
    setPcbBoard(resolveFault(board, fault.id));
    setNotice(`Removed ${fault.id}. The design is restored for that fault.`);
  };
  const fitPart = (componentId: string) => {
    const next = replaceComponent(board, componentId);
    setPcbBoard(next);
    setNotice(`Fitted a correct ${componentId}. Faults on that part are cleared.`);
  };
  const restoreDesign = () => {
    setPcbBoard(clearFaults(board));
    setNotice('Design restored: all faults removed.');
  };
  const loadSample = (id: string) => {
    const sample = SAMPLE_BOARDS.find((item) => item.id === id);
    if (!sample) return;
    const next = sample.create();
    if (!sameBoard(board, next) && pendingSample !== id) { setPendingSample(id); return; }
    setPendingSample(null);
    setPcbBoard(next);
    setPcbProbe('a', null);
    setPcbProbe('b', null);
    resetPcbBench();
    setSupplyPlacement(restSupplyPlacement(next));
    setSelected(null);
    setNotice(`Loaded ${next.name}.`);
  };

  /** Sets a probe's contact from the bench or the 2D board. Connecting a probe also clears its free tip position. */
  const connectProbe = (which: 'a' | 'b', element: string | null) => {
    setPcbProbe(which, element);
    if (element) setInstrument((previous) => ({ ...previous, tips: { ...previous.tips, [which]: null } }));
  };
  const resetInstrument = () => {
    setInstrument(restInstrument(board));
    setPcbProbe('a', null);
    setPcbProbe('b', null);
    setMeterMode('dcv');
    setActiveProbe('a');
    setNotice('Instrument reset: red lead in VΩ, black lead in COM, probes lifted, meter at its rest position, function DC volts.');
  };
  const recordMeterReading = () => {
    if (!probes.a || !probes.b) { setNotice('Place both probes first.'); return; }
    // A lead or probe problem is not a measurement, so it is not recorded. An engine refusal (for example resistance on an
    // energised board) is recorded as a refused attempt, as before: the mission counts it.
    if (reading.status === 'lead' || reading.status === 'contact') {
      setNotice(`No reading to record: ${reading.warning ?? 'check the leads and probes.'}`);
      return;
    }
    const result = recordPcbMissionReading({ mode: meterMode, a: probes.a, b: probes.b, value: reading.value, unit: reading.unit, open: reading.value === Infinity, warning: reading.warning }, new Date().toISOString());
    setNotice(result.message);
  };

  const traceFaults = trace?.throughFaults.map((id) => board.faults.find((fault) => fault.id === id)).filter((fault): fault is PcbFault => Boolean(fault)) ?? [];
  const activeStatus = (fault: PcbFault) => compiled.faults.find((status) => status.faultId === fault.id);

  return <section className="pcb-workspace" aria-label="PCB workspace" data-mission={activeRun ? activeRun.missionId : undefined}>
    <div className="lab-section-heading">
      <div>
        <span className="eyebrow">PCB WORKSPACE · PHYSICAL BOARD AND ITS ELECTRICAL MODEL</span>
        <h2>{board.name}</h2>
        <p>{board.description}</p>
      </div>
      <div className="pcb-badges">
        <Badge tone="accent">{SIMULATED_LABEL}</Badge>
        <Badge tone="warning">Not hardware-validated</Badge>
      </div>
    </div>

    {error && <div className="pcb-alert" role="alert"><Icon name="warning" size={15} /> The board solver could not solve this board: {error}. Readings are unavailable until the board is fixed.</div>}
    {notice && <div className="pcb-notice" role="status">{notice}</div>}
    {compiled.diagnostics.length > 0 && <ul className="pcb-diagnostics" aria-label="Connectivity diagnostics">{compiled.diagnostics.map((item) => <li key={item}>{item}</li>)}</ul>}

    <PcbMissionPanel board={board} meterMode={meterMode} />

    <div className="pcb-grid">
      <div className="pcb-main">
        <div className="pcb-toolbar" role="group" aria-label="View">
          <label>Layers
            <select value={viewMode} onChange={(event) => setViewMode(event.target.value as ViewMode)}>
              {(Object.keys(VIEW_LABEL) as ViewMode[]).map((mode) => <option key={mode} value={mode}>{VIEW_LABEL[mode]}</option>)}
            </select>
          </label>
          <label className="pcb-check"><input type="checkbox" checked={showSilk} onChange={(event) => setShowSilk(event.target.checked)} /> Silkscreen</label>
          <label className="pcb-check"><input type="checkbox" checked={showZones} onChange={(event) => setShowZones(event.target.checked)} /> Zones</label>
          {!activeRun && <label className="pcb-check"><input type="checkbox" checked={showFaults} onChange={(event) => setShowFaults(event.target.checked)} /> Fault marks</label>}
          <label className="pcb-check"><input type="checkbox" checked={showLabels} onChange={(event) => setShowLabels(event.target.checked)} /> Reference labels</label>
        </div>
        <div className="pcb-view-switch" role="group" aria-label="Board view">
          <Button size="small" variant={view3d ? 'ghost' : 'primary'} aria-pressed={!view3d} onClick={() => setView3d(false)}>2D board</Button>
          <Button size="small" variant={view3d ? 'primary' : 'ghost'} aria-pressed={view3d} onClick={() => setView3d(true)}>3D bench (preview)</Button>
          {view3d && <>
            <Button size="small" variant={activeProbe === 'a' ? 'primary' : 'ghost'} aria-pressed={activeProbe === 'a'} onClick={() => setActiveProbe('a')}>Probe A</Button>
            <Button size="small" variant={activeProbe === 'b' ? 'primary' : 'ghost'} aria-pressed={activeProbe === 'b'} onClick={() => setActiveProbe('b')}>Probe B</Button>
          </>}
        </div>
        {view3d ? <PcbBench3D
          board={board}
          probeA={probes.a}
          probeB={probes.b}
          activeProbe={activeProbe}
          onPick={(id) => connectProbe(activeProbe, id)}
          onProbeContact={connectProbe}
          onActiveProbeChange={setActiveProbe}
          meterMode={meterMode}
          onMeterModeChange={setMeterMode}
          instrument={instrument}
          onInstrumentChange={setInstrument}
          reading={reading}
          onResetInstrument={resetInstrument}
          supply={bench}
          supplyShown={supplyShown}
          supplyPlacement={supplyPlacement}
          supplyLocked={supplyLocked}
          onSupplySettings={supplySettings}
          onSupplyCable={supplyCable}
          onSupplyPlacementChange={setSupplyPlacement}
          onResetSupply={resetSupply}
        /> : <PcbBoardView
          board={board}
          compiled={compiled}
          layers={layers}
          showSilk={showSilk}
          showZones={showZones}
          showFaults={showFaults && !activeRun}
          showLabels={showLabels}
          selected={selected}
          probeA={probes.a}
          probeB={probes.b}
          tracePath={trace?.copperPath ?? []}
          onSelect={select}
        />}

        <BenchSupplyPanel
          board={board}
          supply={bench}
          shown={supplyShown}
          placement={supplyPlacement}
          meterPose={instrument.pose}
          locked={supplyLocked}
          onSettings={supplySettings}
          onCable={supplyCable}
          onPlacement={setSupplyPlacement}
          onReset={resetSupply}
        />

        <div className="pcb-panel pcb-instruments" aria-label="Instrument status for this board">
          <h3>Instruments on this board</h3>
          <ul>
            {PCB_INSTRUMENTS.map((instrument) => <li key={instrument.id} data-instrument={instrument.id}>
              <strong>{instrument.label}</strong> <Badge tone={instrument.status === 'routed' ? 'success' : 'neutral'}>{instrument.status === 'routed' ? 'Reads this board' : 'Not supported here'}</Badge>
              <span>{instrument.note}</span>
            </li>)}
          </ul>
        </div>
      </div>

      <aside className="pcb-side">
        <div className="pcb-panel">
          <h3>Element</h3>
          <label className="pcb-field">Choose an element
            <select aria-label="Choose an element" value={selected ?? ''} onChange={(event) => select(event.target.value || null)}>
              <option value="">None selected</option>
              {(['Pads', 'Tracks', 'Vias', 'Zones'] as const).map((group) => <optgroup key={group} label={group}>
                {options.filter((option) => option.group === group).map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </optgroup>)}
            </select>
          </label>
          {info ? <dl className="pcb-facts" data-testid="element-info">
            <dt>Name</dt><dd>{info.title}</dd>
            <dt>Kind</dt><dd>{info.kind}</dd>
            <dt>Net</dt><dd>{info.net ?? 'no copper'}</dd>
            {info.details.map((detail) => <div key={detail.label}><dt>{detail.label}</dt><dd>{detail.value}</dd></div>)}
            {info.notes.map((note) => <p key={note} className="pcb-note">{note}</p>)}
          </dl> : <p className="pcb-note">Click the board or choose an element to inspect it.</p>}
          <div className="pcb-probe-row">
            <Button size="small" variant="ghost" disabled={!selected} onClick={() => selected && connectProbe('a', selected)}>Set probe A</Button>
            <Button size="small" variant="ghost" disabled={!selected} onClick={() => selected && connectProbe('b', selected)}>Set probe B</Button>
            <Button size="small" variant="ghost" onClick={() => { setPcbProbe('a', null); setPcbProbe('b', null); }}>Clear probes</Button>
          </div>
          <p className="pcb-note">Probe A: {elementName(probes.a)} · Probe B: {elementName(probes.b)}</p>
        </div>

        <div className="pcb-panel" aria-label="Power state">
          <h3>Power state</h3>
          <div className="pcb-reading" data-testid="pcb-power-status" data-status={status}>
            <strong>{POWER_STATUS_LABEL[status]}</strong>
            <small>{status === 'energised' ? 'Passive modes (resistance, continuity, diode) are refused.' : status === 'isolated-charged' ? 'Charge is stored in the capacitors. Passive modes are refused until it is discharged.' : 'Passive modes are allowed on this isolated board.'}</small>
          </div>
          <div className="pcb-probe-row">
            <Button size="small" variant={switchOn ? 'ghost' : 'primary'} onClick={toggleSupply} disabled={activeRun?.status === 'complete' || (!activeRun && benchCablesPlugged)}>
              {!activeRun && benchCablesPlugged ? `J1 switch ${switchOn ? 'on' : 'off'} (bench owns the supply)` : switchOn ? 'Disconnect supply (J1)' : 'Connect supply (J1)'}
            </Button>
            {!activeRun && benchCablesPlugged && <small className="pcb-note">The bench supply has cables on the board, so it owns the board's supply. Unplug both bench cables to use the J1 switch.</small>}
            {hasStorage && <Button size="small" variant="ghost" onClick={discharge} disabled={power.supplyConnected || power.charge === 'discharged'}>Discharge stored charge</Button>}
          </div>
        </div>

        <div className="pcb-panel" aria-label="Board meter">
          <h3>Board meter</h3>
          <label className="pcb-field">Function
            <select value={meterMode} onChange={(event) => setMeterMode(event.target.value as PcbMeterMode)}>
              {PCB_METER_MODES.map((mode) => <option key={mode.id} value={mode.id}>{mode.label}</option>)}
            </select>
          </label>
          <div className="pcb-reading" data-testid="pcb-reading">
            <strong>{formatMeasurement(reading.value, reading.unit)}</strong>
            <span>{reading.label}{reading.netA && reading.netB ? ` · ${reading.netA} to ${reading.netB}` : ''}</span>
            {reading.warning && <small>{reading.warning}</small>}
            <small>{SIMULATED_LABEL}</small>
          </div>
          {activeRun && <div className="pcb-probe-row">
            <Button size="small" onClick={recordMeterReading} disabled={!probes.a || !probes.b || activeRun.status === 'complete' || activeRun.stage === 'receive'}>Record this reading</Button>
          </div>}
        </div>

        <div className="pcb-panel" aria-label="Trace between probes">
          <h3>Trace A to B</h3>
          {trace ? <>
            <p data-testid="trace-result">{trace.message}</p>
            {!activeRun && traceFaults.length > 0 && <ul>{traceFaults.map((fault) => <li key={fault.id}>{faultKindLabel(fault)}: {faultLocationLabel(board, fault)}</li>)}</ul>}
            {trace.copperPath.length > 0 && <p className="pcb-note">Copper path: {trace.copperPath.map((element) => describeElement(board, compiled, simulation, element)?.title ?? element).join(' → ')}</p>}
          </> : <p className="pcb-note">Set both probes to trace a connection between two points.</p>}
        </div>

        {activeRun ? <div className="pcb-panel" aria-label="Practice tools paused">
          <h3>{activeMission?.boardName ?? 'Mission board'}</h3>
          <p className="pcb-note">The board is a mission board. Its fault is not listed: find it with the instruments. Practice faults and sample boards are paused until you leave the mission.</p>
        </div> : <div className="pcb-panel" aria-label="Faults on this board">
          <h3>Faults</h3>
          {board.faults.length === 0 && <p className="pcb-note">No faults. The board is the designed circuit.</p>}
          {board.faults.length > 0 && <ul className="pcb-fault-list">
            {board.faults.map((fault) => {
              const status = activeStatus(fault);
              const componentId = 'componentId' in fault ? fault.componentId : null;
              return <li key={fault.id} data-fault={fault.id}>
                <div><strong>{fault.id}</strong> {faultKindLabel(fault)} · {faultLocationLabel(board, fault)}</div>
                <Badge tone={status?.active ? 'danger' : 'neutral'}>{status?.active ? 'Active' : 'No effect'}</Badge>
                {status && !status.active && status.reason && <small>{status.reason}</small>}
                <div className="pcb-fault-actions">
                  <Button size="small" variant="ghost" icon="reset" onClick={() => removeFault(fault)}>Remove fault</Button>
                  {componentId && <Button size="small" variant="ghost" onClick={() => fitPart(componentId)}>Fit correct part</Button>}
                </div>
              </li>;
            })}
          </ul>}
          {board.faults.length > 0 && <Button size="small" variant="ghost" onClick={restoreDesign}>Restore design (remove all faults)</Button>}
        </div>}

        {!activeRun && <div className="pcb-panel" aria-label="Add a practice fault">
          <h3>Add a practice fault</h3>
          <label className="pcb-field">Fault
            <select value={candidateKey} onChange={(event) => setCandidateKey(event.target.value)} aria-label="Fault to add">
              <option value="">Choose a fault</option>
              {(['Tracks', 'Vias', 'Parts', 'Pads'] as const).map((group) => <optgroup key={group} label={group}>
                {candidates.filter((candidate) => candidate.group === group).map((candidate) => <option key={candidate.key} value={candidate.key}>{candidate.label}</option>)}
              </optgroup>)}
            </select>
          </label>
          <Button size="small" onClick={injectCandidate} disabled={!candidateKey}>Add fault</Button>
          <div className="pcb-probe-row">
            <Button size="small" variant="ghost" onClick={() => bridge('solder-bridge')} disabled={!probes.a || !probes.b}>Solder bridge A↔B</Button>
            <Button size="small" variant="ghost" onClick={() => bridge('copper-short')} disabled={!probes.a || !probes.b}>Copper short A↔B</Button>
          </div>
          <p className="pcb-note">Faults are stored on the board, not drawn as decoration. Each one changes the electrical model the solver receives.</p>
        </div>}

        {!activeRun && <div className="pcb-panel" aria-label="Sample boards">
          <h3>Sample boards</h3>
          <div className="pcb-probe-row">
            {SAMPLE_BOARDS.map((sample) => <Button key={sample.id} size="small" variant="ghost" onClick={() => loadSample(sample.id)}>Load {sample.create().name}</Button>)}
          </div>
          {pendingSample && <div className="pcb-confirm" role="alertdialog" aria-label="Confirm board replacement">
            <p>Loading a sample replaces the current board and its faults. Continue?</p>
            <Button size="small" variant="danger" onClick={() => loadSample(pendingSample)}>Replace board</Button>
            <Button size="small" variant="ghost" onClick={() => setPendingSample(null)}>Keep current board</Button>
          </div>}
          <p className="pcb-note">The bench board is saved in this browser and survives a reload. The full-lab backup includes PCB mission progress, but not the bench board outside a mission.</p>
        </div>}
      </aside>
    </div>
  </section>;
}
