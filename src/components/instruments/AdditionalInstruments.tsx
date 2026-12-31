import { useEffect, useMemo, useState } from 'react';
import { useLab } from '../../state/LabContext';
import { buildNetlist, formatEngineering } from '../../sim/circuit';
import { getComponentDefinition, makeComponent } from '../../sim/library';
import { downloadText, measureDiode, measureImpedance, measureResistance, parseProbe, probeKey, probeOptions, waveformCsv, waveformMetrics, type LcrMeasurement } from '../../sim/measurements';
import { getComponentCurrent, getComponentVoltage, simulateCircuit } from '../../sim/solver';
import type { Probe } from '../../sim/types';
import { Icon } from '../Icon';
import { Badge, Button, Field } from '../ui';
import { useBreadboardBoard, useBoardProbes } from '../../lab/breadboardStore';
import { boardProbePair } from '../../lab/benchProbes';

function signalLabel(key: string): string {
  const [kind, id] = key.split(':');
  return `${kind === 'node' ? 'Node' : kind === 'source' ? 'Source' : 'Component'} ${id}`;
}

export function LogicAnalyzer() {
  const { circuit, simulation } = useLab();
  const options = useMemo(() => Object.keys(simulation?.transient?.signals ?? {}), [simulation]);
  const [channels, setChannels] = useState<{ enabled: boolean; key: string }[]>([]);
  const [threshold, setThreshold] = useState(2.5);
  useEffect(() => {
    if (!options.length) return;
    setChannels((current) => current.length ? current.map((channel, index) => ({ ...channel, key: options.includes(channel.key) ? channel.key : options[index % options.length] })) : Array.from({ length: 8 }, (_, index) => ({ enabled: index < options.length, key: options[index % options.length] ?? '' })));
  }, [options]);
  const times = simulation?.transient?.times ?? [];
  const width = 700, rowHeight = 36;
  const pathFor = (key: string, row: number) => {
    const values = simulation?.transient?.signals[key] ?? [];
    if (times.length < 2 || !values.length) return '';
    const step = Math.max(1, Math.floor(times.length / 500));
    return values.map((value, index) => {
      if (index % step !== 0 && index !== values.length - 1) return '';
      const x = (times[index] / (times.at(-1) || 1)) * width;
      const high = value >= threshold;
      const y = row * rowHeight + (high ? 8 : 28);
      return `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y}`;
    }).filter(Boolean).join(' ');
  };
  const exportData = () => {
    const active = channels.filter((channel) => channel.enabled && channel.key);
    downloadText('logic-analyzer.csv', waveformCsv(times, active.map((channel) => ({ name: channel.key, values: (simulation?.transient?.signals[channel.key] ?? []).map((value) => value >= threshold ? 1 : 0) }))), 'text/csv');
  };
  return <div className="instrument logic-analyzer" data-logic-channels="8"><div className="instrument-heading"><div><span className="eyebrow">VIRTUAL INSTRUMENT · 05</span><h2>Logic analyzer</h2></div><Badge tone="accent">8 CHANNELS</Badge></div><div className="logic-screen"><svg viewBox={`0 0 ${width} ${channels.length * rowHeight || rowHeight}`} role="img" aria-label="Eight-channel logic analyzer waveforms"><rect width={width} height={channels.length * rowHeight || rowHeight} fill="var(--scope-bg)" />{Array.from({ length: 11 }, (_, index) => <line key={index} x1={index * width / 10} x2={index * width / 10} y1="0" y2={channels.length * rowHeight || rowHeight} className="scope-grid-line" />)}{channels.map((channel, index) => <g key={index}><text x="8" y={index * rowHeight + 27} className="scope-screen-label">{String.fromCharCode(65 + index)} · {channel.enabled ? signalLabel(channel.key) : 'OFF'}</text><path d={channel.enabled ? pathFor(channel.key, index) : ''} className="scope-trace scope-trace-a" /></g>)}</svg></div><div className="logic-controls">{channels.map((channel, index) => <div key={index}><label className="check-label"><input type="checkbox" checked={channel.enabled} onChange={(event) => setChannels((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, enabled: event.target.checked } : item))} />CH {String.fromCharCode(65 + index)}</label><select value={channel.key} onChange={(event) => setChannels((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, key: event.target.value } : item))} disabled={!channel.enabled}>{options.map((key) => <option key={key} value={key}>{signalLabel(key)}</option>)}</select></div>)}<Field label="Threshold (V)"><input type="number" step="0.1" value={threshold} onChange={(event) => setThreshold(Number(event.target.value))} /></Field></div><div className="instrument-button-row"><Button size="small" variant="ghost" icon="download" onClick={exportData} disabled={!times.length}>Export CSV</Button><span>Eight educational channels are thresholded at the selected logic level. The 24 MHz hardware label is not a validated sample-rate simulation.</span></div></div>;
}

