import { useEffect, useMemo, useState } from 'react';
import { useLab } from '../state/LabContext';
import { MISSIONS, MISSION_MAP } from '../data/missions';
import { getPinVoltage, simulateCircuit } from '../sim/solver';
import { waveformMetrics } from '../sim/measurements';
import { randomizeMissionFault, verifyMission, type RepairVerification } from '../sim/repair';
import type { DiagnosisEvaluation } from '../sim/diagnosis';
import type { RepairMission } from '../sim/types';
import { DeviceIllustration } from '../components/repair/DeviceIllustration';
import { WorkshopScene, type WorkshopStage, type WorkshopTool } from '../components/game/WorkshopScene';
import { MouseRepairBench } from '../components/game/MouseRepairBench';
import { DiagnosticCasePanel } from '../components/game/DiagnosticCasePanel';
import { WorkspacePanel } from '../components/game/WorkspacePanel';
import { isMouseIndicatorMission } from '../game/mouseRepair';
import { caseById } from '../game/diagnosticCases';
import { rewardForMission, orderForMission, playWorkshopCue } from '../game/career';
import { SolderingStation } from '../components/repair/SolderingStation';
import { DiagnosisCheck } from '../components/repair/DiagnosisCheck';
import { Multimeter } from '../components/instruments/Multimeter';
import { Tutor } from '../components/Tutor';
import { Icon } from '../components/Icon';
import { Badge, Button, Modal } from '../components/ui';

