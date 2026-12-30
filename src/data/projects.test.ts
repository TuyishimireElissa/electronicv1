import { describe, expect, it } from 'vitest';
import { PROJECTS, createDefaultCircuit } from './projects';
import { simulateCircuit } from '../sim/solver';

describe('ready-to-run project library', () => {
  it('has at least twenty projects', () => { expect(PROJECTS.length).toBeGreaterThanOrEqual(20); });
  it.each(PROJECTS.map((project) => [project.id, project] as const))('%s solves its DC operating point', (_id, project) => {
    const result = simulateCircuit(project.circuit, { analysis: 'dc' });
    expect(result.operatingPoint.nodes.length).toBeGreaterThan(0);
  });
  it('opens the default bench', () => {
    const result = simulateCircuit(createDefaultCircuit(), { analysis: 'tran', duration: 0.001, maxPoints: 100 });
    expect(result.transient?.times.length).toBeGreaterThan(10);
  });
});
