import { compileBoard, type PcbCompiled } from './compile';
import { simulateCircuit } from '../sim/solver';
import type { SimulationResult } from '../sim/types';
import { readPcb, type PcbMeterMode, type PcbReading } from './measure';
import type { PcbBoard } from './model';

/** Test helper: compiles a board and solves its DC operating point. Not used by the application UI. */
export function solveBoard(board: PcbBoard): { compiled: PcbCompiled; result: SimulationResult } {
  const compiled = compileBoard(board);
  const result = simulateCircuit(compiled.circuit, { analysis: 'dc' });
  return { compiled, result };
}

/**
 * Reads a meter through the real board meter path, with the probes given as board elements. The power state is the
 * one the mode requires: volts and current on the energised board, resistance, continuity and diode on the isolated
 * board. A learner must take passive readings in that state, so the helper never measures a state the bench would refuse.
 */
export function meter(board: PcbBoard, mode: PcbMeterMode, a: string, b: string): PcbReading {
  const supplyConnected = mode === 'dcv' || mode === 'current';
  const compiled = compileBoard(board, { supplyConnected });
  const result = simulateCircuit(compiled.circuit, { analysis: 'dc' });
  return readPcb(board, compiled, result, mode, a, b, { supplyConnected, charge: 'discharged' });
}

/** DC voltage of a board element above the GND pad J1:2 (both boards in the samples use it). */
export function voltageAt(board: PcbBoard, element: string, reference = 'J1:2'): number {
  return meter(board, 'dcv', element, reference).value;
}
