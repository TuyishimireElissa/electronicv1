import { useEffect, useMemo, useState } from 'react';
import { useLab } from '../../state/LabContext';
import { makeComponent, nextRefdes } from '../../sim/library';
import { formatEngineering } from '../../sim/circuit';
import { getComponentCurrent, getComponentVoltage } from '../../sim/solver';
import type { CircuitComponent, ParamValue } from '../../sim/types';
import { Icon } from '../Icon';
import { Badge, Button, Field } from '../ui';

function useSource(type: 'ac-source' | 'pulse-source' | 'dc-source' | 'signal') {
  const { circuit, updateCircuit, selectComponent, runSimulation, notify } = useLab();
  const sources = circuit.components.filter((component) => type === 'signal' ? ['ac-source', 'pulse-source'].includes(component.type) : component.type === type);
  const [sourceId, setSourceId] = useState(sources[0]?.id ?? '');
  useEffect(() => { if (!sources.some((source) => source.id === sourceId)) setSourceId(sources[0]?.id ?? ''); }, [circuit, sourceId, type]);
  const source = sources.find((candidate) => candidate.id === sourceId) ?? null;
  const update = (patch: Record<string, ParamValue>) => {
    if (!source) return;
    updateCircuit((current) => ({ ...current, components: current.components.map((component) => component.id === source.id ? { ...component, params: { ...component.params, ...patch } } : component) }));
  };
  const add = (kind?: 'ac-source' | 'pulse-source' | 'dc-source') => {
    const addedType = kind ?? (type === 'signal' ? 'ac-source' : type);
    const id = `${addedType}-${Date.now()}`;
    const component = makeComponent(addedType, id, nextRefdes(circuit.components, addedType), 350, 300);
    updateCircuit((current) => ({ ...current, components: [...current.components, component] }));
    setSourceId(id); selectComponent(id);
    notify(`${component.refdes} added. Connect its terminals in the studio.`, 'info');
  };
  return { circuit, sources, source, sourceId, setSourceId, update, add, runSimulation };
}

function SourcePreview({ component }: { component: CircuitComponent | null }) {
  const path = useMemo(() => {
    if (!component) return '';
    const amplitudeValue = Number(component.params.amplitude ?? component.params.voltage ?? 1);
    const offsetValue = Number(component.params.offset ?? 0);
    const frequencyValue = Number(component.params.frequency ?? 1000);
    const amplitude = Number.isFinite(amplitudeValue) ? amplitudeValue : 1;
    const offset = Number.isFinite(offsetValue) ? offsetValue : 0;
    const frequency = Number.isFinite(frequencyValue) ? Math.max(0.01, frequencyValue) : 1000;
    const phase = Number(component.params.phase ?? 0) || 0;
    const duty = (Number(component.params.duty ?? 50) || 50) / 100;
    const waveform = String(component.params.waveform ?? 'sine');
    const points = Array.from({ length: 160 }, (_, index) => {
      const t = index / 159;
      const cycle = ((t * 3 + phase / 360) % 1 + 1) % 1;
      let value = 0;
      if (component.type === 'pulse-source') value = cycle < duty ? 1 : 0;
      else if (waveform === 'square') value = cycle < 0.5 ? 1 : -1;
      else if (waveform === 'triangle') value = 4 * Math.abs(cycle - 0.5) - 1;
      else value = Math.sin(cycle * Math.PI * 2);
      const x = t * 260;
      const y = 45 - ((offset + value * amplitude) / Math.max(1, Math.abs(amplitude) + Math.abs(offset))) * 35;
      return `${index ? 'L' : 'M'} ${x} ${y}`;
    });
    return points.join(' ');
  }, [component]);
  const previewFrequency = Number(component?.params.frequency ?? 1000);
  const safePreviewFrequency = Number.isFinite(previewFrequency) ? Math.max(0.01, previewFrequency) : 1000;
  return <svg className="source-preview" viewBox="0 0 260 90" aria-label="Function generator source preview"><rect width="260" height="90" fill="var(--scope-bg)" />{[0, 1, 2, 3, 4].map((line) => <line key={line} x1="0" x2="260" y1={line * 22.5} y2={line * 22.5} className="scope-grid-line" />)}<path d={path} className="scope-trace scope-trace-a" /><text x="8" y="14" className="scope-screen-label">SOURCE PREVIEW</text><text x="252" y="14" textAnchor="end" className="scope-screen-label dim">{formatEngineering(safePreviewFrequency, 'Hz')} · 3 cycles</text></svg>;
}

