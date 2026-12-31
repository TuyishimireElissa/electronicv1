import { useEffect, useMemo, useState } from 'react';
import { useLab } from '../../state/LabContext';
import { buildNetlist } from '../../sim/circuit';
import { formatEngineering } from '../../sim/circuit';
import { measureCurrent, measureDiode, measureResistance, measureVoltage, parseProbe, probeKey, probeLabel, probeOptions } from '../../sim/measurements';
import type { MeasurementResult, Probe, SimulationResult } from '../../sim/types';
import { estimateMeterUncertainty } from '../../sim/uncertainty';
import { Icon } from '../Icon';
import { Badge, Button, Field } from '../ui';
import { useBreadboardBoard, useBoardProbes } from '../../lab/breadboardStore';
import { readBoardProbes } from '../../lab/benchProbes';
import { holeMap } from '../../lab/breadboard';

type Mode = 'dcv' | 'acv' | 'dca' | 'resistance' | 'continuity' | 'diode';
const modes: { id: Mode; label: string; short: string }[] = [
  { id: 'dcv', label: 'DC voltage', short: 'DC V' }, { id: 'acv', label: 'AC voltage', short: 'AC V' },
  { id: 'dca', label: 'DC current', short: 'DC A' }, { id: 'resistance', label: 'Resistance', short: 'Ω' },
  { id: 'continuity', label: 'Continuity', short: 'Cont.' }, { id: 'diode', label: 'Diode test', short: 'Diode' },
];
const ranges: Record<Mode, number[]> = { dcv: [0.2, 2, 20, 200, 1000], acv: [0.2, 2, 20, 200, 1000], dca: [0.002, 0.02, 0.2, 2, 10], resistance: [200, 2000, 20000, 2000000], continuity: [50], diode: [3] };

function defaultProbes(circuit: ReturnType<typeof useLab>['circuit']): [Probe | null, Probe | null] {
  const source = circuit.components.find((component) => component.type === 'dc-source') ?? circuit.components.find((component) => component.type.includes('source'));
  const ground = circuit.components.find((component) => component.type === 'ground') ?? circuit.components.find((component) => component.type === 'usb');
  const a = source ? { componentId: source.id, pin: source.type === 'usb' ? 'VBUS' : '+' } : circuit.components[0] ? { componentId: circuit.components[0].id, pin: '1' } : null;
  const b = ground ? { componentId: ground.id, pin: ground.type === 'ground' ? 'GND' : 'GND' } : circuit.components[1] ? { componentId: circuit.components[1].id, pin: '2' } : null;
  return [a, b];
}