export function RepairWorkshop() {
  const { missionId, activeMission: savedMission, missionMode, setMissionMode, startMission, restartMission, exitMission, circuit, updateCircuit, progress, completeMission, addXp, awardCareerRepair, profile, settings, navigate, probeA, probeB, setProbeA, setProbeB, notify } = useLab();
  const [selectedId, setSelectedId] = useState(missionId ?? MISSIONS[0].id);
  const [solderingOpen, setSolderingOpen] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [verification, setVerification] = useState<RepairVerification | null>(null);
  const [diagnosis, setDiagnosis] = useState<DiagnosisEvaluation | null>(null);
  const [stage, setStage] = useState<WorkshopStage>('intake');
  const [tool, setTool] = useState<WorkshopTool>('inspect');
  const [schematicOpen, setSchematicOpen] = useState(false);
  const [lastPayment, setLastPayment] = useState<{ credits: number; xp: number } | null>(null);
  const [track, setTrack] = useState<'missions' | 'cases'>('missions');
  const selected = MISSION_MAP[selectedId] ?? MISSIONS[0];
  const activeMission = savedMission?.id === selectedId ? savedMission : selected;

  useEffect(() => { if (!missionId) startMission(activeMission); }, []); // Open the first training board when entering the workshop.
  // The page follows the active board: a case board opens the case track, a repair board opens its mission on the mission board.
  useEffect(() => {
    if (!missionId) return;
    if (caseById(missionId)) setTrack('cases');
    else { setTrack('missions'); setSelectedId(missionId); }
  }, [missionId]);
  useEffect(() => { setVerification(null); setDiagnosis(null); setRevealed(false); setStage('intake'); setTool('inspect'); setSchematicOpen(false); setLastPayment(null); }, [selectedId]);

  const activeSimulation = useMemo(() => {
    try { return simulateCircuit(circuit, { analysis: 'tran', duration: 0.005, maxPoints: 300 }); }
    catch { return null; }
  }, [circuit]);
  const healthySimulation = useMemo(() => {
    try { return simulateCircuit(activeMission.healthyCircuit, { analysis: 'tran', duration: 0.005, maxPoints: 300 }); }
    catch { return null; }
  }, [activeMission]);
  const probeEvidence = useMemo(() => {
    const read = (result: ReturnType<typeof simulateCircuit> | null, sourceCircuit: typeof circuit) => [probeA, probeB].map((probe) => {
      if (!probe || !result) return Number.NaN;
      try {
        if (activeMission.verification.quantity === 'rms' && result.transient) {
          const key = `pin:${probe.componentId}:${probe.pin}`;
          return waveformMetrics(result.transient.times, result.transient.signals[key] ?? []).rms;
        }
        return getPinVoltage(result, sourceCircuit, probe);
      } catch { return Number.NaN; }
    });
    return { faulty: read(activeSimulation, circuit), reference: read(healthySimulation, activeMission.healthyCircuit) };
  }, [activeMission, activeSimulation, healthySimulation, circuit, probeA, probeB]);

  const selectMission = (mission: RepairMission) => {
    setSelectedId(mission.id);
    setDiagnosis(null);
    startMission(mission, { mode: missionMode });
  };
  const randomize = () => {
    const next = randomizeMissionFault(activeMission);
    setVerification(null);
    setDiagnosis(null);
    setRevealed(false);
    setLastPayment(null);
    completeMission(activeMission.id, { diagnosisScore: undefined, diagnosisPassed: undefined, verificationPassed: undefined });
    // A new fault starts a fresh board; any edits to the old one are kept in Workspaces.
    const result = restartMission(next, { mode: missionMode });
    notify(result.archivedKey ? 'New randomized fault loaded. Your edited board is kept in Workspaces.' : 'New randomized fault board loaded. Diagnose it from the instruments.', 'info');
  };
  const evaluate = (result: DiagnosisEvaluation) => {
    setDiagnosis(result);
    completeMission(activeMission.id, { diagnosisScore: result.score, diagnosisPassed: result.passed });
  };
  const verify = () => {
    const result = verifyMission(activeMission, circuit);
    setVerification(result);
    const attempts = (progress.missions[activeMission.id]?.attempts ?? 0) + 1;
    completeMission(activeMission.id, {
      attempts,
      lastAttempt: result.message,
      verificationPassed: result.passed,
      ...(diagnosis ? { diagnosisScore: diagnosis.score, diagnosisPassed: diagnosis.passed } : {}),
      ...(result.passed ? { solved: true } : {}),
    });
    if (result.passed) {
      const alreadySolved = Boolean(progress.missions[activeMission.id]?.solved);
      const orderAlreadyPaid = Boolean(profile.completedOrders?.includes(activeMission.id));
      let rewardMessage = alreadySolved ? 'No additional XP' : '+150 XP';
      if (!alreadySolved) addXp(150, 'repair-ready');
      let paymentCredits = 0;
      if (missionMode === 'career' && !orderAlreadyPaid) {
        paymentCredits = rewardForMission(activeMission);
        awardCareerRepair(activeMission.id, paymentCredits);
        rewardMessage += ` · +${paymentCredits} fictional credits`;
        playWorkshopCue('success', settings.sound);
      }
      setLastPayment(paymentCredits ? { credits: paymentCredits, xp: alreadySolved ? 0 : 150 } : null);
      setStage('test');
      notify(`Repair verified. ${rewardMessage}`, 'success');
    } else { setLastPayment(null); notify(result.message, 'error'); }
  };
  const setTestPoint = (componentId: string, pin: string, which: 'A' | 'B') => {
    if (which === 'A') setProbeA({ componentId, pin }); else setProbeB({ componentId, pin });
    setStage('diagnose');
    playWorkshopCue('probe', settings.sound);
    notify(`Probe ${which} → ${componentId}.${pin}`, 'info');
  };
  const toggleRevealed = () => {
    const next = !revealed;
    setRevealed(next);
    if (next) { setMissionMode('practice'); setVerification(null); setLastPayment(null); }
  };
  const solvedCount = Object.values(progress.missions).filter((mission) => mission.solved).length;
  const injectedFaults = [activeMission.fault, ...(activeMission.additionalFaults ?? [])];

  const openMissionTrack = () => {
    setTrack('missions');
    // Reload the selected mission so the bench never shows a case board under a mission title.
    if (missionId !== selected.id) startMission(selected, { mode: missionMode });
  };
  const trackSwitch = <div className="game-mode-switch track-switch" role="group" aria-label="Repair track">
    <button aria-pressed={track === 'missions'} className={track === 'missions' ? 'active' : ''} onClick={openMissionTrack}>Mission board</button>
    <button aria-pressed={track === 'cases'} className={track === 'cases' ? 'active' : ''} onClick={() => setTrack('cases')}>Diagnostic cases</button>
  </div>;

  if (track === 'cases') return <main className="page repair-page case-page">
    <div className="page-heading compact-heading"><div><span className="eyebrow">VIRTUAL REPAIR WORKSHOP · ADVANCED CASES</span><h1>Diagnose the evidence. Prove the repair.</h1><p>Each case is graded from the solver. Log readings from the meter, scope, microscope, and solver, submit a diagnosis, then verify the repair. Each case pays once.</p></div><div className="heading-actions">{trackSwitch}</div></div>
    <WorkspacePanel />
    <DiagnosticCasePanel />
  </main>;

  return <main className="page repair-page">
    <div className="page-heading compact-heading"><div><span className="eyebrow">VIRTUAL REPAIR WORKSHOP · LOW VOLTAGE</span><h1>Diagnose. Replace. Verify.</h1><p>Hidden faults change the circuit model. Use instruments, a scored hypothesis, and soldering actions to prove the repair.</p></div><div className="heading-actions">{trackSwitch}<Badge tone={missionMode === 'career' ? 'accent' : 'neutral'}>{missionMode === 'career' ? 'CUSTOMER ORDER' : 'FREE PRACTICE'}</Badge><Badge tone="success">{solvedCount}/{MISSIONS.length} solved</Badge><Button variant="ghost" icon={missionMode === 'career' ? 'play' : 'repair'} onClick={() => { const next = missionMode === 'career' ? 'practice' : 'career'; setMissionMode(next); setVerification(null); setLastPayment(null); notify(next === 'career' ? 'Customer order mode enabled. A verified repair can earn one payment.' : 'Practice mode enabled. Customer payment is disabled.', 'info'); }}>{missionMode === 'career' ? 'Switch to practice' : 'Switch to customer order'}</Button><Button variant="subtle" icon="thermal" onClick={() => navigate('thermal')}>Hot-air & microscope</Button><Button variant="subtle" icon="workshop" title="Your repair stays saved in Workspaces" onClick={() => { exitMission(); navigate('workshop'); }}>Exit to workshop</Button></div></div>
    <WorkspacePanel />
    <div className="repair-layout">
      <aside className="mission-list"><div className="mission-list-heading"><span className="eyebrow">MISSION BOARD</span><h2>Devices in for repair</h2></div>{MISSIONS.map((mission) => <button key={mission.id} className={`mission-card ${selected.id === mission.id ? 'active' : ''}`} onClick={() => selectMission(mission)}><span className="mission-card-icon"><Icon name={mission.device === 'Computer mouse' ? 'mouse' : mission.device === 'Keyboard' ? 'keyboard' : mission.device.includes('Speaker') || mission.device.includes('amplifier') ? 'speaker' : mission.device.includes('motor') ? 'motor' : mission.device.includes('USB') ? 'usb' : mission.device.includes('clock') ? 'clock' : mission.device.includes('Sensor') ? 'target' : mission.device.includes('lamp') ? 'lamp' : 'chip'} size={18} /></span><span><strong>{mission.device}</strong><small>{mission.title}</small></span>{progress.missions[mission.id]?.solved ? <Icon name="check" size={15} className="mission-solved" /> : <Badge tone={mission.difficulty === 'Beginner' ? 'success' : mission.difficulty === 'Intermediate' ? 'warning' : 'accent'}>{mission.difficulty[0]}</Badge>}</button>)}</aside>

      <section className="repair-device-panel">
        <div className="repair-device-title"><div><span className="eyebrow">ACTIVE MISSION · {activeMission.difficulty.toUpperCase()}</span><h2>{activeMission.title}</h2><p>{activeMission.device}</p></div><Badge tone={revealed ? 'warning' : 'neutral'}>{revealed ? 'FAULTS REVEALED' : 'FAULTS HIDDEN'}</Badge></div>
        {isMouseIndicatorMission(activeMission)
          ? <MouseRepairBench mission={activeMission} circuit={circuit} simulation={activeSimulation} stage={stage} onStageChange={setStage} tool={tool} onToolChange={setTool} probeA={probeA} probeB={probeB} onTestPoint={setTestPoint} onCircuitChange={updateCircuit} onSoldering={() => setSolderingOpen(true)} onSchematic={() => setSchematicOpen(true)} diagnosisPassed={Boolean(diagnosis?.passed)} verification={verification} showFault={revealed || Boolean(verification && !verification.passed)} displayName={orderForMission(activeMission.id)?.deviceLabel ?? activeMission.device} className="repair-scene" />
          : <WorkshopScene device={activeMission.device} displayName={orderForMission(activeMission.id)?.deviceLabel ?? activeMission.device} circuit={circuit} stage={stage} onStageChange={setStage} tool={tool} onToolChange={setTool} probeA={probeA} probeB={probeB} onTestPoint={setTestPoint} onSoldering={() => setSolderingOpen(true)} onSchematic={() => setSchematicOpen(true)} showFault={revealed || Boolean(verification && !verification.passed)} faults={[activeMission.fault, ...(activeMission.additionalFaults ?? [])]} className="repair-scene" />}
        <div className="symptom-card"><Icon name="warning" size={18} /><div><span>REPORTED SYMPTOM</span><p>{activeMission.symptom}</p></div></div>
        <div className="repair-device-actions"><Button variant="primary" icon="repair" onClick={() => setSolderingOpen(true)}>Open soldering station</Button><Button variant="subtle" icon="circuit" onClick={() => navigate('studio')}>Open in circuit studio</Button><Button variant="subtle" icon="reset" onClick={randomize}>New randomized fault</Button><Button variant="ghost" icon="hint" onClick={toggleRevealed}>{revealed ? 'Hide faults' : 'Reveal faults (practice)'}</Button></div>
        {revealed && <div className="fault-reveal"><Icon name="info" size={15} /><span><strong>Injected faults ({injectedFaults.length}):</strong> {injectedFaults.map((fault) => fault.description).join(' ')}</span></div>}
      </section>

      <aside className="diagnostic-panel">
        <div className="diagnostic-heading"><span className="eyebrow">DIAGNOSTIC BENCH</span><h2>Test points & verification</h2></div>
        <div className="diagnostic-instructions"><Icon name="meter" size={16} /><p>Use the A/B buttons on the board or in the multimeter to place probes. Compare the faulty reading with the known-good expectation.</p></div>
        <Multimeter compact result={activeSimulation} />
        <DiagnosisCheck mission={activeMission} evidence={probeEvidence.faulty} referenceEvidence={probeEvidence.reference} onEvaluate={evaluate} />
        <div className="verification-card"><div className="verification-title"><Icon name="target" size={17} /><span>REPAIR VERIFICATION</span></div><p>Expected: {activeMission.verification.expected} {activeMission.verification.unit} · {activeMission.verification.quantity} at {activeMission.verification.componentId}{activeMission.verification.pin ? `.${activeMission.verification.pin}` : ''}</p><Button variant="primary" icon="play" className="full-width" onClick={verify}>Run repair verification</Button>{verification && <div className={`verification-result ${verification.passed ? 'passed' : 'failed'}`}><Icon name={verification.passed ? 'check' : 'warning'} size={17} /><div><strong>{verification.passed ? 'REPAIR VERIFIED' : 'NOT VERIFIED'}</strong><p>{verification.message}</p><span>Faults remaining {verification.remainingFaults}/{verification.totalFaults} · Expected {Number.isFinite(verification.expected) ? verification.expected.toFixed(4) : '—'} · Actual {Number.isFinite(verification.actual) ? verification.actual.toFixed(4) : '—'} {activeMission.verification.unit}</span></div></div>}</div>
        {lastPayment && <div className="payment-confirmation"><Icon name="award" size={18}/><div><strong>Order complete · payment recorded</strong><p>+{lastPayment.credits} fictional credits{lastPayment.xp ? ` · +${lastPayment.xp} XP` : ''} · saved in your local career profile</p></div></div>}
        <div className="diagnostic-footnote"><Icon name="info" size={14} /><span>Active solver: {activeSimulation ? 'transient + DC data available' : 'waiting'}. Verification always runs a fresh simulation.</span></div>
      </aside>
      <div className="repair-tutor"><Tutor mission={activeMission} compact /></div>
    </div>
    {schematicOpen && <Modal title="Accessible schematic view" onClose={() => setSchematicOpen(false)} wide><p className="modal-intro">The schematic is the same live circuit used by the workbench and verification solver.</p><DeviceIllustration device={activeMission.device} circuit={circuit} onTestPoint={setTestPoint}/></Modal>}
    {solderingOpen && <SolderingStation mission={activeMission} onClose={() => setSolderingOpen(false)} onVerify={verify} />}
  </main>;
}
