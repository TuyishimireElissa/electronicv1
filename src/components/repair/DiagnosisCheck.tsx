import { useEffect, useMemo, useState } from 'react';
import { evaluateDiagnosis, type DiagnosisEvaluation, type DiagnosisMethod } from '../../sim/diagnosis';
import { getComponentDefinition } from '../../sim/library';
import type { RepairMission } from '../../sim/types';
import { Badge, Button, Field } from '../ui';
import { Icon } from '../Icon';

interface Candidate { id: string; label: string }

export function DiagnosisCheck({ mission, evidence, referenceEvidence = [], onEvaluate }: {
  mission: RepairMission;
  evidence: number[];
  /** Fresh readings from the known-good reference for comparison. */
  referenceEvidence?: number[];
  onEvaluate: (result: DiagnosisEvaluation) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [method, setMethod] = useState<DiagnosisMethod>('measurement');
  const [reasoning, setReasoning] = useState('');
  const [result, setResult] = useState<DiagnosisEvaluation | null>(null);
  const candidates = useMemo<Candidate[]>(() => [
    ...mission.healthyCircuit.components.map((component) => ({
      id: `component:${component.id}`,
      label: `${component.refdes} · ${getComponentDefinition(component.type).name}`,
    })),
    ...mission.healthyCircuit.wires.map((wire) => ({
      id: `wire:${wire.id}`,
      label: `Joint ${wire.id} · ${wire.from.componentId}.${wire.from.pin} → ${wire.to.componentId}.${wire.to.pin}`,
    })),
  ], [mission]);
  useEffect(() => { setSelected([]); setReasoning(''); setResult(null); }, [mission]);
  const toggle = (id: string) => setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  const rmsEvidence = mission.verification.quantity === 'rms';
  const score = () => {
    const evaluation = evaluateDiagnosis(mission, { faultIds: selected, method, reasoning, evidence });
    setResult(evaluation);
    onEvaluate(evaluation);
  };
  return <section className="diagnosis-check" aria-label="Diagnosis quality check">
    <div className="diagnostic-heading"><span className="eyebrow">DIAGNOSIS QUALITY</span><h3>Form a hypothesis before repairing</h3></div>
    <p className="diagnosis-help">Select every suspect part or joint, attach probe evidence, and explain what you expect. A passing score requires all active faults and no false positives.</p>
    <details className="diagnosis-hint"><summary><Icon name="hint" size={13} />Diagnostic hint</summary><p>{rmsEvidence ? 'Capture several complete switching cycles and compare RMS with the known-good expectation.' : mission.verification.quantity === 'frequency' ? 'Acquire the output waveform and compare its period with the expected frequency.' : mission.verification.quantity === 'current' ? 'Compare the simulated branch current with the healthy reference; an open path should interrupt current.' : 'Measure the listed test point relative to its reference and compare the solved voltage with the healthy expectation.'} Change one suspect at a time and record why the reading supports or rejects it.</p><p>{mission.safetyNote}</p></details>
    <Field label={rmsEvidence ? 'Evidence from probes A / B · true RMS' : 'Evidence from probes A / B'} hint={evidence.some(Number.isFinite) ? rmsEvidence ? 'Faulty and known-good transient RMS readings attached' : 'Faulty and known-good simulator-backed readings attached' : 'Place probes and run a simulation first'}>
      <div className="diagnosis-evidence">{evidence.length ? evidence.map((value, index) => <span key={`faulty-${index}`}><b>{index === 0 ? 'A' : 'B'} faulty{rmsEvidence ? ' RMS' : ''}</b> {Number.isFinite(value) ? `${value.toFixed(4)} V` : '—'}</span>) : <span>No probe readings attached</span>}{referenceEvidence.map((value, index) => <span className="reference" key={`reference-${index}`}><b>{index === 0 ? 'A' : 'B'} known-good{rmsEvidence ? ' RMS' : ''}</b> {Number.isFinite(value) ? `${value.toFixed(4)} V` : '—'}</span>)}</div>
      <small className="diagnosis-reference-note">Known-good values come from a fresh simulation of the healthy reference; they do not reveal the injected fault.</small>
    </Field>
    <Field label="Diagnostic method">
      <select value={method} onChange={(event) => setMethod(event.target.value as DiagnosisMethod)}><option value="measurement">Measurement</option><option value="visual">Visual inspection</option><option value="both">Measurement + visual</option></select>
    </Field>
    <details className="diagnosis-candidates"><summary>List suspect parts and joints ({selected.length} selected)</summary><div>{candidates.map((candidate) => <label key={candidate.id}><input type="checkbox" checked={selected.includes(candidate.id)} onChange={() => toggle(candidate.id)} /><span>{candidate.label}</span></label>)}</div></details>
    <Field label="Your hypothesis" hint="Explain the fault and the reading you expect">
      <textarea value={reasoning} onChange={(event) => setReasoning(event.target.value)} placeholder="For example: the open joint should leave the output at…" rows={3} />
    </Field>
    <Button variant="subtle" icon="search" onClick={score}>Score diagnosis</Button>
    {result && <div className={`diagnosis-result ${result.passed ? 'passed' : 'failed'}`}><div><Badge tone={result.passed ? 'success' : 'warning'}>SCORE {result.score}/100</Badge><strong>{result.passed ? 'Diagnosis passed' : 'Keep diagnosing'}</strong></div><p>{result.feedback}</p><span>{result.identifiedFaultIds.length} identified · {result.missedFaultIds.length} missed · {result.falsePositiveIds.length} false positives</span></div>}
    <div className="diagnosis-footnote"><Icon name="info" size={13} />This local rubric scores your work; it does not reveal a hidden answer before you submit.</div>
  </section>;
}