export function FunctionGenerator() {
  const { sources, source: activeSource, sourceId: activeId, setSourceId, update: setActive, add, runSimulation } = useSource('signal');
  const number = (key: string, fallback = 0) => Number(activeSource?.params[key] ?? fallback);
  const raw = (key: string, fallback: string | number = '') => String(activeSource?.params[key] ?? fallback);
  return <div className="instrument function-generator">
    <div className="instrument-heading"><div><span className="eyebrow">VIRTUAL INSTRUMENT · 03</span><h2>Function generator</h2></div><Badge tone="accent">SOURCE</Badge></div>
    <div className="source-selector"><Field label="Output source"><select value={activeId} onChange={(event) => setSourceId(event.target.value)}><option value="">No source</option>{sources.map((item) => <option key={item.id} value={item.id}>{item.refdes} · {item.type === 'pulse-source' ? 'Pulse' : 'AC'}</option>)}</select></Field><Button size="small" variant="subtle" icon="plus" onClick={() => add('ac-source')}>Add AC</Button><Button size="small" variant="ghost" icon="plus" onClick={() => add('pulse-source')}>Add pulse</Button></div>
    {!activeSource ? <div className="instrument-empty"><Icon name="generator" size={26} /><p>Add an AC or pulse source to the circuit, then connect it to your load.</p></div> : <>
      <SourcePreview component={activeSource} />
      <div className="generator-controls"><Field label="Waveform"><select value={String(activeSource.params.waveform ?? 'sine')} onChange={(event) => setActive({ waveform: event.target.value })} disabled={activeSource.type === 'pulse-source'}><option value="sine">Sine</option><option value="square">Square</option><option value="triangle">Triangle</option></select></Field><Field label="Frequency (Hz)"><input type="number" min="0.01" max="10000000" step="10" value={raw('frequency', 1000)} onChange={(event) => setActive({ frequency: event.target.value })} /></Field><Field label="Amplitude (V)"><input type="number" min="0" max="100" step="0.1" value={raw('amplitude', 2)} onChange={(event) => setActive({ amplitude: event.target.value })} /></Field><Field label="DC offset (V)"><input type="number" min="-100" max="100" step="0.1" value={raw('offset', 0)} onChange={(event) => setActive({ offset: event.target.value })} /></Field>{activeSource.type === 'pulse-source' && <Field label="Duty cycle (%)"><input type="number" min="1" max="99" value={raw('duty', 50)} onChange={(event) => setActive({ duty: event.target.value })} /></Field>}<Field label="Phase (°)"><input type="number" min="-180" max="180" value={raw('phase', 0)} onChange={(event) => setActive({ phase: event.target.value })} /></Field></div>
      <div className="generator-footer"><span>{activeSource.refdes} · {formatEngineering(number('frequency', 1000), 'Hz')}</span><Button size="small" variant="primary" icon="play" onClick={runSimulation}>Apply & run</Button></div>
    </>}
    <p className="instrument-footnote">The generator edits the selected source in the netlist. The preview shows the ideal source waveform; the oscilloscope shows the solved circuit response.</p>
  </div>;
}

export function BenchPowerSupply() {
  const { benchSource } = useLab();
  return benchSource === 'breadboard' ? <BoardPowerSupply /> : <StudioPowerSupply />;
}

