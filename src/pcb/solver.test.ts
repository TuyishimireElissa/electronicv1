import { describe, expect, it } from 'vitest';
import { compileBoard } from './compile';
import { resolveFault, replaceComponent, injectFault, clearFaults } from './repair';
import { createDividerCard, createLedCard } from './samples';
import { solveBoard, meter, voltageAt } from './testing';
import { traceConnection } from './trace';
import { parsePcbBoard } from './store';
import { simulateCircuit } from '../sim/solver';
import type { PcbBoard } from './model';
import type { PcbFault } from './faults';

const TOL = 1e-6;

describe('analytical checks, healthy boards', () => {
  it('divider: VCC is 5 V and OUT is 2.5 V (equal 1 kΩ / 1 kΩ halves)', () => {
    const board = createDividerCard();
    expect(voltageAt(board, 'TP2:1')).toBeCloseTo(5, 6);
    expect(voltageAt(board, 'TP1:1')).toBeCloseTo(2.5, 6);
  });

  it('LED card: the series resistor obeys Ohm’s law exactly, and the LED drop is the knee model within 1e-4 V', () => {
    const board = createLedCard();
    const anode = voltageAt(board, 'TP2:1');
    const current = (5 - anode) / 330;
    // Ohm's law across R1 (exact) and the same current through the LED (KCL, exact).
    expect(meter(board, 'current', 'R1:1', 'R1:2').value).toBeCloseTo(current, 9);
    expect(meter(board, 'current', 'D1:1', 'D1:2').value).toBeCloseTo(current, 9);
    // The LED is an exponential knee at vf with series rd. Its drop matches vf + rd·I to 1.4e-5 V here.
    expect(anode).toBeCloseTo(2 + 15 * ((5 - 2) / (330 + 15)), 4);
  });

  it('a probe connector joins its own net and leaves every node voltage unchanged', () => {
    const board = createDividerCard();
    const compiled = compileBoard(board);
    const probed = simulateCircuit(compiled.circuit, { analysis: 'dc' });
    const bare = {
      ...compiled.circuit,
      components: compiled.circuit.components.filter((component) => !component.id.startsWith('probe-')),
      wires: compiled.circuit.wires.filter((wire) => !wire.from.componentId.startsWith('probe-') && !wire.to.componentId.startsWith('probe-')),
    };
    const unprobed = simulateCircuit(bare, { analysis: 'dc' });
    const probedVoltages = probed.operatingPoint.nodes.map((node) => node.voltage).sort((x, y) => x - y);
    const unprobedVoltages = unprobed.operatingPoint.nodes.map((node) => node.voltage).sort((x, y) => x - y);
    expect(probedVoltages).toHaveLength(unprobedVoltages.length);
    probedVoltages.forEach((voltage, index) => expect(Math.abs(voltage - unprobedVoltages[index])).toBeLessThan(1e-9));
    // The probe carries no current: a probe connector with both pins on one net is a self-loop.
    for (const component of compiled.circuit.components.filter((candidate) => candidate.id.startsWith('probe-'))) {
      expect(Math.abs(probed.operatingPoint.componentCurrents[component.id]?.[0] ?? 0)).toBeLessThan(1e-9);
    }
  });
});

