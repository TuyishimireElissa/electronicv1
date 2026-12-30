import { useMemo } from 'react';
import { useLab } from '../state/LabContext';
import { getComponentDefinition, makeComponent, nextRefdes } from '../sim/library';
import { formatEngineering, parseEngineering, snapCoordinate } from '../sim/circuit';
import { getComponentCurrent, getComponentVoltage } from '../sim/solver';
import { componentToleranceRange } from '../sim/uncertainty';
import type { ComponentParams, ParamValue } from '../sim/types';
import { Icon } from './Icon';
import { removeComponents } from '../sim/subcircuits';
import { Badge, Button, IconButton, Panel } from './ui';

export function Inspector() {
  const { circuit, selectedId, selectedIds, selectComponent, updateCircuit, simulation, simulationError, runSimulation, simulating, setProbeA, setProbeB, notify, settings } = useLab();
  const component = circuit.components.find((candidate) => candidate.id === selectedId);
  const definition = component ? getComponentDefinition(component.type) : null;
  const nodes = useMemo(() => simulation?.operatingPoint.nodes ?? [], [simulation]);

  if (!component || !definition) return <aside className="inspector">
    <Panel title="Circuit inspector" subtitle="Live operating point" actions={<Badge tone={simulationError ? 'danger' : 'success'}>{simulationError ? 'CHECK' : 'SOLVED'}</Badge>}>
      <div className="inspector-summary"><div className="summary-icon"><Icon name="circuit" size={23} /></div><div><strong>{circuit.name}</strong><span>{circuit.components.length} parts · {circuit.wires.length} connections</span></div></div>
      <div className="inspector-section-title"><span>NODE VOLTAGES</span><span>DC</span></div>
      <div className="node-table">{nodes.length ? nodes.map((node) => <div key={node.id}><span><i />{node.name}</span><strong>{Number.isFinite(node.voltage) ? `${node.voltage.toFixed(3)} V` : '—'}</strong></div>) : <p className="muted">Place a source and a load to see node voltages.</p>}</div>
      {simulationError && <div className="inline-error"><Icon name="warning" size={15} /><span>{simulationError}</span></div>}
      <Button icon="play" variant="primary" className="full-width" onClick={runSimulation} disabled={simulating}>{simulating ? 'Solving…' : 'Run simulation'}</Button>
      <p className="inspector-footnote">Select a component to edit its model and values. Node readings update after the solver runs.</p>
    </Panel>
  </aside>;

  const updateParam = (key: string, value: ParamValue) => updateCircuit((current) => ({ ...current, components: current.components.map((candidate) => candidate.id === component.id ? { ...candidate, params: { ...candidate.params, [key]: value } } : candidate) }));
  const remove = () => {
    const ids = new Set(selectedIds.length ? selectedIds : [component.id]);
    updateCircuit((current) => removeComponents(current, ids));
    selectComponent(null);
  };
  const duplicate = () => {
    const id = `${component.type}-${Date.now()}`;
    const refdes = nextRefdes(circuit.components, component.type);
    const copy = makeComponent(component.type, id, refdes, snapCoordinate(component.x + 80, settings.snap), snapCoordinate(component.y + 80, settings.snap), component.params);
    copy.rotation = component.rotation;
    updateCircuit((current) => ({ ...current, components: [...current.components, copy] }));
    selectComponent(id);
    notify(`Duplicated ${component.refdes} as ${refdes}.`, 'success');
  };
  const rotate = () => updateCircuit((current) => ({ ...current, components: current.components.map((candidate) => candidate.id === component.id ? { ...candidate, rotation: ((candidate.rotation + 90) % 360) as 0 | 90 | 180 | 270 } : candidate) }));
  const voltage = simulation ? getComponentVoltage(simulation, circuit, component.id) : NaN;
  const current = simulation ? getComponentCurrent(simulation, component.id) : NaN;
  const power = Number.isFinite(voltage) && Number.isFinite(current) ? Math.abs(voltage * current) : NaN;
  const toleranceParameter = component.type === 'resistor' ? 'resistance' : component.type === 'capacitor' ? 'capacitance' : component.type === 'inductor' ? 'inductance' : '';
  const tolerance = toleranceParameter ? componentToleranceRange(component, toleranceParameter) : null;

  return <aside className="inspector">
    <div className="inspector-component-header"><div><span className="eyebrow">SELECTED COMPONENT</span><h2>{component.refdes}<span>{definition.name}</span></h2></div><IconButton icon="close" label="Deselect component" onClick={() => selectComponent(null)} /></div>
    <div className="inspector-actions"><IconButton icon="rotate" label="Rotate component" onClick={rotate} /><IconButton icon="copy" label="Duplicate component" onClick={duplicate} /><IconButton icon="trash" label="Delete component" onClick={remove} /></div>
    <Panel title="Parameters" subtitle="Engineering notation accepted" className="parameter-panel">
      <div className="parameter-list">{definition.parameters.length ? definition.parameters.map((parameter) => {
        const value = component.params[parameter.key] ?? definition.defaults[parameter.key];
        const numeric = typeof value === 'number' ? value : parseEngineering(value);
        const invalid = parameter.kind === 'number' && (!Number.isFinite(numeric) || (parameter.min !== undefined && numeric < parameter.min) || (parameter.max !== undefined && numeric > parameter.max));
        return <label className={`parameter-row ${invalid ? 'invalid' : ''}`} key={parameter.key}><span>{parameter.label}{parameter.unit && <small>{parameter.unit}</small>}</span>{parameter.kind === 'boolean' ? <input type="checkbox" checked={Boolean(value)} onChange={(event) => updateParam(parameter.key, event.target.checked)} /> : parameter.kind === 'select' ? <select value={String(value)} onChange={(event) => updateParam(parameter.key, event.target.value)}>{parameter.options?.map((option) => <option key={String(option.value)} value={String(option.value)}>{option.label}</option>)}</select> : <input type="text" inputMode="decimal" value={String(value ?? '')} onChange={(event) => updateParam(parameter.key, event.target.value)} aria-label={parameter.label} />}{invalid && <em>Check value</em>}</label>;
      }) : <p className="muted">This component has no editable parameters.</p>}</div>
      {tolerance && Number.isFinite(tolerance.nominal) && <div className="tolerance-note"><Icon name="info" size={14} /><span>Nominal {formatEngineering(tolerance.nominal, toleranceParameter === 'resistance' ? 'Ω' : toleranceParameter === 'capacitance' ? 'F' : 'H')} · ±{component.params.tolerance ?? 0}% tolerance<br /><strong>Allowed range: {formatEngineering(tolerance.minimum, toleranceParameter === 'resistance' ? 'Ω' : toleranceParameter === 'capacitance' ? 'F' : 'H')} to {formatEngineering(tolerance.maximum, toleranceParameter === 'resistance' ? 'Ω' : toleranceParameter === 'capacitance' ? 'F' : 'H')}</strong></span></div>}
      {component.params.open === true && <div className="inline-warning"><Icon name="warning" size={14} /> Open fault flag is active.</div>}
    </Panel>
    <Panel title="Operating point" subtitle="Calculated from the current netlist">
      <div className="operating-grid"><div><span>Voltage</span><strong>{Number.isFinite(voltage) ? formatEngineering(voltage, 'V') : '—'}</strong></div><div><span>Current</span><strong>{Number.isFinite(current) ? formatEngineering(current, 'A') : '—'}</strong></div><div><span>Power</span><strong>{Number.isFinite(power) ? formatEngineering(power, 'W') : '—'}</strong></div></div>
      <div className="terminal-list"><span className="inspector-section-title">TERMINALS · CLICK TO PROBE</span>{definition.pins.map((pin) => <div key={pin.name}><span><i />{pin.label}</span><span><button onClick={() => { setProbeA({ componentId: component.id, pin: pin.name }); notify(`Probe A → ${component.refdes}.${pin.label}`, 'success'); }}>A</button><button onClick={() => { setProbeB({ componentId: component.id, pin: pin.name }); notify(`Probe B → ${component.refdes}.${pin.label}`, 'success'); }}>B</button></span></div>)}</div>
    </Panel>
    <div className="model-note"><Icon name="info" size={15} /><div><strong>Model boundary</strong><p>{definition.model}</p></div></div>
  </aside>;
}
