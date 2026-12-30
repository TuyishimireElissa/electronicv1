import { describe, expect, it } from 'vitest';
import { MISSION_MAP } from '../data/missions';
import { sanitizeProfile } from '../state/persistence';
import { FEATURED_MISSION_IDS, WORKSHOP_ORDERS, careerLevel, careerLevelProgress, orderForMission, rewardForMission } from './career';

describe('repair career', () => {
  it('features the mouse, speaker, and low-voltage board orders', () => {
    expect(FEATURED_MISSION_IDS).toEqual(['mouse-indicator', 'speaker-no-sound', 'power-board-regulation']);
    expect(WORKSHOP_ORDERS).toHaveLength(3);
    expect(orderForMission('mouse-indicator')?.credits).toBe(80);
    expect(rewardForMission(MISSION_MAP['speaker-no-sound'])).toBe(120);
  });

  it('derives career levels without inventing rewards', () => {
    expect(careerLevel(0)).toBe(1);
    expect(careerLevel(249)).toBe(1);
    expect(careerLevel(250)).toBe(2);
    expect(careerLevelProgress(125)).toBe(50);
    expect(careerLevelProgress(250)).toBe(0);
  });

  it('keeps legacy profiles valid while sanitizing optional career fields', () => {
    const legacy = sanitizeProfile({ name: 'Legacy learner', xp: 25, achievements: [], createdAt: '2026-01-01T00:00:00.000Z' });
    expect(legacy).not.toHaveProperty('credits');
    expect(legacy).not.toHaveProperty('completedOrders');
    const career = sanitizeProfile({ ...legacy, credits: 80, completedOrders: ['mouse-indicator', 'mouse-indicator'], upgrades: ['task-light'] });
    expect(career.credits).toBe(80);
    expect(career.completedOrders).toEqual(['mouse-indicator']);
    expect(career.upgrades).toEqual(['task-light']);
    expect(sanitizeProfile({ ...career, credits: -10 }).credits).toBe(0);
  });
});
