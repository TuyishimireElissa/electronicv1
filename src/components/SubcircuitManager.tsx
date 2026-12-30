import { useState } from 'react';
import { useLab } from '../state/LabContext';
import { addSubcircuitDefinition, insertSubcircuit } from '../sim/subcircuits';
import { Icon } from './Icon';
import { Button } from './ui';

export function SubcircuitManager({ hierarchyGroupId, onHierarchyGroupChange }: { hierarchyGroupId: string | null; onHierarchyGroupChange: (id: string | null) => void }) {
  const { circuit, selectedId, selectedIds, selectComponents, updateCircuit, settings, notify } = useLab();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const selection = selectedIds.length ? selectedIds : selectedId ? [selectedId] : [];
  const definitions = circuit.subcircuits ?? [];
  const groups = circuit.groups ?? [];

  const createDefinition = () => {
    try {
      const result = addSubcircuitDefinition(circuit, selection, name);
      updateCircuit(() => result.circuit);
      setName('');
      setError('');
      notify(`Saved “${result.definition.name}” as a reusable subcircuit.`, 'success');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The subcircuit could not be saved.');
    }
  };

  const insert = (definitionId: string) => {
    try {
      const next = insertSubcircuit(circuit, definitionId, undefined, settings.snap);
      const insertedIds = next.components.slice(circuit.components.length).map((component) => component.id);
      updateCircuit(() => next);
      selectComponents(insertedIds);
      setError('');
      notify(`Inserted an expanded, editable ${definitions.find((definition) => definition.id === definitionId)?.name ?? 'subcircuit'} instance.`, 'success');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The subcircuit could not be inserted.');
    }
  };

  return <details className="subcircuit-manager">
    <summary><span><Icon name="circuit" size={15} /> Reusable circuits</span><span className="subcircuit-count">{definitions.length}</span></summary>
    <div className="subcircuit-manager-body">
      <p>Select two or more components, then save them as a reusable definition. Instances are expanded into editable parts with unique terminals and wires.</p>
      <div className="subcircuit-create-row">
        <label>Subcircuit name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Voltage divider" aria-label="Subcircuit name" /></label>
        <Button variant="subtle" icon="save" disabled={selection.length < 2} onClick={createDefinition}>Save selection as subcircuit</Button>
      </div>
      <span className="subcircuit-selection" aria-live="polite">{selection.length ? `${selection.length} component${selection.length === 1 ? '' : 's'} selected` : 'No components selected'}</span>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="subcircuit-list">
        {definitions.length ? definitions.map((definition) => <div key={definition.id} className="subcircuit-list-item"><div><strong>{definition.name}</strong><span>{definition.components.length} parts · {definition.wires.length} internal wires</span></div><Button size="small" variant="ghost" icon="plus" onClick={() => insert(definition.id)}>Insert {definition.name}</Button></div>) : <p className="muted">No reusable definitions yet.</p>}
      </div>
      <div className="subcircuit-hierarchy-nav" aria-label="Schematic hierarchy views">
        <span className="inspector-section-title">SCHEMATIC VIEWS</span>
        <div className="hierarchy-view-buttons">
          <button className={!hierarchyGroupId ? 'active' : ''} aria-pressed={!hierarchyGroupId} onClick={() => onHierarchyGroupChange(null)}>Full circuit</button>
          {groups.map((group) => <button key={group.id} className={hierarchyGroupId === group.id ? 'active' : ''} aria-pressed={hierarchyGroupId === group.id} aria-label={`Open ${group.name} hierarchy view`} onClick={() => onHierarchyGroupChange(group.id)}>{group.instanceId ? 'Instance' : 'Definition'} · {group.name}</button>)}
        </div>
      </div>
      <p className="subcircuit-note">Focused views show and edit internal wires; return to Full circuit for external connections or new parts. The solver remains a flat netlist; nested live links are not claimed.</p>
    </div>
  </details>;
}
