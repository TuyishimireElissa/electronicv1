import { describe, expect, it } from 'vitest';
import { DIAGNOSTIC_CASE_STORAGE_KEY, emptyCaseProgress, emptyDiagnosticCaseStore, loadDiagnosticCaseStore, sanitizeDiagnosticCaseStore, saveDiagnosticCaseStore, settleAward, type DiagnosticCaseStore } from './diagnosticCaseStorage';
import { viewForSite, caseBoard, siteForTarget, DIAGNOSTIC_CASE_MAP } from './diagnosticCases';

const at = '2026-12-30T10:00:00.000Z';
const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    data,
  };
};

const siteFor = (caseId: string, wire?: string, component?: string) => {
  const item = DIAGNOSTIC_CASE_MAP[caseId];
  const board = caseBoard(item);
  return siteForTarget(board, item.mission, wire ? { wireId: wire } : { componentId: component! })!;
};

describe('diagnostic case storage', () => {
  it('returns an empty store for missing or corrupt data', () => {
    expect(loadDiagnosticCaseStore(memory())).toEqual(emptyDiagnosticCaseStore());
    const corrupt = memory();
    corrupt.setItem(DIAGNOSTIC_CASE_STORAGE_KEY, '{not json');
    expect(loadDiagnosticCaseStore(corrupt)).toEqual(emptyDiagnosticCaseStore());
    expect(loadDiagnosticCaseStore({ getItem: () => { throw new Error('denied'); } })).toEqual(emptyDiagnosticCaseStore());
  });

  it('round-trips a valid store through local storage', () => {
    const store: DiagnosticCaseStore = {
      version: 1,
      records: { 'case-divider-open': { attempts: 2, evidence: [{ requirementId: 'meter-r2', value: 0, takenAt: at }], diagnosis: null, verifiedAt: null, awardedAt: null } },
    };
    const storage = memory();
    saveDiagnosticCaseStore(store, storage);
    expect(loadDiagnosticCaseStore(storage)).toEqual(store);
  });

  it('drops records for unknown cases and unknown requirement IDs', () => {
    const clean = sanitizeDiagnosticCaseStore({
      version: 1,
      records: {
        'case-does-not-exist': { attempts: 1, evidence: [], diagnosis: null, verifiedAt: null, awardedAt: null },
        'case-divider-open': { attempts: 1, evidence: [{ requirementId: 'not-a-requirement', value: 1, takenAt: at }], diagnosis: null, verifiedAt: null, awardedAt: null },
      },
    });
    expect(Object.keys(clean.records)).toEqual(['case-divider-open']);
    expect(clean.records['case-divider-open'].evidence).toEqual([]);
  });

  it('drops non-finite or non-numeric readings instead of trusting them', () => {
    const clean = sanitizeDiagnosticCaseStore({
      version: 1,
      records: { 'case-divider-open': { attempts: 0, evidence: [
        { requirementId: 'meter-r2', value: '0', takenAt: at },
        { requirementId: 'solver-r2', value: 5, takenAt: at },
      ], diagnosis: null, verifiedAt: null, awardedAt: null } },
    });
    expect(clean.records['case-divider-open'].evidence.map((item) => item.requirementId)).toEqual(['solver-r2']);
  });

  it('clamps microscope views into the instrument limits and drops invalid light modes', () => {
    const site = siteFor('case-load-short', undefined, 'R2');
    const good = { requirementId: 'scope-body', value: null, siteId: site.id, view: { ...viewForSite(site, 2, 'coaxial', 60), zoom: 500 }, takenAt: at };
    const bad = { ...good, view: { ...good.view, light: 'laser' } };
    const clean = sanitizeDiagnosticCaseStore({ version: 1, records: { 'case-load-short': { attempts: 0, evidence: [good, { ...good, requirementId: 'scope-body-bad', view: bad.view }], diagnosis: null, verifiedAt: null, awardedAt: null } } });
    const kept = clean.records['case-load-short'].evidence;
    expect(kept).toHaveLength(1);
    expect(kept[0].view!.zoom).toBeLessThanOrEqual(20);
  });

  it('keeps only the latest entry per requirement and caps attempts', () => {
    const first = { requirementId: 'meter-r2', value: 1, takenAt: at };
    const second = { requirementId: 'meter-r2', value: 0, takenAt: at };
    const clean = sanitizeDiagnosticCaseStore({ version: 1, records: { 'case-divider-open': { attempts: 999999, evidence: [first, second], diagnosis: null, verifiedAt: null, awardedAt: null } } });
    expect(clean.records['case-divider-open'].evidence).toEqual([second]);
    const negative = sanitizeDiagnosticCaseStore({ version: 1, records: { 'case-divider-open': { attempts: -4, evidence: [], diagnosis: null, verifiedAt: null, awardedAt: null } } });
    expect(negative.records['case-divider-open'].attempts).toBe(0);
    expect(clean.records['case-divider-open'].attempts).toBe(1000);
  });

  it('rejects a diagnosis with an unknown method or an oversized reasoning text', () => {
    const invalidMethod = sanitizeDiagnosticCaseStore({ version: 1, records: { 'case-divider-open': { attempts: 0, evidence: [], diagnosis: { faultIds: ['wire:W2'], method: 'guess', reasoning: 'x', submittedAt: at }, verifiedAt: null, awardedAt: null } } });
    expect(invalidMethod.records['case-divider-open'].diagnosis).toBeNull();
    const huge = sanitizeDiagnosticCaseStore({ version: 1, records: { 'case-divider-open': { attempts: 0, evidence: [], diagnosis: { faultIds: ['wire:W2'], method: 'both', reasoning: 'x'.repeat(5000), submittedAt: at }, verifiedAt: null, awardedAt: null } } });
    expect(huge.records['case-divider-open'].diagnosis).toBeNull();
  });

  it('ignores an unknown store version rather than migrating guesses', () => {
    expect(sanitizeDiagnosticCaseStore({ version: 2, records: { 'case-divider-open': emptyCaseProgress() } })).toEqual(emptyDiagnosticCaseStore());
  });
});

describe('award once', () => {
  it('pays the first verified repair and never pays the same case again', () => {
    const first = settleAward(emptyCaseProgress(), [], 'case-divider-open', at);
    expect(first.pay).toBe(true);
    expect(first.progress.awardedAt).toBe(at);
    expect(first.progress.verifiedAt).toBe(at);
    expect(first.progress.attempts).toBe(1);
    const second = settleAward(first.progress, [], 'case-divider-open', '2026-12-31T00:00:00.000Z');
    expect(second.pay).toBe(false);
    expect(second.progress.awardedAt).toBe(at);
    expect(second.progress.attempts).toBe(2);
  });

  it('does not pay again when the profile already lists the case, even if the case record was lost', () => {
    const restored = settleAward(emptyCaseProgress(), ['case-divider-open'], 'case-divider-open', at);
    expect(restored.pay).toBe(false);
    expect(restored.progress.awardedAt).toBeNull();
  });

  it('pays other cases independently', () => {
    expect(settleAward(emptyCaseProgress(), ['case-divider-open'], 'case-load-short', at).pay).toBe(true);
  });
});
