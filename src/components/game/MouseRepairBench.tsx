import { useEffect, useId, useMemo, useState } from 'react';
import { useLab } from '../../state/LabContext';
import { measureVoltage, probeKey, probeOptions } from '../../sim/measurements';
import type { RepairVerification } from '../../sim/repair';
import type { Circuit, Probe, RepairMission, SimulationResult } from '../../sim/types';
import { Icon } from '../Icon';
import { ownedUpgrade, playWorkshopCue, type WorkshopCue } from '../../game/career';
import {
  CRACK_VISIBLE_ZOOM, HEAT_MS, LED_ID, MOUSE_JOINTS, MOUSE_PADS, MOUSE_TRACES, fitPart, inspectJointText, jointState,
  ledCurrent, ledLit, reflowJoint, removePart, restorationStatus,
} from '../../game/mouseRepair';
import { STAGES, TOOLS, type WorkshopStage, type WorkshopTool } from './WorkshopScene';

const VIEW_W = 960;
const VIEW_H = 560;
/** PCB-local (0..500 × 0..300) origin and the default camera focus on the board centre. */
const BOARD_X = 230;
const BOARD_Y = 130;
const BOARD_CX = 250;
const BOARD_CY = 150;
const DEFAULT_FOCUS = { x: 480, y: 280 };
const JOINT_FOCUS_ZOOM = 1.6;

export interface MouseRepairBenchProps {
  mission: RepairMission;
  /** Live circuit: the source of truth for parts, joints, and probes. */
  circuit: Circuit;
  /** Solver result for the live circuit; drives the LED and the A–B readout. */
  simulation: SimulationResult | null;
  stage?: WorkshopStage;
  onStageChange?: (stage: WorkshopStage) => void;
  tool?: WorkshopTool;
  onToolChange?: (tool: WorkshopTool) => void;
  probeA: Probe | null;
  probeB: Probe | null;
  onTestPoint: (componentId: string, pin: string, which: 'A' | 'B') => void;
  /** Present on the live repair page. Absent in the read-only order preview. */
  onCircuitChange?: (updater: (circuit: Circuit) => Circuit) => void;
  /** Starts the career repair; used by read-only previews for any repair action. */
  onSoldering?: () => void;
  onSchematic?: () => void;
  diagnosisPassed?: boolean;
  verification?: RepairVerification | null;
  /** True when faults are revealed or a verification has failed; shows open joints clearly. */
  showFault?: boolean;
  displayName?: string;
  className?: string;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Maps a PCB-local point to scene coordinates after the board's camera rotation. */
function boardToScene(x: number, y: number, rotation: number): { x: number; y: number } {
  const radians = (rotation * Math.PI) / 180;
  const dx = x - BOARD_CX;
  const dy = y - BOARD_CY;
  return {
    x: BOARD_X + BOARD_CX + dx * Math.cos(radians) - dy * Math.sin(radians),
    y: BOARD_Y + BOARD_CY + dx * Math.sin(radians) + dy * Math.cos(radians),
  };
}

function keyboardActivate(event: React.KeyboardEvent<SVGGElement>, action: () => void): void {
  if (event.key === 'Enter' || event.code === 'Space') {
    event.preventDefault();
    action();
  }
}

const MOUSE_SHELL = 'M-105 65C-125-35-85-125 0-135 85-125 125-35 105 65 80 120-80 120-105 65Z';

/**
 * Interactive 2.5D computer-mouse teardown for the indicator repair. Inspection, probes,
 * desoldering, fitting and reflow all act on the live circuit prop, and verification remains
 * the existing solver check in the parent page.
 */
export function MouseRepairBench({
  mission, circuit, simulation, stage: controlledStage, onStageChange, tool: controlledTool, onToolChange,
  probeA, probeB, onTestPoint, onCircuitChange, onSoldering, onSchematic, diagnosisPassed = false,
  verification = null, showFault = false, displayName, className = '',
}: MouseRepairBenchProps) {
  const { profile, settings, updateSettings, projects, navigate } = useLab();
  const [internalStage, setInternalStage] = useState<WorkshopStage>('intake');
  const [internalTool, setInternalTool] = useState<WorkshopTool>('inspect');
  const [rotation, setRotation] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [focus, setFocus] = useState<string | null>(null);
  const [lightOn, setLightOn] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedPart, setSelectedPart] = useState<string | null>(null);
  const [orientation, setOrientation] = useState<'normal' | 'reversed'>('normal');
  const [message, setMessage] = useState('Select a tool. Open the enclosure with the screwdriver to reach the board.');
  const [heating, setHeating] = useState<string | null>(null);
  const [inspectedClose, setInspectedClose] = useState(false);
  const [soundCue, setSoundCue] = useState<WorkshopCue>('click');
  const uid = useId().replace(/:/g, '');