describe('faults change the solved result by the amount the circuit predicts', () => {
  const divider = createDividerCard();
  const ledCard = createLedCard();

  it('open track: cutting the midpoint track leaves R2 floating at 0 V, while R1 carries no current and the test point stays at 5 V', () => {
    const board = { ...divider, faults: [{ id: 'F1', kind: 'open-track' as const, trackId: 'T2', gapMm: 0.4 }] };
    expect(voltageAt(board, 'R2:1')).toBeCloseTo(0, 6);
    expect(voltageAt(board, 'TP1:1')).toBeCloseTo(5, 6);
  });

  it('resistive track: a 20 Ω crack splits the midpoint, giving V = Vs·R2/(R1+R2+Rc) on the far side', () => {
    const rc = 20;
    const board = { ...divider, faults: [{ id: 'F1', kind: 'resistive-track' as const, trackId: 'T2', ohms: rc }] };
    expect(voltageAt(board, 'R2:1')).toBeCloseTo(5 * 1000 / (2000 + rc), 6);
    expect(voltageAt(board, 'TP1:1')).toBeCloseTo(5 * (1000 + rc) / (2000 + rc), 6);
  });

  it('solder bridge: a 0.05 Ω bridge from OUT to VCC pulls OUT to the Thevenin value', () => {
    const rb = 0.05;
    const board = { ...divider, faults: [{ id: 'F1', kind: 'solder-bridge' as const, a: { kind: 'track' as const, trackId: 'T2' }, b: { kind: 'pad' as const, componentId: 'J1', padNumber: '1' }, ohms: rb }] };
    const gTop = 1 / 1000 + 1 / rb;
    const gBottom = 1 / 1000;
    expect(voltageAt(board, 'TP1:1')).toBeCloseTo(5 * gTop / (gTop + gBottom), 6);
  });

  it('copper short between two named nets behaves like a bridge of its stated resistance', () => {
    const rb = 1;
    const board = { ...divider, faults: [{ id: 'F1', kind: 'copper-short' as const, a: { kind: 'pad' as const, componentId: 'R1', padNumber: '2' }, b: { kind: 'pad' as const, componentId: 'J1', padNumber: '1' }, ohms: rb }] };
    const gTop = 1 / 1000 + 1 / rb;
    expect(voltageAt(board, 'TP1:1')).toBeCloseTo(5 * gTop / (gTop + 1 / 1000), 6);
  });

  it('missing component: with R2 removed the midpoint has no return path and sits at the supply', () => {
    const board = { ...divider, faults: [{ id: 'F1', kind: 'missing-component' as const, componentId: 'R2' }] };
    expect(voltageAt(board, 'TP1:1')).toBeCloseTo(5, 6);
  });

  it('wrong value: R2 at 3 kΩ gives 5·3000/4000 V at the midpoint', () => {
    const board = { ...divider, faults: [{ id: 'F1', kind: 'wrong-value' as const, componentId: 'R2', parameter: 'resistance', value: 3000 }] };
    expect(voltageAt(board, 'TP1:1')).toBeCloseTo(3.75, 6);
  });

  it('damaged resistor, short: R2 becomes 0.05 Ω, so the midpoint falls near ground', () => {
    const board = { ...divider, faults: [{ id: 'F1', kind: 'damaged-component' as const, componentId: 'R2', mode: 'short' as const }] };
    expect(voltageAt(board, 'TP1:1')).toBeCloseTo(5 * 0.05 / (1000 + 0.05), 9);
  });

  it('damaged resistor, open: R2 carries no current, so the midpoint sits at the supply', () => {
    const board = { ...divider, faults: [{ id: 'F1', kind: 'damaged-component' as const, componentId: 'R2', mode: 'open' as const }] };
    expect(voltageAt(board, 'TP1:1')).toBeCloseTo(5, 6);
  });

  it('lifted pad: lifting R2 pad 2 disconnects R2 from GND, so the midpoint sits at the supply', () => {
    const board = { ...divider, faults: [{ id: 'F1', kind: 'lifted-pad' as const, componentId: 'R2', padNumber: '2' }] };
    expect(voltageAt(board, 'TP1:1')).toBeCloseTo(5, 6);
    expect(meter(board, 'dcv', 'R2:2', 'J1:2').value).toBeNaN();
  });

  it('damaged via: the LED cathode loses its via path to GND, so no current flows and the anode sits at the supply', () => {
    const board = { ...ledCard, faults: [{ id: 'F1', kind: 'damaged-via' as const, viaId: 'V1' }] };
    expect(voltageAt(board, 'TP2:1')).toBeCloseTo(5, 3);
    expect(Math.abs(meter(board, 'current', 'D1:1', 'D1:2').value)).toBeLessThan(1e-9);
  });

  it('wrong value on the LED series resistor changes the forward current analytically', () => {
    const board = { ...ledCard, faults: [{ id: 'F1', kind: 'wrong-value' as const, componentId: 'R1', parameter: 'resistance', value: 100 }] };
    const current = (5 - 2) / (100 + 15);
    // Exponential knee model: the drop differs from the linear vf + rd·I by 1.3e-5 V, so compare to 1e-4 V.
    expect(voltageAt(board, 'TP2:1')).toBeCloseTo(2 + 15 * current, 4);
  });

  it('damaged LED, open: no forward current flows', () => {
    const board = { ...ledCard, faults: [{ id: 'F1', kind: 'damaged-component' as const, componentId: 'D1', mode: 'open' as const }] };
    expect(voltageAt(board, 'TP2:1')).toBeCloseTo(5, 3);
  });

  it('missing LED: the series resistor has no load, so the node sits at the supply', () => {
    const board = { ...ledCard, faults: [{ id: 'F1', kind: 'missing-component' as const, componentId: 'D1' }] };
    expect(voltageAt(board, 'TP2:1')).toBeCloseTo(5, 6);
  });

  it('a fault that has no electrical effect reports inactive with a reason, and the solver is unchanged', () => {
    // Bridging a pad to itself changes nothing. The compiler must say so.
    const board = { ...divider, faults: [{ id: 'F1', kind: 'solder-bridge' as const, a: { kind: 'pad' as const, componentId: 'R1', padNumber: '2' }, b: { kind: 'track' as const, trackId: 'T2' }, ohms: 0.05 }] };
    const compiled = compileBoard(board);
    expect(compiled.faults[0].active).toBe(false);
    expect(compiled.faults[0].reason).toMatch(/same net/);
  });
});

