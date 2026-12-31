import { useMemo, useState } from 'react';
import './switchDrill.css';
import { Badge, Button } from '../components/ui';
import {
  SWITCH_CHALLENGE, SWITCH_DEVICE_PRESETS, challengeStatus, emptySwitchProgress, loadSwitchProgress, presetFor, recordChallengeAttempt,
  saveSwitchProgress, solveSwitchStage, type SwitchDevice, type SwitchStageInput,
} from './switchStage';

const DEFAULT_INPUT: SwitchStageInput = {
  device: 'npn-2n2222a', supplyVoltage: 5, loadResistance: 100, driveVoltage: 5, driveResistance: 4700, pressed: true,
};

const fmtA = (amps: number) => Math.abs(amps) >= 0.001 ? `${(amps * 1000).toFixed(2)} mA` : `${(amps * 1e6).toFixed(1)} µA`;

/** A small live schematic of the solved netlist. Colours follow the solved region; every value shown is the solver's reading. */
function SwitchSchematic({ input, region, bjt }: { input: SwitchStageInput; region: string; bjt: boolean }) {
  const on = region === 'saturated' || region === 'ohmic';
  const partial = region === 'active' || region === 'constant-current';
  const load = on ? '#6ee7b7' : partial ? '#f5bd62' : '#64748b';
  const label = '#cbd5e1';
  return <svg className="switch-schematic" viewBox="0 0 330 230" role="img" aria-label="Switching stage schematic with live values" data-region={region}>
    {/* supply rail and load */}
    <line x1="40" y1="20" x2="300" y2="20" stroke={label} strokeWidth="2"/>
    <text x="40" y="14" fill={label} fontSize="11">VCC +{input.supplyVoltage.toFixed(1)} V</text>
    <line x1="215" y1="20" x2="215" y2="46" stroke={load} strokeWidth="2"/>
    <rect x="203" y="46" width="24" height="58" fill="none" stroke={load} strokeWidth="2"/>
    <text x="236" y="80" fill={label} fontSize="11">RL {input.loadResistance} Ω</text>
    <line x1="215" y1="104" x2="215" y2="132" stroke={load} strokeWidth="2"/>
    {/* transistor or MOSFET, emitter/source to ground */}
    <circle cx="215" cy="152" r="20" fill="none" stroke={load} strokeWidth="2"/>
    <text x="242" y="156" fill={label} fontSize="11">Q1 {bjt ? 'NPN' : 'N-MOS'}</text>
    <line x1="215" y1="172" x2="215" y2="206" stroke={load} strokeWidth="2"/>
    {/* ground rail */}
    <line x1="40" y1="206" x2="300" y2="206" stroke={label} strokeWidth="2"/>
    <text x="40" y="222" fill={label} fontSize="11">GND (VIN −, VCC −)</text>
    {/* drive path: VIN, push button, base resistor, base node, pull-down */}
    <text x="40" y="40" fill={label} fontSize="11">VIN +{input.driveVoltage.toFixed(1)} V</text>
    <line x1="100" y1="40" x2="100" y2="60" stroke="#94a3b8" strokeWidth="2"/>
    <rect x="86" y="60" width="28" height="26" rx="3" fill="#0f172a" stroke={input.pressed ? '#6ee7b7' : '#94a3b8'} strokeWidth="2"/>
    <text x="18" y="76" fill={input.pressed ? '#6ee7b7' : '#94a3b8'} fontSize="11">{input.pressed ? 'S1 pressed' : 'S1 released'}</text>
    <line x1="100" y1="86" x2="100" y2="100" stroke="#94a3b8" strokeWidth="2"/>
    <rect x="88" y="100" width="24" height="34" fill="none" stroke="#94a3b8" strokeWidth="2"/>
    <text x="18" y="122" fill={label} fontSize="11">{bjt ? 'RB' : 'RG'} {input.driveResistance} Ω</text>
    <line x1="100" y1="134" x2="100" y2="152" stroke="#94a3b8" strokeWidth="2"/>
    <line x1="100" y1="152" x2="195" y2="152" stroke={load} strokeWidth="2"/>
    <line x1="150" y1="152" x2="150" y2="166" stroke="#94a3b8" strokeWidth="2"/>
    <rect x="138" y="166" width="24" height="24" fill="none" stroke="#94a3b8" strokeWidth="2"/>
    <text x="168" y="182" fill="#94a3b8" fontSize="10">RPD 10 kΩ</text>
    <line x1="150" y1="190" x2="150" y2="206" stroke="#94a3b8" strokeWidth="2"/>
  </svg>;
}

