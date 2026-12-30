import { describe, expect, it } from 'vitest';
import { PRACTICAL_ASSESSMENT_TASKS } from '../data/assessments';
import { LESSON_MAP } from '../data/lessons';
import { gradePracticalAssessment } from './assessment';
import { runLessonExperiment } from './experiments';

function simulatedAnswers(): Record<string, string> {
  return Object.fromEntries(PRACTICAL_ASSESSMENT_TASKS.map((task) => {
    const result = runLessonExperiment(LESSON_MAP[task.lessonId]);
    expect(result.passed).toBe(true);
    return [task.id, String(result.value)];
  }));
}

describe('practical final assessment', () => {
  it('grades numerical readings against fresh simulation results across pathways', () => {
    const grade = gradePracticalAssessment(simulatedAnswers());
    expect(grade.score).toBe(PRACTICAL_ASSESSMENT_TASKS.length);
    expect(grade.percentage).toBe(100);
    for (const result of grade.results) {
      expect(result.simulationPassed).toBe(true);
      expect(result.correct).toBe(true);
      expect(result.answerError.withinTolerance).toBe(true);
      expect(result.modelNote).toBeTruthy();
    }
  });

  it('does not award credit for missing or non-numeric readings', () => {
    const answers = Object.fromEntries(PRACTICAL_ASSESSMENT_TASKS.map((task) => [task.id, 'not a number']));
    const grade = gradePracticalAssessment(answers);
    expect(grade.score).toBe(0);
    expect(grade.results.every((result) => !result.correct && !result.answerError.withinTolerance)).toBe(true);
  });

  it('reports an unsupported experiment instead of silently scoring it', () => {
    const answers = simulatedAnswers();
    const grade = gradePracticalAssessment(answers, (lesson) => {
      if (lesson.id === 'current') throw new Error('Unsupported test condition');
      return runLessonExperiment(lesson);
    });
    expect(grade.score).toBe(PRACTICAL_ASSESSMENT_TASKS.length - 1);
    const unsupported = grade.results.find((result) => result.task.lessonId === 'current');
    expect(unsupported?.simulationPassed).toBe(false);
    expect(unsupported?.simulationError).toContain('Unsupported test condition');
    expect(unsupported?.correct).toBe(false);
  });
});
