import { useRef, useState } from 'react';
import { exerciseReadings, gradeQuestion, isExerciseComplete, SCOPE_EXERCISES, type ExerciseReadings, type QuestionResult, type ScopeExercise } from '../../sim/scopeExercises';
import { saveScopeExerciseStore, type ScopeExerciseStore } from '../../lab/scopeStorage';
import { Badge, Button } from '../ui';

export interface ScopeExercisePanelProps {
  /** Exercise currently loaded on the scope, or null when the workbench circuit is shown. */
  activeId: string | null;
  store: ScopeExerciseStore;
  onStore: (store: ScopeExerciseStore) => void;
  onLoad: (exercise: ScopeExercise) => void;
  onExit: () => void;
}

type Cache = Map<string, ExerciseReadings | Error>;

/**
 * Guided troubleshooting. Answers are graded against the solver's readings for the exercise
 * circuit, so the feedback always quotes what the simulator measured, never a fixed key.
 */
export function ScopeExercisePanel({ activeId, store, onStore, onLoad, onExit }: ScopeExercisePanelProps) {
  const [selectedId, setSelectedId] = useState<string>(activeId ?? SCOPE_EXERCISES[0]!.id);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, QuestionResult>>({});
  const cache = useRef<Cache>(new Map());
  const exercise = SCOPE_EXERCISES.find((item) => item.id === selectedId) ?? SCOPE_EXERCISES[0]!;
  const progress = store.records[exercise.id];
  const completed = progress?.completed ?? false;
  const loaded = activeId === exercise.id;
  const answeredCorrect = new Set(progress?.correctQuestions ?? []);

  const readingsFor = (target: ScopeExercise): ExerciseReadings => {
    const cached = cache.current.get(target.id);
    if (cached instanceof Error) throw cached;
    if (cached) return cached;
    try {
      const readings = exerciseReadings(target);
      cache.current.set(target.id, readings);
      return readings;
    } catch (error) {
      const failure = error instanceof Error ? error : new Error('Exercise readings are unavailable.');
      cache.current.set(target.id, failure);
      throw failure;
    }
  };

  const check = (questionId: string) => {
    const question = exercise.questions.find((item) => item.id === questionId);
    if (!question) return;
    const raw = answers[questionId] ?? '';
    let result: QuestionResult;
    try {
      result = gradeQuestion(question, raw, readingsFor(exercise), exercise);
    } catch (error) {
      result = { correct: false, reading: null, message: error instanceof Error ? error.message : 'The solver could not read this exercise.' };
    }
    setResults((previous) => ({ ...previous, [questionId]: result }));
    const correctSet = new Set(progress?.correctQuestions ?? []);
    if (result.correct) correctSet.add(questionId);
    const nextRecord = {
      attempts: (progress?.attempts ?? 0) + 1,
      correctQuestions: [...correctSet],
      completed: isExerciseComplete(Object.fromEntries([...correctSet].map((id) => [id, true])), exercise),
    };
    const next: ScopeExerciseStore = { version: 1, records: { ...store.records, [exercise.id]: nextRecord } };
    onStore(next);
    saveScopeExerciseStore(next);
  };

  return <section className="scope-exercises" aria-label="Troubleshooting exercises">
    <ul className="scope-exercise-list" aria-label="Exercises">
      {SCOPE_EXERCISES.map((item) => {
        const record = store.records[item.id];
        return <li key={item.id}><button type="button" className={`scope-exercise-item ${item.id === exercise.id ? 'active' : ''}`} aria-current={item.id === exercise.id ? 'true' : undefined} onClick={() => { setSelectedId(item.id); setAnswers({}); setResults({}); }}>
          <span>{item.title}</span>
          <small>{item.difficulty}{record?.completed ? ' · complete' : record ? ` · ${record.correctQuestions.length}/${item.questions.length}` : ''}</small>
        </button></li>;
      })}
    </ul>
    <div className="scope-exercise-detail">
      <div className="scope-exercise-head">
        <div><span className="eyebrow">TROUBLESHOOT · {exercise.difficulty.toUpperCase()}</span><h3>{exercise.title}</h3></div>
        {completed ? <Badge tone="success">Complete</Badge> : <Badge tone="neutral">{answeredCorrect.size}/{exercise.questions.length} correct</Badge>}
      </div>
      <p className="scope-exercise-goal">{exercise.goal}</p>
      <ol className="scope-exercise-steps">{exercise.steps.map((step) => <li key={step}>{step}</li>)}</ol>
      <div className="scope-exercise-load">
        {loaded
          ? <><Badge tone="accent">Exercise circuit on the scope</Badge><Button size="small" variant="ghost" icon="reset" onClick={onExit}>Return to my workbench circuit</Button></>
          : <Button size="small" variant="primary" icon="play" onClick={() => onLoad(exercise)}>Load exercise circuit on the scope</Button>}
        <small>Your saved workbench circuit is not changed.</small>
      </div>
      <ol className="scope-question-list" aria-label={`${exercise.title} questions`}>
        {exercise.questions.map((question) => {
          const result = results[question.id];
          const correct = answeredCorrect.has(question.id);
          const value = answers[question.id] ?? '';
          const inputId = `scope-q-${exercise.id}-${question.id}`;
          return <li key={question.id} className={`scope-question ${correct ? 'correct' : ''}`} data-question={question.id}>
            <label htmlFor={inputId}>{question.prompt}</label>
            <div className="scope-question-row">
              {question.kind === 'choice'
                ? <select id={inputId} value={value} onChange={(event) => setAnswers((previous) => ({ ...previous, [question.id]: event.target.value }))}>
                  <option value="">Choose…</option>
                  {question.choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
                </select>
                : <span className="scope-question-input"><input id={inputId} type="number" step="any" value={value} onChange={(event) => setAnswers((previous) => ({ ...previous, [question.id]: event.target.value }))} /><small>{question.unit}</small></span>}
              <Button size="small" variant="subtle" onClick={() => check(question.id)} disabled={!value}>Check</Button>
            </div>
            {result && <p className={`scope-question-feedback ${result.correct ? 'correct' : 'incorrect'}`} role="status">{result.correct ? '✓ ' : '✗ '}{result.message}</p>}
            {correct && !result && <p className="scope-question-feedback correct" role="status">✓ Answered correctly earlier.</p>}
          </li>;
        })}
      </ol>
      {completed && <p className="scope-exercise-complete" role="status">Exercise complete. Progress is saved in this browser.</p>}
      <p className="scope-exercise-note">Readings come from the solver for this exercise circuit. Tolerances allow for finite sampling; they are not calibrated instrument specifications.</p>
    </div>
  </section>;
}