export function SwitchDrill() {
  const [input, setInput] = useState<SwitchStageInput>({ ...DEFAULT_INPUT });
  const [progress, setProgress] = useState(() => loadSwitchProgress());
  const [lastCheck, setLastCheck] = useState<string>('');
  const patch = (value: Partial<SwitchStageInput>) => setInput((current) => ({ ...current, ...value }));
  const result = useMemo(() => solveSwitchStage(input), [input]);
  const preset = presetFor(input.device);
  const bjt = preset.type === 'bjt-npn';
  const challenge = challengeStatus(result);

  const checkChallenge = () => {
    const next = recordChallengeAttempt(progress, result);
    setProgress(next);
    saveSwitchProgress(next);
    setLastCheck(challenge.note);
  };
  const resetProgress = () => {
    const cleared = emptySwitchProgress();
    setProgress(cleared);
    saveSwitchProgress(cleared);
    setLastCheck('Saved challenge progress cleared.');
  };

  return <div className="drill-content switch-drill">
    <div className="drill-heading"><div><span className="eyebrow">SOLVER-BACKED SWITCHING STAGE</span><h3>Transistor and MOSFET switch with a push button</h3><p>Change the drive and the load. The region, currents, and voltages come from the shared DC solver on this exact netlist.</p></div><Badge tone={result.region === 'off' ? 'warning' : 'success'}>{result.regionLabel.toUpperCase()}</Badge></div>
    <div className="switch-layout">
      <SwitchSchematic input={input} region={result.region} bjt={bjt}/>
      <div className="drill-form-grid switch-controls">
        <label className="drill-field">Device<select aria-label="Switch device" value={input.device} onChange={(event) => patch({ device: event.target.value as SwitchDevice })}>{SWITCH_DEVICE_PRESETS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select><small>{preset.note}</small></label>
        <label className="drill-field">Supply voltage<input aria-label="Switch supply voltage" type="number" min="0" max="24" step="0.1" value={input.supplyVoltage} onChange={(event) => patch({ supplyVoltage: event.target.valueAsNumber })}/></label>
        <label className="drill-field">Load resistance (Ω)<input aria-label="Switch load resistance" type="number" min="1" max="10000" step="1" value={input.loadResistance} onChange={(event) => patch({ loadResistance: event.target.valueAsNumber })}/><small>Stands in for an LED string or lamp; the load is resistive.</small></label>
        <label className="drill-field">Drive voltage<input aria-label="Switch drive voltage" type="number" min="0" max="12" step="0.1" value={input.driveVoltage} onChange={(event) => patch({ driveVoltage: event.target.valueAsNumber })}/></label>
        <label className="drill-field">{bjt ? 'Base' : 'Gate'} resistor (Ω)<input aria-label="Switch drive resistor" type="number" min="100" max="1000000" step="100" value={input.driveResistance} onChange={(event) => patch({ driveResistance: event.target.valueAsNumber })}/></label>
        <label className="drill-check"><input type="checkbox" aria-label="Push button pressed" checked={input.pressed} onChange={(event) => patch({ pressed: event.target.checked })}/><span>Push button pressed<small>RELEASED = PULL-DOWN HOLDS CONTROL LOW</small></span></label>
      </div>
    </div>
    <div className="drill-readout motor-readout switch-readout" aria-live="polite">
      <div><span>LOAD CURRENT</span><strong>{fmtA(result.loadCurrent)}</strong></div>
      <div><span>{bjt ? 'COLLECTOR' : 'DRAIN'} VOLTAGE</span><strong>{result.outputVoltage.toFixed(3)} V</strong></div>
      <div><span>{bjt ? 'V(CE)' : 'V(DS)'}</span><strong>{result.channelVoltage.toFixed(3)} V</strong></div>
      <div><span>{bjt ? 'V(BE)' : 'V(GS)'}</span><strong>{result.controlVoltage.toFixed(3)} V</strong></div>
      <div><span>{bjt ? 'BASE' : 'GATE'} CURRENT</span><strong>{fmtA(result.controlCurrent)}</strong></div>
      <div><span>DRIVE RESISTOR</span><strong>{fmtA(result.driveCurrent)}</strong></div>
    </div>
    <p className="drill-note switch-hint"><strong>Hint.</strong> {result.hint}</p>
    <div className="switch-challenge">
      <div><span className="eyebrow">ADVANCED CHALLENGE</span><strong>{SWITCH_CHALLENGE.title}</strong><small>{challenge.note}</small></div>
      <div className="drill-actions">
        <Button variant="primary" icon="check" disabled={!challenge.applicable} onClick={checkChallenge}>Check challenge</Button>
        <Button variant="subtle" icon="reset" onClick={resetProgress}>Clear saved progress</Button>
      </div>
      <p className="switch-progress" aria-live="polite">
        Saved: {progress.completed ? `completed · best ${progress.bestControlMicroamps?.toFixed(1)} µA base current` : 'not completed'} · {progress.attempts} attempt{progress.attempts === 1 ? '' : 's'}
      </p>
      {lastCheck && <p className="switch-progress">{lastCheck}</p>}
    </div>
    <p className="drill-note">Generic educational switching presets: the 2N2222A, 2N3904, and IRF3710 names describe the preset families only. The BJT uses a fixed current gain with an Early-voltage term; the MOSFET uses a square-law channel. Neither models switching speed, temperature limits, packages, or datasheet curves, and no physical transistor is tested.</p>
  </div>;
}
