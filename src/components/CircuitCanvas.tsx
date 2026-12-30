import { useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import { useLab } from '../state/LabContext';
import { COMPONENT_MAP, getComponentDefinition } from '../sim/library';
import { buildNetlist, formatEngineering, getPinPosition, pinKey, snapCoordinate } from '../sim/circuit';
import { getSchematicHierarchyView } from '../sim/subcircuits';
import type { CircuitComponent, ComponentType, PinRef, Wire } from '../sim/types';
import { Icon } from './Icon';
import { IconButton } from './ui';

interface Point { x: number; y: number }
type Tool = 'select' | 'wire' | 'pan';

const valueLabel = (component: CircuitComponent): string => {
  if (component.type === 'switch' && Number(component.params.period) > 0) return `AUTO · ${formatEngineering(Number(component.params.period), 's', 2)}`;
  const entries = Object.entries(component.params).filter(([key]) => ['resistance', 'capacitance', 'inductance', 'voltage', 'amplitude', 'frequency', 'vf', 'vz', 'temperature'].includes(key));
  if (!entries.length) return component.type === 'switch' ? (component.params.closed ? 'CLOSED' : 'OPEN') : component.type;
  const [key, value] = entries[0];
  if (typeof value === 'number') {
    const unit = key === 'resistance' ? 'Ω' : key === 'capacitance' ? 'F' : key === 'inductance' ? 'H' : key === 'frequency' ? 'Hz' : key === 'temperature' ? '°C' : key === 'vf' || key === 'vz' || key === 'voltage' || key === 'amplitude' ? 'V' : '';
    return formatEngineering(value, unit, 2);
  }
  return `${key}: ${String(value)}`;
};

function SymbolBody({ component }: { component: CircuitComponent }) {
  const type = component.type;
  const symbol = getComponentDefinition(type).symbol;
  const commonStroke = 'var(--symbol-stroke)';
  if (symbol === 'resistor') return <><path d="M-42 0H-28M28 0H42" className="symbol-lead" /><rect x="-28" y="-10" width="56" height="20" rx="2" className="symbol-body" /><path d="m-20 0 5-7 7 14 7-14 7 14 7-14 5 7" className="symbol-detail" /></>;
  if (symbol === 'capacitor') return <><path d="M-42 0H-9M9 0H42" className="symbol-lead" /><path d="M-9-23V23M9-23V23" className="symbol-body-line" /></>;
  if (symbol === 'inductor') return <><path d="M-42 0H-30M30 0H42" className="symbol-lead" /><path d="M-30 0c0-18 12-18 12 0s12-18 12 0 12-18 12 0 12-18 12 0 12-18 12 0" className="symbol-body-line" /></>;
  if (symbol === 'diode' || symbol === 'led' || symbol === 'zener') return <><path d="M-42 0H-18M18 0H42" className="symbol-lead" /><path d="M-18-14 4 0-18 14ZM4-18V18" className="symbol-body-line" />{symbol === 'zener' && <path d="M4-18h10v6M4 18H-6v-6" className="symbol-detail" />}{symbol === 'led' && <><path d="m-2-25 12-10M4-15l12-10M14-25l8 8" className="symbol-detail led-arrows" /></>}</>;
  if (symbol === 'switch') return <><path d="M-42 0H-25M25 0H42" className="symbol-lead" /><circle cx="-25" cy="0" r="3" className="symbol-fill" /><circle cx="25" cy="0" r="3" className="symbol-fill" /><path d={component.params.closed ? 'M-25 0H25' : 'M-25 0 19-18'} className="symbol-body-line" /></>;
  if (symbol === 'potentiometer') return <><path d="M-42 0H-28M28 0H42M0 42V12" className="symbol-lead" /><rect x="-28" y="-10" width="56" height="20" rx="2" className="symbol-body" /><path d="m0 12-6-8h12Z" className="symbol-fill" /></>;
  if (symbol === 'dc-source' || symbol === 'ac-source' || symbol === 'pulse-source' || symbol === 'current-source') return <><path d="M-42 0H-25M25 0H42" className="symbol-lead" /><circle cx="0" cy="0" r="25" className="symbol-body" />{symbol === 'ac-source' ? <path d="M-15 0c5-14 10 14 15 0s10 14 15 0" className="symbol-detail" /> : symbol === 'pulse-source' ? <path d="M-15 8V-8H0V8H15V-8" className="symbol-detail" /> : symbol === 'current-source' ? <path d="M0-13V13M-6-7 0-13 6-7M-6 7 0 13 6 7" className="symbol-detail" /> : <><path d="M-10-8H0M-5-13V-3M5 8H15" className="symbol-detail" /></>}</>;
  if (symbol === 'ground') return <><path d="M0 0V8M-18 8H18M-12 14H12M-6 20H6" className="symbol-body-line" /></>;
  if (symbol === 'bjt-npn' || symbol === 'bjt-pnp') return <><path d="M0-42V-25M0 25V42M-42 0H-15M-15-22V22M-15-12 0-25M-15 12 0 25" className="symbol-body-line" /><path d={symbol === 'bjt-npn' ? 'm-2 17 8 2-3-8' : 'm-2-17 8-2-3 8'} className="symbol-fill" /></>;
  if (symbol === 'mosfet-n' || symbol === 'mosfet-p') return <><path d="M0-42V-25M0 25V42M-42 0H-18M-18-22V22M-18-14H0M-18 0H0M-18 14H0M0-14V14" className="symbol-body-line" /><path d="M-8-22H0M-8 22H0" className="symbol-detail" /></>;
  if (symbol === 'opamp') return <><path d="M-42-20H-25M-42 20H-25M35 0H42M0-42V-28M0 28V42" className="symbol-lead" /><path d="M-25-30 35 0-25 30Z" className="symbol-body" /><text x="-15" y="-10" className="symbol-text">+</text><text x="-15" y="17" className="symbol-text">−</text></>;
  if (symbol === 'relay') return <><path d="M-42-25H-28M-42 25H-28M28-25H42M28 25H42" className="symbol-lead" /><rect x="-28" y="-35" width="56" height="70" rx="3" className="symbol-body" /><path d="M-17-18c8-8 8 8 0 0s8 8 0 0M-17 18h34M-17 25h34" className="symbol-detail" /></>;
  if (symbol === 'd-flipflop' || symbol === 'timer-555') return <><path d="M-42-20H-28M-42 20H-28M28-15H42M28 15H42M0-42V-28M0 28V42" className="symbol-lead" /><rect x="-28" y="-32" width="56" height="64" rx="3" className="symbol-body" /><text x="-19" y="-7" className="symbol-text small">D</text><text x="-19" y="17" className="symbol-text small">CLK</text><text x="12" y="-7" className="symbol-text small">Q</text><text x="12" y="17" className="symbol-text small">Q̄</text></>;
  if (symbol.startsWith('logic-')) return <><path d="M-42-15H-25M-42 15H-25M25 0H42" className="symbol-lead" />{symbol === 'logic-not' ? <><path d="M-25-22 20 0-25 22Z" className="symbol-body" /><circle cx="27" cy="0" r="5" className="symbol-body" /></> : <><path d={symbol === 'logic-and' || symbol === 'logic-nand' ? 'M-25-24H0a24 24 0 0 1 0 48H-25Z' : 'M-25-24Q-5 0-25 24Q15 24 25 0Q15-24-25-24Z'} className="symbol-body" />{(symbol === 'logic-xor' || symbol === 'logic-nor') && <path d="M-32-24Q-12 0-32 24" className="symbol-detail" />}{(symbol === 'logic-nand' || symbol === 'logic-nor') && <circle cx="29" cy="0" r="5" className="symbol-body" />}</>}</>;
  if (symbol === 'thermistor') return <><path d="M-42 0H-28M28 0H42" className="symbol-lead" /><path d="M-28-12H28V12H-28Z" className="symbol-body" /><path d="m-15 8 8-16M0 8 8-8M15 8 23-8" className="symbol-detail" /></>;
  if (symbol === 'temperature-sensor') return <><path d="M-42-20H-28M-42 20H-28M28 0H42" className="symbol-lead" /><rect x="-28" y="-28" width="56" height="56" rx="5" className="symbol-body" /><path d="M-12 12 0-14 12 12M-8 4H8" className="symbol-detail" /></>;
  if (symbol === 'motor') return <><path d="M-42 0H-25M25 0H42" className="symbol-lead" /><circle cx="0" cy="0" r="25" className="symbol-body" /><text x="-8" y="7" className="symbol-text">M</text></>;
  if (symbol === 'speaker') return <><path d="M-42 0H-25M25 0H42" className="symbol-lead" /><path d="M-25-10H-10L12-25V25L-10 10H-25Z" className="symbol-body" /><path d="M18-12a18 18 0 0 1 0 24" className="symbol-detail" /></>;
  if (symbol === 'lamp') return <><path d="M-42 0H-25M25 0H42" className="symbol-lead" /><circle cx="0" cy="0" r="25" className="symbol-body" /><path d="m-12 10 8-20 8 20M-8 0H8" className="symbol-detail" /></>;
  if (symbol === 'fuse') return <><path d="M-42 0H-28M28 0H42" className="symbol-lead" /><rect x="-28" y="-10" width="56" height="20" rx="8" className="symbol-body" /><path d="M-18 0H18" className="symbol-detail" /></>;
  if (symbol === 'usb') return <><path d="M-42-15H-25M-42 15H-25" className="symbol-lead" /><rect x="-25" y="-25" width="50" height="50" rx="5" className="symbol-body" /><path d="M-10 12V-12M-10-12l-5 5M-10-12l5 5M10-5v10" className="symbol-detail" /></>;
  return <><rect x="-28" y="-20" width="56" height="40" rx="3" className="symbol-body" /><path d="M-42 0H-28M28 0H42" className="symbol-lead" /></>;
}

function Terminal({ component, pinName, x, y, pending, onTerminal }: { component: CircuitComponent; pinName: string; x: number; y: number; pending: boolean; onTerminal: (component: CircuitComponent, pin: string) => void }) {
  return <g className={`terminal ${pending ? 'terminal-pending' : ''}`} data-terminal="true" data-component-id={component.id} data-pin={pinName} tabIndex={0} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onTerminal(component, pinName); }} onKeyDown={(event) => { if (event.key === 'Enter' || event.code === 'Space') { event.preventDefault(); event.stopPropagation(); onTerminal(component, pinName); } }} role="button" aria-pressed={pending} aria-label={`${component.refdes} terminal ${pinName}`}><circle cx={x} cy={y} r="10" className="terminal-hit" /><circle cx={x} cy={y} r="4.5" className="terminal-dot" /><text x={x + (x < component.x ? -10 : 10)} y={y - 9} className="terminal-label" textAnchor={x < component.x ? 'end' : 'start'}>{pinName}</text></g>;
}

