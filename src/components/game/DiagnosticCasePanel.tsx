import { useEffect, useMemo, useState } from 'react';
import { useLab } from '../../state/LabContext';
import { caseUnlocked, DIAGNOSTIC_CASES, candidateFaultIds, caseBoard, captureTrace, gradeCase, gradeRequirement, readMeasurement, siteForTarget, verifyCaseRepair, type DiagnosticCase, type EvidenceRecord } from '../../game/diagnosticCases';
import { emptyCaseProgress, loadDiagnosticCaseStore, saveDiagnosticCaseStore, settleAward, type CaseProgress, type DiagnosticCaseStore } from '../../game/diagnosticCaseStorage';
import { playWorkshopCue } from '../../game/career';
import { examineSite, DEFAULT_VIEW, LIGHT_LABELS, LIGHT_MODES, MICROSCOPE_LIMITS, type LightMode, type MicroscopeView } from '../../lab/microscope';
import { simulateCircuit } from '../../sim/solver';
import type { DiagnosisMethod, DiagnosisEvaluation } from '../../sim/diagnosis';
import type { RepairVerification } from '../../sim/repair';
import type { EvidenceRequirement, MeasureSpec } from '../../data/diagnosticCases';
import type { Probe, SimulationResult } from '../../sim/types';
import { Multimeter } from '../instruments/Multimeter';
import { SolderingStation } from '../repair/SolderingStation';
import { Icon } from '../Icon';
import { Badge, Button } from '../ui';
import { WorkshopScene, type WorkshopStage, type WorkshopTool } from './WorkshopScene';

type Instrument = 'multimeter' | 'scope' | 'microscope' | 'solver';
const INSTRUMENT_LABELS: Record<Instrument, string> = { multimeter: 'Multimeter', scope: 'Scope', microscope: 'Microscope', solver: 'Solver' };
const METHOD_LABELS: Record<DiagnosisMethod, string> = { visual: 'Visual only', measurement: 'Measurement', both: 'Visual and measurement' };
const STEPS = ['Evidence', 'Diagnose', 'Repair', 'Paid'] as const;

type MeasuredSpec = Exclude<MeasureSpec, { instrument: 'microscope' } | { instrument: 'solver' }>;
const isMeasured = (spec: MeasureSpec): spec is MeasuredSpec => spec.instrument === 'multimeter' || spec.instrument === 'scope';
const unitOf = (spec: MeasureSpec) => spec.instrument === 'microscope' ? '' : spec.unit;
const probeLabel = (probe: Probe) => `${probe.componentId}.${probe.pin}`;
const formatValue = (value: number, unit: string) => Number.isFinite(value) ? `${Math.abs(value) >= 1000 ? value.toExponential(2) : value.toFixed(3)} ${unit}`.trim() : '—';

function upsertEvidence(list: EvidenceRecord[], entry: EvidenceRecord): EvidenceRecord[] {
  return [...list.filter((record) => record.requirementId !== entry.requirementId), entry];
}

