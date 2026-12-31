import { describe, expect, it } from 'vitest';
import { compileBoard } from './compile';
import { readMeter, type MeterInput } from './meterLeads';
import { createDividerCard, createLedCard } from './samples';
import { simulateCircuit } from '../sim/solver';
import type { PcbBoard } from './model';

/**
 * Expected values here are analytic, not solver output:
 * - divider card: VCC (TP2:1) is 5 V above GND (J1:2), OUT (TP1:1) is 2.5 V (two equal 1 kΩ resistors).
 * - R1 between TP1 and TP2 on the unpowered board is one 1 kΩ resistor.
 */

function compiledFor(board: PcbBoard, supplyConnected: boolean) {
  const compiled = compileBoard(board, { supplyConnected });
  return { compiled, result: simulateCircuit(compiled.circuit, { analysis: 'dc' }) };
}

const PLUGGED: MeterInput = { a: { socket: 'vOhm', contact: 'TP2:1' }, b: { socket: 'com', contact: 'J1:2' } };

describe('meter lead state', () => {
  it('reads the divider supply as 5 V when both leads are plugged in correctly and touch VCC and GND', () => {
    const board = createDividerCard();
    const { compiled, result } = compiledFor(board, true);
    const reading = readMeter(board, compiled, result, 'dcv', PLUGGED, { supplyConnected: true, charge: 'discharged' });
    expect(reading.status).toBe('reading');
    expect(reading.value).toBeCloseTo(5, 6);
  });

  it('a probe moved to another node changes the reading to that node’s analytic value (OUT is 2.5 V)', () => {
    const board = createDividerCard();
    const { compiled, result } = compiledFor(board, true);
    const moved: MeterInput = { ...PLUGGED, a: { socket: 'vOhm', contact: 'TP1:1' } };
    const reading = readMeter(board, compiled, result, 'dcv', moved, { supplyConnected: true, charge: 'discharged' });
    expect(reading.status).toBe('reading');
    expect(reading.value).toBeCloseTo(2.5, 6);
  });

  it('an unplugged lead is a lead problem, never a reading', () => {
    const board = createDividerCard();
    const { compiled, result } = compiledFor(board, true);
    const unplugged: MeterInput = { ...PLUGGED, a: { socket: null, contact: 'TP2:1' } };
    const reading = readMeter(board, compiled, result, 'dcv', unplugged, { supplyConnected: true, charge: 'discharged' });
    expect(reading.status).toBe('lead');
    expect(Number.isNaN(reading.value)).toBe(true);
    expect(reading.warning).toContain('unplugged');
  });

  it('the red lead in COM is refused with a message that names the socket to use', () => {
    const board = createDividerCard();
    const { compiled, result } = compiledFor(board, true);
    const swapped: MeterInput = { a: { socket: 'com', contact: 'TP2:1' }, b: { socket: 'vOhm', contact: 'J1:2' } };
    const reading = readMeter(board, compiled, result, 'dcv', swapped, { supplyConnected: true, charge: 'discharged' });
    expect(reading.status).toBe('lead');
    expect(Number.isNaN(reading.value)).toBe(true);
    expect(reading.warning).toContain('Move it to VΩ');
  });

  it('a probe in the air is a contact problem, not a value taken from the last point it touched', () => {
    const board = createDividerCard();
    const { compiled, result } = compiledFor(board, true);
    const airborne: MeterInput = { ...PLUGGED, b: { socket: 'com', contact: null } };
    const reading = readMeter(board, compiled, result, 'dcv', airborne, { supplyConnected: true, charge: 'discharged' });
    expect(reading.status).toBe('contact');
    expect(Number.isNaN(reading.value)).toBe(true);
  });

  it('resistance on an energised board is refused by the board meter, and the refusal is shown as refused', () => {
    const board = createLedCard();
    const { compiled, result } = compiledFor(board, true);
    const input: MeterInput = { a: { socket: 'vOhm', contact: 'R1:1' }, b: { socket: 'com', contact: 'R1:2' } };
    const reading = readMeter(board, compiled, result, 'resistance', input, { supplyConnected: true, charge: 'discharged' });
    expect(reading.status).toBe('refused');
    expect(reading.warning).toContain('Energised');
  });

  it('isolated board: continuity between OUT and VCC reads the one 1 kΩ resistor (analytic), and is not a beep', () => {
    const board = createDividerCard();
    const { compiled, result } = compiledFor(board, false);
    const input: MeterInput = { a: { socket: 'vOhm', contact: 'TP1:1' }, b: { socket: 'com', contact: 'TP2:1' } };
    const reading = readMeter(board, compiled, result, 'continuity', input, { supplyConnected: false, charge: 'discharged' });
    expect(reading.status).toBe('reading');
    expect(reading.value).toBeCloseTo(1000, 3);
    expect(reading.warning).toContain('No beep');
  });

  it('DC current with both probes on two different parts is not a valid series measurement', () => {
    const board = createDividerCard();
    const { compiled, result } = compiledFor(board, true);
    const input: MeterInput = { a: { socket: 'vOhm', contact: 'R1:1' }, b: { socket: 'com', contact: 'TP1:1' } };
    const reading = readMeter(board, compiled, result, 'current', input, { supplyConnected: true, charge: 'discharged' });
    expect(reading.status).toBe('refused');
    expect(Number.isNaN(reading.value)).toBe(true);
  });
});
