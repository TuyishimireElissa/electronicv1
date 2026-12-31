import type { KeyboardEvent } from 'react';
import { useLab } from '../state/LabContext';
import { Icon, type IconName } from './Icon';
import { Multimeter } from './instruments/Multimeter';
import { Oscilloscope } from './instruments/Oscilloscope';
import { BenchPowerSupply, FunctionGenerator } from './instruments/Sources';
import { ComponentTester, FrequencyCounter, LcrMeter, LogicAnalyzer, ThermalCamera } from './instruments/AdditionalInstruments';
import { FrequencyResponse } from './instruments/FrequencyResponse';
import { BenchSourceNote, BenchSourceSwitch } from './instruments/BenchSourceSwitch';

/** Instruments that measure the bench circuit (studio or breadboard). The others still read the studio schematic. */
const BENCH_INSTRUMENTS = new Set(['multimeter', 'oscilloscope']);

const tabs: { id: string; label: string; short: string; icon: IconName }[] = [
  { id: 'multimeter', label: 'Multimeter', short: 'DMM', icon: 'meter' },
  { id: 'oscilloscope', label: 'Oscilloscope', short: 'SCOPE', icon: 'scope' },
  { id: 'generator', label: 'Function generator', short: 'GEN', icon: 'generator' },
  { id: 'power', label: 'Bench power', short: 'PWR', icon: 'power' },
  { id: 'logic', label: 'Logic analyzer', short: 'LOGIC', icon: 'logic' },
  { id: 'lcr', label: 'LCR meter', short: 'LCR', icon: 'lcr' },
  { id: 'counter', label: 'Frequency counter', short: 'FREQ', icon: 'counter' },
  { id: 'thermal', label: 'Thermal camera', short: 'THERMAL', icon: 'thermal' },
  { id: 'tester', label: 'Component tester', short: 'TEST', icon: 'tester' },
  { id: 'bode', label: 'Bode plot', short: 'BODE', icon: 'scope' },
];

export function InstrumentDock({ full = false }: { full?: boolean }) {
  const { instrumentTab, setInstrumentTab } = useLab();
  const active = tabs.find((tab) => tab.id === instrumentTab) ?? tabs[0];
  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = index;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    setInstrumentTab(tabs[next].id);
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };
  return <div className={`instrument-dock ${full ? 'instrument-dock-full' : ''}`}>
    <div className="instrument-tab-strip" role="tablist" aria-label="Virtual instruments">{tabs.map((tab, index) => <button key={tab.id} id={`instrument-tab-${tab.id}`} aria-controls="instrument-panel" role="tab" tabIndex={active.id === tab.id ? 0 : -1} onKeyDown={(event) => onTabKeyDown(event, index)} aria-selected={active.id === tab.id} className={active.id === tab.id ? 'active' : ''} onClick={() => setInstrumentTab(tab.id)} title={tab.label}><Icon name={tab.icon} size={15} /><span>{full ? tab.label : tab.short}</span></button>)}</div>
    <div className="instrument-active" id="instrument-panel" role="tabpanel" aria-labelledby={`instrument-tab-${active.id}`}>
      {BENCH_INSTRUMENTS.has(active.id) ? <div className="bench-source-bar"><BenchSourceSwitch /><BenchSourceNote /></div> : <p className="bench-source-note" role="status"><strong>Measures the Studio schematic.</strong> This instrument is not yet connected to the breadboard board.</p>}
      {active.id === 'multimeter' && <Multimeter />}
      {active.id === 'oscilloscope' && <Oscilloscope />}
      {active.id === 'generator' && <FunctionGenerator />}
      {active.id === 'power' && <BenchPowerSupply />}
      {active.id === 'logic' && <LogicAnalyzer />}
      {active.id === 'lcr' && <LcrMeter />}
      {active.id === 'counter' && <FrequencyCounter />}
      {active.id === 'thermal' && <ThermalCamera />}
      {active.id === 'tester' && <ComponentTester />}
      {active.id === 'bode' && <FrequencyResponse />}
    </div>
  </div>;
}
