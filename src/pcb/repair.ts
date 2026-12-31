import { faultStructureError, type PcbFault } from './faults';
import type { PcbBoard } from './model';

/**
 * Board edits that change faults. A fault is removed only by a valid operation on the board, and
 * the design (its parts, tracks and vias) is never changed. Removing the fault restores the
 * designed behaviour exactly, because the design was never edited.
 */

/** Removes one fault from the board. The fault's elements, which are part of the design, are unchanged. */
export function resolveFault(board: PcbBoard, faultId: string): PcbBoard {
  if (!board.faults.some((fault) => fault.id === faultId)) return board;
  return { ...board, faults: board.faults.filter((fault) => fault.id !== faultId) };
}

/** Fits the designed part to a component: removes its missing, wrong-value and damage faults. */
export function replaceComponent(board: PcbBoard, componentId: string): PcbBoard {
  const isComponentFault = (fault: PcbFault) => 'componentId' in fault && fault.componentId === componentId;
  if (!board.faults.some(isComponentFault)) return board;
  return { ...board, faults: board.faults.filter((fault) => !isComponentFault(fault)) };
}

/** Adds a practice fault if its structure is valid and no identical fault exists. */
export function injectFault(board: PcbBoard, fault: PcbFault): { board: PcbBoard; error: string | null } {
  const error = faultStructureError(board, fault);
  if (error) return { board, error };
  const key = JSON.stringify({ ...fault, id: undefined });
  if (board.faults.some((existing) => JSON.stringify({ ...existing, id: undefined }) === key)) {
    return { board, error: 'That fault is already on the board.' };
  }
  return { board: { ...board, faults: [...board.faults, fault] }, error: null };
}

export function nextFaultId(board: PcbBoard): string {
  const numbers = board.faults.map((fault) => Number(fault.id.replace(/^F/, ''))).filter(Number.isFinite);
  return `F${(numbers.length ? Math.max(...numbers) : 0) + 1}`;
}

/** Restores the design: removes every fault from the board. */
export function clearFaults(board: PcbBoard): PcbBoard {
  return board.faults.length ? { ...board, faults: [] } : board;
}