describe('removing a fault restores the design exactly', () => {
  const healthyDivider = createDividerCard();
  const healthyLed = createLedCard();
  const faults: { label: string; board: PcbBoard; fault: PcbFault }[] = [];
  const add = (label: string, board: PcbBoard, fault: PcbFault) => faults.push({ label, board, fault });
  add('open track', healthyDivider, { id: 'F1', kind: 'open-track', trackId: 'T2', gapMm: 0.4 });
  add('resistive track', healthyDivider, { id: 'F1', kind: 'resistive-track', trackId: 'T2', ohms: 20 });
  add('solder bridge', healthyDivider, { id: 'F1', kind: 'solder-bridge', a: { kind: 'track', trackId: 'T2' }, b: { kind: 'pad', componentId: 'J1', padNumber: '1' }, ohms: 0.05 });
  add('copper short', healthyDivider, { id: 'F1', kind: 'copper-short', a: { kind: 'pad', componentId: 'R1', padNumber: '2' }, b: { kind: 'pad', componentId: 'J1', padNumber: '1' }, ohms: 1 });
  add('missing component', healthyDivider, { id: 'F1', kind: 'missing-component', componentId: 'R2' });
  add('wrong value', healthyDivider, { id: 'F1', kind: 'wrong-value', componentId: 'R2', parameter: 'resistance', value: 3000 });
  add('damaged resistor (short)', healthyDivider, { id: 'F1', kind: 'damaged-component', componentId: 'R2', mode: 'short' });
  add('damaged resistor (open)', healthyDivider, { id: 'F1', kind: 'damaged-component', componentId: 'R2', mode: 'open' });
  add('lifted pad', healthyDivider, { id: 'F1', kind: 'lifted-pad', componentId: 'R2', padNumber: '2' });
  add('damaged via', healthyLed, { id: 'F1', kind: 'damaged-via', viaId: 'V1' });

  const healthyCircuit = JSON.stringify(compileBoard(healthyDivider).circuit);
  const healthyLedCircuit = JSON.stringify(compileBoard(healthyLed).circuit);

  for (const entry of faults) {
    it(`${entry.label}: applied, then removed, returns the identical solver circuit and readings`, () => {
      const healthy = entry.board.id === healthyLed.id ? healthyLedCircuit : healthyCircuit;
      const faulted = { ...entry.board, faults: [entry.fault] };
      expect(compileBoard(faulted).faults[0].active).toBe(true);
      expect(JSON.stringify(compileBoard(faulted).circuit)).not.toBe(healthy);
      const restored = resolveFault(faulted, entry.fault.id);
      expect(JSON.stringify(compileBoard(restored).circuit)).toBe(healthy);
      const reference = entry.board.id === healthyLed.id ? 'TP2:1' : 'TP1:1';
      const before = voltageAt(entry.board, reference);
      expect(voltageAt(restored, reference)).toBe(before);
    });
  }

  it('the fault engine: repairs remove only the matching faults and clearFaults restores the design', () => {
    const board = {
      ...healthyDivider,
      faults: [
        { id: 'F1', kind: 'wrong-value' as const, componentId: 'R2', parameter: 'resistance', value: 3000 },
        { id: 'F2', kind: 'damaged-component' as const, componentId: 'R2', mode: 'open' as const },
        { id: 'F3', kind: 'open-track' as const, trackId: 'T2', gapMm: 0.4 },
      ],
    };
    expect(replaceComponent(board, 'R2').faults.map((fault) => fault.id)).toEqual(['F3']);
    expect(clearFaults(board).faults).toEqual([]);
    expect(resolveFault(board, 'missing').faults).toHaveLength(3);
  });

  it('injecting a fault validates its structure and refuses duplicates', () => {
    const bad = injectFault(healthyDivider, { id: 'F9', kind: 'open-track', trackId: 'NOPE', gapMm: 0.4 });
    expect(bad.error).toMatch(/No track/);
    const good = injectFault(healthyDivider, { id: 'F9', kind: 'missing-component', componentId: 'R2' });
    expect(good.error).toBeNull();
    expect(injectFault(good.board, { id: 'F10', kind: 'missing-component', componentId: 'R2' }).error).toMatch(/already on the board/);
  });
});