  const stage = controlledStage ?? internalStage;
  const tool = controlledTool ?? internalTool;
  const stageIndex = STAGES.findIndex((item) => item.id === stage);
  const caseOpen = stageIndex >= STAGES.findIndex((item) => item.id === 'enclosure');
  const editable = Boolean(onCircuitChange);
  const maxZoom = ownedUpgrade(profile, 'magnifier') ? 2.2 : 1.65;
  const reference = mission.healthyCircuit;
  const options = useMemo(() => probeOptions(circuit), [circuit]);
  const optionKeys = useMemo(() => new Set(options.map((option) => probeKey(option.probe))), [options]);
  const lit = ledLit(simulation);
  const current = ledCurrent(simulation);
  const status = useMemo(() => restorationStatus(circuit, reference), [circuit, reference]);
  const reading = useMemo(() => {
    if (!probeA || !probeB || !simulation) return null;
    try { return measureVoltage(simulation, circuit, probeA, probeB, 'dc'); } catch { return null; }
  }, [simulation, circuit, probeA, probeB]);

  // Camera: the focus is an absolute scene point computed from the board joint position.
  const focusPoint = focus && MOUSE_JOINTS[focus]
    ? boardToScene(MOUSE_JOINTS[focus].x, MOUSE_JOINTS[focus].y, rotation)
    : DEFAULT_FOCUS;
  const viewW = VIEW_W / zoom;
  const viewH = VIEW_H / zoom;
  const viewCx = clamp(focusPoint.x, viewW / 2, VIEW_W - viewW / 2);
  const viewCy = clamp(focusPoint.y, viewH / 2, VIEW_H - viewH / 2);
  const viewBox = `${viewCx - viewW / 2} ${viewCy - viewH / 2} ${viewW} ${viewH}`;

  useEffect(() => {
    setRotation(0); setZoom(1); setFocus(null); setSelectedPart(null); setOrientation('normal');
    setInspectedClose(false); setHeating(null);
    setMessage('Select a tool. Open the enclosure with the screwdriver to reach the board.');
  }, [mission.id]);

  useEffect(() => {
    if (!heating) return undefined;
    const timer = window.setTimeout(() => {
      setHeating(null);
      if (!onCircuitChange) return;
      const result = reflowJoint(circuit, reference, heating);
      onCircuitChange((current) => reflowJoint(current, reference, heating).circuit);
      setMessage(result.message);
      playWorkshopCue(result.changed ? 'success' : 'error', settings.sound);
    }, HEAT_MS);
    return () => window.clearTimeout(timer);
    // The timer belongs to the joint being heated; the circuit snapshot is the one present at ignition.
  }, [heating]);

  const cue = (name: WorkshopCue) => { setSoundCue(name); playWorkshopCue(name, settings.sound); };
  const changeStage = (next: WorkshopStage) => {
    setInternalStage(next); onStageChange?.(next); cue(next === 'complete' ? 'success' : 'click');
  };
  const changeTool = (next: WorkshopTool) => {
    setInternalTool(next); onToolChange?.(next);
    cue(next === 'solder' ? 'solder' : next.startsWith('probe') ? 'probe' : 'click');
    if (next === 'screwdriver') {
      changeStage('enclosure');
      setMessage('Four screws released. The lid lifts away and the indicator board is exposed.');
    }
    if (next === 'solder') changeStage('repair');
    if (next === 'meter' || next.startsWith('probe')) changeStage('diagnose');
  };

  const jointClick = (wireId: string) => {
    const state = jointState(circuit, wireId);
    if (tool === 'solder') {
      if (!editable) { onSoldering?.(); return; }
      if (state === 'bonded') { setMessage(`${wireId} is already bonded. No heat is needed.`); cue('click'); return; }
      if (heating) return;
      setHeating(wireId);
      setMessage(`Heating ${wireId}. Hold the iron for ${HEAT_MS / 1000} s to reflow the joint.`);
      cue('solder');
      return;
    }
    setMessage(inspectJointText(wireId, state, zoom, showFault));
    if (state === 'open' && (zoom >= CRACK_VISIBLE_ZOOM || showFault)) setInspectedClose(true);
    cue('click');
  };

