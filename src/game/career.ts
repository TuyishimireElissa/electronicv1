import type { RepairMission, UserProfile } from '../sim/types';

export const FEATURED_MISSION_IDS = ['mouse-indicator', 'speaker-no-sound', 'power-board-regulation'] as const;

export interface WorkshopOrder {
  missionId: string;
  customer: string;
  deviceLabel: string;
  request: string;
  credits: number;
  accent: string;
}

/** Fictional customers and payments are game rewards, never real-world financial claims. */
export const WORKSHOP_ORDERS: WorkshopOrder[] = [
  { missionId: 'mouse-indicator', customer: 'Maya · Kigali', deviceLabel: 'Computer mouse', request: 'The little power light went out, but the mouse still clicks.', credits: 80, accent: '#62e6cf' },
  { missionId: 'speaker-no-sound', customer: 'Noah · Music room', deviceLabel: 'Bluetooth speaker', request: 'The speaker is silent even though its input and supply are good.', credits: 120, accent: '#f5bd62' },
  { missionId: 'power-board-regulation', customer: 'Amina · Maker desk', deviceLabel: 'Desktop low-voltage board', request: 'The regulated output is too high. Please check the protection circuit.', credits: 140, accent: '#67b7ff' },
];

export const WORKSHOP_UPGRADES = [
  { id: 'task-light', name: 'Warm task light', cost: 150, description: 'Adds a warmer pool of light to the workbench.' },
  { id: 'magnifier', name: 'PCB magnifier', cost: 250, description: 'Unlocks a close-up camera preset for inspecting joints.' },
  { id: 'esd-mat', name: 'Premium ESD mat', cost: 300, description: 'Adds a visible grounded ESD mat and safety badge.' },
] as const;

export function orderForMission(missionId: string): WorkshopOrder | undefined {
  return WORKSHOP_ORDERS.find((order) => order.missionId === missionId);
}

export function careerLevel(xp: number): number {
  return Math.max(1, Math.floor(Math.max(0, xp) / 250) + 1);
}

export function careerLevelProgress(xp: number): number {
  return Math.max(0, Math.min(100, (Math.max(0, xp) % 250) / 250 * 100));
}

export function rewardForMission(mission: RepairMission): number {
  return orderForMission(mission.id)?.credits ?? (mission.difficulty === 'Beginner' ? 60 : mission.difficulty === 'Intermediate' ? 100 : 150);
}

export function isOrderComplete(profile: UserProfile, missionId: string): boolean {
  return Boolean(profile.completedOrders?.includes(missionId));
}

export function ownedUpgrade(profile: UserProfile, id: string): boolean {
  return Boolean(profile.upgrades?.includes(id));
}

export type WorkshopCue = 'click' | 'probe' | 'solder' | 'success' | 'error';

/** Small synthesized cues keep the game fully offline; sound is always optional. */
export function playWorkshopCue(cue: WorkshopCue, enabled: boolean): void {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AudioContextClass = window.AudioContext ?? (window as typeof window & { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const frequencies: Record<WorkshopCue, number> = { click: 440, probe: 880, solder: 220, success: 660, error: 180 };
    oscillator.type = cue === 'success' ? 'sine' : cue === 'solder' ? 'sawtooth' : 'triangle';
    oscillator.frequency.value = frequencies[cue];
    gain.gain.setValueAtTime(0.018, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + (cue === 'success' ? 0.22 : 0.09));
    oscillator.connect(gain); gain.connect(context.destination);
    oscillator.start(); oscillator.stop(context.currentTime + (cue === 'success' ? 0.22 : 0.09));
    oscillator.onended = () => void context.close();
  } catch { /* Audio is an enhancement; the game never depends on it. */ }
}
