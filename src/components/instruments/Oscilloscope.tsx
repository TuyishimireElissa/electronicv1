import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useLab } from '../../state/LabContext';
import { buildNetlist } from '../../sim/circuit';
import { downloadText, waveformCsv } from '../../sim/measurements';
import { samplingGuide } from '../../sim/scope';
import {
  acquireFrame, acquireRecord, defaultChannel, defaultChannelSignals, DEFAULT_TIME_DIV, divisionsToVolts, PROBE_ATTENUATIONS, probeSignal,
  RECORD_POINTS, SCREEN_DIVISIONS_X, SCREEN_DIVISIONS_Y, TIME_DIVISIONS, VOLT_DIVISIONS, voltsToDivisions, windowDuration,
  type Attenuation, type ChannelSettings, type Coupling, type ScopeRecord, type TriggerSettings,
} from '../../sim/scopeEngine';
import { fractionToTime, measureSeries, NO_MEASUREMENTS, timeCursorReadout } from '../../sim/scopeMeasure';
import { exerciseById, type ScopeExercise } from '../../sim/scopeExercises';
import { loadScopeExerciseStore, type ScopeExerciseStore } from '../../lab/scopeStorage';
import type { Circuit } from '../../sim/types';
import { Icon } from '../Icon';
import { Badge, Button, Field } from '../ui';
import { ScopeExercisePanel } from './ScopeExercisePanel';

/** Screen geometry in SVG units: 80 units per division. */
const SCREEN_W = 800;
const SCREEN_H = 640;
const DIV = SCREEN_W / SCREEN_DIVISIONS_X;
const CHANNEL_CLASS = ['scope-trace-a', 'scope-trace-b'] as const;
const COUPLINGS: Coupling[] = ['DC', 'AC', 'GND'];

type CursorKey = 'ta' | 'tb' | 'va' | 'vb';
type Cursors = Record<CursorKey, number>;
type Tab = 'controls' | 'exercises';

