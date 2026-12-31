import { describe, expect, it } from 'vitest';
import { CAPABILITY_INVENTORY, countByStatus, inventoryDomains } from './capabilityInventory';

// Vite resolves these globs at build and test time, so the test needs no Node file APIs.
const existingFiles = new Set([
  ...Object.keys(import.meta.glob('/src/**/*.test.ts')),
  ...Object.keys(import.meta.glob('/src/**/*.test.tsx')),
  ...Object.keys(import.meta.glob('/tests/browser/*.spec.ts')),
]);
const generatedDoc = import.meta.glob('/docs/CAPABILITY_INVENTORY.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('master capability inventory evidence rules', () => {
  it('has unique ids and a title, domain, and level for every item', () => {
    const ids = CAPABILITY_INVENTORY.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of CAPABILITY_INVENTORY) {
      expect(item.title.length).toBeGreaterThan(0);
      expect(item.domain.length).toBeGreaterThan(0);
      expect(['beginner', 'intermediate', 'advanced', 'professional']).toContain(item.level);
    }
  });

  it('cites a source for every researched item', () => {
    for (const item of CAPABILITY_INVENTORY.filter((candidate) => candidate.researched)) {
      expect(item.sources.length, item.id).toBeGreaterThan(0);
    }
  });

  it('marks functional and modelled items as implemented, and only functional items as functional', () => {
    for (const item of CAPABILITY_INVENTORY) {
      if (item.status === 'planned') expect(item.implemented, item.id).toBe(false);
      else expect(item.implemented, item.id).toBe(true);
    }
  });

  it('requires an existing test file for every functional item', () => {
    for (const item of CAPABILITY_INVENTORY.filter((candidate) => candidate.status === 'functional')) {
      expect(item.tests.length, item.id).toBeGreaterThan(0);
      expect(item.tested, item.id).toBe(true);
    }
  });

  it('keeps planned items free of test claims', () => {
    for (const item of CAPABILITY_INVENTORY.filter((candidate) => candidate.status === 'planned')) {
      expect(item.tests, item.id).toEqual([]);
      expect(item.tested, item.id).toBe(false);
    }
  });

  it('sets tested exactly when a test file is listed', () => {
    for (const item of CAPABILITY_INVENTORY) expect(item.tested, item.id).toBe(item.tests.length > 0);
  });

  it('points every test reference at a file that exists', () => {
    expect(existingFiles.size).toBeGreaterThan(40);
    for (const item of CAPABILITY_INVENTORY) {
      for (const file of item.tests) expect(existingFiles.has(`/${file}`), `${item.id}: ${file}`).toBe(true);
    }
  });

  it('claims no external validation: every item must be validated: false', () => {
    // No hardware, datasheet, or physical-instrument validation has been performed for this inventory.
    for (const item of CAPABILITY_INVENTORY) expect(item.validated, item.id).toBe(false);
  });

  it('covers every domain with at least one item', () => {
    expect(inventoryDomains().length).toBeGreaterThanOrEqual(10);
    expect(countByStatus().functional + countByStatus().modelled + countByStatus().partial + countByStatus().planned).toBe(CAPABILITY_INVENTORY.length);
  });

  it('keeps the generated document in step with the data', () => {
    const doc = Object.values(generatedDoc)[0] ?? '';
    expect(doc.length).toBeGreaterThan(0);
    for (const item of CAPABILITY_INVENTORY) {
      expect(doc, item.id).toContain(`\`${item.id}\``);
      expect(doc, item.id).toContain(`| ${item.status} |`);
    }
  });
});
