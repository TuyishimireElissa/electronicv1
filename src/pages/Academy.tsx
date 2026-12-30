import { useEffect, useMemo, useState } from 'react';
import { useLab } from '../state/LabContext';
import { LESSONS, LESSON_MAP } from '../data/lessons';
import { LEARNING_PATHWAYS, pathwayStatus, type LearningPathway } from '../data/pathways';
import { PRACTICAL_ASSESSMENT_TASKS } from '../data/assessments';
import { gradePracticalAssessment, type PracticalAssessmentGrade } from '../sim/assessment';
import { getProject } from '../data/projects';
import { cloneCircuit } from '../sim/circuit';
import { getLessonExperimentCircuit, hasLessonExperiment, runLessonExperiment, type LessonExperimentResult } from '../sim/experiments';
import { Tutor } from '../components/Tutor';
import { Icon } from '../components/Icon';
import { Badge, Button, Field, Modal } from '../components/ui';

function formatReading(value: number): string {
  if (!Number.isFinite(value)) return 'unavailable';
  if (value !== 0 && Math.abs(value) < 0.001) return value.toExponential(5);
  return value.toFixed(6).replace(/\.?0+$/, '');
}

export function Academy() {
  const { progress, updateLessonProgress, replaceCircuit, navigate, notify, addXp, recordAssessment, settings } = useLab();
  const [selectedId, setSelectedId] = useState(() => LESSONS.find((lesson) => !progress.lessons[lesson.id]?.completed)?.id ?? LESSONS[0].id);
  const [level, setLevel] = useState('All');
  const [query, setQuery] = useState('');
  const [measurementInput, setMeasurementInput] = useState('');
  const [measurementFeedback, setMeasurementFeedback] = useState('');
  const [experimentResult, setExperimentResult] = useState<LessonExperimentResult | null>(null);
  const [experimentError, setExperimentError] = useState('');
  const [experimentRunning, setExperimentRunning] = useState(false);
  const [quizSelected, setQuizSelected] = useState<number | null>(null);
  const [assessmentOpen, setAssessmentOpen] = useState(false);
  const [assessmentAnswers, setAssessmentAnswers] = useState<Record<string, number>>({});
  const [assessmentScore, setAssessmentScore] = useState<number | null>(null);
  const [practicalOpen, setPracticalOpen] = useState(false);
  const [practicalAnswers, setPracticalAnswers] = useState<Record<string, string>>({});
  const [practicalGrade, setPracticalGrade] = useState<PracticalAssessmentGrade | null>(null);
  const [practicalRunning, setPracticalRunning] = useState(false);
  const [practicalError, setPracticalError] = useState('');
  const [challengeActive, setChallengeActive] = useState(false);
  const [timeLeft, setTimeLeft] = useState(60);
  const [challengeInput, setChallengeInput] = useState('');
  const [challengeResult, setChallengeResult] = useState('');
  const lesson = LESSON_MAP[selectedId] ?? LESSONS[0];
  const lessonProgress = progress.lessons[lesson.id];
  const filtered = useMemo(() => LESSONS.filter((item) => (level === 'All' || item.level === level) && `${item.title} ${item.summary}`.toLowerCase().includes(query.toLowerCase())), [level, query]);

  useEffect(() => {
    setMeasurementInput('');
    setMeasurementFeedback('');
    setExperimentResult(null);
    setExperimentError('');
    setQuizSelected(null);
  }, [selectedId]);
  useEffect(() => {
    if (!challengeActive) return;
    const timer = window.setInterval(() => setTimeLeft((value) => {
      if (value <= 1) { setChallengeActive(false); setChallengeResult('Time expired. Try the challenge again when ready.'); return 0; }
      return value - 1;
    }), 1000);
    return () => window.clearInterval(timer);
  }, [challengeActive]);

  const update = (patch: Parameters<typeof updateLessonProgress>[1]) => {
    const current = lessonProgress;
    const next = {
      ...current, ...patch,
      completed: patch.completed ?? current?.completed ?? false,
      quizCorrect: patch.quizCorrect ?? current?.quizCorrect ?? false,
      experimentDone: patch.experimentDone ?? current?.experimentDone ?? false,
      demoRan: patch.demoRan ?? current?.demoRan ?? false,
    };
    const completed = Boolean(next.demoRan && next.experimentDone && next.measurementCorrect && next.quizCorrect);
    updateLessonProgress(lesson.id, { ...patch, completed });
    if (completed && !lessonProgress?.completed) {
      addXp(100, 'first-steps');
      notify(`Lesson complete: ${lesson.title}. +100 XP`, 'success');
    }
  };

  const loadDemo = () => {
    const experimentCircuit = getLessonExperimentCircuit(lesson);
    const project = getProject(lesson.demoProjectId);
    const circuit = experimentCircuit ?? (project ? cloneCircuit(project.circuit) : undefined);
    if (!circuit) { notify('The linked demo project is unavailable.', 'error'); return; }
    replaceCircuit(cloneCircuit(circuit));
    update({ demoRan: true });
    notify(`Loaded ${circuit.name}. Complete the measurement task after exploring it.`, 'success');
    navigate('studio');
  };

  const runExperiment = () => {
    setExperimentRunning(true);
    setExperimentError('');
    setMeasurementFeedback('');
    try {
      const result = runLessonExperiment(lesson);
      setExperimentResult(result);
      setMeasurementInput('');
      update({
        experimentDone: result.passed,
        measurementValue: result.value,
        measurementCorrect: false,
        completed: false,
      });
      if (!result.passed) notify('Simulation finished, but its reading differs from the documented target. Review the result.', 'info');
    } catch (error) {
      setExperimentResult(null);
      setExperimentError(error instanceof Error ? error.message : 'The experiment simulation failed.');
      update({ experimentDone: false, measurementCorrect: false, completed: false });
    } finally {
      setExperimentRunning(false);
    }
  };

  const checkMeasurement = () => {
    if (!experimentResult || !Number.isFinite(experimentResult.value)) {
      setMeasurementFeedback('Run the experiment first. A reading can only be checked against a fresh simulation result.');
      update({ measurementCorrect: false, completed: false });
      return;
    }
    const hasValue = measurementInput.trim() !== '';
    const value = hasValue ? Number(measurementInput) : Number.NaN;
    const tolerance = Math.max(lesson.measurement.tolerance, Math.abs(experimentResult.value) * 1e-6);
    const correct = hasValue && Number.isFinite(value) && Math.abs(value - experimentResult.value) <= tolerance;
    if (correct && !lessonProgress?.measurementCorrect) addXp(25, 'meter-master');
    setMeasurementFeedback(correct
      ? `Correct. Your reading matches the simulated ${formatReading(experimentResult.value)} ${experimentResult.unit} within ${formatReading(tolerance)} ${experimentResult.unit}.${!lessonProgress?.measurementCorrect ? ' +25 XP.' : ''}`
      : `Not yet. Compare your reading with the simulated ${formatReading(experimentResult.value)} ${experimentResult.unit}; check the probe, units, and circuit state.`);
    update({ measurementValue: Number.isFinite(value) ? value : undefined, measurementCorrect: correct, completed: false });
  };

  const answerQuiz = (index: number) => {
    setQuizSelected(index);
    update({ quizCorrect: index === lesson.quiz.correct });
  };
  const startChallenge = () => { setChallengeActive(true); setTimeLeft(60); setChallengeInput(''); setChallengeResult(''); };
  const submitChallenge = () => {
    const value = challengeInput.trim() === '' ? Number.NaN : Number(challengeInput);
    try {
      // Derive the challenge target from a fresh solver run rather than a
      // hardcoded display value. The lesson experiment measures R1.2 to ground.
      const measurement = runLessonExperiment(LESSON_MAP.measurements);
      if (!measurement.passed || !Number.isFinite(measurement.value)) {
        setChallengeResult(`The divider simulation is not valid yet: ${measurement.detail}`);
        setChallengeActive(false);
        return;
      }
      if (Number.isFinite(value) && Math.abs(value - measurement.value) <= 0.1) {
        const firstCompletion = (progress.assessments['timed-divider'] ?? 0) < 100;
        setChallengeResult(firstCompletion ? `Correct — ${value} V. +75 XP` : `Correct — ${value} V. Best score already recorded.`);
        setChallengeActive(false);
        if (firstCompletion) addXp(75, 'meter-master');
        recordAssessment('timed-divider', 100);
      } else setChallengeResult(`Not quite. Compare your reading with the freshly simulated midpoint of ${measurement.value.toFixed(4)} V; check your probes and units.`);
    } catch (error) {
      setChallengeResult(`The divider simulation could not run: ${error instanceof Error ? error.message : 'unknown error'}`);
      setChallengeActive(false);
    }
  };
  const submitAssessment = () => {
    const questions = LESSONS.slice(0, 5);
    const score = questions.reduce((sum, item) => sum + (assessmentAnswers[item.id] === item.quiz.correct ? 1 : 0), 0);
    const percentage = score * 20;
    const previousBest = progress.assessments['skill-check'] ?? 0;
    const xpAward = Math.max(0, Math.round((percentage - previousBest) / 2));
    setAssessmentScore(score);
    recordAssessment('skill-check', percentage);
    if (xpAward > 0) addXp(xpAward);
    notify(`Skill check scored ${score}/5. ${xpAward > 0 ? `+${xpAward} XP` : 'Best score retained; no additional XP'}.`, 'success');
  };

  const updatePracticalAnswer = (id: string, value: string) => {
    setPracticalAnswers((current) => ({ ...current, [id]: value }));
    setPracticalGrade(null);
    setPracticalError('');
  };
  const submitPractical = () => {
    setPracticalRunning(true);
    setPracticalError('');
    try {
      const grade = gradePracticalAssessment(practicalAnswers);
      setPracticalGrade(grade);
      const previousBest = progress.assessments['practical-final'] ?? 0;
      recordAssessment('practical-final', grade.percentage);
      const xpAward = Math.max(0, Math.round((grade.percentage - previousBest) / 2));
      if (xpAward > 0) addXp(xpAward);
      notify(`Practical assessment scored ${grade.score}/${grade.total}. ${xpAward > 0 ? `+${xpAward} XP` : 'Best score retained; no additional XP'}.`, grade.score === grade.total ? 'success' : 'info');
    } catch (error) {
      setPracticalError(error instanceof Error ? error.message : 'The practical assessment could not be graded.');
    } finally {
      setPracticalRunning(false);
    }
  };
  const openPracticalLesson = (id: string) => {
    setSelectedId(id);
    setPracticalOpen(false);
    window.setTimeout(() => document.getElementById('lesson-detail')?.scrollIntoView({ behavior: settings.reducedMotion ? 'auto' : 'smooth', block: 'start' }), 0);
  };

  const criteria = [
    { label: 'Run the interactive demo', done: Boolean(lessonProgress?.demoRan) },
    { label: 'Run the hands-on simulation', done: Boolean(lessonProgress?.experimentDone) },
    { label: 'Submit a correct measurement', done: Boolean(lessonProgress?.measurementCorrect) },
    { label: 'Answer the quiz correctly', done: Boolean(lessonProgress?.quizCorrect) },
  ];
  const experimentAvailable = hasLessonExperiment(lesson);
  const demoName = getLessonExperimentCircuit(lesson)?.name ?? getProject(lesson.demoProjectId)?.name ?? lesson.demoProjectId;

  const openPathway = (pathway: LearningPathway) => {
    const status = pathwayStatus(pathway, progress);
    setSelectedId(status.nextLesson.id);
    setLevel('All');
    setQuery('');
    window.setTimeout(() => document.getElementById('lesson-detail')?.scrollIntoView({ behavior: settings.reducedMotion ? 'auto' : 'smooth', block: 'start' }), 0);
  };

  return <main className="page academy-page">
    <div className="page-heading compact-heading"><div><span className="eyebrow">LEARNING ACADEMY · {LESSONS.length} GUIDED LESSONS</span><h1>Learn by measuring, not watching.</h1><p>Progressive lessons combine explanations, live circuits, solver-backed experiments, measurement tasks, quizzes, and feedback.</p></div><div className="heading-actions"><Button variant="subtle" icon="clock" onClick={startChallenge}>Timed challenge</Button><Button variant="subtle" icon="target" onClick={() => { setPracticalOpen(true); setPracticalGrade(null); setPracticalError(''); }}>Practical assessment</Button><Button variant="primary" icon="target" onClick={() => { setAssessmentOpen(true); setAssessmentScore(null); }}>Skill check</Button></div></div>
    <section className="pathway-overview" aria-labelledby="pathway-heading">
      <div className="pathway-overview-heading"><div><span className="eyebrow">EIGHT ELECTRONICS DOMAINS</span><h2 id="pathway-heading">Choose a learning pathway.</h2><p>Each pathway combines ordered lessons, working circuits, solver-backed measurements, and a clear completion goal.</p></div><Badge tone="accent">{LEARNING_PATHWAYS.length} PATHWAYS</Badge></div>
      <div className="pathway-grid">{LEARNING_PATHWAYS.map((pathway, index) => {
        const status = pathwayStatus(pathway, progress);
        return <article className="pathway-card" data-pathway={pathway.id} key={pathway.id}>
          <div className="pathway-card-top"><span className="pathway-icon"><Icon name={pathway.icon} size={17} /></span><span className="eyebrow">PATHWAY {String(index + 1).padStart(2, '0')}</span>{status.complete && <Icon name="check" size={14} className="text-success" />}</div>
          <h3>{pathway.title}</h3><p>{pathway.summary}</p>
          <div className="pathway-progress-label"><span>{status.completed}/{status.total} lessons</span><strong>{status.percent}%</strong></div><div className="progress-bar"><i style={{ width: `${status.percent}%` }} /></div>
          <details><summary>View ordered lessons <Icon name="chevron" size={12} /></summary><ol>{pathway.lessonIds.map((id) => <li key={id}>{LESSON_MAP[id]?.title ?? id}</li>)}</ol><small>Goal: {pathway.outcome}</small></details>
          <Button size="small" variant="subtle" icon="arrow" onClick={() => openPathway(pathway)}>{status.complete ? 'Review pathway' : `Continue: ${status.nextLesson.title}`}</Button>
        </article>;
      })}</div>
    </section>
    {challengeActive && <div className="challenge-banner"><Icon name="clock" size={18} /><div><strong>Timed divider challenge · {timeLeft}s</strong><span>Measure the equal voltage-divider midpoint. Enter your reading within the freshly simulated midpoint ± 0.1 V.</span></div><input value={challengeInput} onChange={(event) => setChallengeInput(event.target.value)} placeholder="Reading (V)" /><Button size="small" variant="primary" onClick={submitChallenge}>Submit</Button></div>}
    {challengeResult && <div className="challenge-result">{challengeResult}</div>}
    <div className="academy-layout">
      <aside className="lesson-list"><div className="lesson-list-controls"><div className="palette-search"><Icon name="search" size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a lesson…" aria-label="Find a lesson" /></div><div className="level-tabs">{['All', 'Beginner', 'Intermediate', 'Advanced'].map((item) => <button key={item} className={level === item ? 'active' : ''} onClick={() => setLevel(item)}>{item}</button>)}</div></div><div className="lesson-scroll">{filtered.map((item) => <button key={item.id} className={`lesson-list-item ${item.id === selectedId ? 'active' : ''}`} onClick={() => setSelectedId(item.id)}><span className="lesson-number">{String(LESSONS.indexOf(item) + 1).padStart(2, '0')}</span><span><small>{item.level}</small><strong>{item.title}</strong></span>{progress.lessons[item.id]?.completed ? <Icon name="check" size={15} className="lesson-complete" /> : <span className="lesson-dot" />}</button>)}</div></aside>
      <section className="lesson-detail" id="lesson-detail">
        <div className="lesson-detail-heading"><div><Badge tone={lesson.level === 'Beginner' ? 'success' : lesson.level === 'Intermediate' ? 'warning' : 'accent'}>{lesson.level}</Badge><h1>{lesson.title}</h1><p>{lesson.summary}</p></div><span className="lesson-index">{String(LESSONS.indexOf(lesson) + 1).padStart(2, '0')} / {LESSONS.length}</span></div>
        <div className="lesson-section"><h3><Icon name="target" size={17} />Learning objectives</h3><ul className="objective-list">{lesson.objectives.map((objective) => <li key={objective}><Icon name="check" size={13} />{objective}</li>)}</ul></div>
        <div className="lesson-section"><h3><Icon name="book" size={17} />Concept briefing</h3>{lesson.explanation.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div>
        <div className="demo-callout"><div><span className="eyebrow">INTERACTIVE DEMONSTRATION</span><strong>{demoName}</strong><p>{lesson.experiment}</p></div><Button variant="primary" icon="play" onClick={loadDemo}>{lessonProgress?.demoRan ? 'Reload demo' : 'Load & run demo'}</Button></div>
        <div className="lesson-section experiment-section">
          <div className="lesson-section-title-row"><h3><Icon name="repair" size={17} />Hands-on experiment</h3><Button size="small" variant={lessonProgress?.experimentDone ? 'primary' : 'subtle'} icon={experimentRunning ? 'clock' : 'play'} disabled={!experimentAvailable || experimentRunning} onClick={runExperiment}>{experimentRunning ? 'Running…' : lessonProgress?.experimentDone ? 'Run again' : 'Run experiment'}</Button></div>
          <p>{lesson.experiment}</p>
          {!experimentAvailable && <div className="feedback warning">This lesson does not have a configured simulation experiment.</div>}
          {experimentError && <div className="feedback warning" role="alert">{experimentError}</div>}
          {experimentResult && <div className={`experiment-result ${experimentResult.passed ? 'success' : 'warning'}`} aria-live="polite"><div className="experiment-result-heading"><strong>{experimentResult.label}</strong><span>{formatReading(experimentResult.value)} {experimentResult.unit}</span></div><p>{experimentResult.detail}</p><p>Numerical error vs documented target: {formatReading(experimentResult.error.absolute)} {experimentResult.unit}{experimentResult.error.percent !== null ? ` (${formatReading(experimentResult.error.percent)}%)` : ''}.</p><p className="model-note">{experimentResult.modelNote}</p>{experimentResult.range && <p>Tolerance corners: {formatReading(experimentResult.range.minimum)}–{formatReading(experimentResult.range.maximum)} V (four simulated DC corners).</p>}<small>{experimentResult.passed ? 'Simulation agrees with the documented calculation target.' : 'Simulation completed; review the difference from the documented target.'}</small></div>}
        </div>
        <div className="lesson-section measurement-section"><h3><Icon name="meter" size={17} />Measurement task</h3><p>{lesson.measurement.prompt}</p><div className="measurement-entry"><Field label={`Your reading (${lesson.measurement.unit})`}><input type="number" step="any" value={measurementInput} onChange={(event) => setMeasurementInput(event.target.value)} placeholder={experimentResult ? 'Enter simulated reading' : 'Run experiment first'} /></Field><Button variant="subtle" disabled={!experimentResult} onClick={checkMeasurement}>Check reading</Button></div>{measurementFeedback && <div className={lessonProgress?.measurementCorrect ? 'feedback success' : 'feedback warning'} aria-live="polite">{measurementFeedback}</div>}<small>Documented calculation target: {lesson.measurement.expected} {lesson.measurement.unit} ± {lesson.measurement.tolerance} {lesson.measurement.unit}. This is separate from the simulated reading above.</small></div>
        <div className="lesson-section quiz-section"><h3><Icon name="academy" size={17} />Check your understanding</h3><p>{lesson.quiz.question}</p><div className="quiz-options">{lesson.quiz.options.map((option, index) => <button key={option} className={quizSelected === index ? index === lesson.quiz.correct ? 'correct' : 'incorrect' : ''} onClick={() => answerQuiz(index)}><span>{String.fromCharCode(65 + index)}</span>{option}</button>)}</div>{quizSelected !== null && <div className={quizSelected === lesson.quiz.correct ? 'feedback success' : 'feedback warning'}><strong>{quizSelected === lesson.quiz.correct ? 'Correct.' : 'Not quite.'}</strong> {lesson.quiz.explanation}</div>}</div>
        {lesson.challenge && <details className="challenge-details"><summary>Optional challenge <Icon name="chevron" size={13} /></summary><p>{lesson.challenge}</p></details>}
        <div className="completion-criteria"><div><span className="eyebrow">COMPLETION CRITERIA</span><strong>{criteria.filter((item) => item.done).length} / {criteria.length} complete</strong></div><div className="criteria-list">{criteria.map((item) => <span key={item.label} className={item.done ? 'done' : ''}><Icon name={item.done ? 'check' : 'close'} size={12} />{item.label}</span>)}</div>{lessonProgress?.completed && <Badge tone="success">LESSON COMPLETE · +100 XP</Badge>}</div>
      </section><Tutor lesson={lesson} compact />
    </div>
    {assessmentOpen && <Modal title="Electronics skill check" onClose={() => setAssessmentOpen(false)} wide><p className="modal-intro">Five questions from the beginner track. Your best score and XP are saved locally.</p><div className="assessment-questions">{LESSONS.slice(0, 5).map((item, index) => <div key={item.id}><h3>{index + 1}. {item.quiz.question}</h3><div className="quiz-options">{item.quiz.options.map((option, optionIndex) => <button key={option} className={assessmentAnswers[item.id] === optionIndex ? 'selected' : ''} onClick={() => setAssessmentAnswers((current) => ({ ...current, [item.id]: optionIndex }))}><span>{String.fromCharCode(65 + optionIndex)}</span>{option}</button>)}</div></div>)}</div>{assessmentScore !== null && <div className="assessment-score">Score: {assessmentScore}/5 · {assessmentScore * 20}%</div>}<div className="modal-actions"><Button variant="ghost" onClick={() => setAssessmentOpen(false)}>Close</Button><Button variant="primary" icon="target" onClick={submitAssessment}>Submit skill check</Button></div></Modal>}
    {practicalOpen && <Modal title="Practical final assessment" onClose={() => setPracticalOpen(false)} wide><p className="modal-intro">Five numerical tasks from different pathways. Open a lesson to run its experiment if needed. Submit runs every experiment again and grades finite readings against those fresh simulation results; best score is saved locally.</p><div className="practical-assessment-list">{PRACTICAL_ASSESSMENT_TASKS.map((task, index) => {
      const lesson = LESSON_MAP[task.lessonId];
      const result = practicalGrade?.results.find((candidate) => candidate.task.id === task.id);
      return <section className="practical-task" key={task.id}><div className="practical-task-heading"><span className="lesson-number">{index + 1}</span><div><h3>{lesson?.title ?? task.lessonId}</h3><p>{task.prompt}</p></div><Button size="small" variant="ghost" onClick={() => openPracticalLesson(task.lessonId)}>Open lesson</Button></div><Field label={`Your reading for ${lesson?.title ?? task.lessonId} (${lesson?.measurement.unit ?? ''})`}><input type="number" step="any" value={practicalAnswers[task.id] ?? ''} onChange={(event) => updatePracticalAnswer(task.id, event.target.value)} placeholder="Numerical reading" /></Field>{result && <div className={`practical-task-feedback ${result.correct ? 'success' : 'warning'}`} aria-live="polite"><strong>{result.correct ? 'Correct.' : result.simulationError ? 'Not scoreable.' : 'Not yet.'}</strong><p>Fresh simulation: {formatReading(result.simulatedValue)} {result.unit}. Your answer error: {formatReading(result.answerError.absolute)} {result.unit}{result.answerError.percent !== null ? ` (${formatReading(result.answerError.percent)}%)` : ''}.</p>{result.simulationError && <p>{result.simulationError}</p>}<p>{result.detail}</p><small>{result.modelNote}</small></div>}</section>;
    })}</div>{practicalError && <div className="feedback warning" role="alert">{practicalError}</div>}{practicalGrade && <div className="assessment-score">Score: {practicalGrade.score}/{practicalGrade.total} · {practicalGrade.percentage}%</div>}<div className="modal-actions"><Button variant="ghost" onClick={() => setPracticalOpen(false)}>Close</Button><Button variant="primary" icon="target" disabled={practicalRunning} onClick={submitPractical}>{practicalRunning ? 'Running simulations…' : 'Submit practical assessment'}</Button></div></Modal>}
  </main>;
}
