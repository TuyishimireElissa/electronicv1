import type { KeyboardEvent } from 'react';
import { defectRevealed, fieldHalfSize, LIGHT_LABELS, MICROSCOPE_HEIGHT, MICROSCOPE_WIDTH, siteOptics, type DefectKind, type InspectionBoard, type InspectionSite, type MicroscopeView } from './microscope';

interface Props {
  board: InspectionBoard;
  view: MicroscopeView;
  selectedSiteId: string | null;
  labelled: Set<string>;
  onSelect: (siteId: string) => void;
  onKeyPan: (dx: number, dy: number) => void;
  onKeyZoom: (delta: number) => void;
}

const BLUR_UNITS = [0, 4, 8, 12] as const;

/** Revealed defect artwork: drawn only when the current optical conditions show it. */
function defectArt(kind: DefectKind, site: InspectionSite, neighbour: InspectionSite | undefined) {
  const r = site.radius;
  const { x, y } = site;
  switch (kind) {
    case 'cold-joint':
      return <g data-defect="cold-joint"><circle cx={x} cy={y} r={r} fill="url(#mic-grain)" stroke="#2c2b24" strokeWidth="2" vectorEffect="non-scaling-stroke"/><path d={`M${x - r * 0.6} ${y - r * 0.2}l${r * 0.5} ${r * 0.3}l${r * 0.2} ${-r * 0.2}l${r * 0.6} ${r * 0.6}`} fill="none" stroke="#17160f" strokeWidth="3" vectorEffect="non-scaling-stroke"/></g>;
    case 'solder-bridge': {
      const toRight = neighbour ? neighbour.x >= x : true;
      const x2 = neighbour ? neighbour.x : x + (toRight ? 2 * r + 30 : -2 * r - 30);
      const left = Math.min(x, x2) - r * 0.8;
      const width = Math.abs(x2 - x) + r * 1.6;
      return <g data-defect="solder-bridge"><rect x={left} y={y - r * 0.45} width={width} height={r * 0.9} rx={r * 0.45} fill="url(#mic-solder)" stroke="#d9e9da" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/></g>;
    }
    case 'lifted-pad':
      return <g data-defect="lifted-pad"><rect x={x - r} y={y - r - 9} width={r * 2} height={r * 1.6} rx="5" fill="#b87e46" stroke="#f0c17d" strokeWidth="2" vectorEffect="non-scaling-stroke"/><path d={`M${x - r} ${y + r * 0.6}H${x + r}`} stroke="#0b0d0c" strokeWidth="5" vectorEffect="non-scaling-stroke"/></g>;
    case 'cracked-trace':
      return <g data-defect="cracked-trace"><path d={`M${x - 80} ${y}H${x - 8}`} stroke="#c58746" strokeWidth="10" strokeLinecap="round"/><path d={`M${x + 8} ${y}H${x + 80}`} stroke="#c58746" strokeWidth="10" strokeLinecap="round"/><path d={`M${x - 8} ${y - 4}l6 4l-5 3l6 3`} fill="none" stroke="#0a0a0a" strokeWidth="2" vectorEffect="non-scaling-stroke"/></g>;
    case 'tombstone':
      return <g data-defect="tombstone"><g transform={`rotate(-62 ${x - r} ${y})`}><rect x={x - r * 1.9} y={y - 15} width={r * 1.9 + 6} height={30} rx="5" fill="#17272c" stroke="#94aaa0" strokeWidth="2" vectorEffect="non-scaling-stroke"/></g></g>;
    case 'scorched-body':
      return <g data-defect="scorched-body"><rect x={x - 46} y={y - 24} width={92} height={48} rx="7" fill="#2a1a12"/><circle cx={x - 12} cy={y} r={r * 0.9} fill="#6f3b1e" opacity=".8"/><circle cx={x + 20} cy={y - 6} r={r * 0.6} fill="#3d2112" opacity=".9"/><path d={`M${x - 34} ${y - 14}l12 10l-6 10`} fill="none" stroke="#f0a060" strokeWidth="2" vectorEffect="non-scaling-stroke"/></g>;
    case 'reversed-polarity':
      return <g data-defect="reversed-polarity"><rect x={x - 46} y={y - 24} width={92} height={48} rx="7" fill="#17272c" stroke="#94aaa0" strokeWidth="2" vectorEffect="non-scaling-stroke"/><rect x={x - 42} y={y - 22} width={18} height={44} fill="#e9e3c4"/></g>;
    default:
      return null;
  }
}