  const partLabel = (componentId: string) => reference.components.find((part) => part.id === componentId)?.refdes ?? componentId;
  const partClick = (componentId: string) => {
    const present = circuit.components.some((part) => part.id === componentId);
    setSelectedPart(componentId);
    setOrientation('normal');
    if (tool === 'solder' && !editable) { onSoldering?.(); return; }
    setMessage(present
      ? `${partLabel(componentId)} is seated and soldered. Use the part action to desolder it.`
      : `${partLabel(componentId)} is not on the board. Fit the known-good part from the part action.`);
    cue('click');
  };
  const desolder = (componentId: string) => {
    if (!editable) { onSoldering?.(); return; }
    const result = removePart(circuit, componentId);
    onCircuitChange?.((current) => removePart(current, componentId).circuit);
    setMessage(result.message);
    playWorkshopCue('click', settings.sound);
  };
  const fit = (componentId: string) => {
    if (!editable) { onSoldering?.(); return; }
    const reversed = orientation === 'reversed';
    const result = fitPart(circuit, reference, componentId, reversed);
    onCircuitChange?.((current) => fitPart(current, reference, componentId, reversed).circuit);
    setMessage(result.message);
    playWorkshopCue(result.changed ? 'success' : 'error', settings.sound);
  };

  const padClick = (key: string) => {
    const [componentId, pin] = key.split(':');
    const which = tool === 'probe-b' ? 'B' : 'A';
    onTestPoint(componentId, pin, which);
    setMessage(`Probe ${which} placed on ${MOUSE_PADS[key]?.label ?? key}.`);
    cue('probe');
  };

  const rotate = (amount: number) => { setRotation((value) => clamp(value + amount, -35, 35)); cue('click'); };
  const changeZoom = (amount: number) => { setZoom((value) => clamp(value + amount, 0.72, maxZoom)); cue('click'); };
  const resetCamera = () => { setRotation(0); setZoom(1); setFocus(null); };
  const focusJoint = (wireId: string) => {
    setFocus(wireId);
    setZoom((value) => clamp(Math.max(value, JOINT_FOCUS_ZOOM), 0.72, maxZoom));
    setMessage(`Camera centred on joint ${wireId}. Use the inspect tool to examine its surface.`);
    cue('click');
  };
  const toggleSound = () => { updateSettings({ sound: !settings.sound }); cue('click'); };

  const probeMarker = (key: string) => {
    if (probeA && probeKey(probeA) === key) return 'A';
    if (probeB && probeKey(probeB) === key) return 'B';
    return null;
  };
  const crackVisible = zoom >= CRACK_VISIBLE_ZOOM || showFault;
  const checklist = [
    { id: 'case', label: 'Open the enclosure', done: caseOpen },
    { id: 'inspect', label: `Inspect a joint at ≥${Math.round(CRACK_VISIBLE_ZOOM * 100)}% zoom`, done: inspectedClose },
    { id: 'probe', label: 'Place probes A and B', done: Boolean(probeA && probeB) },
    { id: 'diagnose', label: 'Pass the diagnosis check', done: diagnosisPassed },
    { id: 'repair', label: 'Restore joints and parts', done: status.restored },
    { id: 'verify', label: 'Pass final verification', done: Boolean(verification?.passed) },
  ];
  const nextStep = checklist.findIndex((item) => !item.done);
  const ledOpacity = lit && Number.isFinite(current) ? Math.min(1, Math.abs(current) / 0.0087) : 0;
  const selectedRefdes = selectedPart ? partLabel(selectedPart) : null;
  const selectedPresent = selectedPart ? circuit.components.some((part) => part.id === selectedPart) : false;
  const orientationName = orientation === 'reversed' ? 'reversed' : 'normal';

