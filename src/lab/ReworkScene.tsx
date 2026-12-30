import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import { Icon } from '../components/Icon';
import { BOARD_WIDTH, boardHeight, getBoardHoles, holeMap, type BreadboardHole } from './breadboard';
import { reworkJointHoles, reworkSourceCurrent, type ReworkSession } from './rework';

interface ReworkSceneProps {
  session: ReworkSession;
  onHole: (hole: string) => void;
  pendingHole: string | null;
}

const boardOrigin = (size: 400 | 830) => ({ x: 292, y: size === 830 ? 112 : 150, sx: 0.82, sy: size === 830 ? 0.52 : 0.82 });

function keyboard(event: KeyboardEvent<SVGGElement>, action: () => void) {
  if (event.key === 'Enter' || event.code === 'Space') { event.preventDefault(); action(); }
}

/** Original vector 2.5D artwork. Electrical state always comes from rework.ts. */
export function ReworkScene({ session, onHole, pendingHole }: ReworkSceneProps) {
  const { board, progress } = session;
  const [rotation, setRotation] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [light, setLight] = useState(true);
  const uid = useId().replace(/:/g, '');
  const holes = useMemo(() => getBoardHoles(board.size), [board.size]);
  const lookup = useMemo(() => holeMap(board.size), [board.size]);
  const origin = boardOrigin(board.size);
  const current = reworkSourceCurrent(board);
  const jointHoles = reworkJointHoles(board.size);
  const point = (hole: BreadboardHole) => ({ x: origin.x + hole.x * origin.sx, y: origin.y + hole.y * origin.sy });
  const holePoint = (id: string) => { const hole = lookup.get(id); return hole ? point(hole) : { x: 0, y: 0 }; };
  const jointA = holePoint(jointHoles[0]);
  const jointB = holePoint(jointHoles[1]);
  const jointMid = { x: (jointA.x + jointB.x) / 2, y: (jointA.y + jointB.y) / 2 };
  const testHoles = useMemo(() => {
    const ids = [...jointHoles, 'p-0-0', 'p-2-0', 't-22-4', 't-22-5'];
    if (board.size === 400) ids.splice(4, 2, 't-10-4', 't-10-5');
    return [...new Set(ids)].map((id) => lookup.get(id)).filter((hole): hole is BreadboardHole => Boolean(hole));
  }, [board.size, jointHoles, lookup]);
  const probePoint = (id: string | null) => id ? holePoint(id) : null;
  const probeA = probePoint(progress.probeA);
  const probeB = probePoint(progress.probeB);
  const camera = `translate(600 350) rotate(${rotation}) scale(${zoom}) translate(-600 -350)`;
  const jointClass = progress.jointState === 'soldered' ? 'soldered' : progress.jointState === 'desoldered' ? 'desoldered' : progress.jointState === 'replacement-open' ? 'replacement' : 'cold';
  const jointLabel = progress.jointState === 'soldered' ? 'GOOD FILLET' : progress.jointState === 'desoldered' ? 'DESOLDERED' : progress.jointState === 'replacement-open' ? 'OPEN UNTIL SOLDER' : 'COLD / OPEN';
  const tool = progress.activeTool;

  return <section className={`rework-scene ${light ? 'light-on' : 'light-off'}`} aria-label="Arduino Uno and breadboard 2.5D rework workbench">
    <div className="rework-scene-header"><div><span className="eyebrow">ORIGINAL 2.5D REPAIR SCENE</span><strong>Uno R3 · sensor · 830/400-point training board</strong></div><span className={current > 0.001 ? 'live-current on' : 'live-current'}><i />{current > 0.001 ? `${(current * 1000).toFixed(2)} mA SOLVED` : 'NO USEFUL CURRENT'}</span></div>
    <div className="rework-scene-canvas">
      <svg viewBox="0 0 1200 760" role="img" aria-label="Detailed virtual electronics workbench with Arduino, breadboard, sensor, tools, and solver-linked probes" className="rework-scene-svg">
        <defs>
          <linearGradient id={`wall-${uid}`} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#24353b"/><stop offset="1" stopColor="#0b151c"/></linearGradient>
          <linearGradient id={`wood-${uid}`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#8c5c38"/><stop offset=".5" stopColor="#593923"/><stop offset="1" stopColor="#2e211b"/></linearGradient>
          <linearGradient id={`mat-${uid}`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#24685b"/><stop offset="1" stopColor="#103b38"/></linearGradient>
          <linearGradient id={`pcb-${uid}`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#207a68"/><stop offset=".55" stopColor="#125348"/><stop offset="1" stopColor="#0a3535"/></linearGradient>
          <linearGradient id={`uno-${uid}`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#176b72"/><stop offset="1" stopColor="#093b4c"/></linearGradient>
          <linearGradient id={`metal-${uid}`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#e1e8df"/><stop offset=".45" stopColor="#82968f"/><stop offset="1" stopColor="#3c5155"/></linearGradient>
          <radialGradient id={`lamp-${uid}`}><stop stopColor="#ffe2a0" stopOpacity=".38"/><stop offset="1" stopColor="#ffe2a0" stopOpacity="0"/></radialGradient>
          <radialGradient id={`solder-${uid}`}><stop stopColor="#f4f4dd"/><stop offset=".45" stopColor="#a9c4b8"/><stop offset="1" stopColor="#4e6c68"/></radialGradient>
          <pattern id={`grain-${uid}`} width="110" height="22" patternUnits="userSpaceOnUse"><path d="M0 6C30 0 70 15 110 6M0 18C35 10 70 25 110 16" fill="none" stroke="#e0a36b" strokeOpacity=".14"/></pattern>
          <pattern id={`grid-${uid}`} width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#8fc5a8" strokeOpacity=".12" strokeWidth=".7"/></pattern>
          <filter id={`shadow-${uid}`} x="-30%" y="-30%" width="170%" height="190%"><feDropShadow dx="0" dy="14" stdDeviation="12" floodColor="#000" floodOpacity=".5"/></filter>
          <filter id={`glow-${uid}`} x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="6" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
        </defs>
        <rect width="1200" height="760" fill={`url(#wall-${uid})`}/>
        <path d="M0 105H1200M0 205H1200M120 0V360M1080 0V360" stroke="#385058" strokeWidth="2" opacity=".4"/>
        <g opacity=".5" stroke="#68818a" strokeWidth="2"><path d="M70 55h190M70 75h110M890 55h210M890 75h120"/><circle cx="55" cy="55" r="5" fill="#62e6cf" stroke="none"/><circle cx="875" cy="55" r="5" fill="#f5bd62" stroke="none"/></g>
        <g className="rework-lamp" opacity={light ? 1 : .15}><path d="M1080 0v80l-85 60" fill="none" stroke="#71868a" strokeWidth="11" strokeLinecap="round"/><path d="M920 137h120l-28 52h-65Z" fill="#26383e" stroke="#9aaba1" strokeWidth="3"/><ellipse cx="980" cy="190" rx="25" ry="8" fill="#ffe2a0" filter={`url(#glow-${uid})`}/><path d="M950 195 610 650h570L1010 195Z" fill={`url(#lamp-${uid})`}/></g>
        <g transform={camera}>
          <ellipse cx="600" cy="675" rx="520" ry="40" fill="#000" opacity=".32"/>
          <path d="M35 505 1040 435 1170 665 120 742Z" fill={`url(#wood-${uid})`} stroke="#a16b42" strokeWidth="4" filter={`url(#shadow-${uid})`}/>
          <path d="M35 505 1040 435 1170 665 120 742Z" fill={`url(#grain-${uid})`}/>
          <path d="M120 742 1170 665v25L120 765Z" fill="#281b16"/>
          <path d="M170 530 1000 475 1080 635 225 690Z" fill={`url(#mat-${uid})`} stroke="#4b9b7d" strokeWidth="3"/>
          <path d="M170 530 1000 475 1080 635 225 690Z" fill={`url(#grid-${uid})`}/>
          <text x="225" y="665" fill="#a5d7bd" fontSize="12" letterSpacing="2" transform="rotate(-4 225 665)">ESD SAFE · LOW VOLTAGE · VIRTUAL REWORK</text>

          {/* Arduino Uno: original simplified board artwork, not a manufacturer drawing. */}
          <g transform="translate(60 120) rotate(-5)" filter={`url(#shadow-${uid})`}>
            <rect x="10" y="14" width="190" height="330" rx="12" fill="#062c36" stroke="#0a2028" strokeWidth="5"/>
            <rect width="190" height="330" rx="12" fill={`url(#uno-${uid})`} stroke="#65a99b" strokeWidth="3"/>
            <rect x="12" y="14" width="166" height="300" rx="7" fill="none" stroke="#8bc2a5" strokeOpacity=".35"/>
            <path d="M25 45H165M25 265H165" stroke="#c5a356" strokeWidth="3" opacity=".75"/>
            <rect x="45" y="92" width="100" height="92" rx="5" fill="#152a30" stroke="#a5b7a7" strokeWidth="2"/>
            <text x="95" y="135" textAnchor="middle" fill="#c8d9c4" fontSize="12" fontWeight="700">ATmega328P</text><text x="95" y="153" textAnchor="middle" fill="#8fb5a5" fontSize="9">BEHAVIORAL MAP</text>
            <rect x="22" y="265" width="70" height="48" rx="4" fill={`url(#metal-${uid})`} stroke="#d2ded4" strokeWidth="2"/><text x="57" y="294" textAnchor="middle" fill="#233b40" fontSize="10" fontWeight="700">USB</text>
            <rect x="112" y="270" width="52" height="28" rx="3" fill="#172b32" stroke="#b58c52"/><text x="138" y="288" textAnchor="middle" fill="#e6c77e" fontSize="9">5V / GND</text>
            {Array.from({ length: 14 }, (_, index) => <g key={index}><rect x={174} y={38 + index * 15} width="16" height="7" rx="1" fill="#d6b56b"/><text x="166" y={45 + index * 15} textAnchor="end" fill="#c4e0c8" fontSize="8">D{index}</text></g>)}
            {Array.from({ length: 6 }, (_, index) => <g key={index}><rect x={22 + index * 25} y="18" width="17" height="7" rx="1" fill="#d6b56b"/><text x={30 + index * 25} y="38" textAnchor="middle" fill="#c4e0c8" fontSize="8">A{index}</text></g>)}
            <circle cx="26" cy="26" r="5" fill="#d8e2d8"/><circle cx="164" cy="304" r="5" fill="#d8e2d8"/>
            <text x="95" y="320" textAnchor="middle" fill="#d8e6ce" fontSize="10" fontWeight="700">ARDUINO UNO R3</text>
            {!progress.enclosureOpen && <g fill="#d7e0d8" stroke="#53666b" strokeWidth="1"><circle cx="18" cy="18" r="7"/><circle cx="172" cy="18" r="7"/><circle cx="18" cy="312" r="7"/><circle cx="172" cy="312" r="7"/></g>}
          </g>

          {/* Breadboard with real hole identities and solver-linked placements. */}
          <g filter={`url(#shadow-${uid})`}>
            <rect x={origin.x + 12} y={origin.y + 16} width={BOARD_WIDTH * origin.sx} height={boardHeight(board.size) * origin.sy} rx="16" fill="#071d22" stroke="#1b4445" strokeWidth="4"/>
            <rect x={origin.x} y={origin.y} width={BOARD_WIDTH * origin.sx} height={boardHeight(board.size) * origin.sy} rx="16" fill={`url(#pcb-${uid})`} stroke="#62a18b" strokeWidth="3"/>
            <rect x={origin.x + 8} y={origin.y + 8} width={BOARD_WIDTH * origin.sx - 16} height={boardHeight(board.size) * origin.sy - 16} rx="11" fill={`url(#grid-${uid})`}/>
            <text x={origin.x + BOARD_WIDTH * origin.sx / 2} y={origin.y + 22} textAnchor="middle" fill="#b4d5bd" fontSize="11" letterSpacing="2">{board.size}-POINT TRAINING BREADBOARD</text>
            <path d={`M${origin.x + 18} ${origin.y + 42}H${origin.x + BOARD_WIDTH * origin.sx - 18}M${origin.x + 18} ${origin.y + boardHeight(board.size) * origin.sy - 42}H${origin.x + BOARD_WIDTH * origin.sx - 18}`} stroke="#c5a356" strokeWidth="2" opacity=".7"/>
            {holes.map((hole) => { const p = point(hole); const connected = board.placements.some((part) => part.holes.includes(hole.id)); return <circle key={hole.id} data-scene-hole={hole.id} cx={p.x} cy={p.y} r={hole.kind === 'rail' ? 2.1 : 2.5} fill={connected ? '#1c5b50' : '#082329'} stroke={connected ? '#6db69a' : '#3c6c68'} strokeWidth=".65"/>; })}
            {board.placements.filter((part) => part.id !== 'uno-supply').map((part) => {
              const a = lookup.get(part.holes[0]); const b = lookup.get(part.holes[1]); if (!a || !b) return null;
              const pa = point(a); const pb = point(b); const mid = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
              const isJoint = part.id === 'j2';
              return <g key={part.id} data-scene-placement={part.id} className={`scene-board-part scene-part-${part.kind}`}>
                <line x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} stroke={part.kind === 'jumper' ? '#e0b47e' : '#d49a68'} strokeWidth={part.kind === 'jumper' ? 2.2 : 3} strokeLinecap="round"/>
                {part.kind === 'led' && current > 0.001 && <circle cx={mid.x} cy={mid.y} r="17" fill="#ff8c78" opacity=".28" filter={`url(#glow-${uid})`}/>}
                <rect x={mid.x - (part.kind === 'led' ? 7 : 5)} y={mid.y - 5} width={part.kind === 'led' ? 14 : 10} height="10" rx="3" fill={part.kind === 'led' ? '#ef7d83' : part.kind === 'button' ? '#8cb8ef' : '#d8b38c'} stroke="#fff0d7" strokeWidth=".8"/>
                <text x={mid.x} y={mid.y - 10} textAnchor="middle" fill="#f4d5b5" fontSize="8" fontWeight="700">{part.id.toUpperCase()} · {part.kind === 'led' ? 'A→K' : part.kind === 'jumper' ? 'LINK' : part.kind.toUpperCase()}</text>
                {isJoint && <g className={`joint-visual-${jointClass}`}><circle cx={jointMid.x} cy={jointMid.y} r="10" fill={jointClass === 'soldered' ? `url(#solder-${uid})` : '#102c2d'} stroke={jointClass === 'cold' ? '#f5bd62' : '#62e6cf'} strokeWidth="2"/>{jointClass === 'cold' && <path d={`M${jointMid.x - 6} ${jointMid.y - 5}l5 5 4-7 5 6`} fill="none" stroke="#f5bd62" strokeWidth="1.5"/>}<text x={jointMid.x} y={jointMid.y + 44} textAnchor="middle" fill={jointClass === 'soldered' ? '#62e6cf' : '#f5bd62'} fontSize="8" fontWeight="700">{jointLabel}</text></g>}
              </g>;
            })}
            {progress.jointState === 'desoldered' && <g><circle cx={jointA.x} cy={jointA.y} r="8" fill="#102c2d" stroke="#f5bd62" strokeWidth="2"/><circle cx={jointB.x} cy={jointB.y} r="8" fill="#102c2d" stroke="#f5bd62" strokeWidth="2"/><text x={jointMid.x} y={jointMid.y + 44} textAnchor="middle" fill="#f5bd62" fontSize="8">OPEN PADS · PLACE J2</text></g>}
          </g>

          {/* DHT11-style sensor and its explicitly behavioral readout. */}
          <g transform="translate(855 125) rotate(5)" filter={`url(#shadow-${uid})`}>
            <rect x="9" y="12" width="210" height="180" rx="14" fill="#071f27" stroke="#173e42" strokeWidth="4"/>
            <rect width="210" height="180" rx="14" fill="#d7ddd0" stroke="#f0f1df" strokeWidth="3"/>
            <rect x="18" y="18" width="174" height="72" rx="8" fill="#b8c5b8" stroke="#879e91" strokeWidth="2"/>
            {Array.from({ length: 8 }, (_, row) => Array.from({ length: 12 }, (_, column) => <circle key={`${row}-${column}`} cx={32 + column * 13} cy={31 + row * 7} r="2.2" fill="#5f7972"/>))}
            <text x="105" y="113" textAnchor="middle" fill="#263f42" fontSize="14" fontWeight="800">DHT11-STYLE</text>
            <rect x="22" y="125" width="166" height="35" rx="4" fill="#102d32" stroke="#4c7770"/><text x="105" y="148" textAnchor="middle" fill="#9df0d5" fontFamily="monospace" fontSize="13">{progress.sensorEnabled ? `${progress.sensorTemperatureC.toFixed(1)}°C · ${progress.sensorHumidityPct.toFixed(1)}%` : 'SENSOR GATE OPEN'}</text>
            <circle cx="28" cy="26" r="4" fill="#d8e2d8"/><circle cx="182" cy="154" r="4" fill="#d8e2d8"/>
          </g>

          {/* Visible meter leads terminate at the actual selected breadboard holes. */}
          <g fill="none" strokeLinecap="round" className="rework-probe-leads">
            {probeA && <><path d={`M1080 520C1010 610 850 610 ${probeA.x} ${probeA.y}`} stroke="#e56c67" strokeWidth="5"/><circle cx={probeA.x} cy={probeA.y} r="7" fill="#e56c67" stroke="#ffe1d5" strokeWidth="2"/><text x={probeA.x + 10} y={probeA.y - 10} fill="#ffb0a5" fontSize="10">A</text></>}
            {probeB && <><path d={`M1110 540C1050 650 850 650 ${probeB.x} ${probeB.y}`} stroke="#67b7ff" strokeWidth="5"/><circle cx={probeB.x} cy={probeB.y} r="7" fill="#67b7ff" stroke="#d5edff" strokeWidth="2"/><text x={probeB.x + 10} y={probeB.y - 10} fill="#b9e2ff" fontSize="10">B</text></>}
          </g>

          {/* Tool-specific handling graphics. */}
          {tool === 'screwdriver' && <g transform="translate(1030 280) rotate(-28)" className="rework-tool-graphic"><rect x="-12" y="-85" width="24" height="100" rx="10" fill="#e26d5f"/><path d="M0 15V110" stroke="#c4d0ce" strokeWidth="7"/><path d="M-7 110H7L0 126Z" fill="#d8e2dc"/><text x="0" y="-35" textAnchor="middle" fill="#fff0d7" fontSize="10">PH1</text></g>}
          {tool === 'tweezers' && <g transform="translate(1000 370) rotate(-20)" className="rework-tool-graphic"><path d="M-18-70 0 80M18-70 0 80" stroke="#d7e1dc" strokeWidth="7" strokeLinecap="round"/><path d="M-18-70-28-95M18-70 28-95" stroke="#82968f" strokeWidth="10" strokeLinecap="round"/></g>}
          {tool === 'desolder' && <g transform="translate(1000 365) rotate(-18)" className="rework-tool-graphic"><rect x="-28" y="-70" width="56" height="100" rx="12" fill="#e5a85c" stroke="#ffe0a0" strokeWidth="2"/><path d="M0 30V105" stroke="#b9c8c5" strokeWidth="8"/><path d="M-12 105H12L0 125Z" fill="#d8e2dc"/><path d={`M0 125Q-80 160 ${jointMid.x - 1000} ${jointMid.y - 365}`} stroke="#f5bd62" strokeWidth="2" strokeDasharray="5 5"/></g>}
          {tool === 'solder' && <g transform="translate(1000 365) rotate(-28)" className="rework-tool-graphic soldering-tool"><rect x="-12" y="-80" width="24" height="95" rx="9" fill="#e5a85c"/><path d="M0 15V110" stroke="#b9c8c5" strokeWidth="7"/><path d="M0 110v22" stroke="#ffb36b" strokeWidth="5" filter={`url(#glow-${uid})`}/><text x="0" y="-35" textAnchor="middle" fill="#fff0d7" fontSize="10">{progress.solderTemperatureC}°C</text></g>}
          {(tool === 'probe-a' || tool === 'probe-b' || tool === 'meter') && <g transform="translate(1060 480)"><rect x="-45" y="-80" width="90" height="125" rx="10" fill="#26383e" stroke="#9aaba1" strokeWidth="3"/><rect x="-32" y="-65" width="64" height="38" rx="4" fill="#0b1b19" stroke="#36554e"/><text x="0" y="-40" textAnchor="middle" fill="#62e6cf" fontFamily="monospace" fontSize="13">DT-830B</text><circle cx="-20" cy="-5" r="7" fill="#e56c67"/><circle cx="20" cy="-5" r="7" fill="#67b7ff"/></g>}

          {/* Keyboard-accessible mission test points remain visible over the artwork. */}
          {testHoles.map((hole) => {
            const p = point(hole);
            const jointIndex = jointHoles.indexOf(hole.id);
            const isJoint = jointIndex >= 0;
            const isD1Anode = hole.id === (board.size === 830 ? 't-22-4' : 't-10-4');
            const isD1Cathode = hole.id === (board.size === 830 ? 't-22-5' : 't-10-5');
            const isD1 = isD1Anode || isD1Cathode;
            const fullLabel = isJoint ? `J2 pad ${jointIndex + 1}` : hole.id === 'p-0-0' ? 'Uno 5 V' : hole.id === 'p-2-0' ? 'Uno ground' : isD1Anode ? 'D1 anode' : 'D1 cathode';
            const shortLabel = isJoint ? `J2.${jointIndex + 1}` : hole.id === 'p-0-0' ? '5 V' : hole.id === 'p-2-0' ? 'GND' : isD1Anode ? 'D1.A' : 'D1.K';
            const dx = isJoint ? (jointIndex === 0 ? 8 : -8) : isD1 ? (isD1Anode ? -8 : 8) : 0;
            const dy = isJoint ? (jointIndex === 0 ? -22 : 28) : isD1 ? -22 : -18;
            const anchor = dx < 0 ? 'end' : dx > 0 ? 'start' : 'middle';
            return <g key={hole.id} data-rework-hole={hole.id} className={`rework-test-point ${pendingHole === hole.id ? 'pending' : ''} ${progress.probeA === hole.id ? 'probe-a' : ''} ${progress.probeB === hole.id ? 'probe-b' : ''}`} transform={`translate(${p.x} ${p.y})`} role="button" tabIndex={0} aria-label={`${fullLabel}, ${hole.label}`} onClick={() => onHole(hole.id)} onKeyDown={(event) => keyboard(event, () => onHole(hole.id))}><circle r="12" fill="#102c2d" fillOpacity=".85" stroke={isJoint ? '#f5bd62' : '#62e6cf'} strokeWidth="2"/><circle r="4" fill={isJoint ? '#f5bd62' : '#62e6cf'}/><text x={dx} y={dy} textAnchor={anchor} fill="#f5e4b5" fontSize="9" fontWeight="700">{shortLabel}</text></g>;
          })}
        </g>

        {/* Microscope inset is a view of the same joint state, not separate evidence. */}
        {tool === 'microscope' && <g transform="translate(835 405)" className="microscope-inset"><rect width="310" height="225" rx="14" fill="#0a171e" stroke="#c5a356" strokeWidth="3" filter={`url(#shadow-${uid})`}/><text x="18" y="28" fill="#f5d898" fontSize="12" fontWeight="700">INSPECTION MICROSCOPE · J2</text><rect x="28" y="55" width="254" height="105" rx="8" fill="#145348" stroke="#62a18b" strokeWidth="2"/><circle cx="85" cy="108" r="23" fill="#b58c52"/><circle cx="225" cy="108" r="23" fill="#b58c52"/><path d="M85 108H225" stroke="#d8b38c" strokeWidth="8"/><circle cx="155" cy="108" r="25" fill={jointClass === 'soldered' ? `url(#solder-${uid})` : '#102c2d'} stroke={jointClass === 'cold' ? '#f5bd62' : '#62e6cf'} strokeWidth="3"/>{jointClass === 'cold' && <path d="M140 96l10 10 8-16 12 14" fill="none" stroke="#f5bd62" strokeWidth="3"/>}<text x="155" y="185" textAnchor="middle" fill={jointClass === 'soldered' ? '#62e6cf' : '#f5bd62'} fontSize="12" fontWeight="700">{jointLabel}</text><text x="155" y="207" textAnchor="middle" fill="#9ab5a7" fontSize="10">Simplified vector inspection · no optical qualification</text></g>}
      </svg>
      <div className="rework-camera-controls" aria-label="Rework camera controls"><button onClick={() => setRotation((value) => Math.max(-14, value - 7))} aria-label="Rotate scene left"><Icon name="undo" size={15}/></button><button onClick={() => setRotation((value) => Math.min(14, value + 7))} aria-label="Rotate scene right"><Icon name="redo" size={15}/></button><button onClick={() => setZoom((value) => Math.max(.75, value - .15))} aria-label="Zoom scene out"><Icon name="minus" size={15}/></button><button onClick={() => setZoom((value) => Math.min(1.8, value + .15))} aria-label="Zoom scene in"><Icon name="plus" size={15}/></button><button onClick={() => { setRotation(0); setZoom(1); }} aria-label="Reset scene camera"><Icon name="fit" size={15}/></button><button className={light ? 'active' : ''} onClick={() => setLight((value) => !value)} aria-label="Toggle work light" aria-pressed={light}><Icon name="lamp" size={15}/></button><span>{Math.round(zoom * 100)}% · {rotation > 0 ? '+' : ''}{rotation}°</span></div>
      <div className="rework-scene-hint"><Icon name="info" size={14}/><span>{tool === 'tweezers' && progress.jointState === 'desoldered' ? 'Click the two J2 pads in order to place the replacement.' : tool === 'probe-a' || tool === 'probe-b' ? `Click a labeled test point to place probe ${tool === 'probe-a' ? 'A' : 'B'}.` : 'Tab to labeled test points; Enter or Space activates them.'}</span></div>
    </div>
  </section>;
}
