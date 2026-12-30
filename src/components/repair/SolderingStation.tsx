import { useMemo, useState } from 'react';
import { useLab } from '../../state/LabContext';
import { getComponentDefinition } from '../../sim/library';
import { parseEngineering } from '../../sim/circuit';
import { measureResistance } from '../../sim/measurements';
import type { CircuitComponent, RepairMission, Wire } from '../../sim/types';
import { Icon } from '../Icon';
import { Badge, Button, Field, Modal } from '../ui';

interface RemovedPart { component: CircuitComponent; wires: Wire[] }
const parameterCandidates = ['resistance', 'capacitance', 'inductance', 'frequency', 'scale', 'vf', 'vz', 'voltage', 'amplitude'];

export function SolderingStation({ mission, onClose, onVerify }: { mission: RepairMission; onClose: () => void; onVerify: () => void }) {
  const { circuit, updateCircuit, notify } = useLab();
  const [selectedId, setSelectedId] = useState(circuit.components.find((component) => component.id === mission.fault.componentId)?.id ?? circuit.components[0]?.id ?? '');
  const [removed, setRemoved] = useState<Record<string, RemovedPart>>({});
  const [inspection, setInspection] = useState('Select a component or a missing joint to begin inspection.');
  const [orientation, setOrientation] = useState<'normal' | 'reversed'>('normal');
  const selected = circuit.components.find((component) => component.id === selectedId) ?? removed[selectedId]?.component ?? null;
  const healthy = mission.healthyCircuit.components.find((component) => component.id === selectedId);
  const parameterKey = useMemo(() => {
    if (!healthy) return '';
    return parameterCandidates.find((key) => healthy.params[key] !== undefined && typeof healthy.params[key] === 'number') ?? '';
  }, [healthy]);
  const [replacementValue, setReplacementValue] = useState(() => healthy && parameterKey ? String(healthy.params[parameterKey]) : '');
  const missingWires = mission.healthyCircuit.wires.filter((wire) => !circuit.wires.some((candidate) => candidate.id === wire.id));
  const select = (id: string) => {
    setSelectedId(id);
    setOrientation('normal');
    const reference = mission.healthyCircuit.components.find((component) => component.id === id);
    const key = parameterCandidates.find((candidate) => reference?.params[candidate] !== undefined && typeof reference.params[candidate] === 'number') ?? '';
    setReplacementValue(key && reference ? String(reference.params[key]) : '');
    setInspection('Inspect the joints, then remove or replace the part. Reference values are shown for training.');
  };
  const inspect = () => {
    if (!selected) { setInspection('Select a component first.'); return; }
    const definition = getComponentDefinition(selected.type);
    if (definition.pins.length >= 2) {
      const reading = measureResistance(circuit, { componentId: selected.id, pin: definition.pins[0].name }, { componentId: selected.id, pin: definition.pins[1].name });
      setInspection(`${selected.refdes} terminal-to-terminal check: ${Number.isFinite(reading.value) ? reading.value.toFixed(3) : 'OL'} Ω. ${reading.warning ?? 'Compare this with the known-good reference behavior.'}`);
    } else setInspection(`${selected.refdes} has one reference terminal. Inspect its connected wires and nearby joints.`);
  };
  const remove = () => {
    if (!selected) return;
    const wires = circuit.wires.filter((wire) => wire.from.componentId === selected.id || wire.to.componentId === selected.id);
    setRemoved((current) => ({ ...current, [selected.id]: { component: selected, wires } }));
    updateCircuit((current) => ({ ...current, components: current.components.filter((component) => component.id !== selected.id), wires: current.wires.filter((wire) => wire.from.componentId !== selected.id && wire.to.componentId !== selected.id) }));
    setInspection(`${selected.refdes} removed. Install a replacement with the same reference identity to restore the circuit.`);
    notify(`${selected.refdes} removed from the virtual board.`, 'info');
  };
  const install = () => {
    if (!selected) return;
    const previous = removed[selected.id];
    const base = previous?.component ?? selected;
    const reference = mission.healthyCircuit.components.find((component) => component.id === base.id) ?? base;
    const definition = getComponentDefinition(base.type);
    const reversed = orientation === 'reversed' && definition.pins.length === 2;
    const params = { ...base.params };
    delete params.open; delete params.short; delete params.blown;
    if (base.type === 'switch') params.closed = reference.type === 'switch' ? reference.params.closed === true : true;
    if (parameterKey && replacementValue !== '') {
      const parsedValue = parseEngineering(replacementValue);
      params[parameterKey] = Number.isFinite(parsedValue) ? parsedValue : replacementValue;
    }
    const replacement = { ...base, params, rotation: ((reference.rotation + (reversed ? 180 : 0)) % 360) as 0 | 90 | 180 | 270 };
    updateCircuit((current) => {
      const exists = current.components.some((component) => component.id === base.id);
      let wires = [...current.wires];
      if (previous) for (const wire of previous.wires) if (!wires.some((candidate) => candidate.id === wire.id)) wires.push(wire);
      const healthyWires = new Map(mission.healthyCircuit.wires.map((wire) => [wire.id, wire]));
      wires = wires.map((wire) => {
        const referenceWire = healthyWires.get(wire.id);
        if (!referenceWire || (referenceWire.from.componentId !== base.id && referenceWire.to.componentId !== base.id)) return wire;
        let restored: Wire = { ...referenceWire, from: { ...referenceWire.from }, to: { ...referenceWire.to } };
        if (reversed) {
          const [first, second] = definition.pins.map((pin) => pin.name);
          const swap = (endpoint: Wire['from']): Wire['from'] => endpoint.componentId === base.id ? { ...endpoint, pin: endpoint.pin === first ? second : endpoint.pin === second ? first : endpoint.pin } : endpoint;
          restored = { ...restored, from: swap(restored.from), to: swap(restored.to) };
        }
        return restored;
      });
      return { ...current, components: exists ? current.components.map((component) => component.id === base.id ? replacement : component) : [...current.components, replacement], wires };
    });
    setRemoved((current) => { const next = { ...current }; delete next[selected.id]; return next; });
    setInspection(`${selected.refdes} installed with ${reversed ? 'reversed polarity' : 'normal orientation'}. Run the verification measurement.`);
    notify(`${selected.refdes} replacement installed.`, 'success');
  };
  const reflow = (wireId: string) => {
    const wire = mission.healthyCircuit.wires.find((candidate) => candidate.id === wireId);
    if (!wire) return;
    updateCircuit((current) => current.wires.some((candidate) => candidate.id === wireId) ? current : { ...current, wires: [...current.wires, wire] });
    setInspection(`Joint ${wireId} reflowed and continuity restored.`);
    notify(`Reflowed joint ${wireId}.`, 'success');
  };
  return <Modal title="Virtual soldering & repair station" onClose={onClose} wide><div className="soldering-layout"><div className="soldering-parts"><div className="soldering-section-title"><span>BOARD PARTS</span><Badge tone="warning">POWER ISOLATED</Badge></div><div className="soldering-part-list">{circuit.components.map((component) => <button key={component.id} className={selectedId === component.id ? 'active' : ''} onClick={() => select(component.id)}><span>{component.refdes}</span><small>{getComponentDefinition(component.type).name}</small><i /></button>)}{Object.values(removed).map(({ component }) => <button key={component.id} className="removed-part" onClick={() => select(component.id)}><span>{component.refdes}</span><small>Removed · ready to replace</small><i /></button>)}</div>{missingWires.length > 0 && <div className="missing-joints"><span className="soldering-section-title">MISSING JOINTS</span>{missingWires.map((wire) => <div key={wire.id}><span>{wire.id} · {wire.from.componentId}.{wire.from.pin} → {wire.to.componentId}.{wire.to.pin}</span><Button size="small" variant="subtle" onClick={() => reflow(wire.id)}>Reflow joint</Button></div>)}</div>}</div><div className="soldering-work"><div className="soldering-component-title"><div><span className="eyebrow">WORK AREA</span><h3>{selected?.refdes ?? 'No part selected'}</h3></div><Badge tone={orientation === 'reversed' ? 'warning' : 'success'}>{orientation === 'reversed' ? 'REVERSED' : 'NORMAL'}</Badge></div><div className="joint-visual"><div className="pcb-pad left" /><div className="pcb-pad right" /><div className="solder-joint" /><span>{selected ? `${selected.refdes} · inspect pads and fillets` : 'Select a part'}</span></div><div className="inspection-output"><Icon name="search" size={16} /><p>{inspection}</p></div><div className="repair-controls"><Button size="small" variant="subtle" icon="search" onClick={inspect} disabled={!selected}>Inspect joints</Button><Button size="small" variant="danger" icon="trash" onClick={remove} disabled={!selected || Boolean(removed[selected.id])}>Remove part</Button></div>{selected && <div className="replacement-controls"><Field label="Replacement value" hint={parameterKey ? `Parameter: ${parameterKey}` : 'Use the reference value or a switched state'}><input value={replacementValue} onChange={(event) => setReplacementValue(event.target.value)} placeholder="Reference value" disabled={!parameterKey && selected.type !== 'switch'} /></Field><Field label="Orientation"><select value={orientation} disabled={getComponentDefinition(selected.type).pins.length !== 2} onChange={(event) => setOrientation(event.target.value as 'normal' | 'reversed')}><option value="normal">Normal polarity</option><option value="reversed">Reversed polarity</option></select></Field><Button size="small" variant="primary" icon="save" onClick={install}>{removed[selected.id] ? 'Install replacement' : 'Apply replacement'}</Button></div>}<div className="safety-checklist"><strong>Safe workshop habits</strong><span><Icon name="check" size={13} />Power isolated before handling</span><span><Icon name="check" size={13} />Low-voltage training circuit only</span><span><Icon name="check" size={13} />Inspect polarity before installation</span><span><Icon name="check" size={13} />Verify with a measurement, not appearance</span></div><div className="soldering-actions"><Button variant="ghost" onClick={onClose}>Back to diagnostics</Button><Button variant="primary" icon="play" onClick={() => { onClose(); onVerify(); }}>Test repaired circuit</Button></div></div></div></Modal>;
}
