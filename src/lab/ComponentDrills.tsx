import { useMemo, useState } from 'react';
import { Badge, Button } from '../components/ui';
import { Icon, type IconName } from '../components/Icon';
import {
  CABLE_COLORS, DEFAULT_PC_SELECTION, DEFAULT_PERIPHERAL_STATE, INITIAL_CABLE_STATE, KEYPAD_KEYS, PC_OPTIONS,
  displayLines, evaluateCable, evaluatePcAssembly, keypadPosition, loadCellVoltage, repairCableWire,
  rtcDisplay, solveBuck, solveBoost, solveMb102, solveMotor, simulatedExternalReadout,
  simulatedSdWrite, testCableWire, type CableState, type PcSelection, type PeripheralId, type PeripheralState,
} from './models';

import { CableTesterBench } from './CableTesterBench';
import { SwitchDrill } from './SwitchDrill';

type DrillId = 'peripherals' | 'motor' | 'switch' | 'power' | 'pc' | 'cable' | 'tester';
const drills: { id: DrillId; label: string; icon: IconName }[] = [
  { id: 'peripherals', label: 'Sensor & display peripherals', icon: 'chip' },
  { id: 'motor', label: 'DC motor & driver', icon: 'motor' },
  { id: 'switch', label: 'Transistor & MOSFET switch', icon: 'power' },
  { id: 'power', label: 'Power converters', icon: 'power' },
  { id: 'pc', label: 'PC compatibility bench', icon: 'workshop' },
  { id: 'cable', label: 'RJ45 continuity repair', icon: 'repair' },
  { id: 'tester', label: 'Network cable tester', icon: 'tester' },
];

const peripheralOptions: { id: PeripheralId; label: string; note: string }[] = [
  { id: 'hc-sr501', label: 'HC-SR501 PIR', note: 'Behavioral motion input; no calibrated PIR optics.' },
  { id: 'ds3231-rtc', label: 'DS3231-style RTC', note: 'Educational seconds counter; no oscillator accuracy or battery model.' },
  { id: 'i2c-lcd-16x2', label: '16×2 I²C LCD', note: 'Two rows of text; no vendor protocol or pixel fidelity claim.' },
  { id: 'oled-1-3', label: '1.3-inch OLED', note: 'Four educational text lines; not a driver/SSD1306 emulator.' },
  { id: 'tm1637-display', label: 'TM1637-style display', note: 'Four-digit educational readout; no TM1637 timing model.' },
  { id: 'keypad-4x5', label: '4×5 matrix keypad', note: 'Behavioral key position; no row/column scanning firmware.' },
  { id: 'rfid-1356', label: '13.56 MHz RFID reader', note: 'Offline tag readout only; no RF field or reader hardware.' },
  { id: 'sim800l-gsm', label: 'SIM800L-style module', note: 'Offline session state only; no SIM, carrier, or external service.' },
  { id: 'micro-sd-module', label: 'Micro-SD module', note: 'Local filename exercise only; no FAT filesystem or physical card.' },
  { id: 'load-cell-hx711', label: 'HX711-style load cell', note: '0–1 kg maps to 0–5 V; no calibration or load-cell transfer curve.' },
];

