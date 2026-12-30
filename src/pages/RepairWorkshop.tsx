import { useEffect, useMemo, useState } from 'react';
import { useLab } from '../state/LabContext';
import { MISSIONS, MISSION_MAP } from '../data/missions';
import { simulateCircuit } from '../sim/solver';
import { verifyMission, type RepairVerification } from '../sim/repair';
import type { RepairMission } from '../sim/types';
import { DeviceIllustration } from '../components/repair/DeviceIllustration';
import { SolderingStation } from '../components/repair/SolderingStation';
import { Multimeter } from '../components/instruments/Multimeter';
import { Tutor } from '../components/Tutor';
import { Icon } from '../components/Icon';
import { Badge, Button, EmptyState } from '../components/ui';

export function RepairWorkshop() {
  const { missionId, startMission, exitMission, circuit, progress, completeMission, addXp, navigate, setProbeA, setProbeB, notify } = useLab();
  const [selectedId, setSelectedId] = useState(missionId ?? MISSIONS[0].id);
  const [solderingOpen, setSolderingOpen] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [verification, setVerification] = useState<RepairVerification | null>(null);
  const selected = MISSION_MAP[selectedId] ?? MISSIONS[0];
  useEffect(() => { if (!missionId) startMission(selected); }, []); // Open the first training board when entering the workshop.
  useEffect(() => { setVerification(null); setRevealed(false); }, [selectedId]);
  const activeSimulation = useMemo(() => {
    try { return simulateCircuit(circuit, { analysis: 'tran', duration: 0.005, maxPoints: 300 }); }
    catch { return null; }
  }, [circuit]);
  const selectMission = (mission: RepairMission) => { setSelectedId(mission.id); startMission(mission); };
  const verify = () => {
    const result = verifyMission(selected, circuit);
    setVerification(result);
    const attempts = (progress.missions[selected.id]?.attempts ?? 0) + 1;
    completeMission(selected.id, { attempts, lastAttempt: result.message, ...(result.passed ? { solved: true } : {}) });
    if (result.passed) {
      const alreadySolved = Boolean(progress.missions[selected.id]?.solved);
      if (!alreadySolved) { addXp(150, 'repair-ready'); notify('Repair verified. +150 XP', 'success'); }
      else notify('Repair verified again. No additional XP.', 'success');
    } else notify(result.message, 'error');
  };
  const setTestPoint = (componentId: string, pin: string, which: 'A' | 'B') => {
    if (which === 'A') setProbeA({ componentId, pin }); else setProbeB({ componentId, pin });
    notify(`Probe ${which} → ${componentId}.${pin}`, 'info');
  };
  const solvedCount = Object.values(progress.missions).filter((mission) => mission.solved).length;
  return <main className="page repair-page"><div className="page-heading compact-heading"><div><span className="eyebrow">VIRTUAL REPAIR WORKSHOP · LOW VOLTAGE</span><h1>Diagnose. Replace. Verify.</h1><p>Hidden faults change the circuit model. Use instruments and soldering actions to find and prove the repair.</p></div><div className="heading-actions"><Badge tone="success">{solvedCount}/{MISSIONS.length} solved</Badge><Button variant="subtle" icon="workshop" onClick={() => { exitMission(); navigate('workshop'); }}>Exit mission</Button></div></div><div className="repair-layout"><aside className="mission-list"><div className="mission-list-heading"><span className="eyebrow">MISSION BOARD</span><h2>Devices in for repair</h2></div>{MISSIONS.map((mission) => <button key={mission.id} className={`mission-card ${selected.id === mission.id ? 'active' : ''}`} onClick={() => selectMission(mission)}><span className="mission-card-icon"><Icon name={mission.device === 'Computer mouse' ? 'mouse' : mission.device === 'Keyboard' ? 'keyboard' : mission.device.includes('Speaker') || mission.device.includes('amplifier') ? 'speaker' : mission.device.includes('motor') ? 'motor' : mission.device.includes('USB') ? 'usb' : mission.device.includes('clock') ? 'clock' : mission.device.includes('Sensor') ? 'target' : mission.device.includes('lamp') ? 'lamp' : 'chip'} size={18} /></span><span><strong>{mission.device}</strong><small>{mission.title}</small></span>{progress.missions[mission.id]?.solved ? <Icon name="check" size={15} className="mission-solved" /> : <Badge tone={mission.difficulty === 'Beginner' ? 'success' : mission.difficulty === 'Intermediate' ? 'warning' : 'accent'}>{mission.difficulty[0]}</Badge>}</button>)}</aside><section className="repair-device-panel"><div className="repair-device-title"><div><span className="eyebrow">ACTIVE MISSION · {selected.difficulty.toUpperCase()}</span><h2>{selected.title}</h2><p>{selected.device}</p></div><Badge tone={revealed ? 'warning' : 'neutral'}>{revealed ? 'FAULT REVEALED' : 'FAULT HIDDEN'}</Badge></div><DeviceIllustration device={selected.device} circuit={circuit} onTestPoint={setTestPoint} /><div className="symptom-card"><Icon name="warning" size={18} /><div><span>REPORTED SYMPTOM</span><p>{selected.symptom}</p></div></div><div className="repair-device-actions"><Button variant="primary" icon="repair" onClick={() => setSolderingOpen(true)}>Open soldering station</Button><Button variant="subtle" icon="circuit" onClick={() => navigate('studio')}>Open in circuit studio</Button><Button variant="ghost" icon="hint" onClick={() => setRevealed((value) => !value)}>{revealed ? 'Hide fault' : 'Reveal fault (practice)'}</Button></div>{revealed && <div className="fault-reveal"><Icon name="info" size={15} /><span><strong>Injected fault:</strong> {selected.fault.description}</span></div>}</section><aside className="diagnostic-panel"><div className="diagnostic-heading"><span className="eyebrow">DIAGNOSTIC BENCH</span><h2>Test points & verification</h2></div><div className="diagnostic-instructions"><Icon name="meter" size={16} /><p>Use the A/B buttons on the board or in the multimeter to place probes. Compare the faulty reading with the known-good expectation.</p></div><Multimeter compact result={activeSimulation} /><div className="verification-card"><div className="verification-title"><Icon name="target" size={17} /><span>REPAIR VERIFICATION</span></div><p>Expected: {selected.verification.expected} {selected.verification.unit} · {selected.verification.quantity} at {selected.verification.componentId}{selected.verification.pin ? `.${selected.verification.pin}` : ''}</p><Button variant="primary" icon="play" className="full-width" onClick={verify}>Run repair verification</Button>{verification && <div className={`verification-result ${verification.passed ? 'passed' : 'failed'}`}><Icon name={verification.passed ? 'check' : 'warning'} size={17} /><div><strong>{verification.passed ? 'REPAIR VERIFIED' : 'NOT VERIFIED'}</strong><p>{verification.message}</p><span>Expected {Number.isFinite(verification.expected) ? verification.expected.toFixed(4) : '—'} · Actual {Number.isFinite(verification.actual) ? verification.actual.toFixed(4) : '—'} {selected.verification.unit}</span></div></div>}</div><div className="diagnostic-footnote"><Icon name="info" size={14} /><span>Active solver: {activeSimulation ? 'transient + DC data available' : 'waiting'}. Verification always runs a fresh simulation.</span></div></aside><div className="repair-tutor"><Tutor mission={selected} compact /></div></div>{solderingOpen && <SolderingStation mission={selected} onClose={() => setSolderingOpen(false)} onVerify={verify} />}</main>;
}
