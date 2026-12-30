import { useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useLab } from '../state/LabContext';
import { formatEngineering } from '../sim/circuit';
import { downloadText } from '../sim/measurements';
import { simulateCircuit } from '../sim/solver';
import type { SimulationResult } from '../sim/types';
import { Badge, Button } from '../components/ui';
import { Icon } from '../components/Icon';
import {
  BOARD_PARTS, BOARD_WIDTH, boardHeight, boardPinNames, breadboardToCircuit, createLedBoard,
  defaultBoardParams, emptyBoard, getBoardHoles, holeMap, isValidBoardState, measureBoard,
  boardLedEvidence, type BoardPartKind, type BoardPlacement, type BreadboardHole, type BreadboardSize, type BreadboardState,
} from './breadboard';
import { LedRepairPanel } from './LedRepairPanel';

const STORAGE_KEY = 'eml:professional-breadboard-v1';
type Tool = 'inspect' | 'probe-a' | 'probe-b';
type MeterMode = 'dcv' | 'resistance' | 'continuity' | 'diode' | 'current';

function loadBoard(): BreadboardState {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed: unknown = JSON.parse(saved);
      if (isValidBoardState(parsed)) return parsed;
    }
  } catch { /* A damaged optional board save must not block the lab. */ }
  return createLedBoard();
}

function placementName(placement: BoardPlacement): string {
  return BOARD_PARTS.find((part) => part.kind === placement.kind)?.label ?? placement.kind;
}

function measurementText(measurement: ReturnType<typeof measureBoard>): string {
  if (Number.isNaN(measurement.value)) return '—';
  if (!Number.isFinite(measurement.value)) return 'OL';
  return formatEngineering(measurement.value, measurement.unit, 4);
}

