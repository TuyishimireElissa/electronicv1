import { describe, expect, it } from 'vitest';
import { exerciseById, exerciseReadings, gradeQuestion, isExerciseComplete, SCOPE_EXERCISES, type ExerciseQuestion } from './scopeExercises';
import { acquireRecord, probeSignal } from './scopeEngine';

const question = (exerciseId: string, questionId: string): ExerciseQuestion => {
  const found = exerciseById(exerciseId)!.questions.find((item) => item.id === questionId);
  if (!found) throw new Error(`Missing ${questionId}`);
  return found;
};

describe('troubleshooting exercises use real solver readings', () => {
  it('every exercise solves and every probe resolves to a solved node', () => {
    for (const exercise of SCOPE_EXERCISES) {
      const { record, error } = acquireRecord(exercise.circuit, exercise.timeDiv);
      expect(error, exercise.id).toBeNull();
      expect(record, exercise.id).not.toBeNull();
      for (const spec of Object.values(exercise.probes)) {
        const signal = probeSignal(exercise.circuit, spec.probe);
        expect(signal, `${exercise.id} ${spec.label}`).not.toBeNull();
        expect(record!.signals[signal!], `${exercise.id} ${spec.label}`).toBeDefined();
      }
    }
  }, 30000);

  it('the rectifier ripple is 50 Hz and its peak sits about one diode drop below the source', () => {
    const readings = exerciseReadings(exerciseById('rectifier-ripple')!);
    expect(readings.out!.frequency).toBeCloseTo(50, 0);
    const drop = readings.source!.vmax - readings.out!.vmax;
    expect(drop).toBeGreaterThan(0.5);
    expect(drop).toBeLessThan(1.0);
  }, 30000);

  it('the pulse train reads about 25 % duty and 1 kHz', () => {
    const readings = exerciseReadings(exerciseById('pulse-duty')!);
    expect(readings.pulse!.duty * 100).toBeGreaterThan(23);
    expect(readings.pulse!.duty * 100).toBeLessThan(27);
    expect(readings.pulse!.frequency).toBeCloseTo(1000, 0);
  }, 30000);

  it('DC coupling shows a 2 V mean and AC coupling centres the same signal on zero', () => {
    const readings = exerciseReadings(exerciseById('ac-coupling')!);
    expect(readings.dc!.vmean).toBeCloseTo(2, 1);
    expect(readings.ac!.vmean).toBeCloseTo(0, 2);
    expect(readings.ac!.vmax).toBeCloseTo(0.5, 2);
  }, 30000);
});

describe('grading is deterministic against those readings', () => {
  it('accepts the correct ripple frequency and rejects a wrong one', () => {
    const exercise = exerciseById('rectifier-ripple')!;
    const readings = exerciseReadings(exercise);
    expect(gradeQuestion(question('rectifier-ripple', 'ripple-frequency'), 50, readings, exercise).correct).toBe(true);
    const wrong = gradeQuestion(question('rectifier-ripple', 'ripple-frequency'), 60, readings, exercise);
    expect(wrong.correct).toBe(false);
    expect(wrong.message).toContain('50.0 Hz');
  }, 30000);

  it('grades duty as percent and accepts a trigger level inside the swing only', () => {
    const exercise = exerciseById('pulse-duty')!;
    const readings = exerciseReadings(exercise);
    expect(gradeQuestion(question('pulse-duty', 'duty'), 25, readings, exercise).correct).toBe(true);
    expect(gradeQuestion(question('pulse-duty', 'duty'), 60, readings, exercise).correct).toBe(false);

    const trig = exerciseById('trigger-level')!;
    const trigReadings = exerciseReadings(trig);
    expect(gradeQuestion(question('trigger-level', 'trigger-in-range'), 0, trigReadings, trig).correct).toBe(true);
    expect(gradeQuestion(question('trigger-level', 'trigger-in-range'), 5, trigReadings, trig).correct).toBe(false);
  }, 30000);

  it('grades the choice question and reports non-numeric input without a reading', () => {
    const exercise = exerciseById('rectifier-ripple')!;
    const readings = exerciseReadings(exercise);
    expect(gradeQuestion(question('rectifier-ripple', 'peak-cause'), 'diode', readings, exercise).correct).toBe(true);
    expect(gradeQuestion(question('rectifier-ripple', 'peak-cause'), 'capacitor', readings, exercise).correct).toBe(false);
    const nan = gradeQuestion(question('rectifier-ripple', 'ripple-frequency'), 'abc', readings, exercise);
    expect(nan.correct).toBe(false);
    expect(nan.reading).toBeNull();
  }, 30000);

  it('a complete exercise is one where every question is correct', () => {
    const exercise = exerciseById('pulse-duty')!;
    expect(isExerciseComplete({ duty: true }, exercise)).toBe(false);
    expect(isExerciseComplete({ duty: true, 'pulse-frequency': true }, exercise)).toBe(true);
  });
});