interface Acquisition {
  circuit: Circuit;
  timeDiv: number;
  record: ScopeRecord | null;
  error: string | null;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

function labelFor(circuit: Circuit, key: string): string {
  if (key.startsWith('node:')) return buildNetlist(circuit).netNames[key.slice(5)] ?? key;
  const id = key.split(':')[1];
  const component = circuit.components.find((candidate) => candidate.id === id);
  return component ? `${component.refdes} · ${key.startsWith('source') ? 'source' : 'voltage'}` : key;
}

const timeLabel = (seconds: number) => (seconds * 1000 < 1 ? `${Math.round(seconds * 1e6)} µs` : `${Math.round(seconds * 1000)} ms`);
const fmtV = (value: number, digits = 3) => (Number.isFinite(value) ? `${value.toFixed(digits)} V` : '—');
const fmtHz = (value: number) => {
  if (!Number.isFinite(value)) return '—';
  if (value >= 1e6) return `${(value / 1e6).toFixed(3)} MHz`;
  if (value >= 1e3) return `${(value / 1e3).toFixed(3)} kHz`;
  return `${value.toFixed(2)} Hz`;
};
const fmtTime = (seconds: number) => {
  if (!Number.isFinite(seconds)) return '—';
  return Math.abs(seconds) >= 1e-3 ? `${(seconds * 1e3).toFixed(3)} ms` : `${(seconds * 1e6).toFixed(2)} µs`;
};
const fmtPercent = (fraction: number) => (Number.isFinite(fraction) ? `${(fraction * 100).toFixed(1)} %` : '—');

/** Path through finite samples only; gaps break the trace rather than drawing to zero. */
function pathFor(times: number[], start: number, span: number, divisions: number[]): string {
  let path = '';
  let drawing = false;
  times.forEach((time, index) => {
    const value = divisions[index];
    if (value === undefined || !Number.isFinite(value)) { drawing = false; return; }
    const x = ((time - start) / span) * SCREEN_W;
    const y = SCREEN_H / 2 - value * DIV;
    path += `${drawing ? 'L' : 'M'} ${x.toFixed(2)} ${y.toFixed(2)} `;
    drawing = true;
  });
  return path.trim();
}

export function Oscilloscope() {
  const { benchCircuit: circuit } = useLab();
  const svgRef = useRef<SVGSVGElement>(null);
  const [exerciseId, setExerciseId] = useState<string | null>(null);
  const exercise: ScopeExercise | null = exerciseId ? exerciseById(exerciseId) ?? null : null;
  const activeCircuit = exercise ? exercise.circuit : circuit;
  const [tab, setTab] = useState<Tab>('controls');
  const [timeDiv, setTimeDiv] = useState<number>(DEFAULT_TIME_DIV);
  const [channels, setChannels] = useState<ChannelSettings[]>([defaultChannel(''), defaultChannel('')]);
  const [trigger, setTrigger] = useState<TriggerSettings>({ source: '', edge: 'rising', level: 0, mode: 'auto' });
  const [triggerEnabled, setTriggerEnabled] = useState(true);
  const [paused, setPaused] = useState(false);
  const [frozen, setFrozen] = useState<Acquisition | null>(null);
  const [live, setLive] = useState<Acquisition | null>(null);
  const [focus, setFocus] = useState<0 | 1>(0);
  const [cursorsEnabled, setCursorsEnabled] = useState(false);
  const [cursors, setCursors] = useState<Cursors>({ ta: 0.25, tb: 0.75, va: 0.35, vb: 0.65 });
  const [dragging, setDragging] = useState<CursorKey | null>(null);
  const [samplingGuideEnabled, setSamplingGuideEnabled] = useState(true);
  const [store, setStore] = useState<ScopeExerciseStore>(() => loadScopeExerciseStore());

  // Acquisition runs after a frame so the panel can show ACQUIRING before the solver blocks.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setLive({ circuit: activeCircuit, timeDiv, ...acquireRecord(activeCircuit, timeDiv) });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [activeCircuit, timeDiv]);

  const liveReady = Boolean(live && live.circuit === activeCircuit && live.timeDiv === timeDiv);
  const current = paused && frozen ? frozen : live;
  const record = current?.record ?? null;
  const acquiring = !liveReady && !paused;
  const keys = useMemo(() => (record ? Object.keys(record.signals) : []), [record]);

  // Keep channel and trigger sources pointing at signals that exist on the current record.
  useEffect(() => {
    if (!keys.length || !liveReady) return;
    const { ch1, ch2 } = defaultChannelSignals(keys);
    setChannels((previous) => [
      keys.includes(previous[0]!.signal) ? previous[0]! : { ...previous[0]!, signal: ch1 },
      keys.includes(previous[1]!.signal) ? previous[1]! : { ...previous[1]!, signal: ch2 },
    ]);
    setTrigger((previous) => (keys.includes(previous.source) ? previous : { ...previous, source: ch1 }));
  }, [keys, liveReady]);

  const effectiveTrigger = useMemo<TriggerSettings>(
    () => (triggerEnabled ? trigger : { ...trigger, level: Number.NaN, mode: 'auto' }),
    [trigger, triggerEnabled],
  );
  const frame = useMemo(() => acquireFrame(record, timeDiv, channels, effectiveTrigger), [record, timeDiv, channels, effectiveTrigger]);
  const span = windowDuration(timeDiv);
  const focusChannel = channels[focus]!;
  const focusVolts = frame.channels[focus]?.volts ?? [];
  const measurements = useMemo(() => (frame.times.length ? measureSeries(frame.times, focusVolts) : NO_MEASUREMENTS), [frame.times, focusVolts]);
  const guide = useMemo(() => samplingGuide(frame.times, focusVolts), [frame.times, focusVolts]);
  const cursorTimes = { ta: fractionToTime(frame.start, span, cursors.ta), tb: fractionToTime(frame.start, span, cursors.tb) };
  const cursorReadout = useMemo(() => timeCursorReadout(frame.times, focusVolts, cursorTimes.ta, cursorTimes.tb), [frame.times, focusVolts, cursorTimes.ta, cursorTimes.tb]);
  const cursorVolts = {
    va: divisionsToVolts((0.5 - cursors.va) * SCREEN_DIVISIONS_Y, focusChannel),
    vb: divisionsToVolts((0.5 - cursors.vb) * SCREEN_DIVISIONS_Y, focusChannel),
  };
  const overrange = channels.some((channel, index) => channel.enabled && frame.channels[index]?.overrange);
  const triggerLive = frame.status === 'triggered';

  const badge = (() => {
    if (paused) return { text: 'PAUSED', tone: 'warning' as const };
    if (acquiring) return { text: 'ACQUIRING', tone: 'neutral' as const };
    if (!record) return { text: 'NO SIGNAL', tone: 'neutral' as const };
    if (frame.status === 'no-trigger') return { text: 'NO TRIGGER', tone: 'warning' as const };
    if (overrange) return { text: 'OVERRANGE', tone: 'warning' as const };
    if (triggerLive) return { text: 'TRIGGERED', tone: 'success' as const };
    return { text: 'FREE-RUN', tone: 'accent' as const };
  })();

  const triggerText = !record
    ? current?.error ?? 'Waiting for transient samples'
    : !triggerEnabled
      ? 'Trigger off'
      : triggerLive && frame.triggerTime !== null
        ? `Triggered at ${(frame.triggerTime * 1000).toFixed(3)} ms`
        : 'No crossing in acquisition window';

  const togglePause = () => {
    if (paused) { setPaused(false); setFrozen(null); } else { setFrozen(live); setPaused(true); }
  };

  const updateChannel = (index: 0 | 1, patch: Partial<ChannelSettings>) => {
    setChannels((previous) => previous.map((channel, position) => (position === index ? { ...channel, ...patch } : channel)) as ChannelSettings[]);
  };

  const nudgeCursor = (key: CursorKey, delta: number) => {
    setCursors((previous) => ({ ...previous, [key]: clamp01(previous[key] + delta) }));
  };

  const cursorKey = (key: CursorKey) => (event: KeyboardEvent<SVGGElement>) => {
    const horizontal = key === 'ta' || key === 'tb';
    const step = event.shiftKey ? 0.05 : 0.01;
    const forward = horizontal ? 'ArrowRight' : 'ArrowDown';
    const backward = horizontal ? 'ArrowLeft' : 'ArrowUp';
    if (event.key === forward) { event.preventDefault(); nudgeCursor(key, step); }
    if (event.key === backward) { event.preventDefault(); nudgeCursor(key, -step); }
  };

  const onSvgPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!dragging || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const fx = clamp01((event.clientX - rect.left) / rect.width);
    const fy = clamp01((event.clientY - rect.top) / rect.height);
    setCursors((previous) => ({ ...previous, [dragging]: dragging === 'ta' || dragging === 'tb' ? fx : fy }));
  };

