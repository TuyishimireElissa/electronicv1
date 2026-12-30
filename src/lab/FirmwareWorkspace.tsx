import { useEffect, useRef, useState } from 'react';
import { useLab } from '../state/LabContext';
import { playWorkshopCue } from '../game/career';
import { Badge, Button } from '../components/ui';
import { Icon } from '../components/Icon';
import { BOARD_IDS, BOARD_PROFILES, boardDigitalLabel, isBoardId, type BoardId } from './boards';
import {
  DEFAULT_ENVIRONMENT, DEFAULT_FIRMWARE, FIRMWARE_CAPABILITIES, FIRMWARE_EXAMPLES, FirmwareMachine,
  runFirmwareSample, type EnvironmentalState, type FirmwareSnapshot,
} from './firmware';

const FIRMWARE_STORAGE_KEY = 'eml:professional-firmware-v1';
interface FirmwareDraft { code: string; environment: EnvironmentalState; boardId: BoardId }
function loadFirmwareDraft(): FirmwareDraft {
  try {
    const saved = localStorage.getItem(FIRMWARE_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as { code?: unknown; environment?: Partial<EnvironmentalState>; boardId?: unknown };
      if (typeof parsed.code === 'string') {
        const environment = { ...DEFAULT_ENVIRONMENT };
        for (const key of ['temperatureC', 'humidityPct', 'distanceCm', 'pressureHpa', 'lightLux', 'loadKg'] as const) {
          const value = parsed.environment?.[key];
          if (typeof value === 'number' && Number.isFinite(value)) environment[key] = value;
        }
        if (typeof parsed.environment?.motion === 'boolean') environment.motion = parsed.environment.motion;
        return { code: parsed.code, environment, boardId: isBoardId(parsed.boardId) ? parsed.boardId : 'uno' };
      }
    }
  } catch { /* Invalid optional drafts fall back to the working example. */ }
  return { code: DEFAULT_FIRMWARE, environment: { ...DEFAULT_ENVIRONMENT }, boardId: 'uno' };
}
function safeSnapshot(code: string, environment: EnvironmentalState, profile = BOARD_PROFILES.uno): FirmwareSnapshot {
  try { return runFirmwareSample(code, environment, 0, profile); }
  catch (error) {
    const fallback = runFirmwareSample(DEFAULT_FIRMWARE, environment, 0, profile);
    return { ...fallback, error: error instanceof Error ? error.message : 'Firmware could not be parsed.' };
  }
}

