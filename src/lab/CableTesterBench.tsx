import { useEffect, useState } from 'react';
import { useLab } from '../state/LabContext';
import { playWorkshopCue } from '../game/career';
import { Badge, Button } from '../components/ui';
import { Icon } from '../components/Icon';
import { CABLE_COLORS } from './models';
import {
  CABLE_SCENARIOS, CABLE_VERDICTS, VERDICT_LABELS, cableScenario, createCableTesterSession, isValidCableTesterSession,
  performCableTesterAction, readCable, truthVerdict, type CableTesterAction, type CableTesterSession, type CableVerdict,
} from './cableTester';

const STORAGE_KEY = 'eml:cable-tester-v1';
const COMPLETION_XP = 100;

interface Store { version: 1; scenarioId: string; sessions: Record<string, CableTesterSession>; best: Record<string, number> }

function loadStore(): Store {
  const fallback: Store = { version: 1, scenarioId: CABLE_SCENARIOS[0]!.id, sessions: {}, best: {} };
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return fallback;
    const parsed = JSON.parse(saved) as Partial<Store>;
    if (!parsed || parsed.version !== 1 || typeof parsed.sessions !== 'object' || parsed.sessions === null) return fallback;
    const sessions: Record<string, CableTesterSession> = {};
    for (const [id, session] of Object.entries(parsed.sessions)) {
      if (isValidCableTesterSession(session) && session.scenarioId === id) sessions[id] = session;
    }
    const best: Record<string, number> = {};
    for (const [id, score] of Object.entries(parsed.best ?? {})) {
      if (cableScenario(id) && typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 100) best[id] = score;
    }
    const scenarioId = typeof parsed.scenarioId === 'string' && cableScenario(parsed.scenarioId) ? parsed.scenarioId : fallback.scenarioId;
    return { version: 1, scenarioId, sessions, best };
  } catch {
    return fallback;
  }
}