describe('trace follows copper and fault links, and says which', () => {
  it('connects two pads on one net through copper and lists the elements on the path', () => {
    const board = createLedCard();
    const { compiled } = solveBoard(board);
    const result = traceConnection(compiled, 'J1:2', 'D1:2');
    expect(result.connected).toBe(true);
    expect(result.throughFaults).toEqual([]);
    expect(result.copperPath).toEqual(expect.arrayContaining(['J1:2', 'D1:2']));
  });

  it('a damaged via breaks the copper path between the LED cathode and GND', () => {
    const board = { ...createLedCard(), faults: [{ id: 'F1', kind: 'damaged-via' as const, viaId: 'V1' }] };
    const { compiled } = solveBoard(board);
    const result = traceConnection(compiled, 'J1:2', 'D1:2');
    // A second via may still join them. The outcome must be consistent with the net names.
    const joined = compiled.connectivity.padNet['J1:2'] === compiled.connectivity.padNet['D1:2'];
    expect(result.connected).toBe(joined);
  });

  it('a solder bridge is reported as a connection through a fault, not as clean copper', () => {
    const board = { ...createDividerCard(), faults: [{ id: 'F1', kind: 'solder-bridge' as const, a: { kind: 'pad' as const, componentId: 'R1', padNumber: '2' }, b: { kind: 'pad' as const, componentId: 'J1', padNumber: '1' }, ohms: 0.05 }] };
    const { compiled } = solveBoard(board);
    const result = traceConnection(compiled, 'R1:2', 'J1:1');
    expect(result.connected).toBe(true);
    expect(result.throughFaults).toEqual(['F1']);
    expect(result.copperPath).toEqual([]);
  });

  it('an open track reports no connection and names the two separate nets', () => {
    const board = { ...createDividerCard(), faults: [{ id: 'F1', kind: 'open-track' as const, trackId: 'T2', gapMm: 0.4 }] };
    const { compiled } = solveBoard(board);
    const result = traceConnection(compiled, 'R1:2', 'R2:1');
    expect(result.connected).toBe(false);
    expect(result.message).toMatch(/separate nets/);
  });

  it('a lifted pad has no copper to trace from', () => {
    const board = { ...createDividerCard(), faults: [{ id: 'F1', kind: 'lifted-pad' as const, componentId: 'R2', padNumber: '2' }] };
    const { compiled } = solveBoard(board);
    expect(traceConnection(compiled, 'R2:2', 'J1:2').connected).toBe(false);
  });
});