function siteArt(site: InspectionSite, revealed: boolean) {
  const { x, y, radius: r } = site;
  if (site.kind === 'trace') {
    return <path d={`M${x - 80} ${y}H${x + 80}`} stroke="#c8934f" strokeWidth="10" strokeLinecap="round"/>;
  }
  if (site.kind === 'body') {
    const band = revealed && site.defect === 'reversed-polarity' ? 'left' : 'right';
    return <g>
      <rect x={x - 80} y={y - 4} width="160" height="8" fill="#c8934f"/>
      <rect x={x - 46} y={y - 24} width="92" height="48" rx="7" fill="#17272c" stroke="#94aaa0" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
      <rect x={band === 'right' ? x + 26 : x - 42} y={y - 22} width="16" height="44" fill="#e9e3c4" opacity=".85"/>
      <rect x={x - 62} y={y - 14} width="14" height="28" rx="2" fill="#d5b566"/><rect x={x + 48} y={y - 14} width="14" height="28" rx="2" fill="#d5b566"/>
    </g>;
  }
  // Joints and pads: shiny copper ring and fillet, unless a defect is revealed.
  const joint = site.kind === 'joint';
  return <g>
    <circle cx={x} cy={y} r={r + 8} fill="#c8934f"/>
    <circle cx={x} cy={y} r={r} fill={joint ? 'url(#mic-solder)' : '#b87e46'} stroke="#f0d28c" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>
    <circle cx={x} cy={y} r={r * 0.36} fill="#0b1417"/>
  </g>;
}

