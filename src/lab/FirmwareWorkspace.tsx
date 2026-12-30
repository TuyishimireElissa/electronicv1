import { useEffect, useRef, useState } from 'react';
import { useLab } from '../state/LabContext';
import { playWorkshopCue } from '../game/career';
import { Badge, Button } from '../components/ui';
import { Icon } from '../components/Icon';
import {
  DEFAULT_ENVIRONMENT, DEFAULT_FIRMWARE, FIRMWARE_CAPABILITIES, FIRMWARE_EXAMPLES, FirmwareMachine,
  runFirmwareSample, type EnvironmentalState, type FirmwareSnapshot,
} from './firmware';

const FIRMWARE_STORAGE_KEY = 'eml:professional-firmware-v1';
const initialSnapshot = (): FirmwareSnapshot => runFirmwareSample(DEFAULT_FIRMWARE, DEFAULT_ENVIRONMENT, 0);

interface FirmwareDraft { code: string; environment: EnvironmentalState }
function loadFirmwareDraft(): FirmwareDraft {
  try {
    const saved = localStorage.getItem(FIRMWARE_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as { code?: unknown; environment?: Partial<EnvironmentalState> };
      if (typeof parsed.code === 'string') {
        const environment = { ...DEFAULT_ENVIRONMENT };
        for (const key of ['temperatureC', 'humidityPct', 'distanceCm', 'pressureHpa', 'lightLux', 'loadKg'] as const) {
          const value = parsed.environment?.[key];
          if (typeof value === 'number' && Number.isFinite(value)) environment[key] = value;
        }
        if (typeof parsed.environment?.motion === 'boolean') environment.motion = parsed.environment.motion;
        return { code: parsed.code, environment };
      }
    }
  } catch { /* Invalid optional drafts fall back to the working example. */ }
  return { code: DEFAULT_FIRMWARE, environment: { ...DEFAULT_ENVIRONMENT } };
}
function safeSnapshot(code: string, environment: EnvironmentalState): FirmwareSnapshot {
  try { return runFirmwareSample(code, environment, 0); }
  catch { return initialSnapshot(); }
}