export function LcrMeter() {
  const { circuit: studioCircuit, benchCircuit, benchSource, probeA: studioA, probeB: studioB, setProbeA, setProbeB, notify } = useLab();
  // On the breadboard bench the probes are board holes, mapped to circuit probes; the selectors are replaced by a status line.
  const onBoard = benchSource === 'breadboard';
  const board = useBreadboardBoard();
  const boardProbes = useBoardProbes();
  const circuit = onBoard ? benchCircuit : studioCircuit;
  const boardPair = useMemo(() => boardProbePair(board, benchCircuit, boardProbes.a, boardProbes.b), [board, benchCircuit, boardProbes]);
  const probeA = onBoard ? boardPair.a : studioA;
  const probeB = onBoard ? boardPair.b : studioB;
  const [frequency, setFrequency] = useState(1000);
  const [result, setResult] = useState<LcrMeasurement | null>(null);
  const options = useMemo(() => probeOptions(circuit), [circuit]);
  useEffect(() => {
    if (onBoard) return;
    const validA = probeA && options.some((option) => probeKey(option.probe) === probeKey(probeA));
    const validB = probeB && options.some((option) => probeKey(option.probe) === probeKey(probeB));
    if (!validA && (probeA || options[0])) setProbeA(options[0]?.probe ?? null);
    if (!validB && (probeB || options.at(-1))) setProbeB(options.at(-1)?.probe ?? null);
  }, [onBoard, options, probeA, probeB, setProbeA, setProbeB]);
  useEffect(() => { setResult(null); }, [circuit, probeA, probeB, frequency]);
  const measure = () => {
    if (!probeA || !probeB) { notify(onBoard ? 'Place both LCR probes on the Breadboard workbench first.' : 'Select both LCR probes first.', 'error'); return; }
    setResult(measureImpedance(circuit, probeA, probeB, frequency));
  };
  return <div className="instrument lcr-meter"><div className="instrument-heading"><div><span className="eyebrow">VIRTUAL INSTRUMENT · 06</span><h2>LCR meter</h2></div><Badge tone="accent">AC IMPEDANCE</Badge></div>{onBoard ? <div className="board-probe-status" role="status"><span>Board probes: <strong>A = {boardProbes.a ? 'placed' : 'not placed'}</strong> · <strong>B = {boardProbes.b ? 'placed' : 'not placed'}</strong>. Place them on the Breadboard workbench with the Probe A / Probe B tools.</span></div> : <div className="probe-row"><Field label="Probe A"><select value={probeA ? probeKey(probeA) : ''} onChange={(event) => setProbeA(parseProbe(event.target.value) ?? null)}>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></Field><Field label="Probe B"><select value={probeB ? probeKey(probeB) : ''} onChange={(event) => setProbeB(parseProbe(event.target.value) ?? null)}>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></Field></div>}
    <div className="lcr-controls"><Field label="Test frequency (Hz)"><input type="number" min="1" max="10000000" value={frequency} onChange={(event) => setFrequency(Number(event.target.value))} /></Field><Button variant="primary" icon="tester" onClick={measure}>Measure impedance</Button></div>{result ? <><div className="lcr-primary"><span>|Z|</span><strong>{Number.isFinite(result.value) ? formatEngineering(result.value, 'Ω') : 'OL'}</strong><small>∠ {Number.isFinite(result.phase) ? result.phase.toFixed(1) : '—'}°</small></div><div className="lcr-grid"><div><span>Equivalent R</span><strong>{formatEngineering(result.resistance, 'Ω')}</strong></div><div><span>Equivalent L</span><strong>{formatEngineering(result.inductance, 'H')}</strong></div><div><span>Equivalent C</span><strong>{formatEngineering(result.capacitance, 'F')}</strong></div><div><span>Reactance</span><strong>{formatEngineering(result.reactance, 'Ω')}</strong></div></div></> : <div className="instrument-empty"><Icon name="lcr" size={26} /><p>Select a component and run a 1 V AC test to calculate equivalent R, L and C.</p></div>}{result?.warning && <div className="measurement-note warning"><Icon name="warning" size={15} />{result.warning}</div>}<p className="instrument-footnote">A test source is inserted only in a copied circuit, with independent source branches removed so they cannot short the device under test. Equivalent values use Z = R + jX at the selected frequency; phase is normalized to [−180°, 180°).</p></div>;
}