export function Multimeter({ compact = false, result }: { compact?: boolean; result?: SimulationResult | null }) {
  const { circuit: studioCircuit, benchCircuit, benchSimulation, benchSource, probeA, probeB, setProbeA, setProbeB, probeTarget, setProbeTarget, settings, notify } = useLab();
  // Instrument rack and dock follow the bench source. A repair panel passing its own result keeps its mission circuit.
  const followsBench = result === undefined;
  const circuit = followsBench ? benchCircuit : studioCircuit;
  const simulation = followsBench ? benchSimulation : result;
  const [mode, setMode] = useState<Mode>('dcv');
  const [rangeIndex, setRangeIndex] = useState(2);
  const [held, setHeld] = useState(false);
  const [heldReading, setHeldReading] = useState<MeasurementResult | null>(null);
  const options = useMemo(() => probeOptions(circuit), [circuit]);
  // On the breadboard bench the probes are holes chosen on the workbench, not component pins.
  const onBoard = followsBench && benchSource === 'breadboard';
  const board = useBreadboardBoard();
  const boardProbes = useBoardProbes();
  const boardHoles = useMemo(() => holeMap(board.size), [board.size]);
  const boardHoleLabel = (hole: string | null) => (hole && boardHoles.get(hole)?.label) || '—';
  useEffect(() => {
    if (onBoard) return;
    const [a, b] = defaultProbes(circuit);
    const validA = probeA && options.some((option) => probeKey(option.probe) === probeKey(probeA));
    const validB = probeB && options.some((option) => probeKey(option.probe) === probeKey(probeB));
    if (!validA && (probeA || a)) setProbeA(a);
    if (!validB && (probeB || b)) setProbeB(b);
  }, [circuit, options, probeA, probeB, setProbeA, setProbeB, onBoard]);
  useEffect(() => { setRangeIndex(2); setHeld(false); }, [mode]);

  const reading = useMemo<MeasurementResult>(() => {
    if (onBoard) return readBoardProbes(board, circuit, simulation ?? null, mode, boardProbes.a, boardProbes.b);
    if (!probeA || !probeB) return { value: NaN, unit: '', label: 'Select two probes' };
    if (!simulation && (mode === 'dcv' || mode === 'acv')) return { value: NaN, unit: 'V', label: 'Waiting for solver' };
    if (mode === 'dcv' || mode === 'acv') return measureVoltage(simulation!, circuit, probeA, probeB, mode === 'acv' ? 'ac' : 'dc');
    if (mode === 'dca') return measureCurrent(circuit, probeA, probeB);
    if (mode === 'resistance' || mode === 'continuity') return measureResistance(circuit, probeA, probeB);
    return measureDiode(circuit, probeA, probeB);
  }, [circuit, simulation, probeA, probeB, mode, onBoard, board, boardProbes]);
  const displayReading = held && heldReading ? heldReading : reading;
  const range = ranges[mode][Math.min(rangeIndex, ranges[mode].length - 1)];
  const uncertainty = estimateMeterUncertainty(displayReading, range);
  const overload = Number.isFinite(displayReading.value) && Math.abs(displayReading.value) > range;
  const continuity = mode === 'continuity' && Number.isFinite(displayReading.value) && displayReading.value < 50;
  useEffect(() => {
    if (!held && Number.isFinite(reading.value) && settings.sound && (mode === 'continuity' && reading.value < 50)) {
      // A short, optional audible continuity cue; no audio is required for the lab.
      try {
        const AudioContextClass = window.AudioContext ?? (window as typeof window & { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const context = new AudioContextClass();
        const oscillator = context.createOscillator(); const gain = context.createGain();
        oscillator.frequency.value = 1200; gain.gain.value = 0.025; oscillator.connect(gain); gain.connect(context.destination); oscillator.start(); oscillator.stop(context.currentTime + 0.06); oscillator.onended = () => void context.close();
      } catch { /* audio is optional */ }
    }
  }, [reading.value, held, settings.sound, mode]);
  const selectProbe = (which: 'A' | 'B', value: string) => {
    const probe = parseProbe(value);
    if (which === 'A') setProbeA(probe ?? null); else setProbeB(probe ?? null);
  };
  const hold = () => { if (held) setHeld(false); else { setHeldReading(reading); setHeld(true); } };
  const unit = displayReading.unit || (mode === 'dca' ? 'A' : mode === 'resistance' || mode === 'continuity' ? 'Ω' : 'V');
  const displayValue = Number.isNaN(displayReading.value) ? '—' : !Number.isFinite(displayReading.value) || overload ? 'OL' : Math.abs(displayReading.value) < 0.001 && displayReading.value !== 0 ? displayReading.value.toExponential(2) : displayReading.value.toFixed(Math.abs(displayReading.value) < 10 ? 3 : 2);

  return <div className={`instrument multimeter ${compact ? 'compact-instrument' : ''}`}>
    <div className="instrument-heading"><div><span className="eyebrow">VIRTUAL INSTRUMENT · 01</span><h2>Digital multimeter</h2></div><Badge tone={continuity ? 'success' : 'neutral'}>{continuity ? 'CONTINUITY' : mode === 'diode' ? 'JUNCTION' : 'AUTO RANGE'}</Badge></div>
    <div className="mode-grid">{modes.map((item) => <button key={item.id} className={mode === item.id ? 'active' : ''} onClick={() => setMode(item.id)}>{item.short}</button>)}</div>
    {!onBoard && <div className="probe-row"><Field label="Probe A"><select value={probeA ? probeKey(probeA) : ''} onChange={(event) => selectProbe('A', event.target.value)}><option value="">Select terminal</option>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></Field><button className={`probe-pick ${probeTarget === 'A' ? 'active' : ''}`} onClick={() => setProbeTarget(probeTarget === 'A' ? null : 'A')} title="Click a canvas terminal">A<Icon name="cursor" size={13} /></button><Field label="Probe B"><select value={probeB ? probeKey(probeB) : ''} onChange={(event) => selectProbe('B', event.target.value)}><option value="">Select terminal</option>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></Field><button className={`probe-pick ${probeTarget === 'B' ? 'active' : ''}`} onClick={() => setProbeTarget(probeTarget === 'B' ? null : 'B')} title="Click a canvas terminal">B<Icon name="cursor" size={13} /></button></div>}
    {onBoard ? <div className="board-probe-status" role="status"><Icon name="cursor" size={14} /><span>Board probes: <strong>A = {boardHoleLabel(boardProbes.a)}</strong> · <strong>B = {boardHoleLabel(boardProbes.b)}</strong>. Place them on the Breadboard workbench with the Probe A / Probe B tools.</span></div> : null}    <div className="probe-caption"><span>{onBoard ? (boardProbes.a ? `Hole ${boardHoleLabel(boardProbes.a)}` : 'Probe A not on the board') : probeA ? probeLabel(circuit, probeA) : 'Probe A not connected'}</span><span>{onBoard ? (boardProbes.b ? `Hole ${boardHoleLabel(boardProbes.b)}` : 'Probe B not on the board') : probeB ? probeLabel(circuit, probeB) : 'Probe B not connected'}</span></div>
    <div className={`meter-display ${overload ? 'overload' : ''}`}><div className="meter-display-top"><span>{modes.find((item) => item.id === mode)?.label}</span><span>{held ? 'HOLD' : 'AUTO'}</span></div><div className="meter-reading"><strong>{displayValue}</strong><span>{unit}</span></div><div className="meter-display-bottom"><span>Range {range === 2000000 ? '2 MΩ' : formatEngineering(range, unit)}</span><span>{simulation ? 'LIVE' : 'NO DATA'}</span></div></div>
    {!compact && Number.isFinite(uncertainty.expandedUncertainty) && <div className="meter-uncertainty">Estimated expanded uncertainty (k=2): ±{formatEngineering(uncertainty.expandedUncertainty, unit)} <span>educational estimate</span></div>}
    <div className="instrument-controls"><Field label="Range"><select value={rangeIndex} onChange={(event) => setRangeIndex(Number(event.target.value))}>{ranges[mode].map((value, index) => <option key={value} value={index}>{formatEngineering(value, unit)}</option>)}</select></Field><Button size="small" variant="subtle" icon={held ? 'play' : 'pause'} onClick={hold}>{held ? 'Release' : 'Hold'}</Button><Button size="small" variant="ghost" onClick={() => { setHeld(false); setHeldReading(null); notify('Meter hold and warnings cleared.', 'info'); }}>Clear</Button></div>
    {(overload || displayReading.warning || continuity) && <div className={`measurement-note ${overload ? 'warning' : continuity ? 'success' : ''}`}><Icon name={overload ? 'warning' : continuity ? 'check' : 'info'} size={15} /><span>{overload ? `Overload: reading exceeds the ${formatEngineering(range, unit)} range.` : continuity ? 'Continuity detected: resistance is below 50 Ω.' : displayReading.warning}</span></div>}
    {!compact && <p className="instrument-footnote">Voltage probes are ideal (infinite impedance). Current mode inserts a 10 mΩ shunt in a copied circuit; resistance and diode modes disable sources only in that copy. The k=2 uncertainty is an educational estimate using 0.05% of reading + 0.02% of range and display resolution; it is not a manufacturer specification.</p>}
  </div>;
}