export function FirmwareWorkspace() {
  const { settings, updateSettings } = useLab();
  const [draft] = useState(loadFirmwareDraft);
  const [code, setCode] = useState(draft.code);
  const [environment, setEnvironment] = useState<EnvironmentalState>(draft.environment);
  const [snapshot, setSnapshot] = useState<FirmwareSnapshot>(() => safeSnapshot(draft.code, draft.environment));
  const [running, setRunning] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<string, string>>({});
  const machineRef = useRef<FirmwareMachine | null>(null);

  useEffect(() => {
    try { localStorage.setItem(FIRMWARE_STORAGE_KEY, JSON.stringify({ version: 1, code, environment })); } catch { /* The editor remains usable without storage. */ }
  }, [code, environment]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      const machine = machineRef.current;
      if (!machine) { setRunning(false); return; }
      const next = machine.stepLoop();
      setSnapshot(next);
      if (next.error) setRunning(false);
    }, 120);
    return () => window.clearInterval(timer);
  }, [running]);

  const start = () => {
    try {
      const machine = new FirmwareMachine(code, environment);
      const next = machine.runSetup();
      machineRef.current = machine;
      setSnapshot(next);
      setEditorError(next.error);
      setRunning(!next.error);
      playWorkshopCue(next.error ? 'error' : 'click', settings.sound);
    } catch (error) {
      setEditorError(error instanceof Error ? error.message : 'Firmware could not be parsed.');
      setRunning(false);
    }
  };
  const stop = () => setRunning(false);
  const reset = () => {
    setRunning(false);
    try {
      const machine = new FirmwareMachine(code, environment);
      const next = machine.runSetup();
      machineRef.current = machine;
      setSnapshot(next); setEditorError(next.error);
    } catch (error) { setEditorError(error instanceof Error ? error.message : 'Firmware could not be parsed.'); }
  };
  const chooseExample = (id: string) => {
    const example = FIRMWARE_EXAMPLES.find((candidate) => candidate.id === id);
    if (!example) return;
    setCode(example.code); setRunning(false); setEditorError(null); setFeedback({});
    machineRef.current = null;
    setSnapshot(runFirmwareSample(example.code, environment, 0));
  };
  const changeEnvironment = (patch: Partial<EnvironmentalState>) => {
    const next = { ...environment, ...patch };
    setEnvironment(next);
    if (machineRef.current) setSnapshot(machineRef.current.setEnvironmental(patch));
  };
  const clearSerial = () => { machineRef.current?.clearSerial(); setSnapshot(machineRef.current?.snapshot() ?? snapshot); };
  const checkExercise = (id: string) => {
    let passed = false;
    let message = '';
    if (id === 'blink') {
      passed = snapshot.timeMs > 0 && snapshot.serial.includes('LED on') && Object.keys(snapshot.digital).includes('13');
      message = passed ? 'Passed: the firmware changed D13 and produced timed serial events.' : 'Run the blink example and advance at least one loop first.';
    } else if (id === 'environment') {
      passed = snapshot.serial.includes('Temperature:') && snapshot.serial.includes('humidity:') && environment.temperatureC !== DEFAULT_ENVIRONMENT.temperatureC;
      message = passed ? 'Passed: controller output changed with the environmental controls.' : 'Run the environmental example, change temperature, and advance a loop.';
    } else if (id === 'pwm') {
      passed = snapshot.pwm['9'] !== undefined && snapshot.timeMs > 0;
      message = passed ? `Passed: D9 PWM is at ${snapshot.pwm['9']}/255 after simulated time.` : 'Run the PWM example and advance a loop.';
    } else if (id === 'distance') {
      passed = snapshot.serial.includes('Distance:') && environment.distanceCm !== DEFAULT_ENVIRONMENT.distanceCm;
      message = passed ? 'Passed: the distance control changed the controller-generated serial reading.' : 'Run the distance example, change Distance, and advance a loop.';
    } else {
      passed = snapshot.interruptCount > 0 && snapshot.digital['13'] === 1;
      message = passed ? 'Passed: the motion input dispatched the registered interrupt handler.' : 'Run the interrupt example, then enable Motion in environmental controls.';
    }
    setFeedback((current) => ({ ...current, [id]: `${passed ? 'PASS' : 'NOT YET'} · ${message}` }));
  };
  const numberControl = (key: keyof EnvironmentalState, label: string, min: number, max: number, step: number, unit: string) => <label className="environment-control"><span>{label}<small>{unit}</small></span><input type="number" min={min} max={max} step={step} value={environment[key] as number} onChange={(event) => changeEnvironment({ [key]: event.target.valueAsNumber })}/></label>;

  return <div className="firmware-workspace">
    <div className="lab-section-heading"><div><span className="eyebrow">EMBEDDED LAB · BEHAVIORAL FIRMWARE</span><h2>Arduino Uno R3 workbench</h2><p>Write a restricted Arduino-like program, run it locally, and observe real GPIO, PWM, timer, serial, and interrupt state.</p></div><Badge tone="accent">NOT BINARY EMULATION</Badge></div>
    <div className="firmware-notice"><Icon name="info" size={16}/><div><strong>Behavioral simulation, clearly labelled</strong><p>This interpreter does not execute compiled AVR/ARM/ESP32 firmware. Pin mappings and peripheral traces are educational models; exact vendor peripherals require real hardware or a validated emulator.</p></div><button onClick={() => updateSettings({ sound: !settings.sound })}>{settings.sound ? 'Sound on' : 'Sound off'}</button></div>
    <div className="firmware-layout">
      <section className="firmware-editor-panel"><div className="mini-panel-title"><span>CODE EDITOR</span><small>Uno R3 · 5 V behavioral map</small></div><div className="firmware-example-list">{FIRMWARE_EXAMPLES.map((example) => <button key={example.id} className={code === example.code ? 'active' : ''} onClick={() => chooseExample(example.id)}>{example.name}</button>)}</div><textarea aria-label="Firmware code" spellCheck={false} value={code} onChange={(event) => { setCode(event.target.value); setRunning(false); }} rows={24}/><div className="firmware-run-controls"><Button variant="primary" icon={running ? 'pause' : 'play'} onClick={running ? stop : start}>{running ? 'Pause firmware' : 'Run firmware'}</Button><Button variant="subtle" icon="reset" onClick={reset}>Reset</Button><span className={snapshot.error || editorError ? 'text-danger' : 'text-success'}>{running ? 'RUNNING' : snapshot.error || editorError ? 'ERROR' : 'READY'}</span></div>{(editorError || snapshot.error) && <p className="inline-error" role="alert">{editorError ?? snapshot.error}</p>}<details className="capability-details"><summary>Supported functions and limitations</summary><ul>{FIRMWARE_CAPABILITIES.map((capability) => <li key={capability}>{capability}</li>)}</ul></details></section>
      <section className="firmware-monitor-panel"><div className="mini-panel-title"><span>SERIAL MONITOR</span><small>{snapshot.baud || 9600} baud · simulated</small></div><pre className="serial-monitor" aria-label="Serial monitor">{snapshot.serial || 'No serial output yet. Run the firmware.'}</pre><button className="text-button" onClick={clearSerial}>Clear serial buffer</button><div className="firmware-time"><span>SIMULATED TIME</span><strong>{(snapshot.timeMs / 1000).toFixed(3)} s</strong><small>{snapshot.interruptCount} interrupts · {snapshot.events.length} events</small></div><div className="pin-state-grid">{Array.from({ length: 14 }, (_, pin) => <div key={pin} className={snapshot.digital[String(pin)] ? 'high' : ''}><span>D{pin}</span><strong>{snapshot.digital[String(pin)] ? 'HIGH' : 'LOW'}</strong>{snapshot.pwm[String(pin)] !== undefined && <small>PWM {snapshot.pwm[String(pin)]}</small>}</div>)}</div><div className="analog-pin-row">{['A0', 'A1', 'A2', 'A3', 'A4', 'A5'].map((pin) => <span key={pin}>{pin}<strong>{snapshot.analogInputs[pin] ?? 'env'}</strong></span>)}</div></section>
    </div>
    <div className="firmware-lower-grid">
      <section className="lab-mini-panel environmental-panel"><div className="mini-panel-title"><span>ENVIRONMENTAL CONTROLS</span><small>inputs → analogRead / interrupts</small></div><div className="environment-grid">{numberControl('temperatureC', 'Temperature', -40, 125, 1, '°C · A1 educational channel')}{numberControl('humidityPct', 'Humidity', 0, 100, 1, '% · A2')}{numberControl('distanceCm', 'Distance', 0, 100, 1, 'cm · A0')}{numberControl('pressureHpa', 'Pressure', 800, 1100, 0.01, 'hPa · catalogue peripheral')}{numberControl('lightLux', 'Light', 0, 1000, 10, 'lux · A3')}{numberControl('loadKg', 'Load', 0, 1, 0.01, 'kg · A4')}<label className="motion-control"><input type="checkbox" checked={environment.motion} onChange={(event) => changeEnvironment({ motion: event.target.checked })}/><span><strong>Motion input</strong><small>D2 rising-edge interrupt</small></span></label></div><p>These controls drive the behavioral analog channels. They are not calibrated DHT11/HC-SR04 measurements.</p></section>
      <section className="lab-mini-panel exercises-panel"><div className="mini-panel-title"><span>BEGINNER EXERCISES</span><small>checked against live state</small></div><div className="exercise-list">{[{ id: 'blink', title: 'Blink D13', text: 'Run Blink LED and advance a loop.' }, { id: 'environment', title: 'Read the environment', text: 'Change temperature after running the environmental example.' }, { id: 'pwm', title: 'Generate PWM', text: 'Run PWM and timer and advance a loop.' }, { id: 'interrupt', title: 'Handle motion', text: 'Run Motion interrupt, then enable Motion.' }, { id: 'distance', title: 'Read distance', text: 'Run HC-SR04-style distance, then change Distance.' }].map((exercise) => <div key={exercise.id}><div><strong>{exercise.title}</strong><p>{exercise.text}</p>{feedback[exercise.id] && <small className={feedback[exercise.id].startsWith('PASS') ? 'text-success' : 'text-danger'}>{feedback[exercise.id]}</small>}</div><Button size="small" variant="subtle" onClick={() => checkExercise(exercise.id)}>Check</Button></div>)}</div></section>
    </div>
    <section className="pin-map-panel"><div className="mini-panel-title"><span>UNO R3 BEHAVIORAL PIN MAP</span><small>verify exact board revision before hardware use</small></div><div className="pin-map-table"><span>Digital D0–D13</span><span>Analog A0–A5</span><span>PWM</span><span>Supply / logic</span><strong>5 V behavioral supply; D3, D5, D6, D9, D10, D11 support analogWrite</strong><strong>A0 distance · A1 temperature · A2 humidity · A3 light · A4 load · A5 motion</strong><strong>8-bit educational PWM values 0–255</strong><strong>Not a validated ATmega328P electrical model</strong></div></section>
  </div>;
}
