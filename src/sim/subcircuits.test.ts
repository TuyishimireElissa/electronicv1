import { describe, expect, it } from 'vitest';
import { makeComponent } from './library';
import { validateCircuit } from './circuit';
import { addSubcircuitDefinition, getSchematicHierarchyView, insertSubcircuit, removeComponents } from './subcircuits';
import type { Circuit } from './types';

function bench(): Circuit {
  const first = makeComponent('resistor', 'r1', 'R1', 100, 100);
  const second = makeComponent('resistor', 'r2', 'R2', 300, 100);
  const ground = makeComponent('ground', 'g1', 'GND1', 300, 250);
  return {
    id: 'subcircuit-test',
    name: 'Subcircuit test bench',
    components: [first, second, ground],
    wires: [
      { id: 'internal', from: { componentId: 'r1', pin: '1' }, to: { componentId: 'r2', pin: '2' } },
      { id: 'external', from: { componentId: 'r2', pin: '2' }, to: { componentId: 'g1', pin: 'GND' } },
    ],
  };
}

describe('reusable subcircuits', () => {
  it('expands independent instances with unique IDs, reference designators, and internal wires', () => {
    const original = bench();
    const saved = addSubcircuitDefinition(original, ['r1', 'r2'], 'Divider');
    expect(saved.definition.components).toHaveLength(2);
    expect(saved.definition.wires.map((wire) => wire.id)).toEqual(['internal']);
    expect(saved.circuit.groups?.[0].componentIds).toEqual(['r1', 'r2']);

    const first = insertSubcircuit(saved.circuit, saved.definition.id, { x: 500, y: 300 });
    const second = insertSubcircuit(first, saved.definition.id, { x: 700, y: 300 });
    expect(first.components).toHaveLength(5);
    expect(first.wires).toHaveLength(3);
    expect(second.components).toHaveLength(7);
    expect(second.wires).toHaveLength(4);
    expect(new Set(second.components.map((component) => component.id)).size).toBe(second.components.length);
    expect(new Set(second.components.map((component) => component.refdes)).size).toBe(second.components.length);
    expect(new Set(second.wires.map((wire) => wire.id)).size).toBe(second.wires.length);
    expect(second.components.filter((component) => component.refdes.endsWith('_S1'))).toHaveLength(2);
    expect(second.components.filter((component) => component.refdes.endsWith('_S2'))).toHaveLength(2);
    expect(validateCircuit(second).filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);
  });

  it('does not copy wires to components outside the definition', () => {
    const saved = addSubcircuitDefinition(bench(), ['r1', 'r2'], 'Divider');
    const inserted = insertSubcircuit(saved.circuit, saved.definition.id);
    const copiedIds = new Set(inserted.components.slice(3).map((component) => component.id));
    expect(inserted.wires.filter((wire) => copiedIds.has(wire.from.componentId) || copiedIds.has(wire.to.componentId))).toHaveLength(1);
  });

  it('prunes group membership when selected parts are removed', () => {
    const saved = addSubcircuitDefinition(bench(), ['r1', 'r2'], 'Divider');
    const removed = removeComponents(saved.circuit, ['r1']);
    expect(removed.components.map((component) => component.id)).toEqual(['r2', 'g1']);
    expect(removed.wires.map((wire) => wire.id)).toEqual(['external']);
    expect(removed.groups?.[0].componentIds).toEqual(['r2']);
    expect(validateCircuit(removed).filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);
  });

  it('projects a focused hierarchy view without changing the flat netlist', () => {
    const saved = addSubcircuitDefinition(bench(), ['r1', 'r2'], 'Divider');
    const inserted = insertSubcircuit(saved.circuit, saved.definition.id);
    const originalGroup = inserted.groups?.[0];
    expect(originalGroup).toBeDefined();
    const view = getSchematicHierarchyView(inserted, originalGroup?.id);
    expect(view.group?.id).toBe(originalGroup?.id);
    expect(view.components.map((component) => component.id)).toEqual(['r1', 'r2']);
    expect(view.wires.map((wire) => wire.id)).toEqual(['internal']);
    expect(view.externalWireCount).toBe(1);
    expect(inserted.components).toHaveLength(5);
    expect(inserted.wires).toHaveLength(3);
    expect(getSchematicHierarchyView(inserted).components).toHaveLength(5);
  });

  it('rejects malformed reusable metadata while accepting older flat circuits', () => {
    const older = bench();
    expect(validateCircuit(older).filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);
    const malformed = { ...older, subcircuits: [{ id: 'bad', name: 'Bad', components: [], wires: 'not-an-array' }] } as unknown as Circuit;
    expect(validateCircuit(malformed).some((diagnostic) => diagnostic.severity === 'error' && diagnostic.message.includes('Subcircuit'))).toBe(true);
  });
});