  const loadExercise = (target: ScopeExercise) => {
    const probes = Object.values(target.probes);
    const first = probes[0];
    const second = probes[1] ?? first;
    const ch1 = first ? probeSignal(target.circuit, first.probe) : null;
    const ch2 = second ? probeSignal(target.circuit, second.probe) : null;
    setPaused(false);
    setFrozen(null);
    setExerciseId(target.id);
    setTimeDiv(target.timeDiv);
    setFocus(0);
    setChannels([
      { ...defaultChannel(ch1 ?? ''), coupling: first?.coupling ?? 'DC', voltsPerDiv: target.voltsPerDiv },
      { ...defaultChannel(ch2 ?? ch1 ?? ''), coupling: second?.coupling ?? 'DC', voltsPerDiv: target.voltsPerDiv },
    ]);
    setTrigger((previous) => ({ ...previous, source: ch1 ?? previous.source, mode: 'auto' }));
    setTriggerEnabled(true);
  };

  const exitExercise = () => {
    setPaused(false);
    setFrozen(null);
    setExerciseId(null);
  };

  const exportCsv = () => {
    if (!frame.times.length) return;
    const enabled = channels.map((channel, index) => ({ channel, index })).filter(({ channel }) => channel.enabled);
    const columns = enabled.map(({ channel, index }) => ({ name: labelFor(activeCircuit, channel.signal), values: frame.channels[index]!.volts }));
    downloadText('oscilloscope-waveform.csv', waveformCsv(frame.times, columns), 'text/csv');
  };

