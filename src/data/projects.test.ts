import { describe, expect, it } from 'vitest';
import { PROJECTS, createDefaultCircuit } from './projects';
import { getComponentDefinition } from '../sim/library';
import { simulateCircuit } from '../sim/solver';

const dynamicProjects = PROJECTS.filter((project) => project.circuit.components.some((component) => ['ac-source', 'pulse-source', 'timer-555', 'd-flipflop'].includes(component.type)));
const acProjects = PROJECTS.filter((project) => project.circuit.components.some((component) => component.type === 'ac-source'));

describe('ready-to-run project library', () => {
  it('has at least twenty projects', () => { expect(PROJECTS.length).toBeGreaterThanOrEqual(20); });
  it.each(PROJECTS.map((project) => [project.id, project] as const))('%s solves its DC operating point', (_id, project) => {
    const result = simulateCircuit(project.circuit, { analysis: 'dc' });
    expect(result.operatingPoint.nodes.length).toBeGreaterThan(0);
  });
  it('keeps catalog IDs, terminal references, and learning metadata valid', () => {
    expect(new Set(PROJECTS.map((project) => project.id)).size).toBe(PROJECTS.length);
    for (const project of PROJECTS) {
      const componentIds = new Set(project.circuit.components.map((component) => component.id));
      expect(componentIds.size).toBe(project.circuit.components.length);
      expect(new Set(project.circuit.wires.map((wire) => wire.id)).size).toBe(project.circuit.wires.length);
      expect(project.objectives.length).toBeGreaterThan(0);
      expect(project.expectedResults.length).toBeGreaterThan(0);
      expect(project.suggestedMeasurements.length).toBeGreaterThan(0);
      for (const component of project.circuit.components) {
        const definition = getComponentDefinition(component.type);
        expect(new Set(definition.pins.map((pin) => pin.name)).size, `${project.id} ${component.id} duplicate pins`).toBe(definition.pins.length);
      }
      for (const wire of project.circuit.wires) {
        for (const endpoint of [wire.from, wire.to]) {
          expect(componentIds.has(endpoint.componentId), `${project.id} missing ${endpoint.componentId}`).toBe(true);
          const component = project.circuit.components.find((candidate) => candidate.id === endpoint.componentId)!;
          expect(getComponentDefinition(component.type).pins.some((pin) => pin.name === endpoint.pin), `${project.id} missing ${endpoint.componentId}.${endpoint.pin}`).toBe(true);
        }
      }
    }
  });
  it.each(dynamicProjects.map((project) => [project.id, project] as const))('%s captures finite transient signals', (_id, project) => {
    const result = simulateCircuit(project.circuit, { analysis: 'tran', duration: 0.002, step: 0.00001, maxPoints: 200 });
    expect(result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);
    expect(result.transient?.times.length).toBeGreaterThan(10);
    const signals = Object.values(result.transient?.signals ?? {}).flat();
    expect(signals.length).toBeGreaterThan(0);
    expect(signals.every((value) => Number.isFinite(value))).toBe(true);
  });
  it.each(acProjects.map((project) => [project.id, project] as const))('%s completes a finite AC sweep', (_id, project) => {
    const result = simulateCircuit(project.circuit, { analysis: 'ac', frequencies: [100, 1000, 10000] });
    expect(result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);
    expect(result.ac?.points).toHaveLength(3);
    const values = Object.values(result.ac?.points ?? {}).flatMap((point) => Object.values(point.nodes).flatMap((node) => [node.magnitude, node.phase]));
    expect(values.length).toBeGreaterThan(0);
    expect(values.every((value) => Number.isFinite(value))).toBe(true);
  });
  it('opens the default bench', () => {
    const result = simulateCircuit(createDefaultCircuit(), { analysis: 'tran', duration: 0.001, maxPoints: 100 });
    expect(result.transient?.times.length).toBeGreaterThan(10);
  });
});
