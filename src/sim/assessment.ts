import { PRACTICAL_ASSESSMENT_TASKS, type PracticalAssessmentTask } from '../data/assessments';
import { LESSON_MAP } from '../data/lessons';
import type { Lesson } from './types';
import { runLessonExperiment, type LessonExperimentResult } from './experiments';
import { numericalError, type NumericalErrorReport } from './validation';

export interface PracticalTaskGrade {
  task: PracticalAssessmentTask;
  answer: number;
  simulatedValue: number;
  unit: string;
  correct: boolean;
  answerError: NumericalErrorReport;
  simulationPassed: boolean;
  simulationError: string;
  detail: string;
  modelNote: string;
}

export interface PracticalAssessmentGrade {
  results: PracticalTaskGrade[];
  score: number;
  total: number;
  percentage: number;
}

export type PracticalExperimentRunner = (lesson: Lesson) => LessonExperimentResult;

/**
 * Grade numerical answers against fresh solver experiments. The lesson's
 * documented target is used only to decide whether that experiment is valid;
 * the answer itself is compared with the actual simulated value.
 */
export function gradePracticalAssessment(
  answers: Record<string, string>,
  runner: PracticalExperimentRunner = runLessonExperiment,
): PracticalAssessmentGrade {
  const results = PRACTICAL_ASSESSMENT_TASKS.map((task): PracticalTaskGrade => {
    const lesson = LESSON_MAP[task.lessonId];
    if (!lesson) return {
      task, answer: Number.NaN, simulatedValue: Number.NaN, unit: '', correct: false,
      answerError: numericalError(Number.NaN, Number.NaN, 0), simulationPassed: false,
      simulationError: `Lesson ${task.lessonId} is unavailable.`, detail: '', modelNote: '',
    };
    const rawAnswer = answers[task.id]?.trim() ?? '';
    const answer = rawAnswer ? Number(rawAnswer) : Number.NaN;
    const tolerance = lesson.measurement.tolerance;
    let experiment: LessonExperimentResult | undefined;
    let simulationError = '';
    try { experiment = runner(lesson); }
    catch (error) { simulationError = error instanceof Error ? error.message : 'The experiment could not be simulated.'; }
    const simulatedValue = experiment?.value ?? Number.NaN;
    const answerError = numericalError(answer, simulatedValue, tolerance);
    const simulationPassed = Boolean(experiment?.passed && Number.isFinite(simulatedValue));
    if (experiment && !simulationPassed && !simulationError) simulationError = 'The simulation did not agree with its documented reference; this task cannot be scored.';
    return {
      task,
      answer,
      simulatedValue,
      unit: experiment?.unit ?? lesson.measurement.unit,
      correct: simulationPassed && answerError.withinTolerance,
      answerError,
      simulationPassed,
      simulationError,
      detail: experiment?.detail ?? '',
      modelNote: experiment?.modelNote ?? '',
    };
  });
  const score = results.filter((result) => result.correct).length;
  return { results, score, total: results.length, percentage: results.length ? Math.round((score / results.length) * 100) : 0 };
}