  const exportSvg = () => {
    if (!svgRef.current) return;
    const clone = svgRef.current.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.querySelectorAll('[fill="var(--scope-bg)"]').forEach((element) => element.setAttribute('fill', '#09171b'));
    clone.querySelectorAll('[role="slider"]').forEach((element) => element.removeAttribute('role'));
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = '.scope-grid-line{stroke:#1d3b3d;stroke-width:1}.scope-center-line{stroke:#31595a;stroke-width:1;stroke-dasharray:4 4}.scope-trace{fill:none;stroke-width:2;stroke-linejoin:round;stroke-linecap:round}.scope-trace-a{stroke:#62e6cf}.scope-trace-b{stroke:#f5bd62}.scope-screen-label{fill:#62e6cf;font:10px monospace}.scope-screen-label.dim{fill:#f5bd62}.scope-cursor{stroke:#e7eef5;stroke-width:1;stroke-dasharray:3 3;opacity:.7}.scope-cursor-label{fill:#e7eef5;font:10px monospace}.scope-uncertainty-band{fill:rgba(98,230,207,.10);stroke:none}.scope-status-text{fill:#f5bd62;font:12px monospace}';
    clone.insertBefore(style, clone.firstChild);
    downloadText('oscilloscope-waveform.svg', `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(clone)}`, 'image/svg+xml');
  };

  const bandPath = (): string => {
    if (!samplingGuideEnabled || !frame.times.length || guide.halfWidths.length !== frame.times.length || guide.halfWidths.some((value) => !Number.isFinite(value))) return '';
    const upper = frame.times.map((_, index) => voltsToDivisions(focusVolts[index]! + guide.halfWidths[index]!, focusChannel));
    const lower = frame.times.map((_, index) => voltsToDivisions(focusVolts[index]! - guide.halfWidths[index]!, focusChannel));
    const up = pathFor(frame.times, frame.start, span, upper);
    const down = pathFor(frame.times.slice().reverse(), frame.start, span, lower.slice().reverse());
    return up && down ? `${up} ${down.replace(/^M/, 'L')} Z` : '';
  };

  const triggerChannel = channels.findIndex((channel) => channel.enabled && channel.signal === trigger.source);
  const triggerMarkerY = triggerEnabled && triggerChannel >= 0 && Number.isFinite(trigger.level)
    ? SCREEN_H / 2 - voltsToDivisions(trigger.level, channels[triggerChannel]!) * DIV
    : null;
  const cursorX = (fraction: number) => fraction * SCREEN_W;
  const cursorY = (fraction: number) => fraction * SCREEN_H;
  const channelText = (index: 0 | 1) => {
    const channel = channels[index]!;
    if (!channel.enabled) return `CH${index + 1} OFF`;
    const name = channel.signal ? labelFor(activeCircuit, channel.signal) : '—';
    return `CH${index + 1} · ${name} · ${channel.voltsPerDiv} V/div ${channel.coupling}${channel.attenuation > 1 ? ` ×${channel.attenuation}` : ''}`;
  };

