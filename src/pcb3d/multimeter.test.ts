import { describe, expect, it } from 'vitest';
import { PCB_METER_MODES } from '../pcb/measure';
import { MULTIMETER_BODY_MM, MULTIMETER_DIAL, MULTIMETER_TERMINALS, PROBE_TERMINAL, dialPosition } from './multimeter';

describe('3D multimeter layout', () => {
  it('has one dial position for every instrument mode, with the instrument labels, in order', () => {
    expect(MULTIMETER_DIAL.map((position) => position.mode)).toEqual(PCB_METER_MODES.map((entry) => entry.id));
    expect(MULTIMETER_DIAL.map((position) => position.label)).toEqual(PCB_METER_MODES.map((entry) => entry.label));
  });

  it('spreads the positions across a 270 degree sweep with the first and last at the stops', () => {
    const angles = MULTIMETER_DIAL.map((position) => position.angleDeg);
    expect(angles[0]).toBe(-135);
    expect(angles[angles.length - 1]).toBe(135);
    for (let index = 1; index < angles.length; index += 1) expect(angles[index]).toBeGreaterThan(angles[index - 1]);
  });

  it('looks up a dial position by mode and rejects an unknown mode', () => {
    expect(dialPosition('resistance').label).toBe('Resistance');
    expect(() => dialPosition('frequency' as never)).toThrow();
  });

  it('puts both terminals on the body, on the front edge, with probe A on VΩ and probe B on COM', () => {
    const halfWidth = MULTIMETER_BODY_MM.width / 2;
    const halfDepth = MULTIMETER_BODY_MM.depth / 2;
    for (const terminal of Object.values(MULTIMETER_TERMINALS)) {
      expect(Math.abs(terminal.x)).toBeLessThan(halfWidth);
      expect(terminal.z).toBeGreaterThan(0);
      expect(terminal.z).toBeLessThan(halfDepth);
    }
    expect(PROBE_TERMINAL).toEqual({ a: 'vOhm', b: 'com' });
  });
});
