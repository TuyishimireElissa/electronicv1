import { useState } from 'react';
import { useLab } from '../../state/LabContext';
import { loadDiagnosticCaseStore } from '../../game/diagnosticCaseStorage';
import { caseById } from '../../game/diagnosticCases';
import { BENCH_KEY, hasEdits, MAX_ARCHIVES, type WorkspaceSession } from '../../game/workspaceSessions';
import { Icon } from '../Icon';
import { Badge, Button } from '../ui';

const KIND_LABELS: Record<WorkspaceSession['kind'], string> = { bench: 'Bench', repair: 'Repair order', case: 'Diagnostic case', archive: 'Recovered' };

function savedLabel(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? 'saved' : `saved ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

/** Every resumable board in one place. Switching resumes a board; it never reloads it from the faulty state. */
export function WorkspacePanel() {
  const { workspace, openWorkspace, discardWorkspace, returnToBench, profile } = useLab();
  const [discardKey, setDiscardKey] = useState<string | null>(null);
  const paid = profile.completedOrders ?? [];
  // The case store is small and saved as edits happen, so a fresh read is current for this render.
  const caseStore = loadDiagnosticCaseStore();
  const active = workspace.sessions.find((session) => session.key === workspace.active) ?? workspace.sessions[0]!;
  const archives = workspace.sessions.filter((session) => session.kind === 'archive').length;

  const statusOf = (session: WorkspaceSession): string => {
    if (session.kind === 'bench') return `${session.circuit.components.length} parts on the bench`;
    if (session.kind === 'archive') return 'Recovered copy, kept safe';
    const missionId = session.missionId ?? '';
    if (session.kind === 'case') {
      const total = caseById(missionId)?.def.requirements.length ?? 0;
      const logged = caseStore.records[missionId]?.evidence.length ?? 0;
      const repaired = paid.includes(missionId) || caseStore.records[missionId]?.awardedAt;
      if (repaired) return 'Paid once';
      return `${logged}/${total} evidence logged · ${hasEdits(session) ? 'repair in progress' : 'faulty board'}`;
    }
    if (paid.includes(missionId)) return 'Paid once';
    return hasEdits(session) ? 'Edited, not verified' : 'Faulty board';
  };

  return <section className="workspace-panel" aria-labelledby="workspace-title">
    <div className="workspace-heading">
      <div>
        <span className="eyebrow">SAVED WORKSPACES</span>
        <h2 id="workspace-title">Your boards</h2>
        <p>Every edit saves as you make it. Switching resumes a board exactly as you left it, and a replaced board is kept as a recovered copy.</p>
      </div>
      <div className="workspace-current">
        <span>Now working on</span>
        <strong>{active.title}</strong>
        {active.key !== BENCH_KEY && <Button size="small" variant="subtle" icon="workshop" onClick={returnToBench}>Return to bench</Button>}
      </div>
    </div>
    <ul className="workspace-list" aria-label="Saved workspaces">
      {workspace.sessions.map((session) => {
        const isActive = session.key === workspace.active;
        return <li key={session.key} className={`workspace-card workspace-${session.kind} ${isActive ? 'active' : ''}`}>
          <span className="workspace-icon" aria-hidden="true"><Icon name={session.kind === 'bench' ? 'circuit' : session.kind === 'archive' ? 'reset' : session.kind === 'case' ? 'target' : 'repair'} size={16} /></span>
          <span className="workspace-card-text">
            <span className="workspace-kind">{KIND_LABELS[session.kind]}</span>
            <strong>{session.title}</strong>
            <small>{statusOf(session)} · {savedLabel(session.updatedAt)}</small>
          </span>
          {isActive
            ? <Badge tone="accent">Active</Badge>
            : <Button size="small" variant="subtle" onClick={() => openWorkspace(session.key)} aria-label={session.kind === 'archive' ? `Load ${session.title} to the bench` : `Resume ${session.title}`}>{session.kind === 'archive' ? 'Load to bench' : 'Resume'}</Button>}
          {session.kind === 'archive' && !isActive && (discardKey === session.key
            ? <span className="workspace-discard-confirm" role="group" aria-label={`Confirm discard ${session.title}`}>
                <small>Delete this copy for good?</small>
                <Button size="small" variant="danger" icon="trash" onClick={() => { discardWorkspace(session.key); setDiscardKey(null); }}>Discard</Button>
                <Button size="small" variant="ghost" onClick={() => setDiscardKey(null)}>Keep</Button>
              </span>
            : <Button size="small" variant="ghost" icon="trash" onClick={() => setDiscardKey(session.key)} aria-label={`Discard ${session.title}`}>Discard</Button>)}
        </li>;
      })}
    </ul>
    <p className="workspace-footnote"><Icon name="info" size={14} /> Replaced benches and restarted boards are kept as recovered copies, up to {MAX_ARCHIVES}{archives ? ` (${archives} saved now)` : ''}. Payments are recorded once per case or order.</p>
  </section>;
}
