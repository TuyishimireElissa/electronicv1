import { describe, expect, it } from 'vitest';
import { LESSONS, LESSON_MAP } from '../data/lessons';
import { hasLessonExperiment, runLessonExperiment } from './experiments';

describe('solver-backed academy experiments', () => {
  it.each(LESSONS.map((lesson) => [lesson.id, lesson] as const))('%s runs a real simulation and matches its documented target', (id, lesson) => {
    expect(hasLessonExperiment(lesson)).toBe(true);
    const result = runLessonExperiment(lesson);
    expect(result.simulation.diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);
    expect(Number.isFinite(result.value)).toBe(true);
    expect(result.passed, `${id}: ${result.value} ${result.unit} versus ${result.expected}`).toBe(true);
    expect(result.circuit.components.length).toBeGreaterThan(0);
  });

  it('validates loaded DC and amplifier references from simulation', () => {
    const led = runLessonExperiment(LESSON_MAP.current);
    const amplifier = runLessonExperiment(LESSON_MAP.amplifiers);
    expect(led.value).toBeCloseTo(0.00869569565128081, 10);
    expect(amplifier.value).toBeCloseTo(9.998900120985692, 8);
    expect(amplifier.simulation.analysis).toBe('ac');
  });

  it('validates RC cutoff, phase, timer period, and uncertainty calculations', () => {
    const cutoff = runLessonExperiment(LESSON_MAP.filters);
    const phase = runLessonExperiment(LESSON_MAP['filter-phase']);
    const period = runLessonExperiment(LESSON_MAP.timers);
    const tau = runLessonExperiment(LESSON_MAP.uncertainty);
    expect(Math.abs(cutoff.value - 159.155)).toBeLessThan(0.2);
    expect(phase.value).toBeCloseTo(45, 5);
    expect(period.value).toBeCloseTo(0.001, 8);
    expect(tau.value).toBeCloseTo(0.001, 5);
  });

  it('simulates tolerance corners and the declared diagnostic fault', () => {
    const tolerance = runLessonExperiment(LESSON_MAP.tolerances);
    const diagnosis = runLessonExperiment(LESSON_MAP.diagnosis);
    expect(tolerance.range?.minimum).toBeCloseTo(4.75, 5);
    expect(tolerance.range?.maximum).toBeCloseTo(5.25, 5);
    expect(diagnosis.value).toBe(0);
    expect(diagnosis.circuit.components.find((component) => component.id === 'R1')?.params.open).toBe(true);
  });

  it('measures the optional propagation delay from transient edges', () => {
    const result = runLessonExperiment(LESSON_MAP['propagation-delay']);
    expect(result.value).toBeCloseTo(0.0002, 8);
    expect(result.simulation.transient?.times.length).toBeGreaterThan(100);
  });

  it('validates thermistor and linear-sensor temperature experiments numerically', () => {
    const thermistor = runLessonExperiment(LESSON_MAP.thermistors);
    const resistance = 10000 * Math.exp(3950 * (1 / 358.15 - 1 / 298.15));
    const expectedVoltage = 5 * resistance / (10000 + resistance);
    expect(thermistor.value).toBeCloseTo(expectedVoltage, 7);
    expect(thermistor.error.percent).not.toBeNull();
    const sensor = runLessonExperiment(LESSON_MAP['temperature-calibration']);
    expect(sensor.value).toBeCloseTo(4.25, 10);
    expect(sensor.error.absolute).toBeCloseTo(0, 10);
  });
});
