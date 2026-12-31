import { useState } from 'react';
import { Badge, Button } from '../components/ui';
import { FAULT_KIND_INFO, type FaultKind } from '../pcb/faults';
import { elementOptions, formatMeasurement, SIMULATED_LABEL } from '../pcb/inspect';
import type { PcbBoard } from '../pcb/model';
import type { PcbMeterMode } from '../pcb/measure';
import {
  LEARNING_MODES, METER_GUIDE, MISSIONS, STAGE_LABEL, STAGE_ORDER, SCORE_WEIGHTS, inspectedAreas, latestByCheck, missionById, symptomSupport, verificationStatus,
  type LearningMode, type MissionDef, type MissionStage, type PcbMissionRun,
} from '../pcb/missions';
import {
  acknowledgePcbMission, applyPcbMissionRepair, leavePcbMission, requestPcbMissionHint, setPcbMissionSupply,
  startPcbMission, submitPcbMissionDiagnosis, usePcbMissionStore, type MissionActionResult,
} from '../pcb/missionStore';

/**
 * The PCB fault mission flow: receive the board, inspect it, measure with the board meter, identify the fault,
 * repair it and verify recovery. The meter, the element inspector and the board solver are the workspace's own.
 * This panel only drives the mission state, and every change to the board goes through the mission rules.
 */

const now = () => new Date().toISOString();
const SAFETY_STAGE_ORDER: MissionStage[] = STAGE_ORDER.filter((stage) => stage !== 'complete');

function modeLabel(mode: LearningMode): string {
  return LEARNING_MODES.find((item) => item.id === mode)?.label ?? mode;
}

function readingText(reading: PcbMissionRun['readings'][number]): string {
  if (reading.mode === 'continuity') return reading.open ? 'open · no continuity' : 'connected · 0 Ω';
  if (reading.open) return 'open circuit';
  return reading.value === null ? '—' : formatMeasurement(reading.value, reading.unit);
}

export function PcbMissionPanel({ board, meterMode }: { board: PcbBoard; meterMode: PcbMeterMode }) {
  const store = usePcbMissionStore();
  const [notice, setNotice] = useState<string | null>(null);
  const [learningMode, setLearningMode] = useState<LearningMode>('beginner');
  const [hint, setHint] = useState<string | null>(null);

  const activeId = store.activeId;
  const mission = activeId ? missionById(activeId) : undefined;
  const run = activeId ? store.runs[activeId] : undefined;

  const report = (result: MissionActionResult) => setNotice(result.message);
  const note = (result: MissionActionResult & { hint?: string }) => {
    setNotice(result.message);
    if (result.hint) setHint(result.hint);
  };

  if (!mission || !run) {
    return <section className="pcb-panel pcb-missions" aria-label="PCB fault missions">
      <div className="pcb-mission-head">
        <div>
          <span className="eyebrow">PCB FAULT MISSIONS · SIMULATED BOARD</span>
          <h3>Receive a faulty board and repair it</h3>
          <p className="pcb-note">Each mission gives you a board that has a hidden fault. You inspect it, measure it with the board meter, identify the fault, repair it in the model and verify that it works again. The score uses your evidence.</p>
        </div>
        <Badge tone="accent">{SIMULATED_LABEL}</Badge>
      </div>
      {notice && <div className="pcb-notice" role="status">{notice}</div>}
      <fieldset className="pcb-mode-group">
        <legend>Learning mode</legend>
        {LEARNING_MODES.map((item) => <label key={item.id} className="pcb-mode-option">
          <input type="radio" name="pcb-learning-mode" value={item.id} checked={learningMode === item.id} onChange={() => setLearningMode(item.id)} />
          <span><strong>{item.label}</strong><small>{item.summary}</small></span>
        </label>)}
      </fieldset>
      <ul className="pcb-mission-list" aria-label="Missions">
        {MISSIONS.map((item) => {
          const saved = store.runs[item.id];
          const best = store.history[item.id];
          return <li key={item.id} className="pcb-mission-card" data-mission={item.id}>
            <div>
              <strong>{item.title}</strong>
              <p className="pcb-note">{item.summary}</p>
              <small>Board: {item.boardName} · Hidden fault · {item.inspectionAreas.length} inspection areas · {item.checks.length} checks</small>
              {best?.bestScore !== null && best?.bestScore !== undefined && <small> · Best score {best.bestScore} / 100</small>}
            </div>
            <div className="pcb-probe-row">
              {saved?.status === 'paused' && <Button size="small" onClick={() => report(startPcbMission(item.id, saved.mode, now()))}>Resume ({modeLabel(saved.mode)})</Button>}
              {saved?.status === 'complete'
                ? <Button size="small" variant="ghost" onClick={() => report(startPcbMission(item.id, learningMode, now(), { newAttempt: true }))}>Start a new attempt</Button>
                : <Button size="small" onClick={() => report(startPcbMission(item.id, learningMode, now()))} disabled={saved?.status === 'paused'}>Start mission ({modeLabel(learningMode)})</Button>}
            </div>
          </li>;
        })}
      </ul>
      <p className="pcb-note">Starting a mission sets the bench board aside. It returns unchanged when you leave the mission, and the mission keeps its progress until you finish or start a new attempt.</p>
    </section>;
  }

  return <ActiveMission mission={mission} run={run} board={board} meterMode={meterMode} notice={notice} setNotice={setNotice} hint={hint} setHint={setHint} onResult={note} onReport={report} />;
}

