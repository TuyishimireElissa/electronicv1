import { useEffect, useMemo, useRef, useState } from 'react';
import { useLab } from '../../state/LabContext';
import { buildNetlist } from '../../sim/circuit';
import { cursorMeasurement, downloadText, waveformCsv, waveformMetrics } from '../../sim/measurements';
import { samplingGuide } from '../../sim/scope';
import type { SimulationResult } from '../../sim/types';
import { Icon } from '../Icon';
import { Badge, Button, Field } from '../ui';

const timeScales = [0.0001, 0.0005, 0.001, 0.002, 0.005, 0.01];
const voltageScales = [0.1, 0.2, 0.5, 1, 2, 5, 10];
const channelColors = ['var(--scope-a)', 'var(--scope-b)'];

function labelFor(circuit: ReturnType<typeof useLab>['circuit'], key: string): string {
  if (key.startsWith('node:')) return buildNetlist(circuit).netNames[key.slice(5)] ?? key;
  const id = key.split(':')[1];
  const component = circuit.components.find((candidate) => candidate.id === id);
  return component ? `${component.refdes} · ${key.startsWith('source') ? 'source' : 'voltage'}` : key;
}

function visibleWaveform(result: SimulationResult | null, channel: string, timeDiv: number, trigger: { enabled: boolean; level: number; edge: 'rising' | 'falling'; source: string }, forcedWindow?: { start: number; end: number }) {
  if (!result?.transient) return { times: [] as number[], values: [] as number[], start: forcedWindow?.start ?? 0, end: forcedWindow?.end ?? 1, triggered: false, triggerTime: null as number | null };
  const allTimes = result.transient.times;
  const allValues = result.transient.signals[channel] ?? [];
  const windowDuration = timeDiv * 10;
  let start = forcedWindow?.start ?? Math.max(0, (allTimes.at(-1) ?? windowDuration) - windowDuration);
  let end = forcedWindow?.end ?? start + windowDuration;
  let triggered = false;
  let triggerTime: number | null = null;
  if (trigger.enabled && !forcedWindow) {
    const triggerValues = result.transient.signals[trigger.source] ?? allValues;
    // Use the latest crossing in the acquisition window. Interpolate the
    // crossing instead of snapping the display to a coarse sample.
    for (let index = allTimes.length - 1; index > 0; index -= 1) {
      const previous = triggerValues[index - 1]; const current = triggerValues[index];
      const crossed = trigger.edge === 'rising' ? previous < trigger.level && current >= trigger.level : previous >= trigger.level && current < trigger.level;
      if (crossed && allTimes[index] >= start) {
        const fraction = (trigger.level - previous) / (current - previous || 1);
        triggerTime = allTimes[index - 1] + fraction * (allTimes[index] - allTimes[index - 1]);
        start = triggerTime;
        end = start + windowDuration;
        triggered = true;
        break;
      }
    }
  }
  const indices = allTimes.map((time, index) => ({ time, index })).filter(({ time, index }) => time >= start && time <= end && index < allValues.length);
  return { times: indices.map(({ time }) => time), values: indices.map(({ index }) => allValues[index]), start, end, triggered, triggerTime };
}