function wirePath(a: Point, b: Point): string {
  if (Math.abs(a.y - b.y) < 3) return `M ${a.x} ${a.y} L ${b.x} ${b.y}`;
  if (Math.abs(a.x - b.x) < 3) return `M ${a.x} ${a.y} L ${b.x} ${b.y}`;
  const middle = (a.x + b.x) / 2;
  return `M ${a.x} ${a.y} H ${middle} V ${b.y} H ${b.x}`;
}

export function CircuitCanvas({ onAddComponent, compact = false, heatMap = false, hierarchyGroupId = null, onHierarchyGroupChange }: { onAddComponent: (type: ComponentType, x: number, y: number) => void; compact?: boolean; heatMap?: boolean; hierarchyGroupId?: string | null; onHierarchyGroupChange?: (id: string | null) => void }) {
  const { circuit, updateCircuit, selectedId, selectedIds, selectComponent, selectComponents, simulation, simulationError, paused, settings, viewMode, probeTarget, setProbeA, setProbeB, setProbeTarget, notify } = useLab();
  const svgRef = useRef<SVGSVGElement>(null);
  const [tool, setTool] = useState<Tool>('select');
  const [zoom, setZoom] = useState(0.88);
  const [pan, setPan] = useState<Point>({ x: 35, y: 25 });
  const [pendingPin, setPendingPin] = useState<PinRef | null>(null);
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; offset: Point } | null>(null);
  const dragHistoryRecorded = useRef(false);
  const [panDrag, setPanDrag] = useState<{ start: Point; origin: Point } | null>(null);
  const [cursor, setCursor] = useState<Point>({ x: 0, y: 0 });
  const netlist = useMemo(() => buildNetlist(circuit), [circuit]);
  const hierarchyView = useMemo(() => getSchematicHierarchyView(circuit, hierarchyGroupId), [circuit, hierarchyGroupId]);
  const visibleComponents = hierarchyView.components;
  const visibleWires = hierarchyView.wires;
  useEffect(() => {
    if (selectedWireId && !visibleWires.some((wire) => wire.id === selectedWireId)) setSelectedWireId(null);
  }, [visibleWires, selectedWireId]);
  useEffect(() => {
    setPendingPin(null);
    setSelectedWireId(null);
    setDrag(null);
  }, [hierarchyGroupId]);

  const eventPoint = (event: { clientX: number; clientY: number }): Point => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: (event.clientX - rect.left - pan.x) / zoom, y: (event.clientY - rect.top - pan.y) / zoom };
  };
  const addAtCenter = (type: ComponentType) => {
    const rect = svgRef.current?.getBoundingClientRect();
    const center = rect ? { x: (rect.width / 2 - pan.x) / zoom, y: (rect.height / 2 - pan.y) / zoom } : { x: 400, y: 250 };
    onAddComponent(type, center.x, center.y);
  };
  const onTerminal = (component: CircuitComponent, pin: string) => {
    setSelectedWireId(null);
    const ref = { componentId: component.id, pin };
    if (probeTarget) {
      if (probeTarget === 'A') setProbeA(ref); else setProbeB(ref);
      setProbeTarget(null);
      notify(`Probe ${probeTarget} connected to ${component.refdes}.${pin}.`, 'success');
      return;
    }
    if (tool !== 'wire' && !pendingPin) {
      // Terminal clicks are the fastest wiring gesture; the toolbar also
      // exposes an explicit wire mode for touch and keyboard users.
      setTool('wire');
    }
    if (!pendingPin) { setPendingPin(ref); return; }
    if (pinKey(pendingPin) === pinKey(ref)) { setPendingPin(null); return; }
    const exists = circuit.wires.some((wire) => (pinKey(wire.from) === pinKey(pendingPin) && pinKey(wire.to) === pinKey(ref)) || (pinKey(wire.to) === pinKey(pendingPin) && pinKey(wire.from) === pinKey(ref)));
    if (!exists) updateCircuit((current) => ({ ...current, wires: [...current.wires, { id: `wire-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, from: pendingPin, to: ref }] }));
    setPendingPin(null);
    setTool('select');
  };
  const toggleComponentSelection = (component: CircuitComponent) => {
    const currentSelection = selectedIds.length ? selectedIds : selectedId ? [selectedId] : [];
    const next = currentSelection.includes(component.id) ? currentSelection.filter((id) => id !== component.id) : [...currentSelection, component.id];
    selectComponents(next);
  };
  const onComponentPointerDown = (event: ReactPointerEvent<SVGGElement>, component: CircuitComponent) => {
    if ((event.target as Element).closest('[data-terminal]')) return;
    event.stopPropagation();
    if (event.shiftKey) {
      toggleComponentSelection(component);
      return;
    }
    selectComponent(component.id);
    if (tool !== 'select') return;
    dragHistoryRecorded.current = false;
    const point = eventPoint(event);
    setDrag({ id: component.id, offset: { x: point.x - component.x, y: point.y - component.y } });
    svgRef.current?.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const point = eventPoint(event);
    setCursor(point);
    if (drag) {
      const nextX = point.x - drag.offset.x;
      const nextY = point.y - drag.offset.y;
      const x = snapCoordinate(nextX, settings.snap);
      const y = snapCoordinate(nextY, settings.snap);
      const current = circuit.components.find((component) => component.id === drag.id);
      if (current && (current.x !== x || current.y !== y)) {
        const record = !dragHistoryRecorded.current;
        dragHistoryRecorded.current = true;
        updateCircuit((latest) => ({ ...latest, components: latest.components.map((component) => component.id === drag.id ? { ...component, x, y } : component) }), record);
      }
    }
    if (panDrag) setPan({ x: panDrag.origin.x + event.clientX - panDrag.start.x, y: panDrag.origin.y + event.clientY - panDrag.start.y });
  };
  const onPointerUp = () => { setDrag(null); setPanDrag(null); };
  const onDrop = (event: DragEvent<SVGSVGElement>) => {
    event.preventDefault();
    if (hierarchyView.group) {
      notify('Return to Full circuit before adding parts; focused views edit the existing group.', 'info');
      return;
    }
    const type = event.dataTransfer.getData('application/x-eml-component') as ComponentType;
    if (!COMPONENT_MAP[type]) return;
    const point = eventPoint(event);
    onAddComponent(type, point.x, point.y);
  };
  const fit = () => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || !visibleComponents.length) { setZoom(0.88); setPan({ x: 35, y: 25 }); return; }
    const xs = visibleComponents.map((component) => component.x);
    const ys = visibleComponents.map((component) => component.y);
    const minX = Math.min(...xs) - 100, maxX = Math.max(...xs) + 100;
    const minY = Math.min(...ys) - 100, maxY = Math.max(...ys) + 100;
    const nextZoom = Math.max(0.3, Math.min(1.25, Math.min(rect.width / (maxX - minX), rect.height / (maxY - minY))));
    setZoom(nextZoom);
    setPan({ x: (rect.width - (maxX - minX) * nextZoom) / 2 - minX * nextZoom, y: (rect.height - (maxY - minY) * nextZoom) / 2 - minY * nextZoom });
  };
  const onWheel = (event: ReactWheelEvent<SVGSVGElement>) => {
    event.preventDefault();
    const factor = event.deltaY > 0 ? 0.9 : 1.1;
    setZoom((current) => Math.max(0.25, Math.min(2.5, current * factor)));
  };
  const componentById = new Map(visibleComponents.map((component) => [component.id, component]));
  const visibleGroups = hierarchyView.group ? [hierarchyView.group] : circuit.groups ?? [];
  const groupOutlines = visibleGroups.map((group) => {
    const parts = group.componentIds.map((id) => componentById.get(id)).filter((component): component is CircuitComponent => Boolean(component));
    if (!parts.length) return null;
    const minX = Math.min(...parts.map((component) => component.x)) - 72;
    const maxX = Math.max(...parts.map((component) => component.x)) + 72;
    const minY = Math.min(...parts.map((component) => component.y)) - 68;
    const maxY = Math.max(...parts.map((component) => component.y)) + 68;
    return <g key={group.id} data-subcircuit-group={group.id} className="subcircuit-group-outline" pointerEvents="none">
      <rect x={minX} y={minY} width={maxX - minX} height={maxY - minY} rx="10" />
      <text x={minX + 10} y={minY + 17} className="subcircuit-group-label">{group.name}</text>
    </g>;
  });
  const nodeLabels = useMemo(() => {
    const labels = new Map<string, { x: number; y: number; name: string; voltage: number }>();
    for (const component of visibleComponents) {
      for (const pin of getComponentDefinition(component.type).pins) {
        const root = netlist.pinNets[pinKey({ componentId: component.id, pin: pin.name })];
        if (labels.has(root) || root === '0') continue;
        const point = getPinPosition(component, pin.name);
        const node = simulation?.operatingPoint.nodes.find((candidate) => candidate.id === root);
        labels.set(root, { x: point.x + 10, y: point.y + 20, name: netlist.netNames[root] ?? root, voltage: node?.voltage ?? NaN });
      }
    }
    return [...labels.values()];
  }, [visibleComponents, netlist, simulation]);

  return <div className={`circuit-canvas-wrap ${compact ? 'compact' : ''}`}>
    <div className="canvas-toolbar">
      <div className="tool-group"><IconButton icon="cursor" label="Select and move" className={tool === 'select' ? 'active' : ''} onClick={() => { setTool('select'); setPendingPin(null); }} /><IconButton icon="wire" label="Draw wire" className={tool === 'wire' ? 'active' : ''} onClick={() => setTool('wire')} /><IconButton icon="more" label="Pan canvas" className={tool === 'pan' ? 'active' : ''} onClick={() => setTool('pan')} /></div>
      {hierarchyView.group && <button className="hierarchy-back" onClick={() => onHierarchyGroupChange?.(null)}>← Full circuit</button>}
      <span className="toolbar-divider" />
      <div className="tool-group"><IconButton icon="minus" label="Zoom out" onClick={() => setZoom((value) => Math.max(0.25, value / 1.15))} /><span className="zoom-label">{Math.round(zoom * 100)}%</span><IconButton icon="plus" label="Zoom in" onClick={() => setZoom((value) => Math.min(2.5, value * 1.15))} /><IconButton icon="fit" label="Fit circuit" onClick={fit} /></div>
      <div className="canvas-hint" aria-live="polite">{selectedWireId ? 'Wire selected · Delete removes it · Escape cancels' : hierarchyView.group ? `Hierarchy: ${hierarchyView.group.name} · internal editing · ${hierarchyView.externalWireCount} external connection${hierarchyView.externalWireCount === 1 ? '' : 's'}` : pendingPin ? 'Select a second terminal or press Escape to cancel' : probeTarget ? `Select a terminal for probe ${probeTarget} · Escape cancels` : viewMode === 'breadboard' ? 'Visual breadboard preview only · open Virtual lab for connected 830/400-point holes and solver measurements' : 'Drag components · click or keyboard-activate terminals to wire'}</div>
    </div>
    <svg ref={svgRef} className={`circuit-svg tool-${tool}`} data-hierarchy-view={hierarchyView.group?.id ?? 'root'} aria-label="Circuit canvas; use Tab to reach components and terminals" onKeyDown={(event) => { if (event.key === 'Escape') { setPendingPin(null); setSelectedWireId(null); setProbeTarget(null); setTool('select'); } }} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onWheel={onWheel} onDrop={onDrop} onDragOver={(event) => event.preventDefault()} onPointerDown={(event) => {
      if ((event.target as Element).closest('[data-component]') || (event.target as Element).closest('[data-terminal]')) return;
      selectComponent(null); setPendingPin(null); setSelectedWireId(null);
      if (tool === 'pan' || event.button === 1) { setPanDrag({ start: { x: event.clientX, y: event.clientY }, origin: pan }); svgRef.current?.setPointerCapture(event.pointerId); }
    }}>
      <defs><pattern id="canvas-grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="var(--grid-line)" strokeWidth="1" /></pattern><pattern id="breadboard-holes" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="9" cy="9" r="2.2" fill="var(--breadboard-hole)" /></pattern></defs>
      <rect width="100%" height="100%" fill="var(--canvas-bg)" />
      <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
        <rect x="-2000" y="-2000" width="5000" height="5000" fill={settings.grid ? 'url(#canvas-grid)' : 'transparent'} />
        {viewMode === 'breadboard' && <g className="breadboard-background"><rect x="15" y="15" width="850" height="510" rx="18" fill="var(--breadboard-bg)" stroke="var(--breadboard-edge)" strokeWidth="2" /><rect x="35" y="35" width="810" height="470" rx="10" fill="url(#breadboard-holes)" /><text x="45" y="55" className="breadboard-title">EML · SOLDERLESS BREADBOARD</text></g>}
        <g className="subcircuits-layer">{groupOutlines}</g>
        <g className="wires-layer">{visibleWires.map((wire: Wire) => {
          const fromComponent = componentById.get(wire.from.componentId); const toComponent = componentById.get(wire.to.componentId);
          if (!fromComponent || !toComponent) return null;
          try { const a = getPinPosition(fromComponent, wire.from.pin); const b = getPinPosition(toComponent, wire.to.pin); return <g key={wire.id} data-wire={wire.id} role="button" tabIndex={0} aria-label={`Select wire ${wire.id}`} aria-pressed={selectedWireId === wire.id} onClick={(event) => { event.stopPropagation(); selectComponent(null); setPendingPin(null); setSelectedWireId(wire.id); }} onKeyDown={(event) => { if (event.key === 'Enter' || event.code === 'Space') { event.preventDefault(); event.stopPropagation(); selectComponent(null); setSelectedWireId(wire.id); } if (event.key === 'Delete') { event.preventDefault(); event.stopPropagation(); updateCircuit((current) => ({ ...current, wires: current.wires.filter((candidate) => candidate.id !== wire.id) })); setSelectedWireId(null); } }}><path d={wirePath(a, b)} className="wire-hit" /><path d={wirePath(a, b)} className={`wire ${selectedWireId === wire.id ? 'selected' : ''}`} /><circle cx={a.x} cy={a.y} r="3" className="wire-junction" /><circle cx={b.x} cy={b.y} r="3" className="wire-junction" /></g>; } catch { return null; }
        })}</g>
        {heatMap && <g className="heat-layer">{visibleComponents.map((component) => {
          const currents = simulation?.operatingPoint.componentCurrents[component.id] ?? [];
          const current = Math.abs(currents[0] ?? 0); const voltage = Math.abs(simulation?.operatingPoint.nodes.find((node) => node.id === netlist.pinNets[pinKey({ componentId: component.id, pin: getComponentDefinition(component.type).pins[0]?.name })] )?.voltage ?? 0);
          const temperature = 25 + current * voltage * 18;
          return <circle key={component.id} cx={component.x} cy={component.y} r={35 + Math.min(35, temperature / 8)} fill={temperature > 70 ? '#ff6b4a' : temperature > 45 ? '#ffc857' : '#43d9c3'} opacity={0.12 + Math.min(0.25, temperature / 300)} />;
        })}</g>}
        <g className="components-layer">{visibleComponents.map((component) => {
          const definition = getComponentDefinition(component.type);
          const selected = selectedIds.length ? selectedIds.includes(component.id) : selectedId === component.id;
          return <g key={component.id} data-component={component.id} className={`component ${selected ? 'selected' : ''} ${viewMode === 'breadboard' ? 'breadboard-component' : ''}`} transform={`translate(${component.x} ${component.y}) rotate(${component.rotation})`} tabIndex={0} role="group" aria-label={`Select ${component.refdes} ${definition.name}`} onKeyDown={(event) => {
            if (event.target !== event.currentTarget) return;
            if (event.key === 'Enter' || event.code === 'Space') { event.preventDefault(); event.stopPropagation(); if (event.shiftKey) toggleComponentSelection(component); else selectComponent(component.id); return; }
            const directions: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
            const direction = directions[event.key];
            if (!direction) return;
            event.preventDefault();
            const distance = event.shiftKey ? 1 : 10;
            const rawX = component.x + direction[0] * distance;
            const rawY = component.y + direction[1] * distance;
            const x = event.shiftKey ? rawX : snapCoordinate(rawX, settings.snap);
            const y = event.shiftKey ? rawY : snapCoordinate(rawY, settings.snap);
            updateCircuit((current) => ({ ...current, components: current.components.map((candidate) => candidate.id === component.id ? { ...candidate, x, y } : candidate) }));
          }} onPointerDown={(event) => onComponentPointerDown(event, component)} onClick={(event) => { if (!event.shiftKey) selectComponent(component.id); }}>
            {selected && <rect x="-57" y="-53" width="114" height="106" rx="8" className="selection-outline" />}
            <SymbolBody component={component} />
            <text x="0" y="-39" textAnchor="middle" className="component-refdes">{component.refdes}</text>
            <text x="0" y="48" textAnchor="middle" className="component-value">{valueLabel(component)}</text>
            {definition.pins.map((pin) => <Terminal key={pin.name} component={component} pinName={pin.name} x={pin.x} y={pin.y} pending={pendingPin?.componentId === component.id && pendingPin.pin === pin.name} onTerminal={onTerminal} />)}
          </g>;
        })}</g>
        {!compact && <g className="node-labels">{nodeLabels.map((label) => <g key={label.name} transform={`translate(${label.x} ${label.y})`}><rect x="-3" y="-12" width={label.name.length * 7 + 66} height="18" rx="3" /><text x="3" y="1">{label.name} · {Number.isFinite(label.voltage) ? `${label.voltage.toFixed(2)} V` : '—'}</text></g>)}</g>}
      </g>
    </svg>
    <div className="canvas-status"><span><i className={`status-dot ${simulationError ? 'error' : ''}`} />{simulationError ? 'SOLVER ERROR' : paused ? 'PAUSED' : simulation ? 'LIVE SOLVER' : 'SOLVER IDLE'}</span><span>X {cursor.x.toFixed(0)} · Y {cursor.y.toFixed(0)}</span><span>{visibleComponents.length} components · {visibleWires.length} wires{hierarchyView.group ? ` · focused of ${circuit.components.length}/${circuit.wires.length}` : ''}</span><button disabled={Boolean(hierarchyView.group)} title={hierarchyView.group ? 'Return to Full circuit before adding parts' : undefined} onClick={() => addAtCenter('resistor')}><Icon name="plus" size={12} /> Quick resistor</button></div>
  </div>;
}