function PeripheralDrill() {
  const [id, setId] = useState<PeripheralId>('hc-sr501');
  const [state, setState] = useState<PeripheralState>({ ...DEFAULT_PERIPHERAL_STATE });
  const patch = (value: Partial<PeripheralState>) => setState((current) => ({ ...current, ...value }));
  const external = id === 'rfid-1356' || id === 'sim800l-gsm' ? simulatedExternalReadout(id, id === 'rfid-1356' ? state.rfidTag : state.sdName) : null;
  const lines = displayLines(id, state.displayText);
  return <div className="drill-content">
    <div className="drill-heading"><div><span className="eyebrow">BEHAVIORAL PERIPHERALS</span><h3>Connect a sensor or display</h3><p>Controls update the selected educational model. External-looking services remain offline.</p></div><Badge tone="accent">LOCAL MODEL</Badge></div>
    <div className="drill-form-grid">
      <label className="drill-field wide">Peripheral<select aria-label="Peripheral model" value={id} onChange={(event) => setId(event.target.value as PeripheralId)}>{peripheralOptions.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select><small>{peripheralOptions.find((item) => item.id === id)?.note}</small></label>
      {(id === 'hc-sr501') && <label className="drill-check"><input type="checkbox" checked={state.motion} onChange={(event) => patch({ motion: event.target.checked })}/><span>Motion detected<small>DIGITAL HIGH WHEN ENABLED</small></span></label>}
      {(id === 'ds3231-rtc') && <label className="drill-field">RTC seconds<input aria-label="RTC seconds" type="number" min="0" step="1" value={state.rtcSeconds} onChange={(event) => patch({ rtcSeconds: event.target.valueAsNumber })}/></label>}
      {(id === 'i2c-lcd-16x2' || id === 'oled-1-3') && <label className="drill-field wide">Display text<textarea aria-label="Display text" rows={3} value={state.displayText} onChange={(event) => patch({ displayText: event.target.value })}/></label>}
      {(id === 'tm1637-display') && <label className="drill-field">Numeric text<input aria-label="Display text" value={state.displayText} onChange={(event) => patch({ displayText: event.target.value })}/></label>}
      {(id === 'keypad-4x5') && <label className="drill-field">Keypad key<select aria-label="Keypad key" value={state.keypadKey} onChange={(event) => patch({ keypadKey: event.target.value })}><option value="">No key</option>{KEYPAD_KEYS.map((key) => <option key={key}>{key}</option>)}</select></label>}
      {(id === 'rfid-1356') && <label className="drill-field">Tag ID<input aria-label="Tag ID" value={state.rfidTag} onChange={(event) => patch({ rfidTag: event.target.value })}/></label>}
      {(id === 'sim800l-gsm' || id === 'micro-sd-module') && <><label className="drill-field">Filename<input aria-label="Filename" value={state.sdName} onChange={(event) => patch({ sdName: event.target.value })}/></label>{id === 'micro-sd-module' && <div className="drill-check"><Button size="small" variant="subtle" onClick={() => patch({ sdFiles: simulatedSdWrite(state.sdFiles, state.sdName) })}>Write filename locally</Button><small>NO FAT OR PHYSICAL CARD</small></div>}</>}
      {(id === 'load-cell-hx711') && <label className="drill-field">Load (kg)<input aria-label="Load kilograms" type="number" min="0" max="1" step="0.01" value={state.loadKg} onChange={(event) => patch({ loadKg: event.target.valueAsNumber })}/></label>}
    </div>
    <div className="drill-readout" aria-live="polite">
      <span>BEHAVIORAL OUTPUT</span>
      {id === 'hc-sr501' && <strong className={state.motion ? 'text-success' : ''}>{state.motion ? 'HIGH · MOTION' : 'LOW · NO MOTION'}</strong>}
      {id === 'ds3231-rtc' && <strong>{rtcDisplay(state.rtcSeconds)}</strong>}
      {(id === 'i2c-lcd-16x2' || id === 'oled-1-3' || id === 'tm1637-display') && <div className={`display-rows ${id}`}>{lines.map((line, index) => <span key={index}>{line || ' '}</span>)}</div>}
      {id === 'keypad-4x5' && <strong>{state.keypadKey ? `KEY ${state.keypadKey} · ROW ${(keypadPosition(state.keypadKey)?.row ?? 0) + 1}, COLUMN ${(keypadPosition(state.keypadKey)?.column ?? 0) + 1}` : 'NO KEY PRESSED'}</strong>}
      {external && <><strong>{external.status}</strong><p>{external.detail}</p></>}
      {id === 'micro-sd-module' && <><strong>LOCAL FILES · {state.sdFiles.join(', ') || 'empty'}</strong><p>Filename-list state only. No file contents, FAT filesystem, or external card service are accessed.</p></>}
      {id === 'load-cell-hx711' && <><strong>{loadCellVoltage(state.loadKg).toFixed(3)} V</strong><p>Educational 5 V full-scale transfer for a 0–1 kg input.</p></>}
    </div>
  </div>;
}

function MotorDrill() {
  const [voltage, setVoltage] = useState(5);
  const [resistance, setResistance] = useState(12);
  const [backEmf, setBackEmf] = useState(0);
  const [enabled, setEnabled] = useState(true);
  const [pwm, setPwm] = useState(255);
  const result = useMemo(() => solveMotor({ voltage, resistance, backEmf, driverEnabled: enabled, pwm }), [voltage, resistance, backEmf, enabled, pwm]);
  return <div className="drill-content"><div className="drill-heading"><div><span className="eyebrow">SOLVER-BACKED COMPONENT</span><h3>DC motor and low-voltage driver</h3><p>Voltage, series resistance, back-EMF, enable, and PWM produce a real circuit solve.</p></div><Badge tone="success">DC SOLVER</Badge></div>
    <div className="drill-form-grid">
      <label className="drill-field">Supply voltage<input aria-label="Motor supply voltage" type="number" min="0" max="24" step="0.1" value={voltage} onChange={(event) => setVoltage(event.target.valueAsNumber)}/></label>
      <label className="drill-field">Series resistance<input aria-label="Motor resistance" type="number" min="0.1" max="1000" step="1" value={resistance} onChange={(event) => setResistance(event.target.valueAsNumber)}/></label>
      <label className="drill-field">Back EMF<input aria-label="Motor back EMF" type="number" step="0.1" value={backEmf} onChange={(event) => setBackEmf(event.target.valueAsNumber)}/></label>
      <label className="drill-field">Driver PWM <strong>{pwm}/255</strong><input aria-label="Motor PWM" type="range" min="0" max="255" step="1" value={pwm} onChange={(event) => setPwm(event.target.valueAsNumber)}/></label>
      <label className="drill-check"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)}/><span>Driver enabled<small>DISABLE TO REMOVE OUTPUT VOLTAGE</small></span></label>
    </div>
    <div className="drill-readout motor-readout"><div><span>OUTPUT VOLTAGE</span><strong>{result.outputVoltage.toFixed(2)} V</strong></div><div><span>CURRENT</span><strong>{result.current.toFixed(4)} A</strong></div><div><span>POWER</span><strong>{result.power.toFixed(3)} W</strong></div></div>
    <p className="drill-note">Simplified series motor model: current is solved with the shared DC circuit solver. It does not model torque, speed, commutation, induction, thermal limits, or a specific driver IC.</p>
  </div>;
}

