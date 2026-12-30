import { useEffect, useMemo, useState } from 'react';
import { useLab } from '../../state/LabContext';
import { formatEngineering } from '../../sim/circuit';
import { estimateCutoff, frequencyResponseFromAc, logarithmicFrequencies, type FrequencyResponsePoint } from '../../sim/frequency';
import { downloadText, parseProbe, probeKey, probeOptions } from '../../sim/measurements';
import { simulateCircuit } from '../../sim/solver';
import type { SimulationResult } from '../../sim/types';
import { Badge, Button, Field } from '../ui';

const width = 700;
const height = 220;

function plotPath(points: FrequencyResponsePoint[], start: number, stop: number, value: (point: FrequencyResponsePoint) => number, minimum: number, maximum: number): string {
  const valid = points.filter((point) => Number.isFinite(value(point)) && Number.isFinite(point.frequency));
  if (valid.length < 2 || stop <= start || maximum <= minimum) return '';
  return valid.map((point, index) => {
    const x = Math.log(point.frequency / start) / Math.log(stop / start) * width;
    const y = height - (value(point) - minimum) / (maximum - minimum) * height;
    return `${index === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
  }).join(' ');
}

function BodePlot({ points, start, stop, phase = false }: { points: FrequencyResponsePoint[]; start: number; stop: number; phase?: boolean }) {
  const values = points.map((point) => phase ? point.phase : point.magnitudeDb).filter(Number.isFinite);
  const minimum = phase ? -180 : Math.min(-60, ...values);
  const maximum = phase ? 180 : Math.max(20, ...values);
  const path = plotPath(points, start, stop, (point) => phase ? point.phase : point.magnitudeDb, minimum, maximum);
  return <svg className="bode-plot" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={phase ? 'Bode phase plot' : 'Bode magnitude plot'}>
    <rect width={width} height={height} fill="var(--scope-bg)" />
    {Array.from({ length: 7 }, (_, index) => <line key={`v${index}`} x1={index * width / 6} x2={index * width / 6} y1="0" y2={height} className="scope-grid-line" />)}
    {Array.from({ length: 5 }, (_, index) => <line key={`h${index}`} x1="0" x2={width} y1={index * height / 4} y2={index * height / 4} className="scope-grid-line" />)}
    <path d={path} className={phase ? 'scope-trace scope-trace-b' : 'scope-trace scope-trace-a'} />
    <text x="10" y="18" className="scope-screen-label">{phase ? `Phase · ${minimum}° to ${maximum}°` : `Magnitude · ${minimum.toFixed(0)} to ${maximum.toFixed(0)} dB`}</text>
    <text x="10" y={height - 10} className="scope-screen-label dim">{formatEngineering(start, 'Hz')} — {formatEngineering(stop, 'Hz')} · logarithmic frequency</text>
  </svg>;
}

export function FrequencyResponse() {
  const { circuit, notify } = useLab();
  const options = useMemo(() => probeOptions(circuit), [circuit]);
  const [inputKey, setInputKey] = useState('');
  const [outputKey, setOutputKey] = useState('');
  const [start, setStart] = useState(10);
  const [stop, setStop] = useState(100000);
  const [pointCount, setPointCount] = useState(61);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    const source = circuit.components.find((component) => ['ac-source', 'pulse-source'].includes(component.type));
    const input = source ? options.find((option) => option.probe.componentId === source.id && option.probe.pin === '+') : options[0];
    const reactive = circuit.components.find((component) => ['capacitor', 'inductor'].includes(component.type));
    const output = reactive ? options.find((option) => option.probe.componentId === reactive.id && option.probe.pin === '1') : options.filter((option) => option.probe.pin !== 'GND' && option.probe.pin !== '-').at(-1);
    setInputKey((current) => options.some((option) => option.value === current) ? current : input?.value ?? '');
    setOutputKey((current) => options.some((option) => option.value === current) ? current : output?.value ?? input?.value ?? '');
    setResult(null);
  }, [circuit, options]);

  const input = parseProbe(inputKey) ?? null;
  const output = parseProbe(outputKey) ?? null;
  const response = useMemo(() => result && input && output ? frequencyResponseFromAc(circuit, result, input, output) : [], [circuit, result, inputKey, outputKey]);
  const cutoff = estimateCutoff(response);

  const run = () => {
    const frequencies = logarithmicFrequencies(start, stop, pointCount);
    if (!frequencies.length) { notify('Use positive frequencies, stop ≥ start, and at least two sweep points.', 'error'); return; }
    if (!input || !output) { notify('Select both input and output terminals.', 'error'); return; }
    setRunning(true);
    window.setTimeout(() => {
      try {
        const next = simulateCircuit(circuit, { analysis: 'ac', frequencies });
        setResult(next);
        const errors = next.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
        notify(errors.length ? errors.map((diagnostic) => diagnostic.message).join(' ') : `Acquired ${frequencies.length} AC points.`, errors.length ? 'error' : 'success');
      } catch (error) {
        setResult(null);
        notify(error instanceof Error ? error.message : 'AC sweep failed.', 'error');
      } finally { setRunning(false); }
    }, 20);
  };

  const exportCsv = () => {
    if (!response.length) return;
    const rows = ['frequency_hz,magnitude_ratio,magnitude_db,phase_degrees', ...response.map((point) => `${point.frequency},${point.magnitude},${point.magnitudeDb},${point.phase}`)];
    downloadText('bode-response.csv', rows.join('\n'), 'text/csv');
  };

  return <div className="instrument frequency-response">
    <div className="instrument-heading"><div><span className="eyebrow">VIRTUAL INSTRUMENT · 10</span><h2>Frequency response & Bode plot</h2></div><Badge tone={result ? 'success' : 'neutral'}>{result ? `${response.length} POINTS` : 'AC SWEEP'}</Badge></div>
    <div className="bode-controls"><Field label="Input terminal"><select value={inputKey} onChange={(event) => setInputKey(event.target.value)}>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></Field><Field label="Output terminal"><select value={outputKey} onChange={(event) => setOutputKey(event.target.value)}>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></Field><Field label="Start frequency (Hz)"><input type="number" min="0.0001" value={start} onChange={(event) => setStart(Number(event.target.value))} /></Field><Field label="Stop frequency (Hz)"><input type="number" min="0.0001" value={stop} onChange={(event) => setStop(Number(event.target.value))} /></Field><Field label="Sweep points"><input type="number" min="2" max="200" value={pointCount} onChange={(event) => setPointCount(Number(event.target.value))} /></Field><Button variant="primary" icon="play" onClick={run} disabled={running}>{running ? 'Sweeping…' : 'Run AC sweep'}</Button></div>
    <div className="bode-readouts"><div><span>Estimated −3 dB point</span><strong>{Number.isFinite(cutoff) ? formatEngineering(cutoff, 'Hz') : '—'}</strong></div><div><span>Input</span><strong>{input ? probeKey(input) : '—'}</strong></div><div><span>Output</span><strong>{output ? probeKey(output) : '—'}</strong></div></div>
    {response.length ? <><BodePlot points={response} start={start} stop={stop} /><BodePlot points={response} start={start} stop={stop} phase /><div className="instrument-button-row"><Button size="small" variant="ghost" icon="download" onClick={exportCsv}>Export CSV</Button><span>Magnitude is output/input; phase is relative to the input terminal.</span></div></> : <div className="instrument-empty"><Badge tone="accent">COMPLEX AC ANALYSIS</Badge><p>Choose two terminals and run a sweep. The plot uses solved complex node voltages, not a predefined filter shape.</p></div>}
    <p className="instrument-footnote">AC analysis linearizes nonlinear devices around the DC operating point. It does not predict large-signal distortion, slew-rate limiting, or thermal effects. The −3 dB readout interpolates between bracketing sweep points in log-frequency; if no crossing is bracketed, it falls back to the closest sampled point.</p>
  </div>;
}
