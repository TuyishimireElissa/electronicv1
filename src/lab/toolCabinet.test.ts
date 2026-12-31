import { describe, expect, it } from 'vitest';
import { CABINET_GROUPS, CABINET_TOOLS, cabinetTool, type CabinetLabTab } from './toolCabinet';
import { INSTRUMENT_BENCH } from './instrumentBench';

const LAB_TABS: CabinetLabTab[] = ['bench', 'pcb', 'rework', 'thermal', 'microscope', 'firmware', 'drills', 'catalogue'];

describe('workshop tool cabinet', () => {
  it('has unique ids and a known group for every tool', () => {
    const ids = CABINET_TOOLS.map((tool) => tool.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const tool of CABINET_TOOLS) expect(Object.keys(CABINET_GROUPS), tool.id).toContain(tool.group);
  });

  it('lists every priority tool from the brief as available', () => {
    const priority = ['breadboard-830', 'dt830b', 'dc-supply', 'oscilloscope', 'function-generator', 'logic-analyzer', 'screwdriver', 'tweezers', 'microscope', 'iron', 'desoldering-pump', 'hot-air'];
    for (const id of priority) {
      const tool = cabinetTool(id);
      expect(tool, id).toBeDefined();
      expect(tool!.priority, id).toBe(true);
      expect(tool!.status, id).toBe('available');
    }
  });

  it('gives every available tool a real target: a lab tab or a dock instrument', () => {
    for (const tool of CABINET_TOOLS.filter((candidate) => candidate.status === 'available')) {
      expect(tool.target.kind, tool.id).not.toBe('none');
      if (tool.target.kind === 'lab-tab') expect(LAB_TABS, tool.id).toContain(tool.target.tab);
      if (tool.target.kind === 'instrument') expect(Object.keys(INSTRUMENT_BENCH), tool.id).toContain(tool.target.tab);
      expect(tool.limitation.length, tool.id).toBeGreaterThan(10);
    }
  });

  it('gives planned tools no target, so the scene has no control that does nothing', () => {
    for (const tool of CABINET_TOOLS.filter((candidate) => candidate.status === 'planned')) {
      expect(tool.target.kind, tool.id).toBe('none');
    }
  });

  it('states what each tool cannot do', () => {
    expect(cabinetTool('esd-strap')?.limitation).toMatch(/not modelled|Not built/i);
  });
});