type PowerModel = 'mb102' | 'buck' | 'boost';
function PowerDrill() {
  const [model, setModel] = useState<PowerModel>('mb102');
  const [inputVoltage, setInputVoltage] = useState(9);
  const [target, setTarget] = useState<3.3 | 5>(5);
  const [duty, setDuty] = useState(0.5);
  const [load, setLoad] = useState(10);
  const [efficiency, setEfficiency] = useState(0.9);
  const mb = solveMb102({ inputVoltage, requestedOutput: target, loadResistance: load });
  const converter = solveBuck({ inputVoltage, duty, loadResistance: load, efficiency });
  const boost = solveBoost({ inputVoltage, duty, loadResistance: load, efficiency });
  const result = model === 'mb102' ? mb : model === 'buck' ? converter : boost;
  const outputCurrent = model === 'mb102' ? mb.current : model === 'buck' ? converter.outputCurrent : boost.outputCurrent;
  const inputCurrent = model === 'mb102' ? null : model === 'buck' ? converter.inputCurrent : boost.inputCurrent;
  return <div className="drill-content"><div className="drill-heading"><div><span className="eyebrow">EDUCATIONAL POWER MODULES</span><h3>Regulator, buck, or boost</h3><p>Explore explicit transfer equations and input-headroom limits.</p></div><Badge tone="accent">NOT VENDOR MODELS</Badge></div>
    <div className="drill-form-grid">
      <label className="drill-field wide">Power model<select aria-label="Power model" value={model} onChange={(event) => setModel(event.target.value as PowerModel)}><option value="mb102">MB102-style 3.3/5 V regulator</option><option value="buck">Generic buck converter</option><option value="boost">Generic boost converter</option></select></label>
      <label className="drill-field">Input voltage<input aria-label="Converter input voltage" type="number" min="0" max="24" step="0.1" value={inputVoltage} onChange={(event) => setInputVoltage(event.target.valueAsNumber)}/></label>
      <label className="drill-field">Load resistance<input aria-label="Converter load resistance" type="number" min="1" max="10000" step="1" value={load} onChange={(event) => setLoad(event.target.valueAsNumber)}/></label>
      {model === 'mb102' ? <label className="drill-field">Output selection<select aria-label="Regulator output" value={target} onChange={(event) => setTarget(Number(event.target.value) as 3.3 | 5)}><option value={5}>5 V</option><option value={3.3}>3.3 V</option></select></label> : <><label className="drill-field">Duty cycle <strong>{duty.toFixed(2)}</strong><input aria-label="Converter duty cycle" type="range" min="0" max={model === 'boost' ? '0.95' : '1'} step="0.01" value={duty} onChange={(event) => setDuty(event.target.valueAsNumber)}/></label><label className="drill-field">Efficiency<input aria-label="Converter efficiency" type="number" min="0.1" max="1" step="0.01" value={efficiency} onChange={(event) => setEfficiency(event.target.valueAsNumber)}/></label></>}
    </div>
    <div className="drill-readout motor-readout"><div><span>OUTPUT</span><strong>{result.outputVoltage.toFixed(3)} V</strong></div><div><span>OUTPUT CURRENT</span><strong>{outputCurrent.toFixed(4)} A</strong></div>{inputCurrent !== null && <div><span>INPUT CURRENT</span><strong>{inputCurrent.toFixed(4)} A</strong></div>}</div>
    <p className="drill-note">{model === 'mb102' ? mb.note : result.note} No switching ripple, regulation loop, thermal behavior, or manufacturer efficiency curve is claimed.</p>
  </div>;
}

