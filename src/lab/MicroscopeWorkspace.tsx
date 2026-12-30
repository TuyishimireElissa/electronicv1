import { useEffect, useMemo, useState } from 'react';
import { useLab } from '../state/LabContext';
import { downloadText } from '../sim/measurements';
import { playWorkshopCue } from '../game/career';
import { Badge, Button } from '../components/ui';
import { Icon } from '../components/Icon';
import { MicroscopeScene } from './MicroscopeScene';
import {
  boardForExercise, createMicroscopeSession, FINDINGS, FINDING_LABELS, isMicroscopeExerciseId, LIGHT_LABELS, LIGHT_MODES,
  MICROSCOPE_EXERCISES, MICROSCOPE_LIMITS, microscopeSummary, performMicroscopeAction, SAMPLE_EXERCISES, MISSION_EXERCISES,
  siteOptics, type Finding, type LightMode, type MicroscopeAction, type MicroscopeSession,
} from './microscope';
import { loadMicroscopeStore, recordMicroscopeProgress, saveMicroscopeStore, type MicroscopeStore } from './microscopeStorage';

export interface MicroscopeRequest { exerciseId: string; nonce: number }

const COMPLETION_XP = 150;
const THERMAL_MISSIONS = ['mouse-indicator', 'led-lamp-failure'];

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function MicroscopeWorkspace({ request, onOpenThermal }: { request?: MicroscopeRequest | null; onOpenThermal?: (missionId: string) => void }) {
  const { addXp, navigate, notify, settings } = useLab();
  const [store, setStore] = useState<MicroscopeStore>(() => loadMicroscopeStore());
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Finding | ''>>({});
  const [message, setMessage] = useState('Choose an exercise, then pan, focus, and light the board. Examine a site, then label it from the evidence.');

  const activeId = isMicroscopeExerciseId(store.activeExerciseId) ? store.activeExerciseId : MICROSCOPE_EXERCISES[0]!.id;
  const exercise = MICROSCOPE_EXERCISES.find((item) => item.id === activeId)!;
  const board = useMemo(() => boardForExercise(activeId), [activeId]);
  const session: MicroscopeSession = store.sessions[activeId] ?? createMicroscopeSession(activeId);
  const p = session.progress;
  const summary = microscopeSummary(session);
  const selected = board.sites.find((site) => site.id === selectedSiteId) ?? board.sites.find((site) => p.labels[site.id] === undefined) ?? board.sites[0]!;
  const selectedOptics = siteOptics(selected, p.view);

  useEffect(() => { saveMicroscopeStore(store); }, [store]);

  useEffect(() => {
    if (!request || !isMicroscopeExerciseId(request.exerciseId)) return;
    const target = MICROSCOPE_EXERCISES.find((item) => item.id === request.exerciseId)!;
    setStore((current) => ({ ...current, activeExerciseId: request.exerciseId }));
    setSelectedSiteId(null);
    setMessage(`Loaded ${target.title} from the repair link. Survey it under the microscope; visible damage and electrical-only faults are reported separately.`);
  }, [request]);

  const dispatch = (action: MicroscopeAction) => {
    const result = performMicroscopeAction(session, action);
    let next = result.session;
    if (next.progress.completed && !session.progress.completed && !next.progress.rewardClaimed) {
      addXp(COMPLETION_XP, 'microscope-inspector');
      next = { ...next, progress: { ...next.progress, rewardClaimed: true } };
      playWorkshopCue('success', settings.sound);
      notify(`${exercise.title} survey complete. Score ${next.progress.score}/100.`, 'success');
    }
    setStore((current) => recordMicroscopeProgress({ ...current, activeExerciseId: activeId, sessions: { ...current.sessions, [activeId]: next } }, session, next, microscopeSummary(next)));
    setMessage(result.message);
  };

  const chooseExercise = (id: string) => {
    if (!isMicroscopeExerciseId(id)) return;
    setStore((current) => ({ ...current, activeExerciseId: id }));
    setSelectedSiteId(null);
    setMessage(`Switched to ${MICROSCOPE_EXERCISES.find((item) => item.id === id)!.title}. Each exercise keeps its own saved progress.`);
  };

  const restart = () => {
    setStore((current) => {
      const sessions = { ...current.sessions };
      delete sessions[activeId];
      return { ...current, sessions };
    });
    setMessage(`${exercise.title} restarted. Best-score records are kept.`);
  };

  const exportEvidence = () => {
    const evidence = Object.values(p.evidence).sort((a, b) => a.index - b.index).map((record) => ({
      index: record.index,
      site: board.sites.find((site) => site.id === record.siteId)?.label ?? record.siteId,
      view: record.view,
      outcome: record.outcome,
      observation: record.observation,
      finding: p.labels[record.siteId] ?? null,
    }));
    downloadText(`microscope-evidence-${activeId.replace(/[^a-z0-9-]+/gi, '-')}.json`, JSON.stringify({ version: 1, exercise: exercise.title, mode: 'optical survey model', summary, evidence }, null, 2), 'application/json');
  };

  const setView = (patch: Partial<Pick<typeof p.view, 'zoom' | 'focus' | 'light' | 'intensity'>>) => dispatch({ type: 'view', patch });
  const zoomBy = (delta: number) => setView({ zoom: clamp(Math.round((p.view.zoom + delta) * 2) / 2, MICROSCOPE_LIMITS.zoomMin, MICROSCOPE_LIMITS.zoomMax) });
  const focusBy = (delta: number) => setView({ focus: clamp(p.view.focus + delta, MICROSCOPE_LIMITS.focusMin, MICROSCOPE_LIMITS.focusMax) });
  const pan = (dx: number, dy: number) => dispatch({ type: 'pan', dx, dy });

  const statusFor = (siteId: string) => {
    const label = p.labels[siteId];
    if (label) return { tone: 'success' as const, text: `Labelled: ${FINDING_LABELS[label]}` };
    const examined = p.examined[siteId];
    if (examined) return { tone: 'accent' as const, text: examined.outcome === 'defect-visible' ? 'Observed: defect visible' : 'Observed: clear' };
    return { tone: 'neutral' as const, text: 'Not examined' };
  };

  const linkedThermal = exercise.missionId ? THERMAL_MISSIONS.includes(exercise.missionId) : false;
  const complete = p.completed;

  return <div className="microscope-workspace">
    <div className="lab-section-heading">
      <div><span className="eyebrow">STANDALONE INSTRUMENT · INSPECTION MICROSCOPE</span><h2>Pan, focus, light, then decide.</h2><p>Survey a board with a stage, focus window, three light modes, and magnification. Defects appear only when the optics reveal them. Label each site from captured evidence.</p></div>
      <Badge tone={complete ? 'success' : 'accent'}>{complete ? 'SURVEY COMPLETE' : 'BEHAVIORAL OPTICS'}</Badge>
    </div>
    <div className="microscope-notice"><Icon name="info" size={16}/><div><strong>Simplified optical model · not calibrated magnification</strong><p>Visibility uses declared zoom, focus-window, light, and intensity thresholds on simplified vector artwork. It does not model real optics, depth of field, lens quality, solder metallurgy, or defect detection on physical boards. Electrical-only faults cannot be confirmed here; use the meter.</p></div></div>

    <section className="microscope-exercise-bar">
      <label><span>Exercise</span><select aria-label="Microscope exercise" value={activeId} onChange={(event) => chooseExercise(event.target.value)}>
        <optgroup label="Guided exercises">{SAMPLE_EXERCISES.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.difficulty}</option>)}</optgroup>
        <optgroup label="Repair-mission boards">{MISSION_EXERCISES.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</optgroup>
      </select></label>
      <p>{exercise.brief}</p>
      <div className="microscope-exercise-actions">
        <Badge tone="warning">{exercise.difficulty}</Badge>
        <Button size="small" variant="ghost" icon="reset" onClick={restart}>Restart this exercise</Button>
        <Button size="small" variant="ghost" icon="download" onClick={exportEvidence}>Export evidence</Button>
      </div>
    </section>

    <div className="microscope-bench">
      <div className="microscope-stage-column">
        <MicroscopeScene board={board} view={p.view} selectedSiteId={selected.id} labelled={new Set(Object.keys(p.labels))} onSelect={(siteId) => setSelectedSiteId(siteId)} onKeyPan={pan} onKeyZoom={zoomBy}/>
        <div className="microscope-controls" aria-label="Microscope controls">
          <div className="microscope-control-group">
            <span className="microscope-control-title">Magnification</span>
            <div className="microscope-inline"><Button size="small" variant="subtle" icon="minus" aria-label="Zoom out" onClick={() => zoomBy(-1)}>Zoom out</Button><input type="range" aria-label="Microscope zoom" min={MICROSCOPE_LIMITS.zoomMin} max={MICROSCOPE_LIMITS.zoomMax} step={0.5} value={p.view.zoom} onChange={(event) => setView({ zoom: event.target.valueAsNumber })}/><Button size="small" variant="subtle" icon="plus" aria-label="Zoom in" onClick={() => zoomBy(1)}>Zoom in</Button></div>
            <output>×{p.view.zoom.toFixed(1)}</output>
          </div>
          <div className="microscope-control-group">
            <span className="microscope-control-title">Focus window</span>
            <div className="microscope-inline"><Button size="small" variant="subtle" aria-label="Focus down" onClick={() => focusBy(-2)}>Focus down</Button><input type="range" aria-label="Microscope focus" min={MICROSCOPE_LIMITS.focusMin} max={MICROSCOPE_LIMITS.focusMax} step={1} value={p.view.focus} onChange={(event) => setView({ focus: event.target.valueAsNumber })}/><Button size="small" variant="subtle" aria-label="Focus up" onClick={() => focusBy(2)}>Focus up</Button></div>
            <output>{p.view.focus.toFixed(0)}</output>
          </div>
          <div className="microscope-control-group microscope-pan">
            <span className="microscope-control-title">Stage</span>
            <div className="microscope-pad">
              <Button size="small" variant="subtle" aria-label="Pan up" onClick={() => pan(0, -0.25)}>▲</Button>
              <Button size="small" variant="subtle" aria-label="Pan left" onClick={() => pan(-0.25, 0)}>◀</Button>
              <Button size="small" variant="ghost" aria-label="Reset view" onClick={() => dispatch({ type: 'reset-view' })}>Reset</Button>
              <Button size="small" variant="subtle" aria-label="Pan right" onClick={() => pan(0.25, 0)}>▶</Button>
              <Button size="small" variant="subtle" aria-label="Pan down" onClick={() => pan(0, 0.25)}>▼</Button>
            </div>
          </div>
          <div className="microscope-control-group">
            <span className="microscope-control-title">Light</span>
            <div className="microscope-light-modes" role="group" aria-label="Light mode">{LIGHT_MODES.map((mode: LightMode) => <button key={mode} aria-pressed={p.view.light === mode} className={p.view.light === mode ? 'active' : ''} onClick={() => setView({ light: mode })}>{LIGHT_LABELS[mode].replace(' light', '').replace(' (low-angle)', '')}</button>)}</div>
            <div className="microscope-inline"><input type="range" aria-label="Light intensity" min={MICROSCOPE_LIMITS.intensityMin} max={MICROSCOPE_LIMITS.intensityMax} step={5} value={p.view.intensity} onChange={(event) => setView({ intensity: event.target.valueAsNumber })}/><output>{p.view.intensity.toFixed(0)} %</output></div>
          </div>
        </div>
        <div className="microscope-readout" aria-live="polite">
          <span>Selected: <strong>{selected.label}</strong></span>
          <span className={selectedOptics.inView ? 'ok' : 'warn'}>{selectedOptics.inView ? 'In view' : 'Out of view'}</span>
          <span className={selectedOptics.inFocus ? 'ok' : 'warn'}>{selectedOptics.inFocus ? 'Sharp' : selectedOptics.focusError > 0 ? 'Focus too high' : 'Focus too low'}</span>
        </div>
      </div>

      <aside className="microscope-side">
        <section className="microscope-panel microscope-summary">
          <div className="mini-panel-title"><span>SURVEY</span><small>{complete ? `score ${p.score}/100` : 'score on completion'}</small></div>
          <div className="microscope-stats">
            <div><small>LABELLED</small><strong>{summary.labelled}/{summary.sites}</strong></div>
            <div><small>DEFECT EVIDENCE</small><strong>{summary.defectsWithEvidence}/{summary.defects}</strong></div>
            <div><small>WRONG CALLS</small><strong>{summary.wrongAttempts}</strong></div>
            <div><small>HINTS</small><strong>{summary.hintsUsed}</strong></div>
          </div>
          {summary.electricalOnly > 0 && <p className="microscope-electrical">{summary.electricalOnly} electrical-only site{summary.electricalOnly === 1 ? '' : 's'} on this board: optics can clear them but cannot confirm them. Use the meter in the repair mission.</p>}
          <Button size="small" variant="ghost" icon="hint" onClick={() => dispatch({ type: 'hint' })}>Show next step</Button>
          {exercise.missionId && <div className="microscope-repair-links"><span className="eyebrow">REPAIR LINK</span><div>
            {linkedThermal && onOpenThermal && <Button size="small" variant="subtle" icon="thermal" onClick={() => onOpenThermal(exercise.missionId!)}>Open hot-air bench</Button>}
            <Button size="small" variant="ghost" icon="repair" onClick={() => navigate('repairs')}>Repair workshop</Button>
          </div><p>The survey is saved for this board. Repair verification remains the existing solver check.</p></div>}
        </section>

        <section className="microscope-panel microscope-sites" aria-label="Inspection sites">
          <div className="mini-panel-title"><span>SITES</span><small>{board.sites.length} on board</small></div>
          <ol className="microscope-site-list">
            {board.sites.map((site) => {
              const status = statusFor(site.id);
              const draft = drafts[site.id] ?? '';
              return <li key={site.id} data-site-row={site.id} className={site.id === selected.id ? 'selected' : ''}>
                <button className="microscope-site-select" aria-pressed={site.id === selected.id} onClick={() => setSelectedSiteId(site.id)}><strong>{site.label}</strong><small>{site.kind}</small></button>
                <Badge tone={status.tone}>{status.text}</Badge>
                <div className="microscope-site-actions">
                  <Button size="small" variant="ghost" aria-label={`Centre on ${site.label}`} onClick={() => { setSelectedSiteId(site.id); dispatch({ type: 'center', siteId: site.id }); }}>Centre</Button>
                  <Button size="small" variant="subtle" aria-label={`Examine ${site.label}`} onClick={() => { setSelectedSiteId(site.id); dispatch({ type: 'examine', siteId: site.id }); }}>Examine</Button>
                  <Button size="small" variant="subtle" aria-label={`Capture evidence for ${site.label}`} onClick={() => { setSelectedSiteId(site.id); dispatch({ type: 'capture', siteId: site.id }); }}>Capture</Button>
                </div>
                <div className="microscope-label-row">
                  <select aria-label={`Finding for ${site.label}`} value={draft} onChange={(event) => setDrafts((current) => ({ ...current, [site.id]: event.target.value as Finding | '' }))}>
                    <option value="">Choose finding…</option>
                    {FINDINGS.map((finding) => <option key={finding} value={finding}>{FINDING_LABELS[finding]}</option>)}
                  </select>
                  <Button size="small" variant="primary" aria-label={`Apply finding for ${site.label}`} disabled={!draft} onClick={() => { if (draft) dispatch({ type: 'label', siteId: site.id, finding: draft }); }}>Label</Button>
                </div>
              </li>;
            })}
          </ol>
        </section>
      </aside>
    </div>

    <div className={`microscope-message ${complete ? 'success' : ''}`} role={complete ? 'status' : 'alert'}><Icon name={complete ? 'check' : 'info'} size={16}/><span>{message}</span></div>

    <section className="microscope-evidence" aria-label="Evidence notebook">
      <div className="mini-panel-title"><span>EVIDENCE NOTEBOOK</span><small>{summary.evidence} frame{summary.evidence === 1 ? '' : 's'}</small></div>
      {Object.values(p.evidence).length === 0 && <p className="microscope-empty">Capture a decisive view of a site to add it here. Blurred, unlit, or uncentred sites cannot be captured.</p>}
      <div className="microscope-evidence-grid">{Object.values(p.evidence).sort((a, b) => a.index - b.index).map((record) => {
        const site = board.sites.find((candidate) => candidate.id === record.siteId);
        return <article key={record.siteId} className="microscope-frame" data-evidence-site={record.siteId}>
          <header><strong>Frame {record.index}</strong><span>{site?.label}</span></header>
          <small>×{record.view.zoom.toFixed(1)} · focus {record.view.focus.toFixed(0)} · {LIGHT_LABELS[record.view.light]} · {Math.round(record.view.intensity)} %</small>
          <p>{record.outcome === 'defect-visible' ? record.observation : 'No optical defect at this setting.'}</p>
          <Badge tone={p.labels[record.siteId] ? 'success' : 'neutral'}>{p.labels[record.siteId] ? FINDING_LABELS[p.labels[record.siteId]!] : 'Unlabelled'}</Badge>
        </article>;
      })}</div>
    </section>

    <p className="microscope-footnote"><Icon name="warning" size={14}/> Educational optical model only. Real microscopes, flux residue, lighting, and physical defects require qualified inspection; this bench does not qualify any repair.</p>
  </div>;
}

