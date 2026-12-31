import { useMemo, useState } from 'react';
import { useLab } from '../state/LabContext';
import { Badge, Button } from '../components/ui';
import { CABINET_GROUPS, CABINET_TOOLS, type CabinetGroup, type CabinetLabTab, type CabinetTool } from './toolCabinet';
import './workshopCabinet.css';

/**
 * ESD bench and tool cabinet: a two-dimensional bench scene. Selecting a tool shows what it does and its
 * limits. Available tools open the working view for that equipment. Planned tools are shown but cannot be opened.
 */
export function WorkshopCabinet({ onOpenTab }: { onOpenTab: (tab: CabinetLabTab) => void }) {
  const { setInstrumentTab, navigate } = useLab();
  const [selectedId, setSelectedId] = useState<string>(CABINET_TOOLS[0].id);
  const selected = CABINET_TOOLS.find((tool) => tool.id === selectedId) ?? CABINET_TOOLS[0];
  const groups = useMemo(() => (Object.keys(CABINET_GROUPS) as CabinetGroup[]).map((group) => ({ group, tools: CABINET_TOOLS.filter((tool) => tool.group === group) })), []);

  const openTool = (tool: CabinetTool) => {
    if (tool.status !== 'available') return;
    if (tool.target.kind === 'lab-tab') onOpenTab(tool.target.tab);
    else if (tool.target.kind === 'instrument') {
      setInstrumentTab(tool.target.tab);
      navigate('instruments');
    }
  };

  const openLabel = selected.status === 'available' ? (selected.target.kind === 'instrument' ? 'Open on the instrument rack' : 'Open working view') : 'Not built yet';

  return <div className="workshop-cabinet">
    <div className="lab-section-heading"><div><span className="eyebrow">ESD BENCH · TOOL CABINET</span><h2>Choose the tool, then work with it</h2><p>A two-dimensional bench scene, not a 3D model. Available tools open the working view for that equipment. Planned tools are listed for orientation and cannot be used yet.</p></div></div>
    <div className="cabinet-scene">
      <section className="esd-mat" aria-label="Static-dissipative mat">
        <div className="mini-panel-title"><span>STATIC-DISSIPATIVE MAT</span><small>guidance</small></div>
        <p className="esd-guidance">Work on the mat. Handle static-sensitive parts by their body, not their pins. The wrist strap is not modelled; this is guidance only.</p>
        <div className="mat-selected" aria-live="polite">
          <span className="mat-label">On the mat</span>
          <strong>{selected.name}</strong>
          <span>{selected.summary}</span>
          <Badge tone={selected.status === 'available' ? 'success' : 'neutral'}>{selected.status === 'available' ? 'AVAILABLE' : 'NOT BUILT'}</Badge>
        </div>
        <Button variant="primary" size="small" icon="arrow" disabled={selected.status !== 'available'} onClick={() => openTool(selected)}>{openLabel}</Button>
        <p className="instrument-footnote"><strong>Limits:</strong> {selected.limitation}</p>
      </section>
      <section className="tool-cabinet" aria-label="Tool cabinet">
        {groups.map(({ group, tools }) => <div key={group} className="cabinet-drawer">
          <h3>{CABINET_GROUPS[group]}</h3>
          <div className="tool-grid">{tools.map((tool) => <button
            key={tool.id}
            type="button"
            className={`tool-card ${tool.status} ${selected.id === tool.id ? 'selected' : ''}`}
            aria-pressed={selected.id === tool.id}
            onClick={() => setSelectedId(tool.id)}
          >
            <span className="tool-status">{tool.status === 'available' ? 'Available' : 'Not built'}</span>
            <strong>{tool.name}</strong>
            {tool.priority && <small>Priority equipment</small>}
          </button>)}</div>
        </div>)}
      </section>
    </div>
  </div>;
}
