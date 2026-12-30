import { describe, expect, it } from 'vitest';
import { SCOPE_EXERCISE_STORAGE_KEY, loadScopeExerciseStore, saveScopeExerciseStore } from './scopeStorage';
import { SCOPE_EXERCISES } from '../sim/scopeExercises';

class MemoryStorage {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

describe('scope exercise progress storage', () => {
  it('returns an empty store for missing, corrupt or wrong-version data', () => {
    const storage = new MemoryStorage();
    expect(loadScopeExerciseStore(storage).records).toEqual({});
    storage.setItem(SCOPE_EXERCISE_STORAGE_KEY, '{not json');
    expect(loadScopeExerciseStore(storage).records).toEqual({});
    storage.setItem(SCOPE_EXERCISE_STORAGE_KEY, JSON.stringify({ version: 2, records: {} }));
    expect(loadScopeExerciseStore(storage).records).toEqual({});
  });

  it('keeps valid progress, drops unknown exercises and unknown question ids, and recomputes completion', () => {
    const storage = new MemoryStorage();
    const [first] = SCOPE_EXERCISES;
    const allIds = first!.questions.map((question) => question.id);
    storage.setItem(SCOPE_EXERCISE_STORAGE_KEY, JSON.stringify({
      version: 1,
      records: {
        [first!.id]: { attempts: 3, correctQuestions: allIds.slice(0, 1), completed: true },
        'no-such-exercise': { attempts: 1, correctQuestions: [], completed: false },
      },
    }));
    const store = loadScopeExerciseStore(storage);
    expect(store.records['no-such-exercise']).toBeUndefined();
    expect(store.records[first!.id]!.completed).toBe(allIds.length === 1);
    expect(store.records[first!.id]!.attempts).toBe(3);
  });

  it('round-trips a saved store and refuses an unknown question id', () => {
    const storage = new MemoryStorage();
    const [first] = SCOPE_EXERCISES;
    saveScopeExerciseStore({ version: 1, records: { [first!.id]: { attempts: 1, correctQuestions: [first!.questions[0]!.id], completed: false } } }, storage);
    expect(loadScopeExerciseStore(storage).records[first!.id]!.correctQuestions).toEqual([first!.questions[0]!.id]);
    storage.setItem(SCOPE_EXERCISE_STORAGE_KEY, JSON.stringify({ version: 1, records: { [first!.id]: { attempts: 1, correctQuestions: ['bogus'], completed: true } } }));
    expect(loadScopeExerciseStore(storage).records[first!.id]).toBeUndefined();
  });
});