/** Reads the board DC source. Editing happens in the breadboard inspector, so the board is never changed from here. */
function BoardPowerSupply() {
  const { benchCircuit: circuit, benchSimulation: simulation } = useLab();
  const sources = useMemo(() => circuit.components.filter((component) => component.type === 'dc-source'), [circuit]);
  const [sourceId, setSourceId] = useState(sources[0]?.id ?? '');
  useEffect(() => { if (!sources.some((item) => item.id === sourceId)) setSourceId(sources[0]?.id ?? ''); }, [sources, sourceId]);
  const source = sources.find((item) => item.id === sourceId) ?? null;
  const voltage = simulation && source ? getComponentVoltage(simulation, circuit, source.id) : NaN;
  const current = simulation && source ? Math.abs(getComponentCurrent(simulation, source.id)) : NaN;
  return <div className="instrument bench-power">
    <div className="instrument-heading"><div><span className="eyebrow">VIRTUAL INSTRUMENT · 04</span><h2>Bench power supply</h2></div><Badge tone={simulation?.currentLimitEngaged ? 'warning' : 'success'}>{simulation?.currentLimitEngaged ? 'CURRENT LIMIT' : 'CV MODE'}</Badge></div>
    {sources.length === 0 ? <div className="instrument-empty"><p>The breadboard board has no DC source. Add one on the Breadboard workbench.</p></div> : <>
      <div className="source-selector"><Field label="DC source on the board"><select value={sourceId} onChange={(event) => setSourceId(event.target.value)}>{sources.map((item) => <option key={item.id} value={item.id}>{item.refdes} · {formatEngineering(Number(item.params.voltage ?? 0), 'V')}</option>)}</select></Field></div>
      <div className="supply-display"><div><span>OUTPUT</span><strong>{Number.isFinite(voltage) ? voltage.toFixed(3) : '—'} <small>V</small></strong></div><div><span>DELIVERED</span><strong>{Number.isFinite(current) ? current.toFixed(4) : '—'} <small>A</small></strong></div></div>
      <div className="board-probe-status" role="status"><span>Set the voltage and current limit on the board source in the Breadboard workbench inspector. Instruments read the board and never edit it.</span></div>
      <p className="instrument-footnote">Measures the breadboard board DC solution. The source is a real board part; current limiting is applied by the solver.</p>
    </>}
  </div>;
}

function StudioPowerSupply() {
  const { sources, source, sourceId, setSourceId, update, add, runSimulation } = useSource('dc-source');
  const { circuit, simulation } = useLab();
  const voltage = simulation && source ? getComponentVoltage(simulation, circuit, source.id) : NaN;
  const current = simulation && source ? Math.abs(getComponentCurrent(simulation, source.id)) : NaN;
  const raw = (key: string, fallback: string | number = '') => String(source?.params[key] ?? fallback);
  return <div className="instrument bench-power">
    <div className="instrument-heading"><div><span className="eyebrow">VIRTUAL INSTRUMENT · 04</span><h2>Bench power supply</h2></div><Badge tone={simulation?.currentLimitEngaged ? 'warning' : 'success'}>{simulation?.currentLimitEngaged ? 'CURRENT LIMIT' : 'CV MODE'}</Badge></div>
    <div className="source-selector"><Field label="DC source"><select value={sourceId} onChange={(event) => setSourceId(event.target.value)}>{sources.map((item) => <option key={item.id} value={item.id}>{item.refdes} · {formatEngineering(Number(item.params.voltage ?? 0), 'V')}</option>)}</select></Field><Button size="small" variant="subtle" icon="plus" onClick={() => add('dc-source')}>Add supply</Button></div>
    {source ? <><div className="supply-display"><div><span>OUTPUT</span><strong>{Number.isFinite(voltage) ? voltage.toFixed(3) : '—'} <small>V</small></strong></div><div><span>DELIVERED</span><strong>{Number.isFinite(current) ? current.toFixed(4) : '—'} <small>A</small></strong></div></div><div className="supply-controls"><Field label="Voltage (V)"><input type="number" min="-100" max="100" step="0.1" value={raw('voltage', 5)} onChange={(event) => update({ voltage: event.target.value })} /></Field><Field label="Current limit (A · 0 = off)"><input type="number" min="0" max="10" step="0.01" value={raw('currentLimit', 0)} onChange={(event) => update({ currentLimit: event.target.value })} /></Field><label className="output-switch"><input type="checkbox" checked={Boolean(source.params.enabled ?? true)} onChange={(event) => update({ enabled: event.target.checked })} /><span className="toggle-track"><span /></span><strong>Output {source.params.enabled === false ? 'off' : 'on'}</strong></label></div>{simulation?.currentLimitEngaged && <div className="measurement-note warning"><Icon name="warning" size={15} /><span>Current limit is active. The solver reduces the source voltage to enforce the selected limit.</span></div>}<Button size="small" variant="primary" icon="play" onClick={runSimulation}>Run supply</Button></> : <div className="instrument-empty"><Icon name="power" size={26} /><p>Add a DC source to configure a bench supply.</p></div>}
    <p className="instrument-footnote">The supply is a real circuit source. Current limiting iteratively reduces its voltage in the solver; it is not a display-only warning.</p>
  </div>;
}
