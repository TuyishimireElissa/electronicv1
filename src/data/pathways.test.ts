import { describe, expect, it } from 'vitest';
import { LESSONS } from './lessons';
import { LEARNING_PATHWAYS, pathwayStatus } from './pathways';
import { PROJECT_MAP } from './projects';
import { hasLessonExperiment } from '../sim/experiments';
import type { LabProgress } from '../sim/types';

describe('eight electronics learning pathways', () => {
  it('contains eight complete domains and assigns every lesson exactly once', () => {
    expect(LEARNING_PATHWAYS).toHaveLength(8);
    expect(new Set(LEARNING_PATHWAYS.map((pathway) => pathway.id)).size).toBe(8);
    const assigned = LEARNING_PATHWAYS.flatMap((pathway) => pathway.lessonIds);
    expect(assigned).toHaveLength(LESSONS.length);
    expect(new Set(assigned).size).toBe(LESSONS.length);
    expect(assigned.sort()).toEqual(LESSONS.map((lesson) => lesson.id).sort());
  });

  it('links every pathway to real projects and solver-backed lessons', () => {
    for (const pathway of LEARNING_PATHWAYS) {
      expect(pathway.projectIds.length).toBeGreaterThan(0);
      expect(pathway.outcome.length).toBeGreaterThan(20);
      for (const projectId of pathway.projectIds) expect(PROJECT_MAP[projectId], `${pathway.id} ${projectId}`).toBeDefined();
      for (const lessonId of pathway.lessonIds) {
        const lesson = LESSONS.find((candidate) => candidate.id === lessonId);
        expect(lesson, `${pathway.id} ${lessonId}`).toBeDefined();
        expect(hasLessonExperiment(lesson!), lessonId).toBe(true);
      }
    }
  });

  it('reports progress and selects the first incomplete lesson', () => {
    const pathway = LEARNING_PATHWAYS[0];
    const progress: LabProgress = { lessons: { units: { completed: true, quizCorrect: true, experimentDone: true, demoRan: true } }, missions: {}, assessments: {} };
    const status = pathwayStatus(pathway, progress);
    expect(status.completed).toBe(1);
    expect(status.total).toBe(pathway.lessonIds.length);
    expect(status.nextLesson.id).toBe('voltage');
    expect(status.percent).toBeGreaterThan(0);
    expect(status.complete).toBe(false);
  });
});