function PcDrill() {
  const [selection, setSelection] = useState<PcSelection>({ ...DEFAULT_PC_SELECTION });
  const result = evaluatePcAssembly(selection);
  const patch = (key: keyof PcSelection, value: string) => setSelection((current) => ({ ...current, [key]: value }));
  return <div className="drill-content"><div className="drill-heading"><div><span className="eyebrow">PHYSICAL PC ASSEMBLY EXERCISE</span><h3>Compatibility before assembly</h3><p>Every selection must pass a visible compatibility check before the simulated POST result changes.</p></div><Badge tone={result.ready ? 'success' : 'warning'}>{result.ready ? 'COMPATIBLE' : 'CHECK REQUIRED'}</Badge></div>
    <div className="pc-selection-grid">{(Object.keys(PC_OPTIONS) as (keyof PcSelection)[]).map((key) => <label className="drill-field" key={key}>{key === 'motherboard' ? 'Motherboard' : key === 'cpu' ? 'Processor' : key === 'ram' ? 'Memory' : key === 'cooler' ? 'Cooler' : key === 'psu' ? 'Power supply' : key === 'case' ? 'Case' : key === 'gpu' ? 'Graphics' : 'Storage'}<select aria-label={`PC ${key}`} value={selection[key]} onChange={(event) => patch(key, event.target.value)}>{PC_OPTIONS[key].map((option) => <option key={option.id} value={option.id}>{option.label} · {option.detail}</option>)}</select></label>)}</div>
    <div className="pc-checklist">{result.checks.map((check) => <div key={check.id} className={check.passed ? 'passed' : 'failed'}><Icon name={check.passed ? 'check' : 'warning'} size={15}/><span><strong>{check.label}</strong><small>{check.detail}</small></span><b>{check.passed ? 'PASS' : 'FAIL'}</b></div>)}</div>
    <div className={`post-result ${result.ready ? 'ready' : ''}`} aria-live="polite"><span>SIMULATED POST</span><strong>{result.boot}</strong><small>This is a compatibility exercise, not an executed BIOS or physical computer.</small></div>
  </div>;
}

