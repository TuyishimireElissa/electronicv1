import { useSyncExternalStore } from 'react';
import { createLedBoard, isValidBoardState, type BreadboardState } from './breadboard';

/**
 * One shared breadboard board for the whole app. The Breadboard workbench edits it and the
 * instrument bench measures it when the bench source is set to the breadboard. Storage key is
 * unchanged, so boards saved by earlier versions still load.
 */
export const BREADBOARD_STORAGE_KEY = 'eml:professional-breadboard-v1';

let current: BreadboardState | null = null;
const listeners = new Set<() => void>();

function readStorage(storage: Pick<Storage, 'getItem'> | undefined): BreadboardState {
  try {
    const saved = storage?.getItem(BREADBOARD_STORAGE_KEY);
    if (saved) {
      const parsed: unknown = JSON.parse(saved);
      if (isValidBoardState(parsed)) return parsed;
    }
  } catch { /* A damaged optional board save must not block the lab. */ }
  return createLedBoard();
}

function storageOrUndefined(): Storage | undefined {
  try { return typeof localStorage === 'undefined' ? undefined : localStorage; } catch { return undefined; }
}

export function getBreadboardBoard(): BreadboardState {
  if (!current) current = readStorage(storageOrUndefined());
  return current;
}

export type BreadboardUpdate = BreadboardState | ((board: BreadboardState) => BreadboardState);

export function setBreadboardBoard(update: BreadboardUpdate): void {
  const base = getBreadboardBoard();
  const next = typeof update === 'function' ? update(base) : update;
  if (next === base) return;
  current = next;
  try { storageOrUndefined()?.setItem(BREADBOARD_STORAGE_KEY, JSON.stringify(next)); } catch { /* Storage may be disabled; the board still works in memory. */ }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useBreadboardBoard(): BreadboardState {
  return useSyncExternalStore(subscribe, getBreadboardBoard, getBreadboardBoard);
}

/** Hole ids where the two meter probes touch the board. Shared by the workbench and the dock Multimeter. Not saved: probes are a session state. */
export interface BoardProbes { a: string | null; b: string | null }
let probes: BoardProbes = { a: null, b: null };
const probeListeners = new Set<() => void>();

export function getBoardProbes(): BoardProbes {
  return probes;
}

export function setBoardProbe(which: 'a' | 'b', hole: string | null): void {
  if (probes[which] === hole) return;
  probes = { ...probes, [which]: hole };
  probeListeners.forEach((listener) => listener());
}

export function useBoardProbes(): BoardProbes {
  return useSyncExternalStore((listener) => {
    probeListeners.add(listener);
    return () => { probeListeners.delete(listener); };
  }, getBoardProbes, getBoardProbes);
}

/** Test-only: forget the in-memory copy so the next read reloads from storage. */
export function resetBreadboardStoreForTests(): void {
  current = null;
  probes = { a: null, b: null };
}