  return <div className="instrument oscilloscope scope-bench" data-tab={tab} data-status={badge.text.toLowerCase()}>
    <div className="instrument-heading">
      <div><span className="eyebrow">VIRTUAL INSTRUMENT · 02</span><h2>Dual-channel oscilloscope</h2></div>
      <Badge tone={badge.tone}>{badge.text}</Badge>
    </div>
    {exercise && <div className="scope-exercise-banner" role="status"><Icon name="target" size={14} /><span>Exercise circuit: <strong>{exercise.title}</strong>. Your workbench circuit is unchanged.</span><Button size="small" variant="ghost" onClick={exitExercise}>Exit exercise</Button></div>}
    <div className="scope-front">
      <div className="scope-column">
        <div className="scope-bezel">
          <div className="scope-screen">
            <svg ref={svgRef} viewBox={`0 0 ${SCREEN_W} ${SCREEN_H}`} role="img" aria-label="Oscilloscope waveform display" onPointerMove={onSvgPointerMove} onPointerUp={() => setDragging(null)} onPointerLeave={() => setDragging(null)}>
              <defs><clipPath id="scope-clip"><rect x="0" y="0" width={SCREEN_W} height={SCREEN_H} /></clipPath></defs>
              <rect width={SCREEN_W} height={SCREEN_H} fill="var(--scope-bg)" />
              {Array.from({ length: SCREEN_DIVISIONS_X + 1 }, (_, index) => <line key={`v${index}`} x1={index * DIV} y1="0" x2={index * DIV} y2={SCREEN_H} className="scope-grid-line" />)}
              {Array.from({ length: SCREEN_DIVISIONS_Y + 1 }, (_, index) => <line key={`h${index}`} x1="0" y1={index * DIV} x2={SCREEN_W} y2={index * DIV} className="scope-grid-line" />)}
              <line x1="0" x2={SCREEN_W} y1={SCREEN_H / 2} y2={SCREEN_H / 2} className="scope-center-line" />
              <g clipPath="url(#scope-clip)">
                {bandPath() && <path d={bandPath()} className="scope-uncertainty-band" />}
                {channels.map((channel, index) => channel.enabled && frame.times.length ? (
                  <path key={`trace-${index}`} d={pathFor(frame.times, frame.start, span, frame.channels[index]!.screenDiv)} className={`scope-trace ${CHANNEL_CLASS[index]}`} data-channel={`CH${index + 1}`} />
                ) : null)}
                {triggerMarkerY !== null && <line x1="0" x2={SCREEN_W} y1={triggerMarkerY} y2={triggerMarkerY} className="scope-trigger-level" />}
              </g>
              {triggerMarkerY !== null && <path d={`M ${SCREEN_W} ${triggerMarkerY - 9} L ${SCREEN_W - 12} ${triggerMarkerY} L ${SCREEN_W} ${triggerMarkerY + 9} Z`} className="scope-trigger-marker" />}
              {cursorsEnabled && <>
                {(['ta', 'tb'] as const).map((key) => <g key={key} className="scope-cursor-handle" role="slider" tabIndex={0} aria-label={`Time cursor ${key === 'ta' ? 'A' : 'B'} on screen`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(cursors[key] * 100)} aria-valuetext={`${timeLabel(fractionToTime(frame.start, span, cursors[key]) - frame.start)} into the window`} onKeyDown={cursorKey(key)} onPointerDown={(event) => { setDragging(key); event.currentTarget.ownerSVGElement?.setPointerCapture?.(event.pointerId); }}>
                  <rect x={cursorX(cursors[key]) - 8} y="0" width="16" height={SCREEN_H} fill="transparent" />
                  <line x1={cursorX(cursors[key])} x2={cursorX(cursors[key])} y1="0" y2={SCREEN_H} className="scope-cursor" />
                  <text x={cursorX(cursors[key]) + 5} y="16" className="scope-cursor-label">{key === 'ta' ? 'A' : 'B'}</text>
                </g>)}
                {(['va', 'vb'] as const).map((key) => <g key={key} className="scope-cursor-handle" role="slider" tabIndex={0} aria-label={`Voltage cursor ${key === 'va' ? '1' : '2'} on screen`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(cursors[key] * 100)} aria-valuetext={fmtV(cursorVolts[key])} onKeyDown={cursorKey(key)} onPointerDown={(event) => { setDragging(key); event.currentTarget.ownerSVGElement?.setPointerCapture?.(event.pointerId); }}>
                  <rect x="0" y={cursorY(cursors[key]) - 8} width={SCREEN_W} height="16" fill="transparent" />
                  <line x1="0" x2={SCREEN_W} y1={cursorY(cursors[key])} y2={cursorY(cursors[key])} className="scope-cursor scope-cursor-volts" />
                  <text x={SCREEN_W - 6} y={cursorY(cursors[key]) - 5} textAnchor="end" className="scope-cursor-label">{key === 'va' ? '1' : '2'}</text>
                </g>)}
              </>}
              <text x="12" y="20" className="scope-screen-label">{channelText(0)}</text>
              <text x="12" y="36" className="scope-screen-label dim">{channelText(1)}</text>
              <text x={SCREEN_W - 12} y="20" textAnchor="end" className="scope-screen-label">{`${timeLabel(timeDiv)}/div`}</text>
              {frame.status === 'no-trigger' && <text x={SCREEN_W / 2} y={SCREEN_H / 2 - 12} textAnchor="middle" className="scope-status-text">NO TRIGGER · display blank</text>}
              {frame.status === 'no-trigger' && <text x={SCREEN_W / 2} y={SCREEN_H / 2 + 14} textAnchor="middle" className="scope-status-sub">Move the level inside the signal, or switch to AUTO.</text>}
              {frame.status === 'auto' && <text x={SCREEN_W - 12} y={SCREEN_H - 12} textAnchor="end" className="scope-screen-label dim">AUTO · free-running</text>}
            </svg>
          </div>
        </div>
        <div className="scope-readouts" aria-label={`Measurements for CH${focus + 1}`}>
          <div className="scope-focus-toggle" role="group" aria-label="Measurement channel">
            {([0, 1] as const).map((index) => <button key={index} type="button" aria-pressed={focus === index} className={focus === index ? 'active' : ''} onClick={() => setFocus(index)}>Measure CH{index + 1}</button>)}
          </div>
          <div><span>Frequency</span><strong>{fmtHz(measurements.frequency)}</strong></div>
          <div><span>Period</span><strong>{fmtTime(measurements.period)}</strong></div>
          <div><span>Duty cycle</span><strong>{fmtPercent(measurements.duty)}</strong></div>
          <div><span>Amplitude</span><strong>{fmtV(measurements.vamp)}</strong></div>
          <div><span>Vpp</span><strong>{fmtV(measurements.vpp)}</strong></div>
          <div><span>Vmax / Vmin</span><strong>{Number.isFinite(measurements.vmax) ? `${measurements.vmax.toFixed(3)} / ${measurements.vmin.toFixed(3)} V` : '—'}</strong></div>
          <div><span>Mean / RMS</span><strong>{Number.isFinite(measurements.vmean) ? `${measurements.vmean.toFixed(3)} / ${measurements.vrms.toFixed(3)} V` : '—'}</strong></div>
          <div><span>Cycles in window</span><strong>{measurements.cycles}</strong></div>
        </div>
        {cursorsEnabled && <div className="scope-readouts scope-cursor-readouts" aria-label="Cursor readouts">
          <div><span>Δt</span><strong>{fmtTime(cursorReadout.deltaTime)}</strong></div>
          <div><span>1/Δt</span><strong>{fmtHz(cursorReadout.frequency)}</strong></div>
          <div><span>ΔV</span><strong>{fmtV(cursorReadout.deltaVoltage)}</strong></div>
          <div><span>A / B volts</span><strong>{`${fmtV(cursorReadout.va)} / ${fmtV(cursorReadout.vb)}`}</strong></div>
          <div><span>Cursor voltages 1 / 2</span><strong>{`${fmtV(cursorVolts.va)} / ${fmtV(cursorVolts.vb)}`}</strong></div>
        </div>}
        <p className="scope-guide-status">Numerical sampling guide: {Number.isFinite(guide.maximum) ? `±${guide.maximum.toFixed(4)} V maximum` : 'unavailable for invalid samples'} · {Number.isFinite(guide.timestep) ? `${(guide.timestep * 1e6).toFixed(2)} µs` : '—'} largest sample interval ({RECORD_POINTS} points per record). This is interpolation guidance, not calibrated instrument uncertainty.</p>
        <div className="scope-bottom-controls">
          <Button size="small" variant={paused ? 'primary' : 'subtle'} icon={paused ? 'play' : 'pause'} onClick={togglePause} disabled={!record}>{paused ? 'Resume' : 'Pause'}</Button>
          <Button size="small" variant="ghost" icon="reset" onClick={() => setCursors({ ta: 0.25, tb: 0.75, va: 0.35, vb: 0.65 })}>Reset cursors</Button>
          <label className="check-label"><input type="checkbox" checked={cursorsEnabled} onChange={(event) => setCursorsEnabled(event.target.checked)} />Cursors</label>
          <label className="check-label"><input type="checkbox" checked={samplingGuideEnabled} onChange={(event) => setSamplingGuideEnabled(event.target.checked)} />Sampling guide</label>
          <Button size="small" variant="ghost" icon="download" onClick={exportCsv} disabled={!frame.times.length}>CSV</Button>
          <Button size="small" variant="ghost" icon="download" onClick={exportSvg} disabled={!frame.times.length}>SVG</Button>
        </div>
        {cursorsEnabled && <div className="cursor-controls scope-cursor-sliders">
          <label>Time cursor A <input type="range" min="0" max="1" step="0.001" value={cursors.ta} onChange={(event) => setCursors((previous) => ({ ...previous, ta: Number(event.target.value) }))} aria-label="Time cursor A position" /></label>
          <label>Time cursor B <input type="range" min="0" max="1" step="0.001" value={cursors.tb} onChange={(event) => setCursors((previous) => ({ ...previous, tb: Number(event.target.value) }))} aria-label="Time cursor B position" /></label>
          <label>Voltage cursor 1 <input type="range" min="0" max="1" step="0.001" value={cursors.va} onChange={(event) => setCursors((previous) => ({ ...previous, va: Number(event.target.value) }))} aria-label="Voltage cursor 1 position" /></label>
          <label>Voltage cursor 2 <input type="range" min="0" max="1" step="0.001" value={cursors.vb} onChange={(event) => setCursors((previous) => ({ ...previous, vb: Number(event.target.value) }))} aria-label="Voltage cursor 2 position" /></label>
        </div>}
        <p className="instrument-footnote">Waveforms are recorded by the transient solver for this time/div (three screens, {RECORD_POINTS} points). Probe attenuation changes only the vertical range; readings stay in actual volts, and no probe loading is modelled. AC coupling removes the record mean, with no RC time constant. Frequency and duty use interpolated mid-level crossings. The sampling band is a finite-timestep guide, not a calibrated uncertainty. Exports contain the displayed samples.</p>
      </div>