interface ActiveProps {
  mission: MissionDef;
  run: PcbMissionRun;
  board: PcbBoard;
  meterMode: PcbMeterMode;
  notice: string | null;
  setNotice: (text: string | null) => void;
  hint: string | null;
  setHint: (text: string | null) => void;
  onResult: (result: MissionActionResult & { hint?: string }) => void;
  onReport: (result: MissionActionResult) => void;
}

function ActiveMission({ mission, run, board, meterMode, notice, setNotice, hint, setHint, onResult, onReport }: ActiveProps) {
  const [acknowledged, setAcknowledged] = useState<boolean[]>(mission.safetyChecklist.map(() => false));
  const [diagKind, setDiagKind] = useState<FaultKind | ''>('');
  const [diagElement, setDiagElement] = useState('');
  const [repairKind, setRepairKind] = useState<FaultKind | ''>('');
  const [repairElement, setRepairElement] = useState('');
  const options = elementOptions(board);
  const stageIndex = SAFETY_STAGE_ORDER.indexOf(run.stage);
  const complete = run.status === 'complete';
  const areas = inspectedAreas(mission, run);
  const beginner = run.mode === 'beginner';
  const hintLimit = run.mode === 'independent' ? 0 : run.mode === 'assessment' ? 1 : null;
  const hintsLeft = hintLimit === null ? null : Math.max(0, hintLimit - run.hintsUsed);
  const verify = verificationStatus(mission, run);
  const verifyLatest = latestByCheck(run.readings, 'verification');
  const symptoms = symptomSupport(mission, run);
  const symptomTotal = mission.checks.filter((check) => check.symptom && check.phase === 'diagnostic').length;
  const repairHistory = run.repairs;

  const leave = () => onReport(leavePcbMission(now()));

  return <section className="pcb-panel pcb-missions pcb-mission-active" aria-label="Active PCB mission">
    <div className="pcb-mission-head">
      <div>
        <span className="eyebrow">MISSION · {modeLabel(run.mode).toUpperCase()} · ATTEMPT {run.attempt}</span>
        <h3>{mission.title}</h3>
        <p className="pcb-note">Board: {mission.boardName}. Hidden fault: the board is not labelled. Work from the evidence.</p>
      </div>
      <div className="pcb-probe-row">
        <Button size="small" variant="ghost" onClick={leave}>{complete ? 'Close mission' : 'Leave (progress saved)'}</Button>
      </div>
    </div>

    <ol className="pcb-stepper" aria-label="Mission stages">
      {SAFETY_STAGE_ORDER.map((stage, index) => {
        const done = complete || index < stageIndex;
        const current = !complete && index === stageIndex;
        return <li key={stage} data-stage={stage} className={done ? 'done' : current ? 'current' : ''} aria-current={current ? 'step' : undefined}>
          {done ? '✓ ' : ''}{STAGE_LABEL[stage]}
        </li>;
      })}
    </ol>

    {notice && <div className="pcb-notice" role="status">{notice}</div>}
    {hint && <div className="pcb-hint" role="note"><strong>Hint:</strong> {hint}</div>}

    {run.stage === 'receive' && <div className="pcb-stage-body">
      <h4>A · The assignment</h4>
      <dl className="pcb-facts pcb-assignment">
        <dt>Identification</dt><dd>{mission.assignment.identification}</dd>
        <dt>Description</dt><dd>{mission.assignment.description}</dd>
        <dt>Reported problem</dt><dd>{mission.assignment.reportedProblem}</dd>
        <dt>Symptoms</dt><dd><ul>{mission.assignment.symptoms.map((item) => <li key={item}>{item}</li>)}</ul></dd>
        <dt>Operating conditions</dt><dd><ul>{mission.assignment.operatingConditions.map((item) => <li key={item}>{item}</li>)}</ul></dd>
        <dt>Design data</dt><dd><ul>{mission.assignment.designData.map((item) => <li key={item}>{item}</li>)}</ul></dd>
        <dt>Tools</dt><dd><ul>{mission.assignment.tools.map((item) => <li key={item}>{item}</li>)}</ul></dd>
        <dt>Safety</dt><dd><ul>{mission.assignment.safety.map((item) => <li key={item}>{item}</li>)}</ul></dd>
        <dt>Objectives</dt><dd><ul>{mission.assignment.objectives.map((item) => <li key={item}>{item}</li>)}</ul></dd>
        <dt>Expected outcome</dt><dd>{mission.assignment.expectedOutcome}</dd>
      </dl>
      <fieldset className="pcb-checklist">
        <legend>Safety checklist</legend>
        {mission.safetyChecklist.map((item, index) => <label key={item} className="pcb-check">
          <input type="checkbox" checked={acknowledged[index]} onChange={(event) => setAcknowledged(acknowledged.map((value, at) => (at === index ? event.target.checked : value)))} /> {item}
        </label>)}
      </fieldset>
      <div className="pcb-probe-row">
        <Button onClick={() => onResult(acknowledgePcbMission(acknowledged.every(Boolean), now()))}>Accept the assignment</Button>
        {hintLimit !== 0 && <Button variant="ghost" onClick={() => onResult(requestPcbMissionHint(now()))} disabled={hintsLeft === 0}>Hint{hintsLeft === null ? '' : ` (${hintsLeft} left)`}</Button>}
      </div>
    </div>}

    {run.stage !== 'receive' && <>
      <div className="pcb-stage-body">
        <h4>B · Inspection</h4>
        <p className="pcb-note">Select a part, pad, track or via on the board, or in the element list, to inspect it. Inspection covers what can be seen and where the copper goes. A visual check cannot show whether copper conducts.</p>
        <ul className="pcb-inspection-list" aria-label="Inspection areas">
          {mission.inspectionAreas.map((area) => {
            const done = areas.some((item) => item.id === area.id);
            return <li key={area.id} data-area={area.id} className={done ? 'done' : ''}>{done ? '✓' : '○'} {area.label}</li>;
          })}
        </ul>
        <p className="pcb-note">{areas.length} of {mission.inspectionAreas.length} inspection areas examined.</p>
      </div>

      <div className="pcb-stage-body">
        <h4>Supply and isolation</h4>
        <p className="pcb-note">{run.supplyConnected ? 'Supply J1 is connected: the board is powered at 5 V.' : 'Supply J1 is disconnected: the board is unpowered. Voltage and current read zero.'}</p>
        {beginner && <p className="pcb-note">Resistance, continuity and diode readings need the supply disconnected. The meter refuses them on a powered board, and a refused reading is counted.</p>}
        <div className="pcb-probe-row">
          <Button size="small" variant={run.supplyConnected ? 'ghost' : 'primary'} disabled={complete} onClick={() => onResult(setPcbMissionSupply(!run.supplyConnected, now()))}>
            {run.supplyConnected ? 'Disconnect supply (J1)' : 'Connect supply (J1)'}
          </Button>
        </div>
        {beginner && <p className="pcb-tool-guide" data-testid="meter-guide"><strong>{meterMode === 'dcv' ? 'DC volts' : meterMode === 'resistance' ? 'Resistance' : meterMode === 'continuity' ? 'Continuity' : meterMode === 'diode' ? 'Diode' : 'DC current'}:</strong> {METER_GUIDE[meterMode]}</p>}
        <p className="pcb-note">Readings: {run.readings.length} recorded · {run.refusals} refused. Record a reading with the board meter below.</p>
        {run.readings.length > 0 && <ol className="pcb-reading-log" aria-label="Recorded readings">
          {run.readings.slice(-12).map((reading) => <li key={reading.id} data-reading={reading.id}>
            <span>{reading.id}</span> {reading.mode} · {reading.a} ↔ {reading.b} · {readingText(reading)}{reading.phase === 'verification' && reading.matched !== null ? ` · ${reading.matched ? 'matches' : 'does not match yet'}` : ''}
          </li>)}
        </ol>}
      </div>

      {(run.stage === 'diagnose' || run.stage === 'repair' || run.stage === 'verify' || complete) && <div className="pcb-stage-body">
        <h4>C–D · Identify the fault</h4>
        {run.diagnoses.length > 0 && <ul className="pcb-attempt-log" aria-label="Diagnosis attempts">
          {run.diagnoses.map((item) => <li key={item.at + item.elementId}>{FAULT_KIND_INFO[item.kind].label} at {item.elementId}: {item.correct ? 'accepted' : 'not accepted'}</li>)}
        </ul>}
        {beginner && run.stage === 'diagnose' && <p className="pcb-note">Name the kind of failure and the element it affects. Your readings must support the diagnosis.</p>}
        {beginner && run.stage === 'diagnose' && <p className="pcb-note">Symptom readings that support a diagnosis so far: {symptoms} of {symptomTotal}.</p>}
        {run.stage === 'diagnose' && <form className="pcb-form" onSubmit={(event) => { event.preventDefault(); if (diagKind && diagElement) onResult(submitPcbMissionDiagnosis(diagKind, diagElement, now())); else setNotice('Choose the kind of failure and the element first.'); }}>
          <label className="pcb-field">Kind of failure
            <select aria-label="Diagnosed kind of failure" value={diagKind} onChange={(event) => setDiagKind(event.target.value as FaultKind | '')}>
              <option value="">Choose</option>
              {(Object.keys(FAULT_KIND_INFO) as FaultKind[]).map((kind) => <option key={kind} value={kind}>{FAULT_KIND_INFO[kind].label}</option>)}
            </select>
          </label>
          <label className="pcb-field">Element
            <select aria-label="Diagnosed element" value={diagElement} onChange={(event) => setDiagElement(event.target.value)}>
              <option value="">Choose</option>
              {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </label>
          <Button type="submit" size="small">Submit diagnosis</Button>
        </form>}
        {run.stage !== 'diagnose' && <p className="pcb-note">The diagnosis is accepted. Continue with the repair.</p>}
      </div>}

      {(run.stage === 'repair' || run.stage === 'verify' || complete) && <div className="pcb-stage-body">
        <h4>E · Repair</h4>
        {repairHistory.length > 0 && <ul className="pcb-attempt-log" aria-label="Repair attempts">
          {repairHistory.map((item) => <li key={item.at + item.elementId} className={item.ok ? 'ok' : 'failed'}>{item.message}</li>)}
        </ul>}
        {run.stage === 'repair' && <form className="pcb-form" onSubmit={(event) => { event.preventDefault(); if (repairKind && repairElement) onResult(applyPcbMissionRepair(repairKind, repairElement, now())); else setNotice('Choose a repair method and an element first.'); }}>
          <label className="pcb-field">Repair method
            <select aria-label="Repair method" value={repairKind} onChange={(event) => setRepairKind(event.target.value as FaultKind | '')}>
              <option value="">Choose</option>
              {(Object.keys(FAULT_KIND_INFO) as FaultKind[]).map((kind) => <option key={kind} value={kind}>{FAULT_KIND_INFO[kind].repair}</option>)}
            </select>
          </label>
          <label className="pcb-field">On element
            <select aria-label="Repair element" value={repairElement} onChange={(event) => setRepairElement(event.target.value)}>
              <option value="">Choose</option>
              {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </label>
          <Button type="submit" size="small">Apply repair</Button>
        </form>}
        {run.stage === 'repair' && <p className="pcb-note">A repair that does not address the fault leaves the board unchanged, and the failed attempt is recorded.</p>}
        {run.stage !== 'repair' && run.repairs.some((item) => item.ok) && <p className="pcb-note">Repair applied to the board model. The fault is removed from the solver circuit.</p>}
      </div>}

      {(run.stage === 'verify' || complete) && <div className="pcb-stage-body">
        <h4>F · Verify recovery</h4>
        {!complete && <p className="pcb-note">Record each verification reading with the board meter. Power the board again for voltage and current. The mission completes when every reading matches the board’s designed behaviour.</p>}
        <ul className="pcb-verify-list" aria-label="Verification checks">
          {mission.checks.filter((check) => check.phase === 'verification').map((check) => {
            const latest = verifyLatest.get(check.id);
            const status = !latest ? 'Not recorded' : latest.matched ? 'Recorded · matches' : 'Recorded · does not match yet';
            return <li key={check.id} data-check={check.id} className={latest?.matched ? 'ok' : ''}>{latest?.matched ? '✓' : '○'} {check.label} · {status}</li>;
          })}
        </ul>
        {!complete && !verify.passed && <p className="pcb-note">Still to match: {verify.pending.length} check(s).</p>}
      </div>}
    </>}

    {complete && run.score && <div className="pcb-stage-body pcb-report" data-testid="mission-report">
      <h4>Completion report</h4>
      <p><strong>Score {run.score.total} / 100</strong> · {run.completedAt ? `completed ${run.completedAt.slice(0, 10)}` : ''}</p>
      <table className="pcb-score-table">
        <thead><tr><th scope="col">Category</th><th scope="col">Points</th><th scope="col">Evidence</th></tr></thead>
        <tbody>{run.score.categories.map((category) => <tr key={category.id}><td>{category.label}</td><td>{category.points} / {category.weight}</td><td>{category.note}</td></tr>)}</tbody>
      </table>
      <p className="pcb-note">Weights: {Object.entries(SCORE_WEIGHTS).map(([id, weight]) => `${id} ${weight}`).join(' · ')}. Scores are simulated against the board model, not against hardware.</p>
      <h4>Explanation</h4>
      <p>{mission.explanation.cause}</p>
      <ol>{mission.explanation.diagnosticPath.map((step) => <li key={step}>{step}</li>)}</ol>
      <p><strong>Final behaviour:</strong> {mission.explanation.finalBehaviour}</p>
      <div className="pcb-probe-row">
        <Button size="small" variant="ghost" onClick={() => { setDiagKind(''); onReport(startPcbMission(mission.id, run.mode, now(), { newAttempt: true })); }}>Start a new attempt</Button>
        <Button size="small" variant="ghost" onClick={leave}>Close mission</Button>
      </div>
    </div>}
    <p className="pcb-note">{SIMULATED_LABEL}. Results come from the board solver. Not hardware-validated.</p>
  </section>;
}
