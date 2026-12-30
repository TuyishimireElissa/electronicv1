import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useLab } from '../state/LabContext';
import { createEmptyCircuit, snapCoordinate } from '../sim/circuit';
import { makeComponent, nextRefdes } from '../sim/library';
import type { ComponentType } from '../sim/types';
import { ComponentPalette } from './ComponentPalette';
import { CircuitCanvas } from './CircuitCanvas';
import { Inspector } from './Inspector';
import { SubcircuitManager } from './SubcircuitManager';
import { Icon } from './Icon';
import { Button, IconButton } from './ui';

export function CircuitEditor({ compact = false, showInspector = true }: { compact?: boolean; showInspector?: boolean }) {
  const { circuit, updateCircuit, replaceCircuit, selectedId, selectComponent, viewMode, setViewMode, undo, redo, canUndo, canRedo, runSimulation, pauseSimulation, resetSimulation, simulating, paused, saveCurrentProject, exportCurrentProject, importProjectText, notify, settings } = useLab();
  const fileRef = useRef<HTMLInputElement>(null);
  const [nameEditing, setNameEditing] = useState(false);
  const [hierarchyGroupId, setHierarchyGroupId] = useState<string | null>(null);
  useEffect(() => {
    if (hierarchyGroupId && !circuit.groups?.some((group) => group.id === hierarchyGroupId)) setHierarchyGroupId(null);
  }, [circuit.id, circuit.groups, hierarchyGroupId]);
  const changeHierarchyGroup = (id: string | null) => {
    setHierarchyGroupId(id);
    selectComponent(null);
  };
  const addComponent = (type: ComponentType, x?: number, y?: number) => {
    if (hierarchyGroupId) {
      notify('Return to Full circuit before adding parts; focused views edit the existing group.', 'info');
      return;
    }
    const index = circuit.components.length;
    const id = `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const component = makeComponent(type, id, nextRefdes(circuit.components, type), snapCoordinate(x ?? 180 + (index % 4) * 160, settings.snap), snapCoordinate(y ?? 150 + Math.floor(index / 4) * 130, settings.snap));
    updateCircuit((current) => ({ ...current, components: [...current.components, component] }));
    selectComponent(id);
    notify(`${component.refdes} placed. Click terminals to connect it.`, 'info');
  };
  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try { importProjectText(await file.text()); }
    catch (error) { notify(error instanceof Error ? error.message : 'Could not import project.', 'error'); }
    event.target.value = '';
  };
  return <div className={`circuit-editor ${compact ? 'circuit-editor-compact' : ''}`}>
    <div className="editor-toolbar">
      <div className="project-identity">{nameEditing ? <input autoFocus value={circuit.name} onChange={(event) => updateCircuit((current) => ({ ...current, name: event.target.value }), false)} onBlur={() => setNameEditing(false)} onKeyDown={(event) => { if (event.key === 'Enter') setNameEditing(false); }} aria-label="Circuit name" /> : <button onClick={() => setNameEditing(true)} title="Rename circuit"><span className="eyebrow">CURRENT PROJECT</span><strong>{circuit.name}</strong></button>}</div>
      <div className="editor-toolbar-actions">
        <div className="tool-group"><IconButton icon="undo" label="Undo (Ctrl+Z)" onClick={undo} disabled={!canUndo} /><IconButton icon="redo" label="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={!canRedo} /></div>
        <div className="view-switch"><button className={viewMode === 'schematic' ? 'active' : ''} onClick={() => setViewMode('schematic')}><Icon name="circuit" size={14} />Schematic</button><button className={viewMode === 'breadboard' ? 'active' : ''} onClick={() => setViewMode('breadboard')}><Icon name="grid" size={14} />Visual breadboard preview</button></div>
        <div className="tool-group"><IconButton icon="plus" label="New blank circuit" onClick={() => { replaceCircuit(createEmptyCircuit()); selectComponent(null); }} /><IconButton icon="upload" label="Import project" onClick={() => fileRef.current?.click()} /><IconButton icon="download" label="Export project" onClick={exportCurrentProject} /><IconButton icon="save" label="Save project" onClick={() => void saveCurrentProject()} /></div>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={importFile} />
        <div className="run-controls"><Button icon={paused ? 'play' : 'pause'} variant="subtle" size="small" onClick={paused ? runSimulation : pauseSimulation}>{paused ? 'Resume' : 'Pause'}</Button><Button icon="reset" variant="subtle" size="small" onClick={resetSimulation}>Reset</Button><Button icon="play" variant="primary" size="small" onClick={runSimulation} disabled={simulating}>{simulating ? 'Solving' : 'Run'}</Button></div>
      </div>
    </div>
    <div className={`editor-workspace ${showInspector ? '' : 'no-inspector'}`}><ComponentPalette onAdd={(type) => addComponent(type)} /><CircuitCanvas onAddComponent={addComponent} compact={compact} hierarchyGroupId={hierarchyGroupId} onHierarchyGroupChange={changeHierarchyGroup} />{showInspector && <Inspector />}</div>
    {!compact && <SubcircuitManager hierarchyGroupId={hierarchyGroupId} onHierarchyGroupChange={changeHierarchyGroup} />}
  </div>;
}