export function CableTesterBench() {
  const { addXp, notify, settings } = useLab();
  const [store, setStore] = useState<Store>(loadStore);
  const [message, setMessage] = useState('Run the continuity and far-end map test, inspect any wire with no continuity, then classify all eight wires.');
  const scenario = cableScenario(store.scenarioId) ?? CABLE_SCENARIOS[0]!;
  const session = store.sessions[scenario.id] ?? createCableTesterSession(scenario.id);
  const readings = readCable(scenario.state);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); } catch { /* The tester remains usable without storage. */ }
  }, [store]);

  const dispatch = (action: CableTesterAction) => {
    const result = performCableTesterAction(session, action);
    let next = result.session;
    if (next.completed && !session.completed && !next.rewardClaimed) {
      addXp(COMPLETION_XP);
      next = { ...next, rewardClaimed: true };
      playWorkshopCue('success', settings.sound);
      notify(`${scenario.label} report verified. Score ${next.score}/100.`, 'success');
    }
    setStore((current) => ({
      ...current,
      sessions: { ...current.sessions, [scenario.id]: next },
      best: next.completed ? { ...current.best, [scenario.id]: Math.max(current.best[scenario.id] ?? 0, next.score) } : current.best,
    }));
    setMessage(result.message);
  };

  const chooseScenario = (id: string) => {
    if (!cableScenario(id)) return;
    setStore((current) => ({ ...current, scenarioId: id }));
    setMessage(`Connected ${cableScenario(id)!.label}. Results are saved separately for each cable.`);
  };

  const wrongRows = session.submitted ? session.answers.map((answer, index) => answer !== null && answer !== truthVerdict(scenario.state, index)) : [];

  return <div className="cable-tester">
    <div className="lab-section-heading">
      <div><span className="eyebrow">NETWORK CABLE TESTER · TWO-UNIT WIRE MAP</span><h2>Test the far end, then decide the fault.</h2><p>Continuity alone cannot tell an open wire from an uncrimped one, and it cannot see a crossed pair. Read the far-end pin map and inspect the crimp before you classify.</p></div>
      <Badge tone={session.completed ? 'success' : 'accent'}>{session.completed ? 'REPORT VERIFIED' : 'BEHAVIORAL + SOLVER'}</Badge>
    </div>
    <div className="cable-notice"><Icon name="info" size={16}/><div><strong>Training instrument · not a certified tester</strong><p>Continuity uses the shared solver-backed RJ45 model. The bench does not test length, crosstalk, PoE, link speed, or TIA/IEC conformance, and it does not certify any physical cable.</p></div></div>

    <div className="cable-bench">
      <section className="cable-panel cable-main">
        <div className="cable-toolbar">
          <label><span>Cable under test</span><select aria-label="Cable under test" value={scenario.id} onChange={(event) => chooseScenario(event.target.value)}>{CABLE_SCENARIOS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
          <p>{scenario.description}</p>
        </div>
        <svg className="cable-diagram" viewBox="0 0 420 300" role="img" aria-label={session.tested ? `Wire map for ${scenario.label}; ${readings.filter((reading) => reading.connected).length} of 8 wires show continuity.` : `${scenario.label} not yet tested.`}>
          <text x="70" y="18" textAnchor="middle" fill="#9ab5a7" fontSize="12">NEAR END</text>
          <text x="350" y="18" textAnchor="middle" fill="#9ab5a7" fontSize="12">FAR END</text>
          {Array.from({ length: 8 }, (_, pin) => {
            const y = 36 + pin * 32;
            const reading = session.tested ? readings[pin]! : null;
            const farY = reading ? 36 + (reading.farPin - 1) * 32 : y;
            const colour = !reading ? '#506a63' : reading.connected ? (reading.mapOk ? '#62e6cf' : '#f5bd62') : '#ff7f6e';
            return <g key={pin}>
              <text x="8" y={y + 4} fill="#cfe6dc" fontSize="11">{pin + 1}</text>
              <circle cx="60" cy={y} r="6" fill="#d5b566"/>
              <circle cx="360" cy={y} r="6" fill="#d5b566"/>
              <text x="372" y={y + 4} fill="#cfe6dc" fontSize="11">{pin + 1}</text>
              {reading && reading.connected && <path d={`M66 ${y} C190 ${y}, 230 ${farY}, 354 ${farY}`} fill="none" stroke={colour} strokeWidth="3"/>}
              {reading && !reading.connected && <path d={`M66 ${y} H120`} fill="none" stroke={colour} strokeWidth="3" strokeDasharray="4 5"/>}
              {reading && !reading.connected && <text x="128" y={y + 4} fill="#ff9d8e" fontSize="10">OL</text>}
              {!reading && <path d={`M66 ${y} H354`} fill="none" stroke={colour} strokeWidth="1" strokeDasharray="2 6" opacity=".4"/>}
            </g>;
          })}
        </svg>
        <div className="cable-actions">
          <Button variant="primary" icon="tester" onClick={() => dispatch({ type: 'test' })}>Run continuity & map test</Button>
          <Button variant="ghost" icon="reset" onClick={() => dispatch({ type: 'restart' })}>Restart this cable</Button>
          <Button variant="primary" icon="check" disabled={!session.tested} onClick={() => dispatch({ type: 'submit' })}>Submit report</Button>
        </div>
        <p className="cable-score-line">{session.completed ? `Report verified · score ${session.score}/100` : session.submitted ? `Not yet: ${session.wrongSubmissions} wrong submission${session.wrongSubmissions === 1 ? '' : 's'} so far` : `Best saved score: ${store.best[scenario.id] ?? '—'}`}</p>
      </section>

      <section className="cable-panel cable-table-panel">
        <table className="cable-report">
          <thead><tr><th>Wire</th><th>Continuity</th><th>Far pin</th><th>Crimp</th><th>Classification</th></tr></thead>
          <tbody>{CABLE_COLORS.map((colour, index) => {
            const reading = session.tested ? readings[index]! : null;
            const answer = session.answers[index];
            return <tr key={colour} data-wire-row={index + 1} className={wrongRows[index] ? 'wrong' : ''}>
              <th><span>{index + 1}</span>{colour}</th>
              <td className={reading ? (reading.connected ? 'ok' : 'warn') : ''}>{reading ? (reading.connected ? `${reading.ohms.toFixed(2)} Ω` : 'OL') : '—'}</td>
              <td>{reading ? `Pin ${reading.farPin}${reading.mapOk ? '' : ' ≠ ' + (index + 1)}` : '—'}</td>
              <td>{session.inspected[index] ? (scenario.state.crimped[index] ? 'Sound' : 'Not gripped') : <Button size="small" variant="ghost" aria-label={`Inspect crimp of wire ${index + 1}`} onClick={() => dispatch({ type: 'inspect', index })}>Inspect</Button>}</td>
              <td><select aria-label={`Verdict for wire ${index + 1}`} value={answer ?? ''} disabled={!session.tested} onChange={(event) => { if (event.target.value) dispatch({ type: 'answer', index, verdict: event.target.value as CableVerdict }); }}>
                <option value="">{session.tested ? 'Choose…' : 'Test first'}</option>
                {CABLE_VERDICTS.map((verdict) => <option key={verdict} value={verdict}>{VERDICT_LABELS[verdict]}</option>)}
              </select>{wrongRows[index] && <small className="cable-wrong">Re-check</small>}</td>
            </tr>;
          })}</tbody>
        </table>
        <p className="cable-note">Colour order and T568B-style destinations follow the existing RJ45 drill. Expected far-end map: wire N lands on pin N.</p>
      </section>
    </div>

    <div className={`cable-message ${session.completed ? 'success' : ''}`} role={session.completed ? 'status' : 'alert'}><Icon name={session.completed ? 'check' : 'info'} size={16}/><span>{message}</span></div>
  </div>;
}