  const renderJoint = (wireId: string, from: string, to: string) => {
    const state = jointState(circuit, wireId);
    const anchor = MOUSE_JOINTS[wireId];
    const trace = MOUSE_TRACES[wireId];
    const fromPad = MOUSE_PADS[from];
    const toPad = MOUSE_PADS[to];
    if (!anchor || !trace || !fromPad || !toPad) return null;
    const dull = state === 'open' && crackVisible;
    return <g key={wireId} className={`mouse-joint-group ${state} ${dull ? 'cracked' : ''}`} data-joint-trace={wireId}>
      <polyline points={trace.map(([x, y]) => `${x},${y}`).join(' ')} fill="none" stroke="#b9772f" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" opacity=".9"/>
      <polyline points={trace.map(([x, y]) => `${x},${y}`).join(' ')} fill="none" stroke="#e7a85c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity=".55"/>
      {[fromPad, toPad].map((pad, index) => <circle key={index} cx={pad.x} cy={pad.y} r="10" fill={dull ? '#5b6769' : '#d8e3e0'} stroke={dull ? '#8a9a9b' : '#f7fbf8'} strokeWidth="1.2"/>)}
      {dull && <path d={`M${anchor.x - 11} ${anchor.y - 5} l6 4 l-4 3 l7 3`} fill="none" stroke="#ff8b78" strokeWidth="2" strokeLinecap="round"/>}
      <g className="mouse-joint" data-joint={wireId} data-state={state} data-crack={dull ? 'true' : 'false'} data-heating={heating === wireId ? 'true' : 'false'}
        role="button" tabIndex={0} aria-label={`Joint ${wireId}: ${fromPad.label} to ${toPad.label}`}
        onClick={() => jointClick(wireId)} onKeyDown={(event) => keyboardActivate(event, () => jointClick(wireId))}>
        <circle cx={anchor.x} cy={anchor.y} r="17" fill="rgba(245,189,98,.06)" stroke={heating === wireId ? '#ffb36b' : 'rgba(245,189,98,.45)'} strokeWidth={heating === wireId ? 3 : 1.5} strokeDasharray={heating === wireId ? undefined : '3 3'}/>
        {caseOpen && <text x={anchor.x} y={anchor.y - 22} textAnchor="middle" fill="#f5d898" fontSize="10" fontWeight="700">{wireId}</text>}
      </g>
    </g>;
  };

  const renderPad = (key: string) => {
    const pad = MOUSE_PADS[key];
    const marker = probeMarker(key);
    return <g key={key} className={`scene-test-point mouse-pad ${marker === 'A' ? 'probe-a' : ''} ${marker === 'B' ? 'probe-b' : ''}`} data-pad={key} role="button" tabIndex={0} aria-label={`Place probe at ${pad.label}`}
      onClick={() => padClick(key)} onKeyDown={(event) => keyboardActivate(event, () => padClick(key))} transform={`translate(${pad.x} ${pad.y})`}>
      <circle r="13" fill="rgba(16,44,45,.7)" stroke="#f5bd62" strokeWidth="1.5"/>
      <circle r="5" fill="#e0c18a" stroke="#4d3a1e" strokeWidth="1"/>
      {marker && <text x="0" y="-18" textAnchor="middle" fill={marker === 'A' ? '#f07870' : '#d8e4ea'} fontSize="11" fontWeight="800">{marker}</text>}
    </g>;
  };

  const jointWires = reference.wires;
  const ledPresent = circuit.components.some((part) => part.id === LED_ID);

