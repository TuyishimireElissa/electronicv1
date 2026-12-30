import { thermalMission, thermalTargetForMission, type ThermalSession } from './thermal';

/** Original simplified vector artwork; the circuit and thermal session remain authoritative. */
export function ThermalScene({ session }: { session: ThermalSession }) {
  const mission = thermalMission(session.missionId);
  const target = thermalTargetForMission(mission);
  const p = session.progress;
  const hot = p.jointTempC > 45;
  const reflowing = p.jointTempC >= 180;
  const damaged = p.damage;
  const targetPresent = target?.kind === 'component' ? session.circuit.components.some((component) => component.id === target.id) : session.circuit.wires.some((wire) => wire.id === target?.id);
  const parts = session.circuit.components.filter((component) => component.type !== 'ground').slice(0, 5);
  const jointColor = damaged ? '#ff6f61' : reflowing ? '#ffb26b' : hot ? '#e7c56d' : '#8fb8a5';
  return <section className={`thermal-scene ${hot ? 'is-hot' : ''} ${damaged ? 'has-damage' : ''}`} data-thermal-scene data-joint-state={p.jointState} data-joint-temp={p.jointTempC.toFixed(2)} data-air-temp={p.airTempC.toFixed(2)} data-thermal-damage={damaged}>
    <div className="thermal-scene-header"><div><span className="eyebrow">LIVE REWORK SCENE · SIMPLIFIED PCB</span><strong>{mission.device} · {target?.label ?? 'target'}</strong></div><div className="thermal-scene-badges"><span className={p.powerIsolated ? 'isolated' : 'powered'}>{p.powerIsolated ? 'POWER ISOLATED' : 'POWER CONNECTED'}</span><span className={damaged ? 'damage' : reflowing ? 'reflow' : ''}>{damaged ? 'THERMAL DAMAGE' : reflowing ? 'REFLOW RANGE' : `${p.jointTempC.toFixed(1)} °C`}</span></div></div>
    <div className="thermal-scene-canvas">
      <svg viewBox="0 0 1000 620" role="img" aria-label={`${mission.device} hot-air rework scene. Joint state ${p.jointState}, ${p.jointTempC.toFixed(1)} degrees Celsius.`}>
        <defs>
          <linearGradient id="thermal-bench" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#243239"/><stop offset="1" stopColor="#101a21"/></linearGradient>
          <linearGradient id="thermal-pcb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1b6758"/><stop offset=".55" stopColor="#124b47"/><stop offset="1" stopColor="#0b3438"/></linearGradient>
          <radialGradient id="thermal-heat"><stop offset="0" stopColor="#ffcf78" stopOpacity=".72"/><stop offset=".45" stopColor="#f28b52" stopOpacity=".3"/><stop offset="1" stopColor="#f28b52" stopOpacity="0"/></radialGradient>
          <linearGradient id="thermal-metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#d4ded8"/><stop offset=".45" stopColor="#7e9291"/><stop offset="1" stopColor="#3c5158"/></linearGradient>
          <filter id="thermal-shadow"><feDropShadow dx="0" dy="12" stdDeviation="12" floodColor="#000" floodOpacity=".45"/></filter>
          <pattern id="thermal-grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#8bc2a5" strokeOpacity=".12" strokeWidth="1"/></pattern>
        </defs>
        <rect width="1000" height="620" fill="url(#thermal-bench)"/>
        <path d="M0 90H1000M0 540H1000" stroke="#35464c" strokeWidth="2" opacity=".5"/>
        <path d="M80 480 895 425 970 565 130 610Z" fill="#173f3b" stroke="#4c8b72" strokeWidth="4" filter="url(#thermal-shadow)"/>
        <path d="M80 480 895 425 970 565 130 610Z" fill="url(#thermal-grid)" opacity=".8"/>
        <text x="155" y="554" fill="#91c5a9" fontSize="13" letterSpacing="3" transform="rotate(-5 155 554)">ESD SAFE · LOW VOLTAGE · VIRTUAL REWORK</text>
        <g transform="translate(475 300) rotate(-5)" filter="url(#thermal-shadow)">
          <rect x="-310" y="-175" width="620" height="350" rx="22" fill="#082d2d" stroke="#5b9b7c" strokeWidth="5"/>
          <rect x="-296" y="-161" width="592" height="322" rx="15" fill="url(#thermal-pcb)"/>
          <rect x="-296" y="-161" width="592" height="322" rx="15" fill="url(#thermal-grid)"/>
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path d="M-260-95H-150V-35H-45V-110H95V-55H255M-260 105H-145V45H-30V115H115V55H255" stroke="#c59b4c" strokeWidth="6" opacity=".8"/>
            <path d="M-260-95H-150V-35H-45V-110H95V-55H255M-260 105H-145V45H-30V115H115V55H255" stroke="#f0cd78" strokeWidth="2" opacity=".8"/>
            <path d="M-220-145V-65H-115V20H-210M220-145V-65H115V20H210" stroke="#b88b45" strokeWidth="3" opacity=".65"/>
          </g>
          {parts.map((component, index) => {
            const isTarget = target?.kind === 'component' && component.id === target.id;
            if (isTarget) return null;
            const x = -235 + (index % 3) * 235;
            const y = -105 + Math.floor(index / 3) * 190;
            return <g key={component.id} transform={`translate(${x} ${y})`}><rect x="-40" y="-22" width="80" height="44" rx="5" fill="#17272c" stroke="#94aaa0" strokeWidth="2"/><rect x="-48" y="-14" width="10" height="28" rx="2" fill="#d5b566"/><rect x="38" y="-14" width="10" height="28" rx="2" fill="#d5b566"/><text x="0" y="-31" textAnchor="middle" fill="#d5e7d4" fontSize="13" fontWeight="700">{component.refdes}</text><text x="0" y="5" textAnchor="middle" fill="#9db9a7" fontSize="10">{component.type.replace('-', ' ').toUpperCase()}</text></g>;
          })}
          <g transform="translate(0 0)" data-thermal-target>
            {hot && <circle r="105" fill="url(#thermal-heat)" opacity={Math.min(1, (p.jointTempC - 30) / 180)}/>}
            <circle r="67" fill="none" stroke={jointColor} strokeWidth="2" strokeDasharray="7 7" opacity=".85"/>
            <rect x="-82" y="-17" width="28" height="34" rx="4" fill="#d5b566"/><rect x="54" y="-17" width="28" height="34" rx="4" fill="#d5b566"/>
            {target?.kind === 'component' && targetPresent ? <><rect x="-50" y="-25" width="100" height="50" rx="7" fill={damaged ? '#6e3c35' : '#17272c'} stroke={jointColor} strokeWidth="3"/><text x="0" y="5" textAnchor="middle" fill="#e1eee5" fontSize="15" fontWeight="700">{target.healthyComponent.refdes}</text></> : target?.kind === 'wire' && targetPresent ? <path d="M-54 0H54" stroke={jointColor} strokeWidth="9" strokeLinecap="round"/> : <path d="M-54 0H-18M18 0H54" stroke="#ff9b78" strokeWidth="5" strokeLinecap="round" strokeDasharray="5 5"/>}
            <text x="0" y="-78" textAnchor="middle" fill="#f2d58a" fontSize="13" fontWeight="700">{target?.label ?? 'TARGET'}</text>
            <text x="0" y="50" textAnchor="middle" fill={jointColor} fontSize="13">{p.jointState.replace('-', ' ').toUpperCase()} · {p.jointTempC.toFixed(1)} °C</text>
          </g>
          <g transform="translate(0 135)"><circle r="25" fill="#123e3a" stroke="#6ca58b" strokeWidth="2"/><text x="0" y="5" textAnchor="middle" fill="#b7d9bd" fontSize="12" fontWeight="700">EML</text></g>
        </g>
        <g transform={`translate(805 105) rotate(${-28 + (p.tool === 'hot-air' ? 8 : 0)})`} className="thermal-tool-graphic">
          <rect x="-35" y="-65" width="70" height="125" rx="18" fill="#26363d" stroke="#9aaba5" strokeWidth="3"/>
          <rect x="-23" y="-52" width="46" height="52" rx="8" fill="#111e25" stroke="#5f7777"/>
          <text x="0" y="-20" textAnchor="middle" fill="#9fd9c2" fontSize="12">{session.stationId === 'kada-878d' ? '878D' : '8586'}</text>
          <path d="M-13 60 0 135 13 60Z" fill="url(#thermal-metal)" stroke="#c1cec7" strokeWidth="2"/>
          <circle cx="0" cy="137" r="7" fill={hot ? '#ffb26b' : '#5c7374'}/>
        </g>
        {p.tool === 'hot-air' && hot && <g className="thermal-airflow" fill="none" stroke="#f5c77b" strokeWidth="4" strokeLinecap="round" opacity={Math.min(.85, .2 + p.jointTempC / 300)}><path d="M790 255Q730 290 665 300"/><path d="M805 275Q745 325 680 335"/><path d="M795 300Q740 355 690 370"/></g>}
        {p.tool === 'iron' && <g transform="translate(725 355) rotate(-35)" className="thermal-tool-graphic"><rect x="-18" y="-105" width="36" height="115" rx="12" fill="#b85f4e" stroke="#e5a18a" strokeWidth="3"/><path d="M-7 10 0 105 7 10Z" fill="url(#thermal-metal)"/><circle cy="108" r="6" fill={hot ? '#ffb26b' : '#5c7374'}/></g>}
        <g transform="translate(825 440)">
          <circle r="70" fill="#14262d" stroke="#8ba9a0" strokeWidth="5"/>
          <circle r="50" fill="#09181e" stroke="#4f766e" strokeWidth="2"/>
          <g transform={`scale(${Math.min(1.8, p.microscopeZoom / 2)})`}><rect x="-30" y="-12" width="60" height="24" rx="4" fill="#1d6758" stroke="#d5b566"/><path d="M-42 0H-25M25 0H42" stroke="#f5c77b" strokeWidth="4"/></g>
          <text x="0" y="82" textAnchor="middle" fill="#b8d4c4" fontSize="13">MICROSCOPE ×{p.microscopeZoom.toFixed(2)} · FOCUS {Math.round(p.microscopeFocus)}</text>
        </g>
        {damaged && <g transform="translate(475 300)"><circle r="92" fill="none" stroke="#ff6f61" strokeWidth="5" strokeDasharray="12 9"/><text x="0" y="-105" textAnchor="middle" fill="#ff9b88" fontSize="18" fontWeight="700">THERMAL DAMAGE · RESET MISSION</text></g>}
      </svg>
      <div className="thermal-scene-legend"><span><i className="legend-joint"/>Target joint</span><span><i className="legend-heat"/>Temperature / airflow</span><span>Vector geometry is illustrative, not a manufacturer PCB layout.</span></div>
    </div>
  </section>;
}