function CableDrill() {
  const [state, setState] = useState<CableState>({ ...INITIAL_CABLE_STATE, destinations: [...INITIAL_CABLE_STATE.destinations], open: [...INITIAL_CABLE_STATE.open], crimped: [...INITIAL_CABLE_STATE.crimped] });
  const result = evaluateCable(state);
  const patch = (index: number, value: Partial<CableState>) => setState((current) => ({ destinations: value.destinations ?? current.destinations, open: value.open ?? current.open, crimped: value.crimped ?? current.crimped }));
  const repair = (index: number) => setState((current) => repairCableWire(current, index));
  return <div className="drill-content"><div className="drill-heading"><div><span className="eyebrow">CABLE CONTINUITY REPAIR</span><h3>Diagnose and repair an RJ45 cable</h3><p>Wire destination, openness, and crimp state drive solver-backed continuity measurements.</p></div><Badge tone={result.passed ? 'success' : 'warning'}>{result.passed ? 'VERIFIED' : 'FAULTS FOUND'}</Badge></div>
    <div className="cable-table-wrap"><table className="cable-table"><thead><tr><th>Wire / color</th><th>Destination pin</th><th>Open</th><th>Crimped</th><th>Continuity</th><th>Action</th></tr></thead><tbody>{CABLE_COLORS.map((color, index) => { const reading = testCableWire(state, index); return <tr key={color}><th><span>{index + 1}</span>{color}</th><td><select aria-label={`Wire ${index + 1} destination`} value={state.destinations[index]} onChange={(event) => { const destinations = [...state.destinations]; destinations[index] = Number(event.target.value); patch(index, { destinations }); }}>{Array.from({ length: 8 }, (_, pin) => <option key={pin} value={pin}>Pin {pin + 1}</option>)}</select></td><td><input aria-label={`Wire ${index + 1} open`} type="checkbox" checked={state.open[index]} onChange={(event) => { const open = [...state.open]; open[index] = event.target.checked; patch(index, { open }); }}/></td><td><input aria-label={`Wire ${index + 1} crimped`} type="checkbox" checked={state.crimped[index]} onChange={(event) => { const crimped = [...state.crimped]; crimped[index] = event.target.checked; patch(index, { crimped }); }}/></td><td className={reading.connected ? 'text-success' : 'text-danger'}>{Number.isFinite(reading.value) ? `${reading.value.toFixed(2)} Ω` : 'OL'}</td><td><Button size="small" variant="subtle" onClick={() => repair(index)}>Repair wire {index + 1}</Button></td></tr>; })}</tbody></table></div>
    <div className="drill-actions"><Button variant="primary" icon="tester" onClick={() => { let next = state; for (let index = 0; index < CABLE_COLORS.length; index += 1) next = repairCableWire(next, index); setState(next); }}>Repair all detected faults</Button><Button variant="subtle" icon="reset" onClick={() => setState({ ...INITIAL_CABLE_STATE, destinations: [...INITIAL_CABLE_STATE.destinations], open: [...INITIAL_CABLE_STATE.open], crimped: [...INITIAL_CABLE_STATE.crimped] })}>Reset faults</Button><span className={result.passed ? 'text-success' : 'text-danger'}>{result.passed ? 'PASS · all eight destinations and continuity checks pass' : `${result.incorrect.length + result.open.length + result.uncrimped.length} repair checks remain`}</span></div>
    <p className="drill-note">The continuity model uses the shared measurement solver on each wire component. It teaches T568B pin order and basic inspection; it does not certify a physical cable, connector, or network link.</p>
  </div>;
}

export function ComponentDrills() {
  const [active, setActive] = useState<DrillId>('peripherals');
  return <div className="component-drills"><div className="lab-section-heading"><div><span className="eyebrow">COMPONENT DRILLS · LOCAL SIMULATION</span><h2>From peripherals to physical practice</h2><p>Use real state transitions and numerical checks for boards, sensors, displays, motors, power modules, PC assembly, and cable continuity.</p></div><Badge tone="accent">OFFLINE & BEHAVIORAL</Badge></div><div className="drill-layout"><nav className="drill-nav" aria-label="Component drill categories">{drills.map((item) => <button key={item.id} className={active === item.id ? 'active' : ''} onClick={() => setActive(item.id)}><Icon name={item.icon} size={16}/>{item.label}</button>)}</nav><section className="drill-panel">{active === 'peripherals' && <PeripheralDrill/>}{active === 'motor' && <MotorDrill/>}{active === 'switch' && <SwitchDrill/>}{active === 'power' && <PowerDrill/>}{active === 'pc' && <PcDrill/>}{active === 'cable' && <CableDrill/>}{active === 'tester' && <CableTesterBench/>}</section></div></div>;
}
