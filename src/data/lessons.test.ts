import { describe, expect, it } from 'vitest';
import { LESSONS } from './lessons';
import { PROJECT_MAP } from './projects';

describe('guided lesson catalog', () => {
  it('keeps lesson IDs unique and every demo linked to a real project', () => {
    expect(new Set(LESSONS.map((lesson) => lesson.id)).size).toBe(LESSONS.length);
    for (const lesson of LESSONS) {
      expect(PROJECT_MAP[lesson.demoProjectId], `${lesson.id} demo project`).toBeDefined();
      expect(lesson.quiz.correct).toBeGreaterThanOrEqual(0);
      expect(lesson.quiz.correct).toBeLessThan(lesson.quiz.options.length);
      expect(Number.isFinite(lesson.measurement.expected)).toBe(true);
    }
  });

  it('includes the solver-backed high-pass phase experiment', () => {
    const lesson = LESSONS.find((candidate) => candidate.id === 'filter-phase');
    expect(lesson).toBeDefined();
    expect(lesson?.demoProjectId).toBe('high-pass-filter');
    expect(lesson?.measurement).toMatchObject({ expected: 45, unit: '°' });
  });
});
