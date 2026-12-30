export interface PracticalAssessmentTask {
  id: string;
  lessonId: string;
  prompt: string;
}

/** Practical final tasks deliberately span several learning pathways. */
export const PRACTICAL_ASSESSMENT_TASKS: PracticalAssessmentTask[] = [
  { id: 'series-equivalent', lessonId: 'resistance', prompt: 'Enter the simulated equivalent resistance of the two series resistors in ohms.' },
  { id: 'led-current', lessonId: 'current', prompt: 'Enter the simulated LED branch current in amperes.' },
  { id: 'amplifier-gain', lessonId: 'amplifiers', prompt: 'Enter the simulated inverting-stage AC gain magnitude in V/V.' },
  { id: 'filter-phase', lessonId: 'filter-phase', prompt: 'Enter the simulated high-pass output phase at the RC corner in degrees.' },
  { id: 'sensor-output', lessonId: 'temperature-calibration', prompt: 'Enter the simulated linear temperature-sensor output at 85 °C in volts.' },
];
