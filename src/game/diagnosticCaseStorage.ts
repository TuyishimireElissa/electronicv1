import { DIAGNOSTIC_CASES, caseById, isLightMode, clampView, type DiagnosisRecord, type EvidenceRecord } from './diagnosticCases';
import type { DiagnosisMethod } from '../sim/diagnosis';
import type { MicroscopeView } from '../lab/microscope';

export const DIAGNOSTIC_CASE_STORAGE_KEY = 'eml:diagnostic-cases-v1';
const METHODS: DiagnosisMethod[] = ['visual', 'measurement', 'both'];

/** Per-case progress. Awarding is tracked here and also in profile.completedOrders, so a case pays out once. */
export interface CaseProgress {
  attempts: number;
  evidence: EvidenceRecord[];
  diagnosis: DiagnosisRecord | null;
  verifiedAt: string | null;
  awardedAt: string | null;
}

export interface DiagnosticCaseStore {
  version: 1;
  records: Record<string, CaseProgress>;
}

export function emptyDiagnosticCaseStore(): DiagnosticCaseStore {
  return { version: 1, records: {} };
}

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isTimestamp = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 40;

function sanitizeView(value: unknown): MicroscopeView | undefined {
  if (!isRecord(value)) return undefined;
  if (!isFiniteNumber(value.zoom) || !isFiniteNumber(value.focus) || !isFiniteNumber(value.centerX) || !isFiniteNumber(value.centerY) || !isFiniteNumber(value.intensity)) return undefined;
  if (!isLightMode(value.light)) return undefined;
  return clampView({ zoom: value.zoom, focus: value.focus, centerX: value.centerX, centerY: value.centerY, light: value.light, intensity: value.intensity });
}

function sanitizeEvidence(caseId: string, value: unknown): EvidenceRecord | undefined {
  if (!isRecord(value) || typeof value.requirementId !== 'string' || !isTimestamp(value.takenAt)) return undefined;
  const item = caseById(caseId);
  if (!item || !item.def.requirements.some((requirement) => requirement.id === value.requirementId)) return undefined;
  const requirement = item.def.requirements.find((candidate) => candidate.id === value.requirementId)!;
  if (requirement.spec.instrument === 'microscope') {
    const view = sanitizeView(value.view);
    if (!view || typeof value.siteId !== 'string' || value.siteId.length > 80) return undefined;
    return { requirementId: value.requirementId, value: null, siteId: value.siteId, view, takenAt: value.takenAt };
  }
  if (value.value !== null && !isFiniteNumber(value.value)) return undefined;
  return { requirementId: value.requirementId, value: value.value, takenAt: value.takenAt };
}

function sanitizeDiagnosis(value: unknown): DiagnosisRecord | null {
  if (!isRecord(value) || !Array.isArray(value.faultIds) || !isTimestamp(value.submittedAt)) return null;
  if (typeof value.method !== 'string' || !METHODS.includes(value.method as DiagnosisMethod)) return null;
  if (typeof value.reasoning !== 'string' || value.reasoning.length > 1000) return null;
  const faultIds = value.faultIds.filter((id): id is string => typeof id === 'string' && id.length <= 80).slice(0, 60);
  return { faultIds, method: value.method as DiagnosisMethod, reasoning: value.reasoning, submittedAt: value.submittedAt };
}

/** Keep only well-formed records for known cases. Anything corrupt is dropped rather than trusted. */
export function sanitizeDiagnosticCaseStore(value: unknown): DiagnosticCaseStore {
  const store = emptyDiagnosticCaseStore();
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.records)) return store;
  for (const item of DIAGNOSTIC_CASES) {
    const raw = value.records[item.def.id];
    if (!isRecord(raw)) continue;
    const attempts = isFiniteNumber(raw.attempts) && raw.attempts >= 0 ? Math.min(1000, Math.floor(raw.attempts)) : 0;
    const evidence: EvidenceRecord[] = [];
    if (Array.isArray(raw.evidence)) {
      const byRequirement = new Map<string, EvidenceRecord>();
      for (const entry of raw.evidence.slice(0, 50)) {
        const record = sanitizeEvidence(item.def.id, entry);
        if (record) byRequirement.set(record.requirementId, record);
      }
      evidence.push(...byRequirement.values());
    }
    store.records[item.def.id] = {
      attempts,
      evidence,
      diagnosis: sanitizeDiagnosis(raw.diagnosis),
      verifiedAt: isTimestamp(raw.verifiedAt) ? raw.verifiedAt : null,
      awardedAt: isTimestamp(raw.awardedAt) ? raw.awardedAt : null,
    };
  }
  return store;
}

export function loadDiagnosticCaseStore(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): DiagnosticCaseStore {
  try {
    const saved = storage?.getItem(DIAGNOSTIC_CASE_STORAGE_KEY);
    if (!saved) return emptyDiagnosticCaseStore();
    return sanitizeDiagnosticCaseStore(JSON.parse(saved));
  } catch {
    return emptyDiagnosticCaseStore();
  }
}

export function saveDiagnosticCaseStore(store: DiagnosticCaseStore, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  try { storage?.setItem(DIAGNOSTIC_CASE_STORAGE_KEY, JSON.stringify(store)); } catch { /* The bench remains usable without storage. */ }
}

export function emptyCaseProgress(): CaseProgress {
  return { attempts: 0, evidence: [], diagnosis: null, verifiedAt: null, awardedAt: null };
}

/**
 * Decide whether a verified repair pays. A case pays once: either its record
 * already has an award time, or the profile already lists it as paid.
 */
export function settleAward(progress: CaseProgress, paidCaseIds: readonly string[], caseId: string, stamp: string): { pay: boolean; progress: CaseProgress } {
  const alreadyPaid = progress.awardedAt !== null || paidCaseIds.includes(caseId);
  return {
    pay: !alreadyPaid,
    progress: {
      ...progress,
      attempts: progress.attempts + 1,
      verifiedAt: progress.verifiedAt ?? stamp,
      awardedAt: alreadyPaid ? progress.awardedAt : stamp,
    },
  };
}