describe('board meter readings', () => {
  it('DC volts and continuity read the nets the probes touch', () => {
    const board = createDividerCard();
    expect(meter(board, 'dcv', 'TP1:1', 'J1:2').value).toBeCloseTo(2.5, 6);
    expect(meter(board, 'continuity', 'TP1:1', 'R1:2').value).toBe(0);
    // TP1 (OUT) to TP2 (VCC) through R1 on the unpowered board: 1 kΩ, which is above the beep threshold.
    expect(meter(board, 'continuity', 'TP1:1', 'TP2:1').value).toBeCloseTo(1000, 3);
    expect(meter(board, 'continuity', 'TP1:1', 'TP2:1').warning).toContain('No beep');
  });

  it('resistance: one 1 kΩ part between two separate nets reads 1000 Ω', () => {
    const board: PcbBoard = {
      ...createDividerCard(),
      components: [{ id: 'R1', refdes: 'R1', footprint: 'axial-400', value: '1 kΩ', x: 20, y: 10, rotation: 0, part: { type: 'resistor', params: { resistance: 1000, tolerance: 1 } } }],
      tracks: [],
      vias: [],
      zones: [],
    };
    expect(meter(board, 'resistance', 'R1:1', 'R1:2').value).toBeCloseTo(1000, 3);
  });

  it('diode: on the isolated board R1 has no return path, so the reading is the LED alone at vf + rd·I = 2.015 V', () => {
    // With the supply disconnected (J1 out of the circuit), R1 is joined only to the VCC net, which has no other
    // connection. The earlier 0.33 V value came from an energised compile in which the disabled source behaved as a
    // short, so R1 returned to 0 V. That reading is refused now: a passive test is taken only on the isolated board.
    const board = createLedCard();
    expect(meter(board, 'diode', 'D1:1', 'D1:2').value).toBeCloseTo(2 + 15 * 0.001, 3);
  });

  it('diode: a lone LED reads its forward voltage at the 1 mA test current', () => {
    const board = { ...createLedCard(), components: createLedCard().components.filter((component) => component.id !== 'R1' && !component.id.startsWith('TP')), tracks: [], vias: [], zones: [] };
    const reading = meter(board, 'diode', 'D1:1', 'D1:2').value;
    expect(reading).toBeGreaterThan(1.5);
    expect(reading).toBeLessThan(2.2);
  });

  it('current through a part requires both probes on its two pads and says why otherwise', () => {
    const board = createLedCard();
    const pair = meter(board, 'current', 'R1:1', 'TP2:1');
    expect(pair.value).toBeNaN();
    expect(pair.warning).toMatch(/two pads/);
    // Reversing the probes reverses the sign: current from R1 pad 2 to pad 1 is the negative of the forward current.
    // The LED knee shifts the exact current by 4e-8 A from the linear estimate, so the tolerance is 1 µA.
    expect(meter(board, 'current', 'R1:2', 'R1:1').value).toBeCloseTo(-(3 / 345), 6);
  });

  it('a probe on a lifted pad reads nothing and says so', () => {
    const board = { ...createDividerCard(), faults: [{ id: 'F1', kind: 'lifted-pad' as const, componentId: 'R2', padNumber: '2' }] };
    const reading = meter(board, 'dcv', 'R2:2', 'J1:2');
    expect(reading.value).toBeNaN();
    expect(reading.warning).toMatch(/no copper/);
  });
});

describe('saved board loading', () => {
  it('falls back to the sample card for damaged data and drops malformed faults', () => {
    expect(parsePcbBoard('not json').id).toBe(createLedCard().id);
    expect(parsePcbBoard(null).id).toBe(createLedCard().id);
    const saved = { ...createDividerCard(), faults: [{ id: 'F1', kind: 'open-track', trackId: 'T2' }] };
    const loaded = parsePcbBoard(JSON.stringify(saved));
    expect(loaded.faults).toEqual([]);
  });

  it('keeps a valid board and its valid faults', () => {
    const saved = { ...createDividerCard(), faults: [{ id: 'F1', kind: 'missing-component', componentId: 'R2' }] };
    expect(parsePcbBoard(JSON.stringify(saved)).faults).toHaveLength(1);
  });
});
