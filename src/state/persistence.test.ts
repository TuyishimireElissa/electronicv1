import { beforeEach, describe, expect, it } from 'vitest';
import { loadProgress, saveProgress, resetLocalLab } from './persistence';
import type { LabProgress } from '../sim/types';

describe('local persistence', () => {
  beforeEach(() => localStorage.clear());

  it('round-trips diagnosis and verification progress instead of dropping it', () => {
    const progress: LabProgress = {
      lessons: {},
      missions: {
        'mouse-indicator': {
          solved: true,
          attempts: 3,
          lastAttempt: 'Repair verified',
          diagnosisScore: 88,
          diagnosisPassed: true,
          verificationPassed: true,
        },
      },
      assessments: { 'skill-check': 100 },
    };
    saveProgress(progress);
    expect(loadProgress()).toEqual(progress);
  });

  it('sanitizes malformed saved progress and clamps scores', () => {
    localStorage.setItem('eml:progress', JSON.stringify({
      missions: { board: { solved: true, attempts: -4, diagnosisScore: 140, diagnosisPassed: 'yes', verificationPassed: true } },
      assessments: { bad: Number.NaN, good: 80 },
    }));
    const loaded = loadProgress();
    expect(loaded.missions.board).toMatchObject({ solved: true, attempts: 0, diagnosisScore: 100, verificationPassed: true });
    expect(loaded.missions.board.diagnosisPassed).toBeUndefined();
    expect(loaded.assessments).toEqual({ good: 80 });
  });

  it('reset removes the welcome-guide preference with other local data', async () => {
    localStorage.setItem('eml:onboarded', 'true');
    localStorage.setItem('eml:current', '{}');
    await resetLocalLab();
    expect(localStorage.getItem('eml:onboarded')).toBeNull();
    expect(localStorage.getItem('eml:current')).toBeNull();
  });
});