export function MicroscopeScene({ board, view, selectedSiteId, labelled, onSelect, onKeyPan, onKeyZoom }: Props) {
  const { halfW, halfH } = fieldHalfSize(view.zoom);
  const selected = board.sites.find((site) => site.id === selectedSiteId) ?? null;
  const selectedOptics = selected ? siteOptics(selected, view) : null;
  const revealedCount = board.sites.filter((site) => defectRevealed(site, view)).length;
  const lightOpacity = view.intensity / 100;
  const fontSize = 18 / view.zoom;
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = 0.2;
    if (event.key === 'ArrowLeft') { event.preventDefault(); onKeyPan(-step, 0); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); onKeyPan(step, 0); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); onKeyPan(0, -step); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); onKeyPan(0, step); }
    else if (event.key === '+' || event.key === '=') { event.preventDefault(); onKeyZoom(0.5); }
    else if (event.key === '-') { event.preventDefault(); onKeyZoom(-0.5); }
  };
  return <section className="microscope-scene" data-microscope-scene data-zoom={view.zoom.toFixed(2)} data-focus={view.focus.toFixed(1)} data-light={view.light} data-intensity={view.intensity} data-revealed={revealedCount}>
    <div className="microscope-hud microscope-hud-top"><span className="microscope-magnification">×{view.zoom.toFixed(1)}</span><span>{LIGHT_LABELS[view.light]} · {Math.round(view.intensity)} %</span></div>
    <div className="microscope-viewport" tabIndex={0} role="application" aria-label={`Inspection microscope viewport for ${board.title}. Arrow keys pan; plus and minus change zoom.`} onKeyDown={onKeyDown}>
      <svg viewBox={`${view.centerX - halfW} ${view.centerY - halfH} ${halfW * 2} ${halfH * 2}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={`Simplified board at ×${view.zoom.toFixed(1)} with ${board.sites.length} inspection sites; ${revealedCount} defect${revealedCount === 1 ? '' : 's'} currently resolved.`}>
        <defs>
          <linearGradient id="mic-pcb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1d6758"/><stop offset=".6" stopColor="#124b47"/><stop offset="1" stopColor="#0b3438"/></linearGradient>
          <linearGradient id="mic-solder" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f2f7f0"/><stop offset=".5" stopColor="#b7c7bd"/><stop offset="1" stopColor="#6e8178"/></linearGradient>
          <pattern id="mic-grain" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#7b7a6d"/><circle cx="2" cy="2" r="1" fill="#4f4d43"/><circle cx="5" cy="4" r="0.8" fill="#a9a48b"/></pattern>
          <linearGradient id="mic-raking" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#000" stopOpacity=".7"/><stop offset=".5" stopColor="#fff" stopOpacity="0"/><stop offset="1" stopColor="#fff" stopOpacity=".65"/></linearGradient>
          <radialGradient id="mic-ring"><stop offset="0" stopColor="#fff" stopOpacity=".05"/><stop offset=".7" stopColor="#fff" stopOpacity=".35"/><stop offset="1" stopColor="#fff" stopOpacity=".1"/></radialGradient>
          {BLUR_UNITS.slice(1).map((units, index) => <filter key={units} id={`mic-blur-${index + 1}`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation={units}/></filter>)}
        </defs>
        <rect x="0" y="0" width={MICROSCOPE_WIDTH} height={MICROSCOPE_HEIGHT} fill="url(#mic-pcb)"/>
        <g stroke="#ffffff" strokeOpacity=".05" strokeWidth="2">{Array.from({ length: 21 }, (_, index) => <line key={`v${index}`} x1={index * 50} y1="0" x2={index * 50} y2={MICROSCOPE_HEIGHT}/>)}{Array.from({ length: 13 }, (_, index) => <line key={`h${index}`} x1="0" y1={index * 50} x2={MICROSCOPE_WIDTH} y2={index * 50}/>)}</g>
        <text x="30" y="595" fill="#9ab5a7" fontSize="18" opacity=".55">Simplified vector layout · not a manufacturer PCB drawing</text>
        {board.sites.map((site, index) => {
          const neighbour = board.sites[index + 1] && board.sites[index + 1]!.y === site.y ? board.sites[index + 1] : board.sites[index - 1] && board.sites[index - 1]!.y === site.y ? board.sites[index - 1] : undefined;
          const optics = siteOptics(site, view);
          const revealed = defectRevealed(site, view);
          const filter = optics.blurLevel > 0 ? `url(#mic-blur-${optics.blurLevel})` : undefined;
          const isSelected = site.id === selectedSiteId;
          return <g key={site.id} data-site-id={site.id} data-site-kind={site.kind} data-revealed={revealed} data-in-view={optics.inView} data-blur={optics.blurLevel} filter={filter} onClick={() => onSelect(site.id)} style={{ cursor: 'pointer' }}>
            {siteArt(site, revealed)}
            {revealed && site.defect && defectArt(site.defect, site, neighbour)}
            {labelled.has(site.id) && <circle cx={site.x} cy={site.y} r={site.radius + 18} fill="none" stroke="#62e6cf" strokeWidth="2" strokeDasharray="4 4" vectorEffect="non-scaling-stroke"/>}
            {isSelected && <circle cx={site.x} cy={site.y} r={site.radius + 26} fill="none" stroke="#f5c77b" strokeWidth="3" vectorEffect="non-scaling-stroke"/>}
            <text x={site.x} y={site.y - site.radius - 14} textAnchor="middle" fill="#e8f2ea" fontSize={fontSize} fontWeight="700" paintOrder="stroke" stroke="#0b1417" strokeWidth={fontSize / 5}>{site.label}</text>
          </g>;
        })}
        <rect x="0" y="0" width={MICROSCOPE_WIDTH} height={MICROSCOPE_HEIGHT} fill={view.light === 'raking' ? 'url(#mic-raking)' : view.light === 'ring' ? 'url(#mic-ring)' : '#ffffff'} opacity={view.light === 'coaxial' ? 0.08 + lightOpacity * 0.12 : 0.15 + lightOpacity * 0.5} pointerEvents="none"/>
        <g stroke="#ffffff" strokeOpacity=".35" fill="none" vectorEffect="non-scaling-stroke" pointerEvents="none"><path d={`M${view.centerX} ${view.centerY - halfH}V${view.centerY + halfH}`} strokeWidth="1"/><path d={`M${view.centerX - halfW} ${view.centerY}H${view.centerX + halfW}`} strokeWidth="1"/></g>
      </svg>
    </div>
    <div className="microscope-hud microscope-hud-bottom">
      <span className={selectedOptics?.inView ? 'ok' : 'warn'}>{selected ? (selectedOptics?.inView ? 'Selected site in view' : 'Selected site out of view') : 'No site selected'}</span>
      <span className={selectedOptics?.inFocus ? 'ok' : 'warn'}>{selectedOptics ? (selectedOptics.inFocus ? 'Sharp' : selectedOptics.blurLevel >= 3 ? 'Very soft' : selectedOptics.blurLevel === 2 ? 'Soft' : 'Slightly soft') : '—'}</span>
      <span>Focus {view.focus.toFixed(0)}</span>
    </div>
    <p className="microscope-scene-note">Optical model only. Visible detail depends on zoom, focus window, light mode, and intensity; it is not calibrated magnification or physical defect detection.</p>
  </section>;
}