export function FrequencyCounter() {
  const { circuit, simulation: contextSimulation, notify } = useLab();
  const [channel, setChannel] = useState('');
  const [gateTime, setGateTime] = useState(0.005);
  const [acquired, setAcquired] = useState<{ circuit: typeof circuit; result: typeof contextSimulation } | null>(null);
  const [acquiring, setAcquiring] = useState(false);
  const simulation = acquired?.circuit === circuit ? acquired.result : contextSimulation;
  const options = useMemo(() => Object.keys(simulation?.transient?.signals ?? {}), [simulation]);
  useEffect(() => { if (options.length && !options.includes(channel)) setChannel(options.at(-1)!); }, [options, channel]);
  useEffect(() => { setAcquired(null); }, [circuit, gateTime]);
  const acquire = () => {
    if (!Number.isFinite(gateTime) || gateTime <= 0 || gateTime > 1) { notify('Gate time must be between 0.0001 and 1 second.', 'error'); return; }
    setAcquiring(true);
    window.setTimeout(() => {
      try {
        const result = simulateCircuit(circuit, { analysis: 'tran', duration: gateTime, step: gateTime / 1000, maxPoints: 1000 });
        setAcquired({ circuit, result });
        const errors = result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
        notify(errors.length ? errors.map((diagnostic) => diagnostic.message).join(' ') : `Acquired ${gateTime * 1000} ms of transient data.`, errors.length ? 'error' : 'success');
      } catch (error) { setAcquired(null); notify(error instanceof Error ? error.message : 'Frequency acquisition failed.', 'error'); }
      finally { setAcquiring(false); }
    }, 20);
  };
  const signal = simulation?.transient?.signals[channel] ?? [];
  const times = simulation?.transient?.times ?? [];
  const start = Math.max(0, (times.at(-1) ?? gateTime) - gateTime);
  const indices = times.map((time, index) => ({ time, index })).filter(({ time }) => time >= start);
  const metrics = waveformMetrics(indices.map(({ time }) => time), indices.map(({ index }) => signal[index] ?? 0));
  return <div className="instrument frequency-counter"><div className="instrument-heading"><div><span className="eyebrow">VIRTUAL INSTRUMENT · 07</span><h2>Frequency counter</h2></div><Badge tone={acquired?.circuit === circuit ? 'success' : 'accent'}>{acquired?.circuit === circuit ? 'GATE ACQUIRED' : 'BENCH DATA'}</Badge></div><Field label="Input signal"><select value={channel} onChange={(event) => setChannel(event.target.value)}>{options.map((key) => <option key={key} value={key}>{signalLabel(key)}</option>)}</select></Field><div className="counter-display"><span>FREQUENCY</span><strong>{Number.isFinite(metrics.frequency) ? metrics.frequency.toFixed(2) : '—'}</strong><small>Hz</small><div><span>Period</span><b>{Number.isFinite(metrics.period) ? `${(metrics.period * 1000).toFixed(4)} ms` : '—'}</b></div></div><div className="instrument-controls"><Field label="Gate time (s)"><input type="number" min="0.0001" max="1" step="0.0005" value={gateTime} onChange={(event) => setGateTime(Number(event.target.value))} /></Field><Button size="small" variant="primary" icon="play" onClick={acquire} disabled={acquiring}>{acquiring ? 'Acquiring…' : 'Acquire gate'}</Button></div><p className="instrument-footnote">Frequency uses interpolated rising mean crossings inside the gate interval. Acquire runs a new transient simulation for the selected duration; before then, the latest bench acquisition is cropped to the gate window.</p></div>;
}

export function ThermalCamera() {
  // Readout only: follows the bench source (studio or breadboard board).
  const { benchCircuit: circuit, benchSimulation: simulation } = useLab();
  const components = circuit.components.filter((component) => component.type !== 'ground').map((component) => {
    const voltage = simulation ? getComponentVoltage(simulation, circuit, component.id) : NaN;
    const current = simulation ? getComponentCurrent(simulation, component.id) : NaN;
    const power = Number.isFinite(voltage) && Number.isFinite(current) ? Math.abs(voltage * current) : 0;
    return { component, power, temperature: 25 + power * 18 };
  }).sort((a, b) => b.temperature - a.temperature);
  const maxX = Math.max(100, ...circuit.components.map((component) => component.x));
  const maxY = Math.max(100, ...circuit.components.map((component) => component.y));
  return <div className="instrument thermal-camera"><div className="instrument-heading"><div><span className="eyebrow">VIRTUAL INSTRUMENT · 08</span><h2>Thermal camera</h2></div><Badge tone="warning">ESTIMATED</Badge></div><div className="thermal-view"><svg viewBox={`0 0 ${maxX + 100} ${maxY + 100}`} role="img" aria-label="Estimated component temperatures">{components.map(({ component, temperature }) => <g key={component.id}><circle cx={component.x} cy={component.y} r={25 + Math.min(35, temperature / 5)} fill={temperature > 70 ? '#ff6b4a' : temperature > 45 ? '#ffc857' : '#43d9c3'} opacity="0.28" /><text x={component.x} y={component.y + 4} textAnchor="middle" className="thermal-label">{component.refdes}<tspan x={component.x} dy="14">{temperature.toFixed(1)}°C</tspan></text></g>)}</svg></div><div className="thermal-list">{components.slice(0, 6).map(({ component, temperature, power }) => <div key={component.id}><span>{component.refdes}</span><span>{formatEngineering(power, 'W')} dissipated</span><strong>{temperature.toFixed(1)} °C</strong></div>)}</div><p className="instrument-footnote">Temperature is an educational steady-state estimate: 25 °C ambient + 18 °C/W × calculated component power. It is not an infrared measurement or a thermal transient simulation.</p></div>;
}

