import { useEffect, useId, useMemo, useState } from 'react';
import { useLab } from '../../state/LabContext';
import { probeOptions, probeKey } from '../../sim/measurements';
import type { Circuit, FaultSpec, Probe } from '../../sim/types';
import { Icon } from '../Icon';
import { playWorkshopCue, ownedUpgrade, type WorkshopCue } from '../../game/career';

export type WorkshopStage = 'intake' | 'exterior' | 'enclosure' | 'pcb' | 'diagnose' | 'repair' | 'test' | 'complete';
export type WorkshopTool = 'inspect' | 'probe-a' | 'probe-b' | 'screwdriver' | 'solder' | 'meter';

export const STAGES: { id: WorkshopStage; label: string; short: string }[] = [
  { id: 'intake', label: 'Receive device', short: 'Intake' },
  { id: 'exterior', label: 'Inspect exterior', short: 'Exterior' },
  { id: 'enclosure', label: 'Open enclosure', short: 'Open case' },
  { id: 'pcb', label: 'Examine PCB', short: 'PCB' },
  { id: 'diagnose', label: 'Place probes & diagnose', short: 'Diagnose' },
  { id: 'repair', label: 'Remove / replace / solder', short: 'Repair' },
  { id: 'test', label: 'Test & collect payment', short: 'Test' },
];
export const TOOLS: { id: WorkshopTool; label: string; icon: 'search' | 'cursor' | 'meter' | 'repair' | 'bolt' | 'instrument' }[] = [
  { id: 'inspect', label: 'Inspect', icon: 'search' },
  { id: 'probe-a', label: 'Probe A', icon: 'cursor' },
  { id: 'probe-b', label: 'Probe B', icon: 'meter' },
  { id: 'screwdriver', label: 'Screwdriver', icon: 'repair' },
  { id: 'solder', label: 'Soldering iron', icon: 'bolt' },
  { id: 'meter', label: 'Multimeter', icon: 'instrument' },
];

interface WorkshopSceneProps {
  device: string;
  displayName?: string;
  circuit: Circuit;
  stage?: WorkshopStage;
  onStageChange?: (stage: WorkshopStage) => void;
  tool?: WorkshopTool;
  onToolChange?: (tool: WorkshopTool) => void;
  onTestPoint?: (componentId: string, pin: string, which: 'A' | 'B') => void;
  probeA?: Probe | null;
  probeB?: Probe | null;
  onSoldering?: () => void;
  onSchematic?: () => void;
  showFault?: boolean;
  faults?: FaultSpec[];
  className?: string;
}

function keyboardActivate(event: React.KeyboardEvent<SVGGElement>, action: () => void): void {
  if (event.key === 'Enter' || event.code === 'Space' || event.key === 'Shift+Enter') {
    event.preventDefault(); action();
  }
}

/**
 * A deliberately simplified 2.5D workbench. Geometry is presentation only;
 * the circuit prop remains the source of truth for parts, joints and probes.
 */
