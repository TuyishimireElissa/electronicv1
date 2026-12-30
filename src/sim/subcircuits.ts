import { cloneCircuit, snapCoordinate, validateCircuit } from './circuit';
import type { Circuit, CircuitComponent, CircuitGroup, SubcircuitDefinition, Wire } from './types';

export interface Point { x: number; y: number }

function newId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function assertFlatCircuit(circuit: Circuit, label: string): void {
  const errors = validateCircuit(circuit).filter((diagnostic) => diagnostic.severity === 'error');
  if (errors.length) throw new Error(`${label}: ${errors.map((diagnostic) => diagnostic.message).join(' ')}`);
}

/** Save selected flat components and their internal wires as a reusable definition. */
export function addSubcircuitDefinition(
  circuit: Circuit,
  componentIds: string[],
  name: string,
): { circuit: Circuit; definition: SubcircuitDefinition; group: CircuitGroup } {
  const trimmedName = name.trim();
  if (!trimmedName) throw new Error('Enter a subcircuit name.');
  if ((circuit.subcircuits ?? []).some((definition) => definition.name.toLowerCase() === trimmedName.toLowerCase())) {
    throw new Error(`A subcircuit named ${trimmedName} already exists.`);
  }
  const selected = new Set(componentIds);
  if (selected.size < 2) throw new Error('Select at least two components to make a subcircuit.');
  const components = circuit.components.filter((component) => selected.has(component.id));
  if (components.length !== selected.size) throw new Error('The selection contains a component that is no longer in the circuit.');
  const wires = circuit.wires.filter((wire) => selected.has(wire.from.componentId) && selected.has(wire.to.componentId));
  const definitionId = newId('subcircuit');
  const copied = cloneCircuit({ id: definitionId, name: trimmedName, components, wires });
  const definition: SubcircuitDefinition = {
    id: definitionId,
    name: trimmedName,
    components: copied.components,
    wires: copied.wires,
  };
  assertFlatCircuit({ id: definitionId, name: trimmedName, components: definition.components, wires: definition.wires }, 'Subcircuit definition');
  const group: CircuitGroup = {
    id: newId('group'),
    name: trimmedName,
    subcircuitId: definitionId,
    componentIds: components.map((component) => component.id),
  };
  return {
    circuit: {
      ...circuit,
      subcircuits: [...(circuit.subcircuits ?? []), definition],
      groups: [...(circuit.groups ?? []), group],
    },
    definition,
    group,
  };
}

/**
 * Expand a definition into a fresh flat instance. The instance remains fully
 * editable and solvable; group metadata describes its visual boundary rather
 * than creating a second live hierarchical solver.
 */