/** The diagnostic case track: four repair cases, each graded from the solver, paid once. */
export function DiagnosticCasePanel() {
  const { circuit, updateCircuit, missionId, startMission, restartMission, setProbeA, setProbeB, probeA, probeB, profile, awardCareerRepair, addXp, completeMission, settings, notify } = useLab();
  const [store, setStore] = useState<DiagnosticCaseStore>(() => loadDiagnosticCaseStore());
  const [index, setIndex] = useState(() => {
    const current = DIAGNOSTIC_CASES.findIndex((item) => item.mission.id === missionId);
    return current >= 0 ? current : 0;
  });
  const [instrument, setInstrument] = useState<Instrument>('multimeter');
  const [stage, setStage] = useState<WorkshopStage>('intake');
  const [tool, setTool] = useState<WorkshopTool>('inspect');
  const [solderingOpen, setSolderingOpen] = useState(false);
  const [verification, setVerification] = useState<RepairVerification | null>(null);
  const [predictions, setPredictions] = useState<Record<string, string>>({});
  const [faultDraft, setFaultDraft] = useState<string[]>([]);
  const [methodDraft, setMethodDraft] = useState<DiagnosisMethod>('both');
  const [reasonDraft, setReasonDraft] = useState('');
  const [view, setView] = useState<MicroscopeView>(DEFAULT_VIEW);
  const [siteId, setSiteId] = useState<string | null>(null);
  const [observation, setObservation] = useState('Select a joint or body, pan the stage, then examine it.');
  const [scopeProbeKey, setScopeProbeKey] = useState('');
  const [confirmReload, setConfirmReload] = useState(false);

  const item: DiagnosticCase = DIAGNOSTIC_CASES[index];
  const paid = profile.completedOrders ?? [];
  const record: CaseProgress = store.records[item.def.id] ?? emptyCaseProgress();
  const alreadyPaid = record.awardedAt !== null || paid.includes(item.def.id);
  const board = useMemo(() => caseBoard(item), [item]);
  const grade = useMemo(
    () => gradeCase(item, record.evidence, record.diagnosis, record.verifiedAt !== null, alreadyPaid),
    [item, record.evidence, record.diagnosis, record.verifiedAt, alreadyPaid],
  );
  const liveSimulation = useMemo<SimulationResult | null>(() => {
    try { return simulateCircuit(circuit, { analysis: 'tran', duration: 0.005, maxPoints: 300 }); } catch { return null; }
  }, [circuit]);
  const liveValues = useMemo(() => item.def.requirements.map((requirement) => isMeasured(requirement.spec) ? readMeasurement(requirement.spec, circuit) : Number.NaN), [item, circuit]);
  const testProbes = item.mission.testPoints;
  const scopeProbe = testProbes.find((probe) => `${probe.componentId}.${probe.pin}` === scopeProbeKey) ?? testProbes[0];
  const trace = useMemo(() => scopeProbe ? captureTrace(circuit, scopeProbe) : { times: [], values: [] }, [circuit, scopeProbe]);
  const traceStats = useMemo(() => {
    const values = trace.values.filter(Number.isFinite);
    if (!values.length) return null;
    return { max: Math.max(...values), min: Math.min(...values), mean: values.reduce((sum, value) => sum + value, 0) / values.length };
  }, [trace]);

  // Opening a case resumes its own workspace: its repairs and evidence are kept, and the bench for other cases is saved, not replaced.
  // Keyed on the selected case only: a change of the active workspace from outside is followed by the sync effect below.
  useEffect(() => {
    if (missionId !== item.mission.id) startMission(item.mission, { mode: 'career' });
    setVerification(null);
    setStage('intake');
    setConfirmReload(false);
  }, [item.mission.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { saveDiagnosticCaseStore(store); }, [store]);
  useEffect(() => { setFaultDraft(record.diagnosis?.faultIds ?? []); setMethodDraft(record.diagnosis?.method ?? 'both'); setReasonDraft(record.diagnosis?.reasoning ?? ''); }, [item.def.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const updateRecord = (patch: (current: CaseProgress) => CaseProgress) => setStore((current) => ({
    ...current,
    records: { ...current.records, [item.def.id]: patch(current.records[item.def.id] ?? emptyCaseProgress()) },
  }));
  const now = () => new Date().toISOString();
  const requirementGrade = (requirement: EvidenceRequirement, entry: EvidenceRecord | undefined) => gradeRequirement(item, requirement, entry);
  const statusOf = (requirement: EvidenceRequirement) => grade.requirements.find((entry) => entry.requirementId === requirement.id);

  const resetLocalView = () => {
    setSolderingOpen(false);
    setPredictions({});
    setSiteId(null);
    setObservation('Select a joint or body, pan the stage, then examine it.');
    setInstrument('multimeter');
    setScopeProbeKey('');
    setView(DEFAULT_VIEW);
  };
  const selectCase = (next: number) => {
    setIndex(next);
    resetLocalView();
  };
  // The active workspace can change from outside this panel (Workspaces list). Follow it so the bench never shows another case's board.
  useEffect(() => {
    const current = DIAGNOSTIC_CASES.findIndex((candidate) => candidate.mission.id === missionId);
    if (current >= 0 && current !== index) { setIndex(current); resetLocalView(); }
  }, [missionId]); // eslint-disable-line react-hooks/exhaustive-deps
  const logReading = (requirement: EvidenceRequirement) => {
    if (!isMeasured(requirement.spec)) return;
    const value = readMeasurement(requirement.spec, circuit);
    const entry: EvidenceRecord = { requirementId: requirement.id, value: Number.isFinite(value) ? value : null, takenAt: now() };
    updateRecord((current) => ({ ...current, evidence: upsertEvidence(current.evidence, entry) }));
    const result = requirementGrade(requirement, entry);
    notify(result.message, result.status === 'accepted' ? 'success' : 'error');
    playWorkshopCue('probe', settings.sound);
  };
  const logPrediction = (requirement: EvidenceRequirement) => {
    const text = predictions[requirement.id] ?? '';
    const numeric = Number(text);
    const entry: EvidenceRecord = { requirementId: requirement.id, value: text.trim() !== '' && Number.isFinite(numeric) ? numeric : null, takenAt: now() };
    updateRecord((current) => ({ ...current, evidence: upsertEvidence(current.evidence, entry) }));
    const result = requirementGrade(requirement, entry);
    notify(result.message, result.status === 'accepted' ? 'success' : 'error');
  };
  const examine = (site: { id: string; label: string }) => {
    const result = examineSite(board, view, site.id);
    setObservation(result.outcome === 'defect-visible' ? result.observation : result.message);
    // Record the examination against any microscope requirement that targets this site.
    for (const requirement of item.def.requirements) {
      if (requirement.spec.instrument !== 'microscope') continue;
      const target = siteForTarget(board, item.mission, requirement.spec.target);
      if (target?.id !== site.id) continue;
      const entry: EvidenceRecord = { requirementId: requirement.id, value: null, siteId: site.id, view, takenAt: now() };
      updateRecord((current) => ({ ...current, evidence: upsertEvidence(current.evidence, entry) }));
      const check = requirementGrade(requirement, entry);
      notify(check.message, check.status === 'accepted' ? 'success' : 'error');
    }
    playWorkshopCue('probe', settings.sound);
  };
  const submitDiagnosis = () => {
    updateRecord((current) => ({ ...current, diagnosis: { faultIds: faultDraft, method: methodDraft, reasoning: reasonDraft.trim(), submittedAt: now() } }));
    notify('Diagnosis recorded. It is graded against the solver state of the faulty board.', 'info');
  };
  const verify = () => {
    if (alreadyPaid) { notify('This case is already paid. Its progress is saved.', 'info'); return; }
    if (!grade.evidenceComplete) { notify('Log every evidence item before verifying the repair.', 'error'); return; }
    if (!grade.diagnosisPassed) { notify('Submit a passing diagnosis before verifying the repair.', 'error'); return; }
    const result = verifyCaseRepair(item, circuit);
    setVerification(result);
    if (!result.passed) {
      updateRecord((current) => ({ ...current, attempts: current.attempts + 1 }));
      notify(result.message, 'error');
      return;
    }
    // Award once: the record and the profile are both checked before paying.
    const settled = settleAward(record, paid, item.def.id, now());
    updateRecord(() => settled.progress);
    if (settled.pay) {
      awardCareerRepair(item.def.id, item.def.credits);
      addXp(item.def.xp, `diagnostic-${item.def.id}`);
      completeMission(item.def.id, { attempts: settled.progress.attempts, lastAttempt: result.message, solved: true, verificationPassed: true, diagnosisPassed: true, diagnosisScore: grade.diagnosis?.score });
    }
    playWorkshopCue('success', settings.sound);
    notify(settled.pay ? `Repair verified. +${item.def.credits} fictional credits · +${item.def.xp} XP` : 'Repair verified. This case was already paid, so no new reward was added.', 'success');
  };
  const resetCase = () => {
    if (alreadyPaid) return;
    setConfirmReload(false);
    updateRecord((current) => ({ ...current, evidence: [], diagnosis: null, verifiedAt: null }));
    setVerification(null);
    // The edited board is archived in Workspaces, so only the evidence is cleared here.
    const result = restartMission(item.mission, { mode: 'career' });
    notify(result.archivedKey ? 'Faulty board reloaded and evidence cleared. Your edited board is kept in Workspaces.' : 'Faulty board reloaded. Earlier evidence was cleared.', 'info');
  };
  const onTestPoint = (componentId: string, pin: string, which: 'A' | 'B') => {
    if (which === 'A') setProbeA({ componentId, pin }); else setProbeB({ componentId, pin });
    setStage('diagnose');
    playWorkshopCue('probe', settings.sound);
  };
  const connectMeter = (requirement: EvidenceRequirement) => {
    if (requirement.spec.instrument !== 'multimeter') return;
    setProbeA(requirement.spec.a);
    setProbeB(requirement.spec.b);
    setInstrument('multimeter');
  };
  const stepIndex = grade.stage === 'complete' ? 3 : grade.stage === 'award' ? 2 : grade.stage === 'repair' ? 2 : grade.stage === 'diagnose' ? 1 : 0;
  const completedCount = DIAGNOSTIC_CASES.filter((candidate) => paid.includes(candidate.def.id)).length;
  const candidates = candidateFaultIds(item.mission);
  const selectedSite = board.sites.find((site) => site.id === siteId) ?? null;
  const instrumentTabs: Instrument[] = ['multimeter', 'scope', 'microscope', 'solver'];

  return <section className="case-track" aria-labelledby="case-track-title">
    <aside className="case-rail" aria-label="Case list">
      <div className="case-rail-heading"><span className="eyebrow">DIAGNOSTIC CASES</span><h2 id="case-track-title">Advanced repairs</h2><p>{completedCount} of {DIAGNOSTIC_CASES.length} cases paid. Cases open in order.</p></div>
      <ol className="case-list">
        {DIAGNOSTIC_CASES.map((candidate, candidateIndex) => {
          const isPaid = paid.includes(candidate.def.id);
          const open = caseUnlocked(candidateIndex, paid);
          const state = isPaid ? 'Paid' : open ? 'Open' : 'Locked';
          return <li key={candidate.def.id}>
            <button className={`case-card ${candidateIndex === index ? 'active' : ''}`} aria-current={candidateIndex === index ? 'true' : undefined} disabled={!open} onClick={() => selectCase(candidateIndex)}>
              <span className="case-number">{candidateIndex + 1}</span>
              <span className="case-card-text"><strong>{candidate.def.title}</strong><small>{candidate.def.difficulty} · {candidate.def.credits} credits</small></span>
              <Badge tone={isPaid ? 'success' : open ? 'accent' : 'neutral'}>{state}</Badge>
            </button>
          </li>;
        })}
      </ol>
    </aside>

    <div className="case-main">
      <header className="case-header">
        <div>
          <span className="eyebrow">CASE {index + 1} OF {DIAGNOSTIC_CASES.length} · {item.def.difficulty.toUpperCase()}</span>
          <h2>{item.def.title}</h2>
          <p className="case-customer">{item.def.customer} · {item.def.device}</p>
        </div>
        <div className="case-reward"><Icon name="award" size={18} /><span><small>PAYMENT</small><strong>{item.def.credits} credits · {item.def.xp} XP</strong></span></div>
      </header>
      <div className="symptom-card case-symptom"><Icon name="warning" size={18} /><div><span>REPORTED SYMPTOM</span><p>{item.def.symptom}</p></div></div>
      <ol className="case-stepper" aria-label="Case stages">
        {STEPS.map((label, stepNumber) => <li key={label} className={stepNumber < stepIndex ? 'done' : stepNumber === stepIndex ? 'current' : ''} aria-current={stepNumber === stepIndex ? 'step' : undefined}><span>{stepNumber + 1}</span>{label}</li>)}
      </ol>

      <div className="case-grid">
        <div className="case-bench">
          <div className="case-section-title"><Icon name="workshop" size={16} /><span>BENCH</span></div>
          <WorkshopScene device={item.def.device} displayName={item.def.device} circuit={circuit} stage={stage} onStageChange={setStage} tool={tool} onToolChange={setTool} onTestPoint={onTestPoint} probeA={probeA} probeB={probeB} onSoldering={() => setSolderingOpen(true)} />
          <div className="case-bench-actions">
            <Button variant="primary" icon="repair" onClick={() => setSolderingOpen(true)} disabled={alreadyPaid}>Open soldering station</Button>
            {confirmReload
              ? <div className="case-reset-confirm" role="group" aria-label="Confirm reload">
                  <p><strong>Reload the faulty board?</strong> This clears this case's evidence and diagnosis. Your edited board is kept as a recovered copy in Workspaces.</p>
                  <div className="case-bench-actions">
                    <Button variant="danger" icon="reset" onClick={resetCase}>Reload and clear evidence</Button>
                    <Button variant="ghost" onClick={() => setConfirmReload(false)}>Keep my repair</Button>
                  </div>
                </div>
              : <Button variant="subtle" icon="reset" onClick={() => setConfirmReload(true)} disabled={alreadyPaid}>Reload faulty board</Button>}
          </div>
          <p className="case-save-note"><Icon name="check" size={13} /> Saved automatically. Switching to another case keeps this board, its evidence, and any repair.</p>
          <p className="case-safety"><Icon name="info" size={14} /> {item.def.safetyNote}</p>
        </div>

        <div className="case-instruments">
          <div className="case-section-title"><Icon name="instrument" size={16} /><span>INSTRUMENTS</span></div>
          <div className="case-tabs" role="tablist" aria-label="Case instruments">
            {instrumentTabs.map((tab) => <button key={tab} role="tab" id={`case-tab-${tab}`} aria-selected={instrument === tab} aria-controls={`case-panel-${tab}`} tabIndex={instrument === tab ? 0 : -1} className={instrument === tab ? 'active' : ''} onClick={() => setInstrument(tab)}>{INSTRUMENT_LABELS[tab]}</button>)}
          </div>
          <div className="case-tabpanel" role="tabpanel" id={`case-panel-${instrument}`} aria-labelledby={`case-tab-${instrument}`}>
            {instrument === 'multimeter' && <div className="case-meter">
              <Multimeter compact result={liveSimulation} />
              <p className="case-hint">Place probes on the board or here. Evidence logs read the same solver values as this meter.</p>
            </div>}
            {instrument === 'scope' && <div className="case-scope">
              <label className="case-field">Channel
                <select value={scopeProbe ? probeLabel(scopeProbe) : ''} onChange={(event) => setScopeProbeKey(event.target.value)}>
                  {testProbes.map((probe) => <option key={probeLabel(probe)} value={probeLabel(probe)}>{probeLabel(probe)}</option>)}
                </select>
              </label>
              <CaseTrace times={trace.times} values={trace.values} label={scopeProbe ? `Trace at ${probeLabel(scopeProbe)}` : 'No channel'} />
              <dl className="case-readouts">
                <div><dt>Max</dt><dd>{traceStats ? formatValue(traceStats.max, 'V') : '—'}</dd></div>
                <div><dt>Min</dt><dd>{traceStats ? formatValue(traceStats.min, 'V') : '—'}</dd></div>
                <div><dt>Mean</dt><dd>{traceStats ? formatValue(traceStats.mean, 'V') : '—'}</dd></div>
                <div><dt>Vpp</dt><dd>{traceStats ? formatValue(traceStats.max - traceStats.min, 'V') : '—'}</dd></div>
              </dl>
            </div>}
            {instrument === 'microscope' && <CaseMicroscope board={board} view={view} onView={setView} selected={selectedSite} onSelect={(site) => { setSiteId(site.id); setObservation(`Selected ${site.label}. Pan and focus, then examine.`); }} onExamine={examine} observation={observation} />}
            {instrument === 'solver' && <div className="case-solver">
              <p className="case-hint">Predict the known-good value for each check from the schematic, then compare with the solver. Predictions are graded against the healthy board.</p>
              {item.def.requirements.filter((requirement) => requirement.spec.instrument === 'solver').map((requirement) => {
                const check = statusOf(requirement);
                const unit = unitOf(requirement.spec);
                return <div className="case-prediction" key={requirement.id}>
                  <label>{requirement.title}<span className="case-unit"> ({unit})</span>
                    <input inputMode="decimal" value={predictions[requirement.id] ?? ''} onChange={(event) => setPredictions((current) => ({ ...current, [requirement.id]: event.target.value }))} placeholder="Predicted value" />
                  </label>
                  <Button variant="subtle" size="small" onClick={() => logPrediction(requirement)}>Check prediction</Button>
                  {check && check.status !== 'missing' && <small className={check.status === 'accepted' ? 'text-success' : 'text-danger'}>{check.message}</small>}
                </div>;
              })}
            </div>}
          </div>
        </div>

        <div className="case-evidence">
          <div className="case-section-title"><Icon name="target" size={16} /><span>EVIDENCE</span></div>
          <ol className="case-evidence-list">
            {item.def.requirements.map((requirement, requirementIndex) => {
              const check = statusOf(requirement);
              const status = check?.status ?? 'missing';
              const spec = requirement.spec;
              const live = liveValues[requirementIndex];
              return <li key={requirement.id} className={`evidence-item evidence-${status}`}>
                <div className="evidence-title"><span className="evidence-instrument">{INSTRUMENT_LABELS[spec.instrument]}</span><strong>{requirement.title}</strong><Badge tone={status === 'accepted' ? 'success' : status === 'rejected' ? 'danger' : 'neutral'}>{status === 'accepted' ? 'Confirmed' : status === 'rejected' ? 'Rejected' : 'Open'}</Badge></div>
                <p>{requirement.prompt}</p>
                {isMeasured(spec) && <p className="evidence-live">Live reading: <strong>{formatValue(live, spec.unit)}</strong></p>}
                {check && check.message && status !== 'missing' && <p className={status === 'accepted' ? 'evidence-message text-success' : 'evidence-message text-danger'}>{check.message}</p>}
                <div className="evidence-actions">
                  {isMeasured(spec) && <>
                    <Button size="small" variant="primary" disabled={alreadyPaid} onClick={() => logReading(requirement)}>Log reading</Button>
                    {spec.instrument === 'multimeter' && <Button size="small" variant="ghost" onClick={() => connectMeter(requirement)}>Connect meter</Button>}
                    {spec.instrument === 'scope' && <Button size="small" variant="ghost" onClick={() => { setScopeProbeKey(probeLabel(spec.probe)); setInstrument('scope'); }}>Open scope</Button>}
                  </>}
                  {spec.instrument === 'microscope' && <Button size="small" variant="ghost" onClick={() => { const target = siteForTarget(board, item.mission, spec.target); if (target) setSiteId(target.id); setInstrument('microscope'); }}>Open microscope</Button>}
                  {spec.instrument === 'solver' && <Button size="small" variant="ghost" onClick={() => setInstrument('solver')}>Open solver</Button>}
                </div>
              </li>;
            })}
          </ol>
          <p className="case-hint">{grade.evidenceComplete ? 'All evidence is confirmed by the solver.' : 'Evidence must come from this board before any repair. A reading taken after the repair will be rejected.'}</p>
        </div>

        <div className="case-diagnosis">
          <div className="case-section-title"><Icon name="hint" size={16} /><span>DIAGNOSIS</span></div>
          <fieldset className="case-fault-picker">
            <legend>Which components or joints are faulty?</legend>
            <div className="case-checks">
              {candidates.map((candidate) => <label key={candidate.id} className="case-check"><input type="checkbox" checked={faultDraft.includes(candidate.id)} disabled={alreadyPaid} onChange={(event) => setFaultDraft((current) => event.target.checked ? [...current, candidate.id] : current.filter((id) => id !== candidate.id))} /> {candidate.label}</label>)}
            </div>
          </fieldset>
          <fieldset className="case-method">
            <legend>Evidence used</legend>
            {(Object.keys(METHOD_LABELS) as DiagnosisMethod[]).map((method) => <label key={method} className="case-check"><input type="radio" name="case-method" checked={methodDraft === method} disabled={alreadyPaid} onChange={() => setMethodDraft(method)} /> {METHOD_LABELS[method]}</label>)}
          </fieldset>
          <label className="case-field">Hypothesis
            <textarea rows={3} value={reasonDraft} disabled={alreadyPaid} onChange={(event) => setReasonDraft(event.target.value)} placeholder="Explain what the readings show and why this part or joint explains them." />
          </label>
          <Button variant="primary" icon="check" disabled={alreadyPaid || faultDraft.length === 0} onClick={submitDiagnosis}>Submit diagnosis</Button>
          {grade.diagnosis && <DiagnosisFeedback evaluation={grade.diagnosis} />}
        </div>

        <div className="case-repair">
          <div className="case-section-title"><Icon name="repair" size={16} /><span>REPAIR & PAYMENT</span></div>
          <p className="case-hint">Repair the live board with the soldering station, then verify. The solver checks the fault is cleared and the known-good target is met.</p>
          <Button variant="primary" icon="target" onClick={verify} disabled={alreadyPaid}>Verify repair</Button>
          {verification && <p className={verification.passed ? 'text-success' : 'text-danger'}>{verification.message}</p>}
          {alreadyPaid && <div className="payment-confirmation"><Icon name="award" size={18} /><div><strong>Case paid once</strong><p>+{item.def.credits} fictional credits · +{item.def.xp} XP · saved in your local career profile</p></div></div>}
          {record.attempts > 0 && !alreadyPaid && <p className="case-hint">Verification attempts: {record.attempts}</p>}
        </div>
      </div>
    </div>
    {solderingOpen && <SolderingStation mission={item.mission} onClose={() => setSolderingOpen(false)} onVerify={verify} />}
  </section>;
}

function DiagnosisFeedback({ evaluation }: { evaluation: DiagnosisEvaluation }) {
  return <div className={`case-feedback ${evaluation.passed ? 'passed' : ''}`} role="status">
    <strong>Score {evaluation.score}/100 · {evaluation.passed ? 'Passed' : 'Not yet'}</strong>
    <p>{evaluation.feedback}</p>
  </div>;
}

function CaseTrace({ times, values, label }: { times: number[]; values: number[]; label: string }) {
  const width = 320;
  const height = 120;
  if (!values.length) return <div className="case-trace empty">No trace</div>;
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = high - low || 1;
  const duration = times[times.length - 1] || 1;
  const points = values.map((value, sample) => `${((times[sample] ?? 0) / duration * (width - 8) + 4).toFixed(1)},${(height - 8 - (value - low) / span * (height - 16)).toFixed(1)}`).join(' ');
  return <figure className="case-trace">
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${label}, ${high.toFixed(2)} V maximum, ${low.toFixed(2)} V minimum`}>
      <rect x="0" y="0" width={width} height={height} className="trace-bg" />
      <polyline points={points} className="trace-line" />
    </svg>
    <figcaption>{label}</figcaption>
  </figure>;
}

function CaseMicroscope({ board, view, onView, selected, onSelect, onExamine, observation }: {
  board: ReturnType<typeof caseBoard>;
  view: MicroscopeView;
  onView: (view: MicroscopeView) => void;
  selected: { id: string; label: string } | null;
  onSelect: (site: { id: string; label: string }) => void;
  onExamine: (site: { id: string; label: string }) => void;
  observation: string;
}) {
  return <div className="case-microscope">
    <ul className="case-site-list" aria-label="Inspection sites">
      {board.sites.map((site) => <li key={site.id}><button aria-pressed={selected?.id === site.id} className={selected?.id === site.id ? 'active' : ''} onClick={() => onSelect(site)}>{site.label}</button></li>)}
    </ul>
    <div className="case-scope-controls">
      <label className="case-field">Magnification <span>×{view.zoom.toFixed(1)}</span>
        <input type="range" min={MICROSCOPE_LIMITS.zoomMin} max={MICROSCOPE_LIMITS.zoomMax} step={0.5} value={view.zoom} onChange={(event) => onView({ ...view, zoom: Number(event.target.value) })} />
      </label>
      <label className="case-field">Focus <span>{view.focus}</span>
        <input type="range" min={MICROSCOPE_LIMITS.focusMin} max={MICROSCOPE_LIMITS.focusMax} step={1} value={view.focus} onChange={(event) => onView({ ...view, focus: Number(event.target.value) })} />
      </label>
      <label className="case-field">Light
        <select value={view.light} onChange={(event) => onView({ ...view, light: event.target.value as LightMode })}>
          {LIGHT_MODES.map((mode) => <option key={mode} value={mode}>{LIGHT_LABELS[mode]}</option>)}
        </select>
      </label>
      <label className="case-field">Intensity <span>{view.intensity}%</span>
        <input type="range" min={MICROSCOPE_LIMITS.intensityMin} max={MICROSCOPE_LIMITS.intensityMax} step={5} value={view.intensity} onChange={(event) => onView({ ...view, intensity: Number(event.target.value) })} />
      </label>
    </div>
    <div className="case-scope-actions">
      <Button variant="subtle" size="small" onClick={() => { const site = selected ? board.sites.find((candidate) => candidate.id === selected.id) : undefined; if (site) onView({ ...view, centerX: site.x, centerY: site.y }); }} disabled={!selected}>Pan to site</Button>
      <Button variant="primary" size="small" onClick={() => selected && onExamine(selected)} disabled={!selected}>Examine site</Button>
    </div>
    <p className="case-observation" role="status">{observation}</p>
  </div>;
}