export function BreadboardWorkspace() {
  const { replaceCircuit, navigate, notify } = useLab();
  const [board, setBoard] = useState<BreadboardState>(loadBoard);
  const [activePart, setActivePart] = useState<BoardPartKind | 'inspect'>('inspect');
  const [tool, setTool] = useState<Tool>('inspect');
  const [pendingHole, setPendingHole] = useState<string | null>(null);
  const [focusedHole, setFocusedHole] = useState('t-0-0');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [probeA, setProbeA] = useState<string | null>(null);
  const [probeB, setProbeB] = useState<string | null>(null);
  const [meterMode, setMeterMode] = useState<MeterMode>('dcv');
  const [zoom, setZoom] = useState(1);
  const fileRef = useRef<HTMLInputElement>(null);
  const holeRefs = useRef(new Map<string, SVGGElement>());
  const holes = useMemo(() => getBoardHoles(board.size), [board.size]);
  const holeLookup = useMemo(() => holeMap(board.size), [board.size]);
  const circuit = useMemo(() => breadboardToCircuit(board), [board]);
  const solved = useMemo<{ result: SimulationResult | null; error: string | null }>(() => {
    try { return { result: simulateCircuit(circuit, { analysis: 'dc' }), error: null }; }
    catch (error) { return { result: null, error: error instanceof Error ? error.message : 'The breadboard solver could not solve this circuit.' }; }
  }, [circuit]);
  const measurement = useMemo(() => solved.result ? measureBoard(board, circuit, solved.result, meterMode, probeA, probeB) : { value: Number.NaN, unit: meterMode === 'current' ? 'A' : meterMode === 'resistance' || meterMode === 'continuity' ? 'Ω' : 'V', label: meterMode, warning: solved.error ?? 'Run the solver to take a measurement.' }, [board, circuit, solved, meterMode, probeA, probeB]);
  const selected = board.placements.find((placement) => placement.id === selectedId) ?? null;
  const ledEvidence = useMemo(() => boardLedEvidence(board), [board]);
  const connectedNets = useMemo(() => new Set(board.placements.flatMap((placement) => placement.holes.map((hole) => holeLookup.get(hole)?.net).filter((net): net is string => Boolean(net)))), [board, holeLookup]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(board)); } catch { /* Storage can be disabled; the board still works in memory. */ }
  }, [board]);
  useEffect(() => { if (!holeLookup.has(focusedHole)) setFocusedHole('t-0-0'); }, [focusedHole, holeLookup]);

  const focusHole = (id: string) => {
    if (!holeLookup.has(id)) return;
    setFocusedHole(id);
    holeRefs.current.get(id)?.focus();
  };
  const handleHole = (hole: BreadboardHole) => {
    setFocusedHole(hole.id);
    if (tool === 'probe-a' || tool === 'probe-b') {
      if (tool === 'probe-a') setProbeA(hole.id); else setProbeB(hole.id);
      setTool('inspect');
      notify(`Probe ${tool === 'probe-a' ? 'A' : 'B'} placed on ${hole.label}.`, 'success');
      return;
    }
    if (activePart === 'inspect') {
      const placement = board.placements.find((candidate) => candidate.holes.includes(hole.id));
      setSelectedId(placement?.id ?? null);
      return;
    }
    if (!pendingHole) { setPendingHole(hole.id); return; }
    if (pendingHole === hole.id) { setPendingHole(null); return; }
    const part = BOARD_PARTS.find((candidate) => candidate.kind === activePart);
    if (!part) return;
    const id = `${activePart}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const placement: BoardPlacement = { id, kind: activePart, holes: [pendingHole, hole.id], params: defaultBoardParams(activePart) };
    setBoard((current) => ({ ...current, placements: [...current.placements, placement] }));
    setSelectedId(id);
    setPendingHole(null);
    setActivePart('inspect');
    notify(`${part.label} placed: ${holeLookup.get(pendingHole)?.label} → ${hole.label}.`, 'success');
  };
  const onHoleKeyDown = (event: ReactKeyboardEvent<SVGGElement>, hole: BreadboardHole) => {
    if (event.key === 'Enter' || event.code === 'Space') { event.preventDefault(); handleHole(hole); return; }
    let next: BreadboardHole | undefined;
    if (hole.kind === 'terminal') {
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') next = holes.find((candidate) => candidate.kind === 'terminal' && candidate.column === hole.column && candidate.row === hole.row + (event.key === 'ArrowUp' ? -1 : 1));
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') next = holes.find((candidate) => candidate.kind === 'terminal' && candidate.row === hole.row && candidate.column === hole.column + (event.key === 'ArrowLeft' ? -1 : 1));
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') next = holes.find((candidate) => candidate.kind === 'rail' && candidate.rail === hole.rail && candidate.index === hole.index + (event.key === 'ArrowLeft' ? -1 : 1));
    if (next) { event.preventDefault(); focusHole(next.id); }
  };
  const changeSize = (size: BreadboardSize) => {
    const nextHoles = holeMap(size);
    const removed = board.placements.filter((placement) => !placement.holes.every((hole) => nextHoles.has(hole))).length;
    setBoard((current) => ({ ...current, size, placements: current.placements.filter((placement) => placement.holes.every((hole) => nextHoles.has(hole))) }));
    setSelectedId(null); setPendingHole(null); setProbeA(null); setProbeB(null); setFocusedHole('t-0-0');
    notify(`${size}-point board selected${removed ? `; ${removed} placement(s) outside the new geometry were removed` : ''}.`, 'info');
  };
  const updateSelected = (patch: Partial<BoardPlacement>) => {
    if (!selected) return;
    setBoard((current) => ({ ...current, placements: current.placements.map((placement) => placement.id === selected.id ? { ...placement, ...patch } : placement) }));
  };
  const openSchematic = () => {
    const handoff = { ...circuit, id: `breadboard-schematic-${board.size}-${Date.now()}`, name: `${board.size}-point breadboard · Virtual lab` };
    replaceCircuit(handoff, { clearProject: true });
    navigate('studio');
    notify('Breadboard circuit sent to a new schematic project. Existing saved projects are unchanged; use Save project to store this new circuit.', 'info');
  };
  const importBoard = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!isValidBoardState(parsed)) throw new Error('This is not a version-1 professional breadboard file.');
      setBoard(parsed); setSelectedId(null); setProbeA(null); setProbeB(null); setPendingHole(null);
      notify('Breadboard file restored locally.', 'success');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not import the board.', 'error'); }
    event.target.value = '';
  };

  return <div className="breadboard-workspace">
    <div className="lab-section-heading"><div><span className="eyebrow">PHYSICAL WORKBENCH · SOLVER-BACKED</span><h2>Build on a real breadboard net</h2><p>Select a part, then click two holes. Every hole has an identity and an internal connection; measurements use the circuit solver.</p></div><Badge tone={solved.error ? 'danger' : 'success'}>{solved.error ? 'SOLVER ERROR' : 'LIVE SOLVER'}</Badge></div>
    <div className="breadboard-layout">
      <div className="breadboard-main">
        <div className="breadboard-toolbar">
          <label>Board size <select aria-label="Breadboard size" value={board.size} onChange={(event) => changeSize(Number(event.target.value) as BreadboardSize)}><option value={830}>830 points</option><option value={400}>400 points</option></select></label>
          <Button size="small" variant="subtle" icon="grid" onClick={() => { setBoard(createLedBoard(board.size)); setSelectedId(null); setPendingHole(null); }}>Load LED example</Button>
          <Button size="small" variant="ghost" icon="trash" onClick={() => { setBoard(emptyBoard(board.size)); setSelectedId(null); setPendingHole(null); }}>Clear board</Button>
          <span className="toolbar-spacer" />
          <button className="icon-tool" aria-label="Zoom out" onClick={() => setZoom((value) => Math.max(0.65, value - 0.15))}><Icon name="minus" size={15}/></button>
          <span>{Math.round(zoom * 100)}%</span>
          <button className="icon-tool" aria-label="Zoom in" onClick={() => setZoom((value) => Math.min(1.8, value + 0.15))}><Icon name="plus" size={15}/></button>
        </div>
        <div className="breadboard-instructions"><Icon name="info" size={14}/><span>{tool === 'probe-a' || tool === 'probe-b' ? `Click a hole to place probe ${tool === 'probe-a' ? 'A' : 'B'}.` : activePart !== 'inspect' ? `Placing ${placementName({ id: '', kind: activePart, holes: ['', ''], params: {} })}: select the first and second terminals.` : pendingHole ? `First terminal ${holeLookup.get(pendingHole)?.label} selected; choose the second.` : 'Inspect mode · click a component or choose a part to place it.'}</span></div>
        <div className="breadboard-scroll" data-breadboard={board.size}>
          <svg className="breadboard-svg" viewBox={`0 0 ${BOARD_WIDTH} ${boardHeight(board.size)}`} style={{ width: `${zoom * 100}%` }} role="group" aria-label={`${board.size}-point breadboard with ${holes.length} holes`}>
            <rect x="5" y="5" width={BOARD_WIDTH - 10} height={boardHeight(board.size) - 10} rx="18" className="breadboard-body" />
            <text x="280" y="48" textAnchor="middle" className="breadboard-brand">ELECTRONICS MASTER LAB · {board.size} POINT</text>
            <text x="280" y={boardHeight(board.size) - 7} textAnchor="middle" className="breadboard-brand-small">FIVE-HOLE ROWS · SEPARATE CENTRE CHANNEL · DOCUMENTED CONTINUOUS RAILS</text>
            {board.placements.map((placement) => {
              const a = holeLookup.get(placement.holes[0]); const b = holeLookup.get(placement.holes[1]);
              if (!a || !b) return null;
              const selectedLine = selectedId === placement.id;
              return <g key={placement.id} data-placement-id={placement.id} className={`board-placement board-placement-${placement.kind} ${selectedLine ? 'selected' : ''}`}>
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="placement-lead" />
                <circle cx={(a.x + b.x) / 2} cy={(a.y + b.y) / 2} r={placement.kind === 'led' ? 8 : 6} className="placement-body" />
                <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 11} textAnchor="middle" className="placement-label">{placementName(placement)}{placement.kind === 'led' ? ' · A→K' : ''}</text>
              </g>;
            })}
            {holes.map((hole) => <g key={hole.id} ref={(element) => { if (element) holeRefs.current.set(hole.id, element); else holeRefs.current.delete(hole.id); }} data-hole-id={hole.id} data-net={hole.net} className={`board-hole ${hole.kind} ${connectedNets.has(hole.net) ? 'connected' : ''} ${pendingHole === hole.id ? 'pending' : ''} ${probeA === hole.id ? 'probe-a' : ''} ${probeB === hole.id ? 'probe-b' : ''}`} role="button" tabIndex={focusedHole === hole.id ? 0 : -1} aria-label={`${hole.label}, ${hole.kind === 'rail' ? 'power rail' : 'terminal row'} hole, net ${hole.net}`} aria-pressed={pendingHole === hole.id} onClick={() => handleHole(hole)} onFocus={() => setFocusedHole(hole.id)} onKeyDown={(event) => onHoleKeyDown(event, hole)}>
              <circle cx={hole.x} cy={hole.y} r={hole.kind === 'rail' ? 3.2 : 3.8} className="hole-metal" />
              {hole.kind === 'terminal' && hole.column === 0 && <text x={hole.x - 13} y={hole.y + 2.5} className="row-number">{hole.row + 1}</text>}
              {hole.kind === 'terminal' && hole.row === 0 && <text x={hole.x} y={hole.y - 10} textAnchor="middle" className="column-number">{hole.column < 5 ? hole.column + 1 : hole.column - 4}</text>}
            </g>)}
          </svg>
        </div>
        <div className="breadboard-legend"><span><i className="legend-hole"/>Connected holes share a net</span><span><i className="legend-probe"/>Red/blue = meter probes</span><span>Keyboard: Tab to board, arrows to move, Enter to select</span></div>
        {solved.error && <p className="inline-error" role="alert">{solved.error}</p>}
      </div>
      <aside className="breadboard-side">
        <section className="lab-mini-panel parts-panel"><div className="mini-panel-title"><span>PARTS BIN</span><small>2-terminal parts</small></div><div className="parts-grid">{BOARD_PARTS.map((part) => <button key={part.kind} className={activePart === part.kind ? 'active' : ''} aria-pressed={activePart === part.kind} onClick={() => { setActivePart(part.kind); setTool('inspect'); setPendingHole(null); }}><strong>{part.label}</strong><small>{part.detail}</small></button>)}</div></section>
        <section className="lab-mini-panel meter-panel"><div className="mini-panel-title"><span><Icon name="meter" size={14}/> DT-830B-STYLE METER</span><small>educational</small></div><div className="meter-modes">{([{ id: 'dcv', label: 'DC V' }, { id: 'resistance', label: 'Ω' }, { id: 'continuity', label: 'Continuity' }, { id: 'diode', label: 'Diode' }, { id: 'current', label: 'mA/A' }] as { id: MeterMode; label: string }[]).map((mode) => <button key={mode.id} className={meterMode === mode.id ? 'active' : ''} onClick={() => setMeterMode(mode.id)}>{mode.label}</button>)}</div><div className="probe-buttons"><button className={tool === 'probe-a' ? 'active' : ''} onClick={() => { setTool('probe-a'); setActivePart('inspect'); }}>Place probe A</button><button className={tool === 'probe-b' ? 'active' : ''} onClick={() => { setTool('probe-b'); setActivePart('inspect'); }}>Place probe B</button></div><div className="meter-display" data-meter-reading><strong>{measurementText(measurement)}</strong><span>{measurement.unit}</span></div><p>{measurement.warning ?? measurement.label}</p><div className="probe-labels"><span>A · {probeA ? holeLookup.get(probeA)?.label : 'not placed'}</span><span>B · {probeB ? holeLookup.get(probeB)?.label : 'not placed'}</span></div></section>
        <section className="lab-mini-panel inspector-panel"><div className="mini-panel-title"><span>SELECTED PART</span><small>{selected ? placementName(selected) : 'none'}</small></div>{selected ? <div className="placement-inspector"><p>{selected.holes.map((hole) => holeLookup.get(hole)?.label).join(' → ')}</p><div className="pin-labels"><span>Pin 1 / + · {boardPinNames(selected.kind)[0]}</span><span>Pin 2 / − · {boardPinNames(selected.kind)[1]}</span></div>{Object.entries(selected.params).filter(([key]) => !['open', 'short'].includes(key)).map(([key, value]) => <label key={key}>{key}{typeof value === 'boolean' ? <input type="checkbox" checked={value} onChange={(event) => updateSelected({ params: { ...selected.params, [key]: event.target.checked } })}/> : <input type="number" step="any" value={String(value)} onChange={(event) => updateSelected({ params: { ...selected.params, [key]: event.target.valueAsNumber } })}/>}</label>)}<div className="inspector-actions"><button onClick={() => updateSelected({ holes: [selected.holes[1], selected.holes[0]] })}>Swap orientation</button><button className="danger-text" onClick={() => { setBoard((current) => ({ ...current, placements: current.placements.filter((placement) => placement.id !== selected.id) })); setSelectedId(null); }}>Remove</button></div></div> : <p className="muted-copy">Click a placed part to inspect its pins, parameters, and orientation.</p>}</section>
        <section className="lab-mini-panel board-actions"><Button variant="primary" icon="circuit" onClick={openSchematic}>Open in schematic studio</Button><Button variant="subtle" icon="download" onClick={() => downloadText(`breadboard-${board.size}.json`, JSON.stringify(board, null, 2), 'application/json')}>Export board</Button><Button variant="ghost" icon="upload" onClick={() => fileRef.current?.click()}>Import board</Button><input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={importBoard}/><p>Board changes are saved separately in this browser. Existing projects and backups are not modified.</p></section>
      </aside>
    </div>
    <div className="led-status-strip"><Icon name={ledEvidence.result && Math.abs(ledEvidence.result.operatingPoint.branchCurrents.source ?? 0) > 0.0005 ? 'check' : 'warning'} size={16}/><div><strong>LED circuit evidence</strong><p>{ledEvidence.message}</p></div><span>{board.placements.length} placed parts · {holes.length} holes</span></div>
    <LedRepairPanel board={board} onBoardChange={setBoard}/>
  </div>;
}