export function Oscilloscope() {
  const { circuit, simulation, runSimulation, simulating } = useLab();
  const svgRef = useRef<SVGSVGElement>(null);
  const [channelA, setChannelA] = useState('');
  const [channelB, setChannelB] = useState('');
  const [channelBEnabled, setChannelBEnabled] = useState(true);
  const [timeDiv, setTimeDiv] = useState(0.0005);
  const [voltageDiv, setVoltageDiv] = useState(1);
  const [paused, setPaused] = useState(false);
  const [frozen, setFrozen] = useState<SimulationResult | null>(null);
  const [triggerEnabled, setTriggerEnabled] = useState(true);
  const [triggerSource, setTriggerSource] = useState('');
  const [triggerLevel, setTriggerLevel] = useState(0);
  const [triggerEdge, setTriggerEdge] = useState<'rising' | 'falling'>('rising');
  const [cursorsEnabled, setCursorsEnabled] = useState(false);
  const [samplingGuideEnabled, setSamplingGuideEnabled] = useState(true);
  const [cursorA, setCursorA] = useState(0.25);
  const [cursorB, setCursorB] = useState(0.75);
  const options = useMemo(() => Object.keys(simulation?.transient?.signals ?? {}), [simulation]);
  useEffect(() => {
    if (!options.length) return;
    const nodes = options.filter((key) => key.startsWith('node:'));
    if (!options.includes(channelA)) setChannelA(nodes.at(-1) ?? options[0]);
    if (!options.includes(channelB)) setChannelB(nodes[0] ?? options[0]);
    if (!options.includes(triggerSource)) setTriggerSource(channelA || options[0]);
  }, [options, channelA, channelB, triggerSource]);
  const displayResult = paused ? frozen : simulation;
  const waveformA = useMemo(() => visibleWaveform(displayResult, channelA, timeDiv, { enabled: triggerEnabled, level: triggerLevel, edge: triggerEdge, source: triggerSource || channelA }), [displayResult, channelA, timeDiv, triggerEnabled, triggerLevel, triggerEdge, triggerSource]);
  const waveformB = useMemo(() => visibleWaveform(displayResult, channelB, timeDiv, { enabled: false, level: 0, edge: 'rising', source: channelB }, { start: waveformA.start, end: waveformA.end }), [displayResult, channelB, timeDiv, waveformA.start, waveformA.end]);
  const metrics = useMemo(() => waveformMetrics(waveformA.times, waveformA.values), [waveformA]);
  const guide = useMemo(() => samplingGuide(waveformA.times, waveformA.values), [waveformA]);
  const cursorTimes = { a: waveformA.start + cursorA * (waveformA.end - waveformA.start), b: waveformA.start + cursorB * (waveformA.end - waveformA.start) };
  const cursorResult = useMemo(() => cursorMeasurement(displayResult?.transient?.times ?? [], displayResult?.transient?.signals[channelA] ?? [], cursorTimes.a, cursorTimes.b), [displayResult, channelA, cursorTimes.a, cursorTimes.b]);
  const width = 700, height = 290;
  const makePath = (wave: { times: number[]; values: number[] }) => {
    if (wave.times.length < 2 || waveformA.end <= waveformA.start) return '';
    return wave.times.map((time, index) => {
      const x = ((time - waveformA.start) / (waveformA.end - waveformA.start)) * width;
      const y = height / 2 - (wave.values[index] / (voltageDiv * 5)) * (height / 2 - 15);
      return `${index === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
    }).join(' ');
  };
  const makeGuidePath = (wave: { times: number[]; values: number[] }, halfWidths: number[]) => {
    if (wave.times.length < 2 || halfWidths.length !== wave.times.length || halfWidths.some((value) => !Number.isFinite(value)) || waveformA.end <= waveformA.start) return '';
    const point = (index: number, direction: number) => {
      const x = ((wave.times[index] - waveformA.start) / (waveformA.end - waveformA.start)) * width;
      const value = wave.values[index] + direction * halfWidths[index];
      const y = height / 2 - (value / (voltageDiv * 5)) * (height / 2 - 15);
      return `${x.toFixed(2)} ${y.toFixed(2)}`;
    };
    const upper = wave.times.map((_, index) => `${index === 0 ? 'M' : 'L'} ${point(index, 1)}`).join(' ');
    const lower = wave.times.map((_, index) => index).reverse().map((index) => `L ${point(index, -1)}`).join(' ');
    return `${upper} ${lower} Z`;
  };
  const togglePause = () => { if (paused) { setPaused(false); setFrozen(null); } else { setFrozen(simulation); setPaused(true); } };
  const exportCsv = () => {
    if (!waveformA.times.length) return;
    const channels = [{ name: labelFor(circuit, channelA), values: waveformA.values }];
    if (channelBEnabled && waveformB.times.length) channels.push({ name: labelFor(circuit, channelB), values: waveformB.values });
    downloadText('oscilloscope-waveform.csv', waveformCsv(waveformA.times, channels), 'text/csv');
  };
  const exportSvg = () => {
    if (!svgRef.current) return;
    const clone = svgRef.current.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.querySelectorAll('[fill="var(--scope-bg)"]').forEach((element) => element.setAttribute('fill', '#09171b'));
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = '.scope-grid-line{stroke:#1d3b3d;stroke-width:1}.scope-center-line{stroke:#31595a;stroke-width:1;stroke-dasharray:4 4}.scope-trace{fill:none;stroke-width:2;stroke-linejoin:round;stroke-linecap:round}.scope-trace-a{stroke:#62e6cf}.scope-trace-b{stroke:#f5bd62}.scope-screen-label{fill:#62e6cf;font:10px monospace}.scope-screen-label.dim{fill:#f5bd62}.scope-cursor{stroke:#e7eef5;stroke-width:1;stroke-dasharray:3 3;opacity:.7}.scope-cursor-label{fill:#e7eef5;font:10px monospace}.scope-uncertainty-band{fill:rgba(98,230,207,.10);stroke:none}';
    clone.insertBefore(style, clone.firstChild);
    downloadText('oscilloscope-waveform.svg', `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(clone)}`, 'image/svg+xml');
  };
  return <div className="instrument oscilloscope">
    <div className="instrument-heading"><div><span className="eyebrow">VIRTUAL INSTRUMENT · 02</span><h2>Dual-channel oscilloscope</h2></div><Badge tone={paused ? 'warning' : 'success'}>{paused ? 'PAUSED' : simulation?.transient ? 'ACQUIRING' : 'NO SIGNAL'}</Badge></div>
    <div className="scope-screen"><svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Oscilloscope waveform display"><defs><clipPath id="scope-clip"><rect x="0" y="0" width={width} height={height} /></clipPath></defs><rect width={width} height={height} fill="var(--scope-bg)" />{Array.from({ length: 11 }, (_, index) => <line key={`v${index}`} x1={(index * width) / 10} y1="0" x2={(index * width) / 10} y2={height} className="scope-grid-line" />)}{Array.from({ length: 11 }, (_, index) => <line key={`h${index}`} x1="0" y1={(index * height) / 10} x2={width} y2={(index * height) / 10} className="scope-grid-line" />)}<line x1="0" x2={width} y1={height / 2} y2={height / 2} className="scope-center-line" /><g clipPath="url(#scope-clip)">{samplingGuideEnabled && <path d={makeGuidePath(waveformA, guide.halfWidths)} className="scope-uncertainty-band" />}<path d={makePath(waveformA)} className="scope-trace scope-trace-a" />{channelBEnabled && <path d={makePath(waveformB)} className="scope-trace scope-trace-b" />}</g>{cursorsEnabled && <><line x1={cursorA * width} x2={cursorA * width} y1="0" y2={height} className="scope-cursor" /><line x1={cursorB * width} x2={cursorB * width} y1="0" y2={height} className="scope-cursor" /><text x={cursorA * width + 5} y="16" className="scope-cursor-label">A</text><text x={cursorB * width + 5} y="16" className="scope-cursor-label">B</text></>}<text x="12" y="20" className="scope-screen-label">CH A · {labelFor(circuit, channelA)}</text><text x="12" y="36" className="scope-screen-label dim">CH B · {channelBEnabled ? labelFor(circuit, channelB) : 'OFF'}</text></svg></div>
    <div className="scope-readouts"><div><span>Vpp</span><strong>{Number.isFinite(metrics.peakToPeak) ? `${metrics.peakToPeak.toFixed(3)} V` : '—'}</strong></div><div><span>Frequency</span><strong>{Number.isFinite(metrics.frequency) ? `${metrics.frequency.toFixed(1)} Hz` : '—'}</strong></div><div><span>RMS</span><strong>{Number.isFinite(metrics.rms) ? `${metrics.rms.toFixed(3)} V` : '—'}</strong></div><div><span>Δt / ΔV</span><strong>{cursorsEnabled ? `${(cursorResult.deltaTime * 1000).toFixed(3)} ms / ${cursorResult.deltaVoltage.toFixed(2)} V` : '—'}</strong></div></div>
    <p className="scope-guide-status">Numerical sampling guide: {Number.isFinite(guide.maximum) ? `±${guide.maximum.toFixed(4)} V maximum` : 'unavailable for invalid samples'} · {Number.isFinite(guide.timestep) ? `${(guide.timestep * 1e6).toFixed(2)} µs` : '—'} largest sample interval. This is interpolation guidance, not calibrated instrument uncertainty.</p>
    <div className="scope-controls"><Field label="Channel A"><select value={channelA} onChange={(event) => setChannelA(event.target.value)}>{options.map((key) => <option key={key} value={key}>{labelFor(circuit, key)}</option>)}</select></Field><Field label="Channel B"><select value={channelB} onChange={(event) => setChannelB(event.target.value)} disabled={!channelBEnabled}><option value="">Off</option>{options.map((key) => <option key={key} value={key}>{labelFor(circuit, key)}</option>)}</select></Field><label className="check-label"><input type="checkbox" checked={channelBEnabled} onChange={(event) => setChannelBEnabled(event.target.checked)} />CH B on</label><Field label="Time / div"><select value={timeDiv} onChange={(event) => setTimeDiv(Number(event.target.value))}>{timeScales.map((value) => <option key={value} value={value}>{value * 1000 < 1 ? `${(value * 1e6).toFixed(0)} µs` : `${(value * 1000).toFixed(value < 0.001 ? 1 : 0)} ms`}</option>)}</select></Field><Field label="Voltage / div"><select value={voltageDiv} onChange={(event) => setVoltageDiv(Number(event.target.value))}>{voltageScales.map((value) => <option key={value} value={value}>{value} V</option>)}</select></Field></div>
    <div className="scope-trigger"><label className="check-label"><input type="checkbox" checked={triggerEnabled} onChange={(event) => setTriggerEnabled(event.target.checked)} />Trigger</label><select value={triggerSource} onChange={(event) => setTriggerSource(event.target.value)} disabled={!triggerEnabled}>{options.map((key) => <option key={key} value={key}>{labelFor(circuit, key)}</option>)}</select><select value={triggerEdge} onChange={(event) => setTriggerEdge(event.target.value as 'rising' | 'falling')} disabled={!triggerEnabled}><option value="rising">Rising</option><option value="falling">Falling</option></select><input type="number" step="0.1" value={triggerLevel} onChange={(event) => setTriggerLevel(Number(event.target.value))} disabled={!triggerEnabled} aria-label="Trigger level" /><span>V</span><span className={`trigger-status ${waveformA.triggered ? 'triggered' : ''}`} role="status">{!simulation?.transient ? 'Waiting for transient samples' : !triggerEnabled ? 'Trigger off' : waveformA.triggered && waveformA.triggerTime !== null ? `Triggered at ${(waveformA.triggerTime * 1000).toFixed(3)} ms` : 'No crossing in acquisition window'}</span></div>
    <div className="scope-bottom-controls"><Button size="small" variant={paused ? 'primary' : 'subtle'} icon={paused ? 'play' : 'pause'} onClick={togglePause} disabled={!simulation}>{paused ? 'Resume' : 'Pause'}</Button><Button size="small" variant="ghost" icon="reset" onClick={() => { setCursorA(0.25); setCursorB(0.75); }}>Reset cursors</Button><label className="check-label"><input type="checkbox" checked={cursorsEnabled} onChange={(event) => setCursorsEnabled(event.target.checked)} />Cursors</label><label className="check-label"><input type="checkbox" checked={samplingGuideEnabled} onChange={(event) => setSamplingGuideEnabled(event.target.checked)} />Sampling guide</label><Button size="small" variant="ghost" icon="download" onClick={exportCsv} disabled={!waveformA.times.length}>CSV</Button><Button size="small" variant="ghost" icon="download" onClick={exportSvg} disabled={!waveformA.times.length}>SVG</Button>{!simulation && <Button size="small" variant="primary" icon="play" onClick={runSimulation} disabled={simulating}>Run</Button>}</div>
    {cursorsEnabled && <div className="cursor-controls"><label>A <input type="range" min="0" max="1" step="0.001" value={cursorA} onChange={(event) => setCursorA(Number(event.target.value))} /></label><label>B <input type="range" min="0" max="1" step="0.001" value={cursorB} onChange={(event) => setCursorB(Number(event.target.value))} /></label><span>1/Δt = {Number.isFinite(cursorResult.frequency) ? `${cursorResult.frequency.toFixed(1)} Hz` : '—'}</span></div>}
    <p className="instrument-footnote">Waveforms are sampled from the transient solver. Frequency uses interpolated mean crossings; cursors interpolate between samples. The optional band is a conservative finite-timestep interpolation guide, not a calibrated uncertainty or solver-error bound. Exports contain the displayed numerical samples.</p>
  </div>;
}
