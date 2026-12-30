import { SCOPE_EXERCISES } from '../sim/scopeExercises';

export const SCOPE_EXERCISE_STORAGE_KEY = 'eml:scope-exercises-v1';

/** Progress for one troubleshooting exercise. Stores only which questions were answered correctly. */
export interface ScopeExerciseRecord {
  attempts: number;
  correctQuestions: string[];
  completed: boolean;
}

export interface ScopeExerciseStore {
  version: 1;
  records: Record<string, ScopeExerciseRecord>;
}

export function emptyScopeExerciseStore(): ScopeExerciseStore {
  return { version: 1, records: {} };
}

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const knownExerciseIds = new Set(SCOPE_EXERCISES.map((exercise) => exercise.id));

function validRecord(exerciseId: string, value: unknown): value is ScopeExerciseRecord {
  if (!isRecord(value)) return false;
  const exercise = SCOPE_EXERCISES.find((candidate) => candidate.id === exerciseId);
  if (!exercise) return false;
  const attemptsOk = typeof value.attempts === 'number' && Number.isInteger(value.attempts) && value.attempts >= 0;
  const questionIds = new Set(exercise.questions.map((question) => question.id));
  const correctOk = Array.isArray(value.correctQuestions) && value.correctQuestions.every((id) => typeof id === 'string' && questionIds.has(id));
  return attemptsOk && correctOk && typeof value.completed === 'boolean';
}

/** Load progress, silently dropping corrupt or unknown entries rather than letting them replace state. */
export function loadScopeExerciseStore(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): ScopeExerciseStore {
  try {
    const saved = storage?.getItem(SCOPE_EXERCISE_STORAGE_KEY);
    if (!saved) return emptyScopeExerciseStore();
    const parsed: unknown = JSON.parse(saved);
    if (!isRecord(parsed) || parsed.version !== 1 || !isRecord(parsed.records)) return emptyScopeExerciseStore();
    const store = emptyScopeExerciseStore();
    for (const [id, record] of Object.entries(parsed.records)) {
      if (knownExerciseIds.has(id) && validRecord(id, record)) {
        // A record is complete only when every question has been answered correctly.
        const exercise = SCOPE_EXERCISES.find((candidate) => candidate.id === id)!;
        const allCorrect = exercise.questions.every((question) => record.correctQuestions.includes(question.id));
        store.records[id] = { ...record, completed: allCorrect };
      }
    }
    return store;
  } catch {
    return emptyScopeExerciseStore();
  }
}

export function saveScopeExerciseStore(store: ScopeExerciseStore, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  storage?.setItem(SCOPE_EXERCISE_STORAGE_KEY, JSON.stringify(store));
}