export function WorkshopScene({
  device, displayName, circuit, stage: controlledStage, onStageChange, tool: controlledTool, onToolChange,
  onTestPoint, probeA: controlledProbeA, probeB: controlledProbeB, onSoldering, onSchematic,
  showFault = false, faults = [], className = '',
}: WorkshopSceneProps) {
  const { profile, settings, updateSettings, projects, navigate, setProbeA, setProbeB, notify } = useLab();
  const [internalStage, setInternalStage] = useState<WorkshopStage>('intake');
  const [internalTool, setInternalTool] = useState<WorkshopTool>('inspect');
  const [internalProbeA, setInternalProbeA] = useState<Probe | null>(null);
  const [internalProbeB, setInternalProbeB] = useState<Probe | null>(null);
  const [rotation, setRotation] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [lightOn, setLightOn] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [soundCue, setSoundCue] = useState<WorkshopCue>('click');
  const uid = useId().replace(/:/g, '');
  const stage = controlledStage ?? internalStage;
  const tool = controlledTool ?? internalTool;
  const probeA = controlledProbeA === undefined ? internalProbeA : controlledProbeA;
  const probeB = controlledProbeB === undefined ? internalProbeB : controlledProbeB;
  const options = useMemo(() => probeOptions(circuit), [circuit]);
  const parts = useMemo(() => circuit.components.filter((component) => component.type !== 'ground').slice(0, 12), [circuit]);
  useEffect(() => { setRotation(0); setZoom(1); }, [device]);
  useEffect(() => { setInternalProbeA(null); setInternalProbeB(null); }, [circuit.id]);

  const cue = (name: WorkshopCue) => {
    setSoundCue(name);
    playWorkshopCue(name, settings.sound);
  };
  const changeStage = (next: WorkshopStage) => {
    setInternalStage(next); onStageChange?.(next); cue(next === 'complete' ? 'success' : 'click');
  };
  const changeTool = (next: WorkshopTool) => {
    setInternalTool(next); onToolChange?.(next); cue(next === 'solder' ? 'solder' : next.startsWith('probe') ? 'probe' : 'click');
    if (next === 'screwdriver') changeStage('enclosure');
    if (next === 'solder') changeStage('repair');
    if (next === 'meter' || next.startsWith('probe')) changeStage('diagnose');
    if (next === 'solder' && onSoldering) onSoldering();
  };
  const placeProbe = (probe: Probe, which: 'A' | 'B') => {
    if (onTestPoint) onTestPoint(probe.componentId, probe.pin, which);
    else if (which === 'A') { setInternalProbeA(probe); setProbeA(probe); }
    else { setInternalProbeB(probe); setProbeB(probe); }
    changeStage('diagnose'); cue('probe');
  };
  const selectedProbe = (which: 'A' | 'B') => which === 'A' ? probeA : probeB;
  const isProbeSelected = (probe: Probe, which: 'A' | 'B') => {
    const selected = selectedProbe(which);
    return selected ? probeKey(selected) === probeKey(probe) : false;
  };
  const rotate = (amount: number) => { setRotation((current) => Math.max(-35, Math.min(35, current + amount))); cue('click'); };
  const changeZoom = (amount: number) => { setZoom((current) => Math.max(0.72, Math.min(ownedUpgrade(profile, 'magnifier') ? 2.2 : 1.65, current + amount))); cue('click'); };
  const toggleSound = () => { updateSettings({ sound: !settings.sound }); cue('click'); };
  const stageIndex = STAGES.findIndex((item) => item.id === stage);

  return <section className={`workshop-scene ${lightOn ? 'scene-light-on' : 'scene-light-off'} ${ownedUpgrade(profile, 'task-light') ? 'has-task-light' : ''} ${ownedUpgrade(profile, 'esd-mat') ? 'has-esd-mat' : ''} ${className}`} aria-label={`${displayName ?? device} interactive workshop`}>
    <div className="scene-topline">
      <div><span className="eyebrow">LIVE WORKBENCH · 2.5D</span><strong>{displayName ?? device}</strong></div>
      <div className="scene-top-actions">
        <span className={`scene-live-dot ${showFault ? 'fault' : ''}`} />{showFault ? 'FAULT OVERLAY' : 'CIRCUIT LINKED'}
        <button type="button" className="scene-icon-button" aria-pressed={settings.sound} onClick={toggleSound} title="Toggle optional workshop sound"><Icon name={settings.sound ? 'speaker' : 'moon'} size={15} /><span>Sound {settings.sound ? 'on' : 'off'}</span></button>
      </div>
    </div>
    <div className="scene-canvas">
      <svg viewBox="0 0 960 560" preserveAspectRatio="xMidYMid slice" role="img" aria-label={`${displayName ?? device} on a wooden electronics workbench`} className="scene-svg">
        <defs>
          <linearGradient id={`wall-${uid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1b2932"/><stop offset="1" stopColor="#0c141b"/></linearGradient>
          <linearGradient id={`wood-${uid}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8b5b36"/><stop offset=".45" stopColor="#5f3b28"/><stop offset="1" stopColor="#372518"/></linearGradient>
          <linearGradient id={`mat-${uid}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#276a5c"/><stop offset="1" stopColor="#123c39"/></linearGradient>
          <linearGradient id={`board-${uid}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1d7560"/><stop offset=".5" stopColor="#14534b"/><stop offset="1" stopColor="#0c3838"/></linearGradient>
          <linearGradient id={`case-${uid}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#d5ddd9"/><stop offset=".5" stopColor="#8e9c9c"/><stop offset="1" stopColor="#53666b"/></linearGradient>
          <radialGradient id={`lamp-${uid}`}><stop offset="0" stopColor="#ffe3a0" stopOpacity=".32"/><stop offset="1" stopColor="#ffe3a0" stopOpacity="0"/></radialGradient>
          <pattern id={`grain-${uid}`} width="90" height="18" patternUnits="userSpaceOnUse"><path d="M0 5C25 0 55 12 90 5M0 14C30 8 62 20 90 12" fill="none" stroke="#d39a61" strokeOpacity=".16" strokeWidth="1"/></pattern>
          <pattern id={`grid-${uid}`} width="22" height="22" patternUnits="userSpaceOnUse"><path d="M22 0H0V22" fill="none" stroke="#76b39a" strokeOpacity=".13" strokeWidth=".7"/></pattern>
          <filter id={`shadow-${uid}`} x="-30%" y="-30%" width="160%" height="180%"><feDropShadow dx="0" dy="12" stdDeviation="12" floodColor="#000" floodOpacity=".48"/></filter>
          <filter id={`glow-${uid}`} x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="5" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
        </defs>
        <rect width="960" height="560" fill={`url(#wall-${uid})`}/>
        <path d="M0 90H960M0 182H960M120 0V330M840 0V330" stroke="#2b3c45" strokeWidth="2" opacity=".45"/>
        <g opacity=".45" stroke="#5b737a" strokeWidth="2"><path d="M80 55h180M80 75h110M700 55h160M700 75h90"/><circle cx="65" cy="55" r="5" fill="#62e6cf" stroke="none"/><circle cx="685" cy="55" r="5" fill="#f5bd62" stroke="none"/></g>
        <g className="scene-lamp" opacity={lightOn ? 1 : .18}>
          <path d="M770 0v75l-75 62" fill="none" stroke="#66777b" strokeWidth="10" strokeLinecap="round"/>
          <path d="M625 126h105l-24 48h-58Z" fill="#26363b" stroke="#8b9b91" strokeWidth="3"/>
          <ellipse cx="677" cy="174" rx="22" ry="7" fill="#ffe2a0" filter={`url(#glow-${uid})`}/>
          <path d="M650 180 450 470h450L705 180Z" fill={`url(#lamp-${uid})`}/>
        </g>
        <g transform={`translate(480 292) rotate(${rotation}) scale(${zoom}) translate(-480 -292)`}>
          <ellipse cx="490" cy="479" rx="390" ry="40" fill="#000" opacity=".32"/>
          <path d="M45 327 835 285 940 452 112 526Z" fill={`url(#wood-${uid})`} stroke="#a16b42" strokeWidth="4" filter={`url(#shadow-${uid})`}/>
          <path d="M45 327 835 285 940 452 112 526Z" fill={`url(#grain-${uid})`} opacity=".8"/>
          <path d="M112 526 940 452v24L112 552Z" fill="#2b1b14"/>
          <path d="M118 354 795 318 875 434 158 482Z" fill={`url(#mat-${uid})`} stroke="#4b9b7d" strokeWidth="3"/>
          <path d="M118 354 795 318 875 434 158 482Z" fill={`url(#grid-${uid})`} opacity=".55"/>
          <path d="M160 463 820 420" stroke="#f5bd62" strokeWidth="2" strokeDasharray="8 8" opacity=".65"/>
          <text x="178" y="454" fill="#a5d7bd" fontSize="12" letterSpacing="2" transform="rotate(-5 178 454)">ESD SAFE · LOW VOLTAGE</text>
          <g transform="translate(492 365) rotate(-7)" filter={`url(#shadow-${uid})`}>
            <rect x="-265" y="-137" width="530" height="274" rx="20" fill="#092d2d" stroke="#5b9b7c" strokeWidth="5"/>
            <rect x="-252" y="-124" width="504" height="248" rx="13" fill={`url(#board-${uid})`}/>
            <rect x="-252" y="-124" width="504" height="248" rx="13" fill={`url(#grid-${uid})`}/>
            <g fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path d="M-220-75H-120V-20H-20V-88H110V-45H220M-220 78H-135V25H-35V82H80V40H220" stroke="#c69b4c" strokeWidth="5" opacity=".8"/>
              <path d="M-220-75H-120V-20H-20V-88H110V-45H220M-220 78H-135V25H-35V82H80V40H220" stroke="#f2cf78" strokeWidth="1.5" opacity=".85"/>
              <path d="M-180-110V-50H-80V10H30V110M180-110V-60H90V0H160V110" stroke="#b88b45" strokeWidth="3" opacity=".65"/>
            </g>
            {parts.map((component, index) => {
              const x = -205 + (index % 6) * 82;
              const y = -82 + Math.floor(index / 6) * 125;
              const faulty = showFault && faults.some((fault) => fault.componentId === component.id);
              return <g key={component.id} transform={`translate(${x} ${y})`} className={`scene-component ${faulty ? 'faulty' : ''}`}>
                <rect x="-27" y="-17" width="54" height="34" rx="4" fill={faulty ? '#6e3c35' : '#172a2c'} stroke={faulty ? '#ff9b78' : '#a4b8a4'} strokeWidth="1.5"/>
                <rect x="-34" y="-11" width="8" height="22" rx="2" fill="#d6b56b"/><rect x="26" y="-11" width="8" height="22" rx="2" fill="#d6b56b"/>
                <circle cx="-30" cy="0" r="3" fill="#f7d88c"/><circle cx="30" cy="0" r="3" fill="#f7d88c"/>
                <text x="0" y="-24" textAnchor="middle" fill="#d2e5c9" fontSize="11" fontWeight="700">{component.refdes}</text>
                <text x="0" y="5" textAnchor="middle" fill="#9db9a7" fontSize="8">{component.type.replace('-', ' ').toUpperCase()}</text>
              </g>;
            })}
            <g transform="translate(0 102)"><circle r="25" fill="#123e3a" stroke="#6ca58b" strokeWidth="2"/><text x="0" y="5" textAnchor="middle" fill="#b7d9bd" fontSize="12" fontWeight="700">EML</text></g>
            {circuit.wires.slice(0, 8).map((wire, index) => { const faultyWire = showFault && faults.some((fault) => fault.wireId === wire.id); return <circle key={wire.id} cx={-225 + index * 62} cy={112 - (index % 2) * 18} r="4" fill={faultyWire ? '#ff8b78' : '#e4c67b'} filter={faultyWire ? `url(#glow-${uid})` : undefined}/>; }) }
          </g>
          {(stage === 'intake' || stage === 'exterior' || stage === 'enclosure') && <g transform={stage === 'enclosure' ? 'translate(720 245) rotate(18)' : 'translate(490 325)'} filter={`url(#shadow-${uid})`} className="device-casing">
            {device === 'Computer mouse' ? <><path d="M-105 65C-125-35-85-125 0-135 85-125 125-35 105 65 80 120-80 120-105 65Z" fill={`url(#case-${uid})`} stroke="#e0e8e2" strokeWidth="3"/><path d="M0-130V-25M-95-25H95" fill="none" stroke="#607479" strokeWidth="3"/><rect x="-25" y="-100" width="50" height="55" rx="18" fill="#53686b"/><path d="M-65 60h130" stroke="#b8c7c2" strokeWidth="3"/></> : device === 'Speaker' || device.includes('Speaker') ? <><rect x="-145" y="-105" width="290" height="210" rx="28" fill={`url(#case-${uid})`} stroke="#e0e8e2" strokeWidth="3"/><circle cx="-65" cy="0" r="60" fill="#26383e" stroke="#b5c6c1" strokeWidth="4"/><circle cx="-65" cy="0" r="42" fill="#17282e"/><circle cx="75" cy="-35" r="30" fill="#26383e" stroke="#b5c6c1" strokeWidth="3"/><circle cx="75" cy="45" r="22" fill="#26383e"/><circle cx="-112" cy="-72" r="5" fill="#62e6cf"/></> : <><rect x="-175" y="-110" width="350" height="220" rx="18" fill={`url(#case-${uid})`} stroke="#e0e8e2" strokeWidth="3"/><rect x="-145" y="-80" width="290" height="160" rx="8" fill="#40585a"/><path d="M-120-45H120M-120 0H120M-120 45H120" stroke="#78918d" strokeWidth="3"/><circle cx="-145" cy="-80" r="6" fill="#d8e2d8"/><circle cx="145" cy="80" r="6" fill="#d8e2d8"/></>}
            {stage === 'enclosure' && <g fill="#d7e0d8"><circle cx="-125" cy="-85" r="7"/><circle cx="125" cy="-85" r="7"/><circle cx="-125" cy="85" r="7"/><circle cx="125" cy="85" r="7"/></g>}
          </g>}
          {stage === 'enclosure' && <g transform="translate(270 350) rotate(-25)" className="scene-screwdriver"><rect x="-8" y="-75" width="16" height="85" rx="7" fill="#e26d5f"/><path d="M0 10V85" stroke="#c4d0ce" strokeWidth="6"/><path d="M-5 85H5L0 98Z" fill="#d8e2dc"/></g>}
          {tool === 'probe-a' || tool === 'probe-b' || tool === 'meter' ? <g className="scene-probes" fill="none" strokeLinecap="round"><path d={tool === 'probe-b' ? 'M180 420C280 510 450 480 610 390' : 'M170 410C260 500 420 500 550 390'} stroke={tool === 'probe-b' ? '#27343a' : '#e56c67'} strokeWidth="5"/><circle cx="170" cy="410" r="10" fill={tool === 'probe-b' ? '#27343a' : '#e56c67'} stroke="#e8eee8" strokeWidth="2"/><path d="M550 390l18-28" stroke="#d7e1dc" strokeWidth="5"/></g> : null}
          {tool === 'solder' && <g transform="translate(760 330) rotate(-28)" className="scene-soldering"><rect x="-10" y="-70" width="20" height="75" rx="8" fill="#e5a85c"/><path d="M0 5V85" stroke="#b9c8c5" strokeWidth="6"/><path d="M0 85v18" stroke="#ffb36b" strokeWidth="4" filter={`url(#glow-${uid})`}/></g>}
        </g>
        {(['intake', 'exterior', 'enclosure', 'pcb', 'diagnose', 'repair', 'test'] as WorkshopStage[]).map((item, index) => {
          const option = options[index];
          if (!option) return null;
          const x = 245 + (index % 4) * 145; const y = 180 + Math.floor(index / 4) * 75;
          return <g key={option.value} className={`scene-test-point ${isProbeSelected(option.probe, 'A') ? 'probe-a' : ''} ${isProbeSelected(option.probe, 'B') ? 'probe-b' : ''}`} transform={`translate(${x} ${y})`} role="button" tabIndex={0} aria-label={`Place probe at ${option.label}`} onClick={() => placeProbe(option.probe, tool === 'probe-b' ? 'B' : 'A')} onKeyDown={(event) => keyboardActivate(event, () => placeProbe(option.probe, tool === 'probe-b' ? 'B' : 'A'))}><circle r="12" fill="#102c2d" stroke="#f5bd62" strokeWidth="2"/><circle r="4" fill="#f5bd62"/><text x="0" y="-18" textAnchor="middle" fill="#f5d898" fontSize="10">{option.label.split(' · ')[0]}</text></g>;
        })}
      </svg>
      <div className="scene-camera-controls" aria-label="Camera controls">
        <button type="button" onClick={() => rotate(-8)} aria-label="Rotate view left" title="Rotate view left"><Icon name="undo" size={15}/></button>
        <button type="button" onClick={() => rotate(8)} aria-label="Rotate view right" title="Rotate view right"><Icon name="redo" size={15}/></button>
        <button type="button" onClick={() => changeZoom(.12)} aria-label="Zoom out" title="Zoom out"><Icon name="minus" size={15}/></button>
        <button type="button" onClick={() => changeZoom(.12)} aria-label="Zoom in" title="Zoom in"><Icon name="plus" size={15}/></button>
        <button type="button" onClick={() => { setRotation(0); setZoom(1); }} aria-label="Reset camera" title="Reset camera"><Icon name="fit" size={15}/></button>
        <button type="button" className={lightOn ? 'active' : ''} onClick={() => { setLightOn((value) => !value); cue('click'); }} aria-label="Toggle work light" aria-pressed={lightOn} title="Toggle work light"><Icon name="lamp" size={15}/></button>
        <label className="scene-zoom-slider"><span>Zoom</span><input type="range" min="72" max={ownedUpgrade(profile, 'magnifier') ? 220 : 165} step="1" value={Math.round(zoom * 100)} aria-label="View zoom" onChange={(event) => { setZoom(Number(event.target.value) / 100); cue('click'); }} /></label>
      </div>
      <div className="scene-zoom-label"><span>VIEW</span><strong>{Math.round(zoom * 100)}%</strong><span>ROT {rotation > 0 ? '+' : ''}{rotation}°</span></div>
    </div>
    <div className="scene-stage-track" aria-label="Repair stages">{STAGES.map((item, index) => <button type="button" key={item.id} className={`${stage === item.id ? 'active' : ''} ${index < stageIndex ? 'done' : ''}`} onClick={() => changeStage(item.id)} aria-current={stage === item.id ? 'step' : undefined}><span>{index < stageIndex ? '✓' : String(index + 1).padStart(2, '0')}</span><small>{item.short}</small></button>)}</div>
    <div className="scene-tool-rail" aria-label="Workshop tools">{TOOLS.map((item) => <button type="button" key={item.id} className={tool === item.id ? 'active' : ''} aria-pressed={tool === item.id} onClick={() => changeTool(item.id)}><Icon name={item.icon} size={17}/><span>{item.label}</span></button>)}</div>
    <div className="scene-bottom-bar">
      <span><i className="pcb-dot"/>{circuit.components.length} parts · {circuit.wires.length} joints linked to solver</span>
      <div><button type="button" onClick={() => setDrawerOpen((value) => !value)} aria-expanded={drawerOpen}><Icon name="library" size={14}/>Storage drawer</button>{onSchematic && <button type="button" onClick={onSchematic}><Icon name="circuit" size={14}/>Schematic view</button>}</div>
    </div>
    {drawerOpen && <div className="scene-drawer" role="region" aria-label="Storage drawer"><div><strong>Storage drawer</strong><button type="button" aria-label="Close storage drawer" onClick={() => setDrawerOpen(false)}><Icon name="close" size={14}/></button></div><p>{projects.length} saved project{projects.length === 1 ? '' : 's'} on this device. Career upgrades stay in your local profile.</p><div className="drawer-upgrade-list">{ownedUpgrade(profile, 'esd-mat') ? <span className="drawer-unlocked"><Icon name="check" size={13}/>Premium ESD mat equipped</span> : <span>ESD mat · standard</span>}</div><button type="button" onClick={() => { setDrawerOpen(false); navigate('library'); }}>Browse saved projects <Icon name="arrow" size={13}/></button></div>}
    <details className="scene-test-points" open><summary>Probe test points <span>{options.length} solver terminals</span></summary><div className="test-point-row">{options.map((option) => { const component = circuit.components.find((candidate) => candidate.id === option.probe.componentId); return <div key={option.value}><span>{component?.refdes ?? option.probe.componentId}.{option.probe.pin}</span><button type="button" className={isProbeSelected(option.probe, 'A') ? 'active' : ''} aria-label="A" title={`Probe A at ${component?.refdes ?? option.probe.componentId}.${option.probe.pin}`} onClick={() => placeProbe(option.probe, 'A')}>A</button><button type="button" className={isProbeSelected(option.probe, 'B') ? 'active' : ''} aria-label="B" title={`Probe B at ${component?.refdes ?? option.probe.componentId}.${option.probe.pin}`} onClick={() => placeProbe(option.probe, 'B')}>B</button></div>; })}</div></details>
    <span className="scene-cue" aria-live="polite">{soundCue === 'success' ? 'Workbench complete' : soundCue === 'solder' ? 'Soldering tool selected' : soundCue === 'probe' ? 'Probe placed' : 'Tool ready'}</span>
  </section>;
}