export function insertSubcircuit(circuit: Circuit, definitionId: string, origin?: Point, snap = true): Circuit {
  const definition = circuit.subcircuits?.find((candidate) => candidate.id === definitionId);
  if (!definition) throw new Error('The selected subcircuit definition is unavailable.');
  if (!Array.isArray(definition.components) || !definition.components.length) throw new Error('The subcircuit definition is empty.');
  if (!Array.isArray(definition.wires)) throw new Error(`Subcircuit ${definition.name} has invalid wires.`);
  assertFlatCircuit({ id: definition.id, name: definition.name, components: definition.components, wires: definition.wires }, `Subcircuit ${definition.name}`);

  const instanceId = newId('instance');
  const instanceNumber = (circuit.groups?.filter((group) => group.subcircuitId === definitionId && group.instanceId).length ?? 0) + 1;
  const minX = Math.min(...definition.components.map((component) => component.x));
  const minY = Math.min(...definition.components.map((component) => component.y));
  const fallbackX = circuit.components.length ? Math.max(...circuit.components.map((component) => component.x)) + 180 : 300;
  const fallbackY = circuit.components.length ? Math.max(...circuit.components.map((component) => component.y)) : 150;
  const base = origin ?? { x: fallbackX, y: fallbackY };
  const idMap = new Map<string, string>();
  const usedRefdes = new Set(circuit.components.map((component) => component.refdes));
  const usedWireIds = new Set(circuit.wires.map((wire) => wire.id));
  const components = definition.components.map((component) => {
    const componentId = `sub-${instanceId}-${component.id}`;
    idMap.set(component.id, componentId);
    let refdes = `${component.refdes}_S${instanceNumber}`;
    let suffix = 2;
    while (usedRefdes.has(refdes)) refdes = `${component.refdes}_S${instanceNumber}_${suffix++}`;
    usedRefdes.add(refdes);
    const copy = cloneCircuit({ id: 'copy', name: '', components: [component], wires: [] }).components[0];
    return {
      ...copy,
      id: componentId,
      refdes,
      x: snapCoordinate(base.x + component.x - minX, snap),
      y: snapCoordinate(base.y + component.y - minY, snap),
    };
  });
  const wires = definition.wires.map((wire) => {
    const fromComponentId = idMap.get(wire.from.componentId);
    const toComponentId = idMap.get(wire.to.componentId);
    if (!fromComponentId || !toComponentId) throw new Error(`Subcircuit ${definition.name} has a wire with a missing terminal.`);
    let wireId = `wire-${instanceId}-${wire.id}`;
    while (usedWireIds.has(wireId)) wireId = `${wireId}-copy`;
    usedWireIds.add(wireId);
    return {
      ...wire,
      id: wireId,
      from: { ...wire.from, componentId: fromComponentId },
      to: { ...wire.to, componentId: toComponentId },
    };
  });
  const group: CircuitGroup = {
    id: newId('group'),
    name: `${definition.name} · instance ${instanceNumber}`,
    subcircuitId: definitionId,
    instanceId,
    componentIds: components.map((component) => component.id),
  };
  const next: Circuit = {
    ...circuit,
    components: [...circuit.components, ...components],
    wires: [...circuit.wires, ...wires],
    groups: [...(circuit.groups ?? []), group],
  };
  assertFlatCircuit(next, `Inserted subcircuit ${definition.name}`);
  return next;
}

export interface SchematicHierarchyView {
  group: CircuitGroup | null;
  components: CircuitComponent[];
  wires: Wire[];
  externalWireCount: number;
}

/**
 * Project a flat circuit into a focused schematic view without changing the
 * saved netlist. Only internal wires are shown in a focused group; external
 * connections remain available in the root view.
 */
export function getSchematicHierarchyView(circuit: Circuit, groupId?: string | null): SchematicHierarchyView {
  const group = groupId ? circuit.groups?.find((candidate) => candidate.id === groupId) ?? null : null;
  if (!group) return { group: null, components: circuit.components, wires: circuit.wires, externalWireCount: 0 };
  const ids = new Set(group.componentIds);
  const components = circuit.components.filter((component) => ids.has(component.id));
  const wires = circuit.wires.filter((wire) => ids.has(wire.from.componentId) && ids.has(wire.to.componentId));
  const externalWireCount = circuit.wires.filter((wire) => ids.has(wire.from.componentId) !== ids.has(wire.to.componentId)).length;
  return { group, components, wires, externalWireCount };
}

/** Remove parts and wires while keeping reusable group metadata consistent. */
export function removeComponents(circuit: Circuit, componentIds: Iterable<string>): Circuit {
  const ids = new Set(componentIds);
  const components = circuit.components.filter((component) => !ids.has(component.id));
  const remainingIds = new Set(components.map((component) => component.id));
  return {
    ...circuit,
    components,
    wires: circuit.wires.filter((wire) => !ids.has(wire.from.componentId) && !ids.has(wire.to.componentId)),
    groups: (circuit.groups ?? [])
      .map((group) => ({ ...group, componentIds: group.componentIds.filter((id) => remainingIds.has(id)) }))
      .filter((group) => group.componentIds.length > 0),
  };
}
