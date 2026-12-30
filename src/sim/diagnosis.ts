import { activeFaults, faultKey } from './repair';
import type { RepairMission } from './types';

export type DiagnosisMethod = 'visual' | 'measurement' | 'both';

export interface DiagnosisSubmission {
  /** Component or wire identifiers selected by the learner. */
  faultIds: string[];
  method: DiagnosisMethod;
  reasoning: string;
  /** Finite values are required when measurement evidence is claimed. */
  evidence: number[];
}

export interface DiagnosisEvaluation {
  score: number;
  passed: boolean;
  identifiedFaultIds: string[];
  missedFaultIds: string[];
  falsePositiveIds: string[];
  hasMeasurementEvidence: boolean;
  feedback: string;
}

/**
 * A deterministic, transparent diagnostic rubric. Identification is worth 60
 * points, measurement evidence 25, and a written hypothesis 15. False positives
 * subtract 15 points each. A passing diagnosis requires every active fault,
 * no false positives, measured evidence, and a written hypothesis.
 */
export function evaluateDiagnosis(
  mission: RepairMission,
  submission: DiagnosisSubmission,
): DiagnosisEvaluation {
  // Score the hypothesis against the board as it was received, not against
  // faults that the learner may already have repaired during this session.
  const active = activeFaults(mission, mission.circuit);
  const expectedIds = active.map(faultKey);
  const selected = new Set(submission.faultIds);
  const expected = new Set(expectedIds);
  const identifiedFaultIds = expectedIds.filter((id) => selected.has(id));
  const missedFaultIds = expectedIds.filter((id) => !selected.has(id));
  const falsePositiveIds = [...selected].filter((id) => !expected.has(id));
  const hasMeasurementEvidence = (submission.method === 'measurement' || submission.method === 'both')
    && submission.evidence.some((value) => Number.isFinite(value));
  const identificationPoints = active.length ? (identifiedFaultIds.length / active.length) * 60 : 0;
  const evidencePoints = hasMeasurementEvidence ? 25 : submission.method === 'visual' ? 10 : 5;
  const reasoningPoints = submission.reasoning.trim().length >= 40 ? 15 : submission.reasoning.trim().length >= 15 ? 8 : 0;
  const score = Math.max(0, Math.min(100, Math.round(identificationPoints + evidencePoints + reasoningPoints - falsePositiveIds.length * 15)));
  const passed = active.length > 0 && missedFaultIds.length === 0 && falsePositiveIds.length === 0
    && hasMeasurementEvidence && submission.reasoning.trim().length >= 15 && score >= 70;
  const feedback: string[] = [];
  if (missedFaultIds.length) feedback.push(`${missedFaultIds.length} active fault${missedFaultIds.length === 1 ? '' : 's'} not identified yet.`);
  if (falsePositiveIds.length) feedback.push(`${falsePositiveIds.length} selected item${falsePositiveIds.length === 1 ? '' : 's'} do not match an active fault.`);
  if (!hasMeasurementEvidence) feedback.push('Attach a finite A/B probe reading and choose measurement or both evidence.');
  if (submission.reasoning.trim().length < 15) feedback.push('Add a short hypothesis explaining the expected voltage or current.');
  if (passed) feedback.push('Diagnosis passed: all active faults were identified with measured evidence and a reasoned hypothesis.');
  if (!feedback.length) feedback.push('Review the identification and evidence before scoring again.');
  return { score, passed, identifiedFaultIds, missedFaultIds, falsePositiveIds, hasMeasurementEvidence, feedback: feedback.join(' ') };
}
