import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Button } from '../components/ui';
import { clientToBoard, elementPoint, hitTest } from '../pcb/hitTest';
import { FOOTPRINTS, type FootprintPad } from '../pcb/footprints';
import { padCenter, padRadius, rotateOffset } from '../pcb/geometry';
import type { PcbCompiled } from '../pcb/compile';
import type { CopperLayer, PcbBoard, PcbComponent, Point } from '../pcb/model';
import type { PcbFault } from '../pcb/faults';

/**
 * The PCB board drawing. It is a schematic-style educational view in board millimetres, not a
 * manufacturing plot and not Gerber output. Every element is drawn from the same model the solver
 * compiles, so what the learner sees and what the simulation uses come from one source.
 */

export interface PcbBoardViewProps {
  board: PcbBoard;
  compiled: PcbCompiled;
  layers: CopperLayer[];
  showSilk: boolean;
  showZones: boolean;
  showFaults: boolean;
  showLabels: boolean;
  selected: string | null;
  probeA: string | null;
  probeB: string | null;
  tracePath: string[];
  onSelect: (element: string | null) => void;
}

interface ViewState { zoom: number; cx: number; cy: number }
const MIN_ZOOM = 1;
const MAX_ZOOM = 6;

function viewRect(board: PcbBoard, state: ViewState) {
  const w = board.width / state.zoom;
  const h = board.height / state.zoom;
  const cx = Math.min(Math.max(state.cx, w / 2), board.width - w / 2);
  const cy = Math.min(Math.max(state.cy, h / 2), board.height - h / 2);
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

const COPPER_COLOUR: Record<CopperLayer, string> = { 'F.Cu': '#d9a441', 'B.Cu': '#5b8fd1' };

function padsOf(component: PcbComponent): { pad: FootprintPad; centre: Point }[] {
  return FOOTPRINTS[component.footprint].pads.map((pad) => ({ pad, centre: padCenter(component, pad) }));
}

function rotatedBody(component: PcbComponent): Point[] {
  const body = FOOTPRINTS[component.footprint].body;
  const corners: Point[] = [
    { x: -body.width / 2, y: -body.height / 2 },
    { x: body.width / 2, y: -body.height / 2 },
    { x: body.width / 2, y: body.height / 2 },
    { x: -body.width / 2, y: body.height / 2 },
  ];
  return corners.map((corner) => {
    const rotated = rotateOffset(corner, component.rotation);
    return { x: component.x + rotated.x, y: component.y + rotated.y };
  });
}

function faultElementRef(fault: PcbFault): string[] {
  switch (fault.kind) {
    case 'solder-bridge': case 'copper-short':
      return [fault.a, fault.b].map((ref) => (ref.kind === 'pad' ? `${ref.componentId}:${ref.padNumber}` : ref.kind === 'track' ? ref.trackId : ref.kind === 'via' ? ref.viaId : ref.zoneId));
    case 'open-track': case 'resistive-track': return [fault.trackId];
    case 'damaged-via': return [fault.viaId];
    case 'lifted-pad': return [`${fault.componentId}:${fault.padNumber}`];
    default: return [fault.componentId];
  }
}

export function PcbBoardView(props: PcbBoardViewProps) {
  const { board, compiled, layers, showSilk, showZones, showFaults, showLabels, selected, probeA, probeB, tracePath, onSelect } = props;
  const [state, setState] = useState<ViewState>({ zoom: 1, cx: board.width / 2, cy: board.height / 2 });
  const stageRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean; cx: number; cy: number } | null>(null);
  const view = viewRect(board, state);

  // Wheel zoom needs a non-passive listener so the page does not scroll while the board zooms.
  useEffect(() => {
    const element = stageRef.current;
    if (!element) return undefined;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setState((current) => ({ ...current, zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.zoom * (event.deltaY < 0 ? 1.25 : 0.8))) }));
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  const zoomBy = (factor: number) => setState((current) => ({ ...current, zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.zoom * factor)) }));
  const fit = () => setState({ zoom: 1, cx: board.width / 2, cy: board.height / 2 });

  const onPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    drag.current = { x: event.clientX, y: event.clientY, moved: false, cx: state.cx, cy: state.cy };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const start = drag.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < 4) return;
    start.moved = true;
    const rect = event.currentTarget.getBoundingClientRect();
    const scale = Math.min(rect.width / view.w, rect.height / view.h);
    setState((current) => ({ ...current, cx: start.cx - dx / scale, cy: start.cy - dy / scale }));
  };
  const onPointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    const start = drag.current;
    drag.current = null;
    if (!start || start.moved) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const point = clientToBoard(rect, view, event.clientX, event.clientY);
    const hit = hitTest(board, point, layers);
    onSelect(hit ? hit.element : null);
  };

  const visibleLayer = (layer: CopperLayer) => layers.includes(layer);
  const padCount = board.components.reduce((sum, component) => sum + FOOTPRINTS[component.footprint].pads.length, 0);
  const activeFaults = showFaults ? compiled.faults.filter((status) => status.active).map((status) => board.faults.find((fault) => fault.id === status.faultId)).filter((fault): fault is PcbFault => Boolean(fault)) : [];
  const probePoint = (element: string | null) => (element ? elementPoint(board, element) : undefined);
  const pathPoints = tracePath.map((element) => elementPoint(board, element)).filter((point): point is Point => Boolean(point));

  return <div className="pcb-stage" ref={stageRef}>
    <div className="pcb-stage-tools" role="toolbar" aria-label="Board view controls">
      <Button size="small" variant="ghost" icon="plus" aria-label="Zoom in" onClick={() => zoomBy(1.25)} disabled={state.zoom >= MAX_ZOOM}>Zoom in</Button>
      <Button size="small" variant="ghost" icon="minus" aria-label="Zoom out" onClick={() => zoomBy(0.8)} disabled={state.zoom <= MIN_ZOOM}>Zoom out</Button>
      <Button size="small" variant="ghost" icon="fit" onClick={fit}>Fit board</Button>
      <span className="pcb-zoom-readout">{Math.round(state.zoom * 100)}%</span>
    </div>
    <svg
      ref={svgRef}
      className="pcb-svg"
      viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={`PCB board ${board.name}, ${board.width} by ${board.height} millimetres. Click an element to select it.`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { drag.current = null; }}
      data-testid="pcb-board"
    >
      <defs>
        <pattern id="pcb-grid" width="2.54" height="2.54" patternUnits="userSpaceOnUse">
          <circle cx="1.27" cy="1.27" r="0.08" fill="rgba(255,255,255,0.22)" />
        </pattern>
        <pattern id="pcb-zone-F" width="0.9" height="0.9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="0.9" height="0.9" fill="rgba(217,164,65,0.28)" /><rect width="0.4" height="0.9" fill="rgba(217,164,65,0.5)" />
        </pattern>
        <pattern id="pcb-zone-B" width="0.9" height="0.9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="0.9" height="0.9" fill="rgba(91,143,209,0.28)" /><rect width="0.4" height="0.9" fill="rgba(91,143,209,0.5)" />
        </pattern>
      </defs>
      <rect className="pcb-substrate" x={0} y={0} width={board.width} height={board.height} rx={0.4} />
      <rect x={0} y={0} width={board.width} height={board.height} fill="url(#pcb-grid)" />

      {showZones && board.zones.filter((zone) => visibleLayer(zone.layer)).map((zone) => (
        <polygon key={zone.id} data-element={zone.id} className="pcb-zone" points={zone.points.map((p) => `${p.x},${p.y}`).join(' ')} fill={zone.layer === 'F.Cu' ? 'url(#pcb-zone-F)' : 'url(#pcb-zone-B)'} stroke={COPPER_COLOUR[zone.layer]} strokeWidth={0.12} />
      ))}

      {board.tracks.filter((track) => visibleLayer(track.layer)).map((track) => (
        <line key={track.id} data-element={track.id} className={`pcb-track ${selected === track.id ? 'is-selected' : ''}`} x1={track.from.x} y1={track.from.y} x2={track.to.x} y2={track.to.y} stroke={COPPER_COLOUR[track.layer]} strokeWidth={track.width} strokeLinecap="round" />
      ))}

      {board.vias.map((via) => (
        <g key={via.id} data-element={via.id} className="pcb-via">
          <circle cx={via.x} cy={via.y} r={via.diameter / 2} fill="#c9a24a" stroke="#7a5c1c" strokeWidth={0.06} />
          <circle cx={via.x} cy={via.y} r={via.drill / 2} fill="#0b1f14" />
        </g>
      ))}

      {board.components.map((component) => {
        const body = rotatedBody(component);
        const footprint = FOOTPRINTS[component.footprint];
        return <g key={component.id} data-element={component.id} className={`pcb-part ${component.part ? '' : 'is-mechanical'}`}>
          {showSilk && footprint.body.shape === 'rect' && component.footprint !== 'test-point' && (
            <polygon className="pcb-silk" points={body.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth={0.12} />
          )}
          {showSilk && footprint.body.shape === 'circle' && (
            <circle className="pcb-silk" cx={component.x} cy={component.y} r={footprint.body.width / 2} fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth={0.12} />
          )}
          {padsOf(component).map(({ pad, centre }) => {
            const isSelected = selected === `${component.id}:${pad.number}`;
            const lifted = !compiled.connectivity.padNet[`${component.id}:${pad.number}`] && pad.pin !== null;
            const copper = pad.shape === 'circle'
              ? <circle cx={centre.x} cy={centre.y} r={pad.width / 2} fill="#d9b35a" stroke={isSelected ? '#ffffff' : '#7a5c1c'} strokeWidth={isSelected ? 0.25 : 0.05} />
              : <rect x={centre.x - pad.width / 2} y={centre.y - pad.height / 2} width={pad.width} height={pad.height} rx={0.1} fill="#d9b35a" stroke={isSelected ? '#ffffff' : '#7a5c1c'} strokeWidth={isSelected ? 0.25 : 0.05} />;
            return <g key={pad.number} data-element={`${component.id}:${pad.number}`} className={`pcb-pad ${lifted ? 'is-lifted' : ''}`} opacity={layers.some((layer) => pad.layers.includes(layer)) ? 1 : 0.15}>
              {copper}
              {pad.drill && <circle cx={centre.x} cy={centre.y} r={pad.drill / 2} fill="#0b1f14" />}
              {lifted && <path d={`M${centre.x - padRadius(pad)} ${centre.y - padRadius(pad)} L${centre.x + padRadius(pad)} ${centre.y + padRadius(pad)} M${centre.x + padRadius(pad)} ${centre.y - padRadius(pad)} L${centre.x - padRadius(pad)} ${centre.y + padRadius(pad)}`} stroke="#ff5c5c" strokeWidth={0.2} />}
            </g>;
          })}
          {showLabels && <text className="pcb-refdes" x={component.x + footprint.refOffset.x} y={component.y + footprint.refOffset.y} style={{ fontSize: 1.3 }} textAnchor="middle">{component.refdes}</text>}
        </g>;
      })}

      {showSilk && board.silk.filter((text) => visibleLayer(text.layer === 'F.SilkS' ? 'F.Cu' : 'B.Cu')).map((text) => (
        <text key={text.id} className="pcb-silk-text" x={text.x} y={text.y} style={{ fontSize: text.size }} fill="rgba(255,255,255,0.85)">{text.text}</text>
      ))}

      {activeFaults.map((fault) => {
        const refs = faultElementRef(fault);
        const points = refs.map((ref) => elementPoint(board, ref)).filter((point): point is Point => Boolean(point));
        if (points.length === 0) return null;
        if (fault.kind === 'solder-bridge' || fault.kind === 'copper-short') {
          return <line key={fault.id} className="pcb-fault pcb-fault-bridge" data-fault={fault.id} x1={points[0].x} y1={points[0].y} x2={points[1].x} y2={points[1].y} stroke="#ff5c5c" strokeWidth={0.35} strokeDasharray="0.6 0.4" />;
        }
        const p = points[0];
        const mark = fault.kind === 'resistive-track' ? 'crack' : fault.kind === 'wrong-value' ? 'value' : fault.kind === 'missing-component' ? 'missing' : fault.kind === 'damaged-component' ? 'damaged' : 'fault';
        const colour = fault.kind === 'resistive-track' || fault.kind === 'wrong-value' ? '#ffb020' : '#ff5c5c';
        return <g key={fault.id} className={`pcb-fault pcb-fault-${fault.kind}`} data-fault={fault.id}>
          <circle cx={p.x} cy={p.y} r={1.1} fill="none" stroke={colour} strokeWidth={0.22} />
          <path d={`M${p.x - 0.7} ${p.y - 0.7} L${p.x + 0.7} ${p.y + 0.7} M${p.x + 0.7} ${p.y - 0.7} L${p.x - 0.7} ${p.y + 0.7}`} stroke={colour} strokeWidth={0.2} />
          <title>{`${mark}: ${fault.id}`}</title>
        </g>;
      })}

      {pathPoints.length > 1 && <polyline className="pcb-trace" points={pathPoints.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#7dff9b" strokeWidth={0.3} strokeDasharray="0.5 0.35" />}

      {([{ label: 'A', element: probeA, colour: '#4fc3ff' }, { label: 'B', element: probeB, colour: '#ff8ad8' }] as const).map(({ label, element, colour }) => {
        const p = probePoint(element);
        if (!p) return null;
        return <g key={label} className="pcb-probe" data-probe={label}>
          <circle cx={p.x} cy={p.y} r={1.6} fill="none" stroke={colour} strokeWidth={0.3} />
          <text x={p.x} y={p.y - 1.9} style={{ fontSize: 1.4 }} textAnchor="middle" fill={colour}>{label}</text>
        </g>;
      })}

      {selected && (() => {
        const p = probePoint(selected);
        return p ? <circle className="pcb-selection" cx={p.x} cy={p.y} r={2.2} fill="none" stroke="#ffffff" strokeWidth={0.12} strokeDasharray="0.3 0.3" /> : null;
      })()}
    </svg>
    <p className="pcb-stage-note">Schematic-style educational view in millimetres. Not a manufacturing plot and not Gerber output. {padCount} pads on {board.components.length} footprints.</p>
  </div>;
}