  return <section className={`workshop-scene mouse-bench ${lightOn ? 'scene-light-on' : 'scene-light-off'} ${ownedUpgrade(profile, 'task-light') ? 'has-task-light' : ''} ${ownedUpgrade(profile, 'esd-mat') ? 'has-esd-mat' : ''} ${className}`}
    aria-label={`${displayName ?? mission.device} interactive teardown`} data-case-open={caseOpen ? 'true' : 'false'} data-led-lit={lit ? 'true' : 'false'} data-stage={stage} data-tool={tool}>
    <div className="scene-topline">
      <div><span className="eyebrow">MOUSE TEARDOWN · 2.5D</span><strong>{displayName ?? mission.device}</strong></div>
      <div className="scene-top-actions">
        <span className={`scene-live-dot ${showFault ? 'fault' : ''}`} />{showFault ? 'FAULT OVERLAY' : 'CIRCUIT LINKED'}
        <button type="button" className="scene-icon-button" aria-pressed={settings.sound} onClick={toggleSound} title="Toggle optional workshop sound"><Icon name={settings.sound ? 'speaker' : 'moon'} size={15} /><span>Sound {settings.sound ? 'on' : 'off'}</span></button>
      </div>
    </div>
    <div className="scene-canvas">
      <svg viewBox={viewBox} preserveAspectRatio="xMidYMid slice" role="img" aria-label={`${displayName ?? mission.device} indicator board`} className="scene-svg mouse-bench-svg" data-zoom={Math.round(zoom * 100)}>
        <defs>
          <linearGradient id={`mwall-${uid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1b2932"/><stop offset="1" stopColor="#0c141b"/></linearGradient>
          <linearGradient id={`mwood-${uid}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8b5b36"/><stop offset=".45" stopColor="#5f3b28"/><stop offset="1" stopColor="#372518"/></linearGradient>
          <linearGradient id={`mshell-${uid}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#dfe7e2"/><stop offset=".5" stopColor="#8e9c9c"/><stop offset="1" stopColor="#53666b"/></linearGradient>
          <linearGradient id={`mboard-${uid}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1d7560"/><stop offset=".5" stopColor="#14534b"/><stop offset="1" stopColor="#0c3838"/></linearGradient>
          <radialGradient id={`mglow-${uid}`}><stop offset="0" stopColor="#ffd36b" stopOpacity=".95"/><stop offset=".45" stopColor="#ff9f3d" stopOpacity=".35"/><stop offset="1" stopColor="#ff9f3d" stopOpacity="0"/></radialGradient>
          <radialGradient id={`mlamp-${uid}`}><stop offset="0" stopColor="#ffe3a0" stopOpacity=".32"/><stop offset="1" stopColor="#ffe3a0" stopOpacity="0"/></radialGradient>
          <filter id={`mshadow-${uid}`} x="-30%" y="-30%" width="160%" height="180%"><feDropShadow dx="0" dy="12" stdDeviation="12" floodColor="#000" floodOpacity=".5"/></filter>
        </defs>
        <rect x="-400" y="-400" width="1760" height="1360" fill={`url(#mwall-${uid})`}/>
        <g className="scene-lamp" opacity={lightOn ? 1 : .18}>
          <path d="M770 0v75l-75 62" fill="none" stroke="#66777b" strokeWidth="10" strokeLinecap="round"/>
          <path d="M625 126h105l-24 48h-58Z" fill="#26363b" stroke="#8b9b91" strokeWidth="3"/>
          <ellipse cx="677" cy="174" rx="22" ry="7" fill="#ffe2a0"/>
          <path d="M650 180 450 470h450L705 180Z" fill={`url(#mlamp-${uid})`}/>
        </g>
        <rect x="-400" y="372" width="1760" height="600" fill={`url(#mwood-${uid})`}/>
        <path d="M-400 400H1360M-400 462H1360M-400 520H1360" stroke="#2f1e13" strokeWidth="2" opacity=".35"/>
        {ownedUpgrade(profile, 'esd-mat') && <rect x="150" y="390" width="660" height="150" rx="14" fill="#1f5d52" stroke="#67c9b2" strokeOpacity=".35" strokeWidth="2"/>}
        <ellipse cx="480" cy="478" rx="330" ry="36" fill="#000" opacity=".28"/>

        {!caseOpen && <g transform={`translate(${DEFAULT_FOCUS.x} ${DEFAULT_FOCUS.y}) rotate(${rotation})`} className="device-casing mouse-shell">
          <g transform="scale(1.1)" filter={`url(#mshadow-${uid})`}>
            <path d={MOUSE_SHELL} fill={`url(#mshell-${uid})`} stroke="#e0e8e2" strokeWidth="3"/>
            <path d="M0-140V-25M-100-25H100" fill="none" stroke="#607479" strokeWidth="3"/>
            <rect x="-26" y="-112" width="52" height="60" rx="20" fill="#53686b"/>
            <path d="M-70 62h140" stroke="#b8c7c2" strokeWidth="3"/>
            <rect x="-16" y="-95" width="32" height="10" rx="5" fill="#101b1f" stroke="#7f9494" strokeWidth="1.5" data-led-window="true"/>
            {lit && <circle cx="0" cy="-90" r="16" fill="#ffb84d" opacity=".55"/>}
            <text x="0" y="78" textAnchor="middle" fill="#c4d6cc" fontSize="11" letterSpacing="1">INDICATOR</text>
          </g>
        </g>}

        {caseOpen && <g transform={`translate(846 176) rotate(${16 + rotation}) scale(.42)`} className="device-casing mouse-lid" filter={`url(#mshadow-${uid})`}>
          <path d={MOUSE_SHELL} fill={`url(#mshell-${uid})`} stroke="#e0e8e2" strokeWidth="4"/>
          <rect x="-16" y="-95" width="32" height="10" rx="5" fill="#101b1f"/>
          <circle cx="-60" cy="40" r="7" fill="#d7e0d8"/><circle cx="60" cy="40" r="7" fill="#d7e0d8"/>
          <text x="0" y="0" textAnchor="middle" fill="#c4d6cc" fontSize="18" letterSpacing="2">LID</text>
        </g>}
        {caseOpen && <g className="mouse-screws" transform="translate(846 330)">
          {[[-30, -14], [30, -14], [-30, 14], [30, 14]].map(([x, y]) => <g key={`${x}${y}`}><circle cx={x} cy={y} r="6" fill="#c9d6d0"/><path d={`M${x - 4} ${y} h8`} stroke="#4a5b5e" strokeWidth="2"/></g>)}
          <text x="0" y="36" textAnchor="middle" fill="#9db9a7" fontSize="10" letterSpacing="1">4 SCREWS REMOVED</text>
        </g>}

        {caseOpen && <g transform={`translate(${BOARD_X} ${BOARD_Y}) rotate(${rotation} ${BOARD_CX} ${BOARD_CY})`} filter={`url(#mshadow-${uid})`} className="mouse-pcb" data-board="indicator">
          <rect x="10" y="10" width="480" height="280" rx="18" fill={`url(#mboard-${uid})`} stroke="#0a2e2b" strokeWidth="2"/>
          <path d="M24 26H476M24 274H476" stroke="#9fd6bf" strokeOpacity=".12" strokeWidth="1"/>
          <text x="32" y="30" fill="#bfe5d1" fontSize="10" letterSpacing="1">EML-M1 · INDICATOR BOARD</text>

          {circuit.components.some((part) => part.id === 'V1') && <g className="mouse-battery" data-part="V1">
            <rect x="24" y="66" width="82" height="170" rx="10" fill="#1e2b30" stroke="#6b7f86" strokeWidth="2"/>
            <rect x="36" y="80" width="26" height="142" rx="13" fill="#4a5c63"/><rect x="66" y="80" width="26" height="142" rx="13" fill="#4a5c63"/>
            <text x="65" y="250" textAnchor="middle" fill="#c9d9b8" fontSize="9">2×AA · 5 V</text>
          </g>}

          <text x="250" y="126" textAnchor="middle" fill="#d9e6c9" fontSize="10">R1 · 330 Ω</text>
          <text x="395" y="126" textAnchor="middle" fill="#d9e6c9" fontSize="10">D1 · LED</text>
          <text x="430" y="262" textAnchor="middle" fill="#d9e6c9" fontSize="9">GND</text>

          {reference.wires.map((wire) => renderJoint(wire.id, `${wire.from.componentId}:${wire.from.pin}`, `${wire.to.componentId}:${wire.to.pin}`))}

          {circuit.components.some((part) => part.id === 'R1') ? <g className="mouse-resistor" data-part="R1" role="button" tabIndex={0} aria-label="R1 resistor, 330 ohms"
            onClick={() => partClick('R1')} onKeyDown={(event) => keyboardActivate(event, () => partClick('R1'))}>
            <rect x="208" y="128" width="84" height="44" rx="8" fill="transparent"/>
            <path d="M210 150H226M274 150H290" stroke="#c7d3cf" strokeWidth="3"/>
            <rect x="226" y="142" width="48" height="16" rx="5" fill="#d8bd8c" stroke="#8a6b3d" strokeWidth="1.5"/>
            <rect x="234" y="142" width="4" height="16" fill="#e8772c"/><rect x="242" y="142" width="4" height="16" fill="#e8772c"/><rect x="250" y="142" width="4" height="16" fill="#7a4420"/><rect x="262" y="142" width="4" height="16" fill="#d9b44a"/>
          </g> : <g className="mouse-part-missing" data-part="R1" role="button" tabIndex={0} aria-label="R1 position, empty" onClick={() => partClick('R1')} onKeyDown={(event) => keyboardActivate(event, () => partClick('R1'))}>
            <rect x="222" y="136" width="56" height="28" rx="6" fill="none" stroke="#f5bd62" strokeDasharray="4 3" strokeWidth="1.5"/>
            <text x="250" y="154" textAnchor="middle" fill="#f5d898" fontSize="8">R1 removed</text>
          </g>}

          {ledPresent ? <g className="mouse-led" data-part="D1" role="button" tabIndex={0} aria-label="D1 indicator LED"
            onClick={() => partClick('D1')} onKeyDown={(event) => keyboardActivate(event, () => partClick('D1'))}>
            <circle cx="395" cy="150" r="34" fill={`url(#mglow-${uid})`} opacity={ledOpacity}/>
            <rect x="358" y="142" width="22" height="16" fill="#8fa19a"/>
            <path d="M384 142V158M384 150L404 150" stroke="#8fa19a" strokeWidth="2"/>
            <circle cx="395" cy="150" r="11" fill={lit ? '#ffcf5a' : '#3b4a4d'} stroke={lit ? '#fff1b8' : '#8a9a9b'} strokeWidth="1.5"/>
            <path d="M386 144 L404 150 L386 156Z" fill={lit ? '#fff4c7' : '#56656a'} opacity=".8"/>
            <path d="M404 142V158M430 150H406" stroke="#c7d3cf" strokeWidth="2"/>
            <rect x="382" y="134" width="30" height="34" fill="transparent"/>
          </g> : <g className="mouse-part-missing" data-part="D1" role="button" tabIndex={0} aria-label="D1 position, empty" onClick={() => partClick('D1')} onKeyDown={(event) => keyboardActivate(event, () => partClick('D1'))}>
            <rect x="366" y="132" width="58" height="36" rx="6" fill="none" stroke="#f5bd62" strokeDasharray="4 3" strokeWidth="1.5"/>
            <text x="395" y="155" textAnchor="middle" fill="#f5d898" fontSize="8">D1 removed</text>
          </g>}

          {Object.keys(MOUSE_PADS).filter((key) => optionKeys.has(key)).map(renderPad)}
        </g>}
      </svg>
      <div className="scene-camera-controls" aria-label="Camera controls">
        <button type="button" onClick={() => rotate(-8)} aria-label="Rotate view left" title="Rotate view left"><Icon name="undo" size={15}/></button>
        <button type="button" onClick={() => rotate(8)} aria-label="Rotate view right" title="Rotate view right"><Icon name="redo" size={15}/></button>
        <button type="button" onClick={() => changeZoom(-.12)} aria-label="Zoom out" title="Zoom out"><Icon name="minus" size={15}/></button>
        <button type="button" onClick={() => changeZoom(.12)} aria-label="Zoom in" title="Zoom in"><Icon name="plus" size={15}/></button>
        <button type="button" onClick={resetCamera} aria-label="Reset camera" title="Reset camera"><Icon name="fit" size={15}/></button>
        <button type="button" className={lightOn ? 'active' : ''} onClick={() => { setLightOn((value) => !value); cue('click'); }} aria-label="Toggle work light" aria-pressed={lightOn} title="Toggle work light"><Icon name="lamp" size={15}/></button>
        <label className="scene-zoom-slider"><span>Zoom</span><input type="range" min="72" max={Math.round(maxZoom * 100)} step="1" value={Math.round(zoom * 100)} aria-label="View zoom" onChange={(event) => { setZoom(Number(event.target.value) / 100); cue('click'); }} /></label>
      </div>
      <div className="scene-zoom-label"><span>VIEW</span><strong>{Math.round(zoom * 100)}%</strong><span>ROT {rotation > 0 ? '+' : ''}{rotation}°</span></div>
    </div>

    <div className="mouse-bench-dock">
      <section className="mouse-bench-checklist" aria-label="Repair path">
        <span className="eyebrow">REPAIR PATH</span>
        <ol>{checklist.map((item, index) => <li key={item.id} className={`${item.done ? 'done' : ''} ${index === nextStep ? 'next' : ''}`} data-check={item.id} data-done={item.done ? 'true' : 'false'}>
          <span>{item.done ? <Icon name="check" size={11}/> : index + 1}</span>{item.label}
        </li>)}</ol>
      </section>
      <section className="mouse-bench-readout" aria-label="Live board readout">
        <span className="eyebrow">LIVE BOARD · SOLVER</span>
        <div className="mouse-bench-readings">
          <div><small>LED D1</small><strong data-readout="led">{lit ? 'Lit' : 'Dark'}</strong><span>{Number.isFinite(current) ? `${(Math.abs(current) * 1000).toFixed(2)} mA` : 'no solution'}</span></div>
          <div><small>PROBE A − B</small><strong data-readout="probes">{reading && Number.isFinite(reading.value) ? `${reading.value.toFixed(3)} V` : '—'}</strong><span>{probeA ? `A ${MOUSE_PADS[probeKey(probeA)]?.label ?? probeKey(probeA)}` : 'A not placed'}{probeB ? ` · B ${MOUSE_PADS[probeKey(probeB)]?.label ?? probeKey(probeB)}` : ' · B not placed'}</span></div>
        </div>
        <p className="mouse-bench-note" aria-live="polite" data-note="true">{message}</p>
        {heating && <div className="mouse-bench-heat" role="status"><span>Heating {heating}</span><i style={{ animationDuration: `${HEAT_MS}ms` }}/></div>}
      </section>
      <section className="mouse-bench-actions" aria-label="Part and joint actions">
        <span className="eyebrow">PART ACTIONS</span>
        {selectedPart && selectedRefdes ? <>
          <p>{selectedRefdes}: {selectedPresent ? 'soldered in place' : 'not on the board'}</p>
          {selectedPresent
            ? <button type="button" className="mouse-action" onClick={() => desolder(selectedPart)}>Desolder {selectedRefdes}</button>
            : <>
              <button type="button" className="mouse-action" onClick={() => fit(selectedPart)}>Fit replacement {selectedRefdes}</button>
              <button type="button" className="mouse-action ghost" aria-pressed={orientation === 'reversed'} onClick={() => setOrientation((value) => value === 'normal' ? 'reversed' : 'normal')}>Orientation: {orientationName}</button>
            </>}
        </> : <p>Pick the inspect or iron tool, then select a part on the board.</p>}
        {caseOpen && <div className="mouse-joint-focus" aria-label="Joint focus">
          {jointWires.map((wire) => <button key={wire.id} type="button" className={focus === wire.id ? 'active' : ''} aria-label={`Focus joint ${wire.id}`} onClick={() => focusJoint(wire.id)}>{wire.id}</button>)}
        </div>}
      </section>
    </div>

    <div className="scene-stage-track" aria-label="Repair stages">{STAGES.map((item, index) => <button type="button" key={item.id} className={`${stage === item.id ? 'active' : ''} ${index < stageIndex ? 'done' : ''}`} onClick={() => changeStage(item.id)} aria-current={stage === item.id ? 'step' : undefined}><span>{index < stageIndex ? '✓' : String(index + 1).padStart(2, '0')}</span><small>{item.short}</small></button>)}</div>
    <div className="scene-tool-rail" aria-label="Workshop tools">{TOOLS.map((item) => <button type="button" key={item.id} className={tool === item.id ? 'active' : ''} aria-pressed={tool === item.id} onClick={() => changeTool(item.id)}><Icon name={item.icon} size={17}/><span>{item.label}</span></button>)}</div>
    <div className="scene-bottom-bar">
      <span><i className="pcb-dot"/>{circuit.components.length} parts · {circuit.wires.length} joints linked to solver</span>
      <div><button type="button" onClick={() => setDrawerOpen((value) => !value)} aria-expanded={drawerOpen}><Icon name="library" size={14}/>Storage drawer</button>{onSchematic && <button type="button" onClick={onSchematic}><Icon name="circuit" size={14}/>Schematic view</button>}</div>
    </div>
    {drawerOpen && <div className="scene-drawer" role="region" aria-label="Storage drawer"><div><strong>Storage drawer</strong><button type="button" aria-label="Close storage drawer" onClick={() => setDrawerOpen(false)}><Icon name="close" size={14}/></button></div><p>{projects.length} saved project{projects.length === 1 ? '' : 's'} on this device. Career upgrades stay in your local profile.</p><button type="button" onClick={() => { setDrawerOpen(false); navigate('library'); }}>Browse saved projects <Icon name="arrow" size={13}/></button></div>}
    <details className="scene-test-points" open><summary>Probe test points <span>{options.length} solver terminals</span></summary><div className="test-point-row">{options.map((option) => {
      const component = circuit.components.find((candidate) => candidate.id === option.probe.componentId);
      const key = probeKey(option.probe);
      return <div key={option.value}><span>{component?.refdes ?? option.probe.componentId}.{option.probe.pin}</span><button type="button" className={probeA && probeKey(probeA) === key ? 'active' : ''} aria-label="A" title={`Probe A at ${component?.refdes ?? option.probe.componentId}.${option.probe.pin}`} onClick={() => { onTestPoint(option.probe.componentId, option.probe.pin, 'A'); setMessage(`Probe A placed at ${component?.refdes ?? option.probe.componentId}.${option.probe.pin}.`); cue('probe'); }}>A</button><button type="button" className={probeB && probeKey(probeB) === key ? 'active' : ''} aria-label="B" title={`Probe B at ${component?.refdes ?? option.probe.componentId}.${option.probe.pin}`} onClick={() => { onTestPoint(option.probe.componentId, option.probe.pin, 'B'); setMessage(`Probe B placed at ${component?.refdes ?? option.probe.componentId}.${option.probe.pin}.`); cue('probe'); }}>B</button></div>;
    })}</div></details>
    <span className="scene-cue" aria-live="polite">{soundCue === 'success' ? 'Workbench complete' : soundCue === 'solder' ? 'Soldering tool selected' : soundCue === 'probe' ? 'Probe placed' : 'Tool ready'}</span>
  </section>;
}