export function ComponentTester() {
  const { circuit, simulation, selectedId, selectComponent, notify } = useLab();
  const [componentId, setComponentId] = useState(selectedId ?? circuit.components[0]?.id ?? '');
  const [result, setResult] = useState<{ title: string; value: string; detail: string; good: boolean } | null>(null);
  useEffect(() => { if (!circuit.components.some((component) => component.id === componentId)) setComponentId(circuit.components[0]?.id ?? ''); }, [circuit, componentId]);
  useEffect(() => { setResult(null); }, [circuit, componentId]);
  const component = circuit.components.find((candidate) => candidate.id === componentId);
  const test = () => {
    if (!component) return;
    selectComponent(component.id);
    const definition = getComponentDefinition(component.type);
    const a = { componentId: component.id, pin: definition.pins[0]?.name ?? '' };
    const b = { componentId: component.id, pin: definition.pins[1]?.name ?? '' };
    if (['diode', 'led', 'zener'].includes(component.type) && b.pin) {
      const reading = measureDiode(circuit, a, b);
      setResult({ title: `${component.refdes} junction test`, value: `${Number.isFinite(reading.value) ? reading.value.toFixed(3) : 'OL'} V`, detail: reading.warning ?? 'Forward voltage measured with a 1 mA test current.', good: Number.isFinite(reading.value) && reading.value > 0.15 });
    } else if (['capacitor', 'inductor'].includes(component.type) && b.pin) {
      const reading = measureImpedance(circuit, a, b, 1000);
      setResult({ title: `${component.refdes} impedance test`, value: Number.isFinite(reading.value) ? formatEngineering(reading.value, 'Ω') : 'OL', detail: reading.warning ?? `R ${formatEngineering(reading.resistance, 'Ω')} · L ${formatEngineering(reading.inductance, 'H')} · C ${formatEngineering(reading.capacitance, 'F')}`, good: Number.isFinite(reading.value) && reading.value > 0 });
    } else if (b.pin) {
      const reading = measureResistance(circuit, a, b);
      setResult({ title: `${component.refdes} continuity test`, value: Number.isFinite(reading.value) ? formatEngineering(reading.value, 'Ω') : 'OL', detail: reading.warning ?? 'Resistance measured with sources disabled in a copied circuit.', good: Number.isFinite(reading.value) && reading.value < 1e6 });
    } else {
      const voltage = simulation ? getComponentVoltage(simulation, circuit, component.id) : NaN;
      setResult({ title: `${component.refdes} operating point`, value: Number.isFinite(voltage) ? formatEngineering(voltage, 'V') : '—', detail: 'This multi-terminal model is inspected through its solved node voltages and branch currents.', good: Number.isFinite(voltage) });
    }
    notify(`Tested ${component.refdes}.`, 'info');
  };
  return <div className="instrument component-tester"><div className="instrument-heading"><div><span className="eyebrow">VIRTUAL INSTRUMENT · 09</span><h2>Component tester</h2></div><Badge tone="accent">GUIDED TEST</Badge></div><Field label="Component under test"><select value={componentId} onChange={(event) => setComponentId(event.target.value)}>{circuit.components.map((item) => <option key={item.id} value={item.id}>{item.refdes} · {getComponentDefinition(item.type).name}</option>)}</select></Field><Button variant="primary" icon="tester" onClick={test} disabled={!component}>Run component test</Button>{result ? <div className={`test-result ${result.good ? 'good' : 'warning'}`}><Icon name={result.good ? 'check' : 'warning'} size={20} /><div><span>{result.title}</span><strong>{result.value}</strong><p>{result.detail}</p></div></div> : <div className="instrument-empty"><Icon name="tester" size={26} /><p>Select a part and run a non-destructive test using the same circuit solver as the bench.</p></div>}<p className="instrument-footnote">A “good” result means the selected educational model produced a finite, plausible reading; it is not a substitute for a manufacturer datasheet or physical inspection.</p></div>;
}