export function FirmwareWorkspace() {
  const { settings, updateSettings } = useLab();
  const [draft] = useState(loadFirmwareDraft);
  const [code, setCode] = useState(draft.code);
  const [environment, setEnvironment] = useState<EnvironmentalState>(draft.environment);
  const [boardId, setBoardId] = useState<BoardId>(draft.boardId);
  const profile = BOARD_PROFILES[boardId];
  const [snapshot, setSnapshot] = useState<FirmwareSnapshot>(() => safeSnapshot(draft.code, draft.environment, profile));
  const [running, setRunning] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<string, string>>({});
  const machineRef = useRef<FirmwareMachine | null>(null);

  useEffect(() => {
    try { localStorage.setItem(FIRMWARE_STORAGE_KEY, JSON.stringify({ version: 1, code, environment, boardId })); } catch { /* The editor remains usable without storage. */ }
  }, [code, environment, boardId]);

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
      const machine = new FirmwareMachine(code, environment, profile);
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
      const machine = new FirmwareMachine(code, environment, profile);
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
    setSnapshot(runFirmwareSample(example.code, environment, 0, profile));
  };
  const changeBoard = (next: BoardId) => {
    setBoardId(next);
    setRunning(false);
    machineRef.current = null;
    setFeedback({});
    const nextSnapshot = safeSnapshot(code, environment, BOARD_PROFILES[next]);
    setSnapshot(nextSnapshot);
    setEditorError(nextSnapshot.error);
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
      passed = snapshot.timeMs > 0 && snapshot.serial.includes('LED on') && Object.keys(snapshot.digital).length > 0 && !snapshot.error;
      message = passed ? 'Passed: the firmware changed a supported digital output and produced timed serial events.' : 'Run the blink example and advance at least one loop first.';
    } else if (id === 'environment') {
      passed = snapshot.serial.includes('Temperature:') && snapshot.serial.includes('humidity:') && environment.temperatureC !== DEFAULT_ENVIRONMENT.temperatureC;
      message = passed ? 'Passed: controller output changed with the environmental controls.' : 'Run the environmental example, change temperature, and advance a loop.';
    } else if (id === 'pwm') {
      passed = Object.keys(snapshot.pwm).length > 0 && snapshot.timeMs > 0 && !snapshot.error;
      message = passed ? `Passed: supported PWM output is at ${Object.values(snapshot.pwm).at(-1)}/255 after simulated time.` : 'Run the PWM example and advance a loop.';
    } else if (id === 'distance') {
      passed = snapshot.serial.includes('Distance:') && environment.distanceCm !== DEFAULT_ENVIRONMENT.distanceCm;
      message = passed ? 'Passed: the distance control changed the controller-generated serial reading.' : 'Run the distance example, change Distance, and advance a loop.';
    } else {
      passed = snapshot.interruptCount > 0 && Object.values(snapshot.digital).some((value) => value === 1) && !snapshot.error;
      message = passed ? 'Passed: the motion input dispatched the registered interrupt handler.' : 'Run the interrupt example, then enable Motion in environmental controls.';
    }
    setFeedback((current) => ({ ...current, [id]: `${passed ? 'PASS' : 'NOT YET'} · ${message}` }));
  };
  const numberControl = (key: keyof EnvironmentalState, label: string, min: number, max: number, step: number, unit: string) => <label className="environment-control"><span>{label}<small>{unit}</small></span><input type="number" min={min} max={max} step={step} value={environment[key] as number} onChange={(event) => changeEnvironment({ [key]: event.target.valueAsNumber })}/></label>;

  const sharedAdc = profile.family === 'ESP8266';
  const exerciseItems = [
    { id: 'blink', title: 'Blink output', text: 'Run Blink LED and advance a loop.' },
    ...(!sharedAdc ? [{ id: 'environment', title: 'Read the environment', text: 'Change temperature after running the environmental example.' }] : []),
    ...(profile.pwmPins.includes('9') ? [{ id: 'pwm', title: 'Generate PWM', text: 'Run PWM and timer and advance a loop.' }] : []),
    { id: 'interrupt', title: 'Handle motion', text: 'Run Motion interrupt, then enable Motion.' },
    { id: 'distance', title: 'Read distance', text: 'Run HC-SR04-style distance, then change Distance.' },
  ];
  return <div className="firmware-workspace">
    <div className="lab-section-heading"><div><span className="eyebrow">EMBEDDED LAB · BEHAVIORAL FIRMWARE</span><h2>{profile.name} workbench</h2><p>Write a restricted Arduino-like program, run it locally, and observe real GPIO, PWM, timer, serial, and interrupt state.</p></div><Badge tone="accent">NOT BINARY EMULATION</Badge></div>
    <div className="board-profile-selector"><label>Controller profile<select aria-label="Controller board profile" value={boardId} onChange={(event) => changeBoard(event.target.value as BoardId)}>{BOARD_IDS.map((id) => <option key={id} value={id}>{BOARD_PROFILES[id].name}</option>)}</select></label><div><strong>{profile.family} · {profile.logicVoltage} · {profile.adcBits}-bit educational ADC</strong><p>{profile.reference}</p></div></div>
    <div className="firmware-notice"><Icon name="info" size={16}/><div><strong>Behavioral simulation, clearly labelled</strong><p>This interpreter does not execute compiled AVR/ARM/ESP32 firmware. Pin mappings and peripheral traces are educational models; exact vendor peripherals require real hardware or a validated emulator.</p></div><button onClick={() => updateSettings({ sound: !settings.sound })}>{settings.sound ? 'Sound on' : 'Sound off'}</button></div>
    <div className="firmware-layout">
      <section className="firmware-editor-panel"><div className="mini-panel-title"><span>CODE EDITOR</span><small>{profile.name} · {profile.logicVoltage} behavioral map</small></div><div className="firmware-example-list">{FIRMWARE_EXAMPLES.map((example) => <button key={example.id} className={code === example.code ? 'active' : ''} disabled={(example.id === 'environment' && sharedAdc) || (example.id === 'pwm' && !profile.pwmPins.includes('9'))} title={(example.id === 'environment' && sharedAdc) || (example.id === 'pwm' && !profile.pwmPins.includes('9')) ? 'This example requires pins not available in the selected behavioral profile.' : undefined} onClick={() => chooseExample(example.id)}>{example.name}</button>)}</div><textarea aria-label="Firmware code" spellCheck={false} value={code} onChange={(event) => { setCode(event.target.value); setRunning(false); }} rows={24}/><div className="firmware-run-controls"><Button variant="primary" icon={running ? 'pause' : 'play'} onClick={running ? stop : start}>{running ? 'Pause firmware' : 'Run firmware'}</Button><Button variant="subtle" icon="reset" onClick={reset}>Reset</Button><span className={snapshot.error || editorError ? 'text-danger' : 'text-success'}>{running ? 'RUNNING' : snapshot.error || editorError ? 'ERROR' : 'READY'}</span></div>{(editorError || snapshot.error) && <p className="inline-error" role="alert">{editorError ?? snapshot.error}</p>}<details className="capability-details"><summary>Supported functions and limitations</summary><ul>{FIRMWARE_CAPABILITIES.map((capability) => <li key={capability}>{capability}</li>)}</ul></details></section>
      <section className="firmware-monitor-panel"><div className="mini-panel-title"><span>SERIAL MONITOR</span><small>{snapshot.baud || 9600} baud · simulated</small></div><pre className="serial-monitor" aria-label="Serial monitor">{snapshot.serial || 'No serial output yet. Run the firmware.'}</pre><button className="text-button" onClick={clearSerial}>Clear serial buffer</button><div className="firmware-time"><span>SIMULATED TIME</span><strong>{(snapshot.timeMs / 1000).toFixed(3)} s</strong><small>{snapshot.interruptCount} interrupts · {snapshot.events.length} events</small></div><div className="pin-state-grid">{profile.digitalPins.slice(0, 14).map((pin) => <div key={pin} className={snapshot.digital[pin] ? 'high' : ''}><span>{boardDigitalLabel(pin)}</span><strong>{snapshot.digital[pin] ? 'HIGH' : 'LOW'}</strong>{snapshot.pwm[pin] !== undefined && <small>PWM {snapshot.pwm[pin]}</small>}</div>)}</div><div className="analog-pin-row">{profile.analogPins.map((pin) => <span key={pin}>{pin}<strong>{snapshot.analogInputs[pin] ?? 'env'}</strong></span>)}</div><p className="pin-map-note">Showing {Math.min(14, profile.digitalPins.length)} of {profile.digitalPins.length} behavioral digital pins; the full profile is listed below.</p></section>
    </div>
    <div className="firmware-lower-grid">
      <section className="lab-mini-panel environmental-panel"><div className="mini-panel-title"><span>ENVIRONMENTAL CONTROLS</span><small>inputs → analogRead / interrupts</small></div><div className="environment-grid">{sharedAdc ? <>{numberControl('distanceCm', 'Distance', 0, 100, 1, `cm · ${profile.environmentalPins.distance} shared ADC`)}</> : <>{numberControl('temperatureC', 'Temperature', -40, 125, 1, `°C · ${profile.environmentalPins.temperature} educational channel`)}{numberControl('humidityPct', 'Humidity', 0, 100, 1, `% · ${profile.environmentalPins.humidity}`)}{numberControl('distanceCm', 'Distance', 0, 100, 1, `cm · ${profile.environmentalPins.distance}`)}{numberControl('lightLux', 'Light', 0, 1000, 10, `lux · ${profile.environmentalPins.light}`)}{numberControl('loadKg', 'Load', 0, 1, 0.01, `kg · ${profile.environmentalPins.load}`)}</>}<label className="motion-control"><input type="checkbox" checked={environment.motion} onChange={(event) => changeEnvironment({ motion: event.target.checked })}/><span><strong>Motion input</strong><small>{boardDigitalLabel(profile.motionPin)} rising-edge interrupt</small></span></label></div><p>{sharedAdc ? 'Only the distance A0 channel and the digital motion input are exposed on this shared-ADC profile. Temperature, humidity, light, load, and pressure are not independent simulated channels here.' : 'These controls drive the behavioral analog channels. They are not calibrated DHT11/HC-SR04 measurements. Pressure remains a planned catalogue model.'}</p></section>
      <section className="lab-mini-panel exercises-panel"><div className="mini-panel-title"><span>BEGINNER EXERCISES</span><small>checked against live state</small></div><div className="exercise-list">{exerciseItems.map((exercise) => <div key={exercise.id}><div><strong>{exercise.title}</strong><p>{exercise.text}</p>{feedback[exercise.id] && <small className={feedback[exercise.id].startsWith('PASS') ? 'text-success' : 'text-danger'}>{feedback[exercise.id]}</small>}</div><Button size="small" variant="subtle" onClick={() => checkExercise(exercise.id)}>Check</Button></div>)}</div></section>
    </div>
    <section className="pin-map-panel"><div className="mini-panel-title"><span>{profile.name.toUpperCase()} BEHAVIORAL PIN MAP</span><small>verify exact board revision before hardware use</small></div><div className="pin-map-table"><span>Digital ({profile.digitalPins.length} behavioral pins)</span><span>Analog aliases</span><span>PWM</span><span>Supply / ADC</span><strong>{profile.digitalPins.length > 20 ? `${boardDigitalLabel(profile.digitalPins[0] ?? '')}–${boardDigitalLabel(profile.digitalPins.at(-1) ?? '')}` : profile.digitalPins.map(boardDigitalLabel).join(', ')}</strong><strong>{profile.analogPins.join(', ')}</strong><strong>{profile.pwmPins.map(boardDigitalLabel).join(', ')}</strong><strong>{profile.logicVoltage}; {profile.adcBits}-bit educational ADC; firmware PWM is 0–255</strong></div><p className="pin-map-note">{profile.limitations}</p><details className="capability-details"><summary>Full behavioral digital map</summary><p>{profile.digitalPins.map(boardDigitalLabel).join(' · ')}</p></details></section>
  </div>;
}