      <aside className="scope-panel" aria-label="Oscilloscope front panel">
        <div className="scope-panel-tabs" role="tablist" aria-label="Front panel sections">
          <button type="button" role="tab" aria-selected={tab === 'controls'} className={tab === 'controls' ? 'active' : ''} onClick={() => setTab('controls')}>Controls</button>
          <button type="button" role="tab" aria-selected={tab === 'exercises'} className={tab === 'exercises' ? 'active' : ''} onClick={() => setTab('exercises')}>Troubleshoot</button>
        </div>
        {tab === 'controls' ? <>
          <div className="scope-timebase">
            <Field label="Time / div"><select value={timeDiv} onChange={(event) => setTimeDiv(Number(event.target.value))}>{TIME_DIVISIONS.map((value) => <option key={value} value={value}>{timeLabel(value)}</option>)}</select></Field>
            <span className="scope-timebase-note">Record {timeLabel(windowDuration(timeDiv) * 3)} · {RECORD_POINTS} pts</span>
          </div>
          {channels.map((channel, index) => {
            const position = index as 0 | 1;
            const n = index + 1;
            return <section key={n} className={`scope-channel scope-channel-${n} ${channel.enabled ? '' : 'off'}`} aria-label={`Channel ${n}`}>
              <div className="scope-channel-head"><span className={`scope-channel-badge ${CHANNEL_CLASS[position]}`}>CH{n}</span><label className="check-label"><input type="checkbox" checked={channel.enabled} onChange={(event) => updateChannel(position, { enabled: event.target.checked })} aria-label={`CH${n} on`} />On</label></div>
              <div className="scope-controls">
                <Field label="Signal"><select aria-label={`CH${n} signal`} value={channel.signal} onChange={(event) => updateChannel(position, { signal: event.target.value })} disabled={!keys.length}>{keys.map((key) => <option key={key} value={key}>{labelFor(activeCircuit, key)}</option>)}</select></Field>
                <Field label="Coupling"><select aria-label={`CH${n} coupling`} value={channel.coupling} onChange={(event) => updateChannel(position, { coupling: event.target.value as Coupling })}>{COUPLINGS.map((value) => <option key={value} value={value}>{value === 'GND' ? 'GND (zero)' : value}</option>)}</select></Field>
                <Field label="Probe"><select aria-label={`CH${n} probe attenuation`} value={channel.attenuation} onChange={(event) => updateChannel(position, { attenuation: Number(event.target.value) as Attenuation })}>{PROBE_ATTENUATIONS.map((value) => <option key={value} value={value}>{value === 1 ? '×1' : `×${value}`}</option>)}</select></Field>
                <Field label="Volts / div"><select aria-label={`CH${n} volts per division`} value={channel.voltsPerDiv} onChange={(event) => updateChannel(position, { voltsPerDiv: Number(event.target.value) })}>{VOLT_DIVISIONS.map((value) => <option key={value} value={value}>{value} V</option>)}</select></Field>
              </div>
              <label className="scope-position">Position <input type="range" min="-4" max="4" step="0.1" value={channel.offsetDiv} onChange={(event) => updateChannel(position, { offsetDiv: Number(event.target.value) })} aria-label={`CH${n} position`} /><span>{channel.offsetDiv.toFixed(1)} div</span></label>
            </section>;
          })}
          <section className="scope-trigger-block" aria-label="Trigger">
            <div className="scope-trigger">
              <label className="check-label"><input type="checkbox" checked={triggerEnabled} onChange={(event) => setTriggerEnabled(event.target.checked)} />Trigger</label>
              <select aria-label="Trigger source" value={trigger.source} onChange={(event) => setTrigger({ ...trigger, source: event.target.value })} disabled={!triggerEnabled || !keys.length}>{keys.map((key) => <option key={key} value={key}>{labelFor(activeCircuit, key)}</option>)}</select>
              <select aria-label="Trigger edge" value={trigger.edge} onChange={(event) => setTrigger({ ...trigger, edge: event.target.value as 'rising' | 'falling' })} disabled={!triggerEnabled}><option value="rising">Rising</option><option value="falling">Falling</option></select>
              <select aria-label="Trigger mode" value={trigger.mode} onChange={(event) => setTrigger({ ...trigger, mode: event.target.value as 'auto' | 'normal' })} disabled={!triggerEnabled}><option value="auto">Auto</option><option value="normal">Normal</option></select>
              <input type="number" step="0.1" value={Number.isFinite(trigger.level) ? trigger.level : 0} onChange={(event) => setTrigger({ ...trigger, level: Number(event.target.value) })} disabled={!triggerEnabled} aria-label="Trigger level" />
              <span>V</span>
            </div>
            <p className={`trigger-status ${triggerLive ? 'triggered' : ''}`} role="status">{triggerText}</p>
            <p className="trigger-mode-note">{!triggerEnabled ? 'Free-running: the latest window is shown.' : trigger.mode === 'auto' ? 'AUTO free-runs when there is no crossing.' : 'NORMAL leaves the display blank when there is no crossing.'}</p>
          </section>
          <p className="scope-acquire-note" aria-live="polite">{acquiring ? 'Acquiring a new record…' : `Record ${frame.times.length} samples in the window.`}</p>
        </> : <ScopeExercisePanel activeId={exerciseId} store={store} onStore={setStore} onLoad={loadExercise} onExit={exitExercise} />}
      </aside>
    </div>
  </div>;
}
