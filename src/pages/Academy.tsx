import { useEffect, useMemo, useState } from 'react';
import { useLab } from '../state/LabContext';
import { LESSONS, LESSON_MAP } from '../data/lessons';
import { getProject } from '../data/projects';
import { cloneCircuit } from '../sim/circuit';
import { Tutor } from '../components/Tutor';
import { Icon } from '../components/Icon';
import { Badge, Button, Field, Modal } from '../components/ui';

export function Academy() {
  const { progress, updateLessonProgress, replaceCircuit, navigate, notify, addXp, recordAssessment } = useLab();
  const [selectedId, setSelectedId] = useState(() => LESSONS.find((lesson) => !progress.lessons[lesson.id]?.completed)?.id ?? LESSONS[0].id);
  const [level, setLevel] = useState('All');
  const [query, setQuery] = useState('');
  const [measurementInput, setMeasurementInput] = useState('');
  const [measurementFeedback, setMeasurementFeedback] = useState('');
  const [quizSelected, setQuizSelected] = useState<number | null>(null);
  const [assessmentOpen, setAssessmentOpen] = useState(false);
  const [assessmentAnswers, setAssessmentAnswers] = useState<Record<string, number>>({});
  const [assessmentScore, setAssessmentScore] = useState<number | null>(null);
  const [challengeActive, setChallengeActive] = useState(false);
  const [timeLeft, setTimeLeft] = useState(60);
  const [challengeInput, setChallengeInput] = useState('');
  const [challengeResult, setChallengeResult] = useState('');
  const lesson = LESSON_MAP[selectedId] ?? LESSONS[0];
  const lessonProgress = progress.lessons[lesson.id];
  const filtered = useMemo(() => LESSONS.filter((item) => (level === 'All' || item.level === level) && `${item.title} ${item.summary}`.toLowerCase().includes(query.toLowerCase())), [level, query]);
  useEffect(() => { setMeasurementInput(''); setMeasurementFeedback(''); setQuizSelected(null); }, [selectedId]);
  useEffect(() => {
    if (!challengeActive) return;
    const timer = window.setInterval(() => setTimeLeft((value) => { if (value <= 1) { setChallengeActive(false); setChallengeResult('Time expired. Try the challenge again when ready.'); return 0; } return value - 1; }), 1000);
    return () => window.clearInterval(timer);
  }, [challengeActive]);
  const update = (patch: Parameters<typeof updateLessonProgress>[1]) => {
    const current = lessonProgress;
    const next = { ...current, ...patch,
      completed: patch.completed ?? current?.completed ?? false,
      quizCorrect: patch.quizCorrect ?? current?.quizCorrect ?? false,
      experimentDone: patch.experimentDone ?? current?.experimentDone ?? false,
      demoRan: patch.demoRan ?? current?.demoRan ?? false,
    };
    const completed = next.demoRan && next.experimentDone && next.measurementCorrect && next.quizCorrect;
    updateLessonProgress(lesson.id, { ...patch, completed: next.completed || completed });
    if (completed && !next.completed) { addXp(100, 'first-steps'); notify(`Lesson complete: ${lesson.title}. +100 XP`, 'success'); }
  };
  const loadDemo = () => {
    const project = getProject(lesson.demoProjectId);
    if (!project) { notify('The linked demo project is unavailable.', 'error'); return; }
    replaceCircuit(cloneCircuit(project.circuit));
    update({ demoRan: true });
    notify(`Loaded ${project.name}. Complete the measurement task after exploring it.`, 'success');
    navigate('studio');
  };
  const checkMeasurement = () => {
    const hasValue = measurementInput.trim() !== '';
    const value = hasValue ? Number(measurementInput) : Number.NaN;
    const correct = hasValue && Number.isFinite(value) && Math.abs(value - lesson.measurement.expected) <= lesson.measurement.tolerance;
    if (correct && !lessonProgress?.measurementCorrect) addXp(25, 'meter-master');
    setMeasurementFeedback(correct ? `Correct. The expected ${lesson.measurement.expected} ${lesson.measurement.unit} is within the allowed tolerance.${!lessonProgress?.measurementCorrect ? ' +25 XP.' : ''}` : `Not yet. Compare your reading with the circuit and check units; expected ${lesson.measurement.expected} ${lesson.measurement.unit} ± ${lesson.measurement.tolerance}.`);
    update({ measurementValue: Number.isFinite(value) ? value : undefined, measurementCorrect: correct });
  };
  const answerQuiz = (index: number) => {
    setQuizSelected(index);
    const correct = index === lesson.quiz.correct;
    update({ quizCorrect: correct });
  };
  const startChallenge = () => { setChallengeActive(true); setTimeLeft(60); setChallengeInput(''); setChallengeResult(''); };
  const submitChallenge = () => {
    const value = challengeInput.trim() === '' ? Number.NaN : Number(challengeInput);
    if (Number.isFinite(value) && Math.abs(value - 5) <= 0.1) {
      const firstCompletion = (progress.assessments['timed-divider'] ?? 0) < 100;
      setChallengeResult(firstCompletion ? `Correct — ${value} V. +75 XP` : `Correct — ${value} V. Best score already recorded.`);
      setChallengeActive(false);
      if (firstCompletion) addXp(75, 'meter-master');
      recordAssessment('timed-divider', 100);
    } else setChallengeResult('Not quite. The equal divider midpoint should be 5 V; check your probes and units.');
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
  const criteria = [
    { label: 'Run the interactive demo', done: Boolean(lessonProgress?.demoRan) },
    { label: 'Complete the hands-on experiment', done: Boolean(lessonProgress?.experimentDone) },
    { label: 'Submit a correct measurement', done: Boolean(lessonProgress?.measurementCorrect) },
    { label: 'Answer the quiz correctly', done: Boolean(lessonProgress?.quizCorrect) },
  ];
  return <main className="page academy-page"><div className="page-heading compact-heading"><div><span className="eyebrow">LEARNING ACADEMY · {LESSONS.length} GUIDED LESSONS</span><h1>Learn by measuring, not watching.</h1><p>Progressive lessons combine explanations, live circuits, experiments, measurement tasks, quizzes, and feedback.</p></div><div className="heading-actions"><Button variant="subtle" icon="clock" onClick={startChallenge}>Timed challenge</Button><Button variant="primary" icon="target" onClick={() => { setAssessmentOpen(true); setAssessmentScore(null); }}>Skill check</Button></div></div>{challengeActive && <div className="challenge-banner"><Icon name="clock" size={18} /><div><strong>Timed divider challenge · {timeLeft}s</strong><span>Measure the equal voltage-divider midpoint. Enter your reading within 5 V ± 0.1 V.</span></div><input value={challengeInput} onChange={(event) => setChallengeInput(event.target.value)} placeholder="Reading (V)" /><Button size="small" variant="primary" onClick={submitChallenge}>Submit</Button></div>}{challengeResult && <div className="challenge-result">{challengeResult}</div>}<div className="academy-layout"><aside className="lesson-list"><div className="lesson-list-controls"><div className="palette-search"><Icon name="search" size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a lesson…" /></div><div className="level-tabs">{['All', 'Beginner', 'Intermediate', 'Advanced'].map((item) => <button key={item} className={level === item ? 'active' : ''} onClick={() => setLevel(item)}>{item}</button>)}</div></div><div className="lesson-scroll">{filtered.map((item, index) => <button key={item.id} className={`lesson-list-item ${item.id === selectedId ? 'active' : ''}`} onClick={() => setSelectedId(item.id)}><span className="lesson-number">{String(LESSONS.indexOf(item) + 1).padStart(2, '0')}</span><span><small>{item.level}</small><strong>{item.title}</strong></span>{progress.lessons[item.id]?.completed ? <Icon name="check" size={15} className="lesson-complete" /> : <span className="lesson-dot" />}</button>)}</div></aside><section className="lesson-detail"><div className="lesson-detail-heading"><div><Badge tone={lesson.level === 'Beginner' ? 'success' : lesson.level === 'Intermediate' ? 'warning' : 'accent'}>{lesson.level}</Badge><h1>{lesson.title}</h1><p>{lesson.summary}</p></div><span className="lesson-index">{String(LESSONS.indexOf(lesson) + 1).padStart(2, '0')} / {LESSONS.length}</span></div><div className="lesson-section"><h3><Icon name="target" size={17} />Learning objectives</h3><ul className="objective-list">{lesson.objectives.map((objective) => <li key={objective}><Icon name="check" size={13} />{objective}</li>)}</ul></div><div className="lesson-section"><h3><Icon name="book" size={17} />Concept briefing</h3>{lesson.explanation.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div><div className="demo-callout"><div><span className="eyebrow">INTERACTIVE DEMONSTRATION</span><strong>{getProject(lesson.demoProjectId)?.name ?? lesson.demoProjectId}</strong><p>{lesson.experiment}</p></div><Button variant="primary" icon="play" onClick={loadDemo}>{lessonProgress?.demoRan ? 'Reload demo' : 'Load & run demo'}</Button></div><div className="lesson-section experiment-section"><div className="lesson-section-title-row"><h3><Icon name="repair" size={17} />Hands-on experiment</h3><Button size="small" variant={lessonProgress?.experimentDone ? 'primary' : 'subtle'} icon={lessonProgress?.experimentDone ? 'check' : 'plus'} onClick={() => update({ experimentDone: !lessonProgress?.experimentDone })}>{lessonProgress?.experimentDone ? 'Completed' : 'Mark complete'}</Button></div><p>{lesson.experiment}</p></div><div className="lesson-section measurement-section"><h3><Icon name="meter" size={17} />Measurement task</h3><p>{lesson.measurement.prompt}</p><div className="measurement-entry"><Field label={`Your reading (${lesson.measurement.unit})`}><input type="number" step="any" value={measurementInput} onChange={(event) => setMeasurementInput(event.target.value)} placeholder="Enter measured value" /></Field><Button variant="subtle" onClick={checkMeasurement}>Check reading</Button></div>{measurementFeedback && <div className={lessonProgress?.measurementCorrect ? 'feedback success' : 'feedback warning'}>{measurementFeedback}</div>}<small>Expected: {lesson.measurement.expected} {lesson.measurement.unit} ± {lesson.measurement.tolerance} {lesson.measurement.unit}</small></div><div className="lesson-section quiz-section"><h3><Icon name="academy" size={17} />Check your understanding</h3><p>{lesson.quiz.question}</p><div className="quiz-options">{lesson.quiz.options.map((option, index) => <button key={option} className={quizSelected === index ? index === lesson.quiz.correct ? 'correct' : 'incorrect' : ''} onClick={() => answerQuiz(index)}><span>{String.fromCharCode(65 + index)}</span>{option}</button>)}</div>{quizSelected !== null && <div className={quizSelected === lesson.quiz.correct ? 'feedback success' : 'feedback warning'}><strong>{quizSelected === lesson.quiz.correct ? 'Correct.' : 'Not quite.'}</strong> {lesson.quiz.explanation}</div>}</div>{lesson.challenge && <details className="challenge-details"><summary>Optional challenge <Icon name="chevron" size={13} /></summary><p>{lesson.challenge}</p></details>}<div className="completion-criteria"><div><span className="eyebrow">COMPLETION CRITERIA</span><strong>{criteria.filter((item) => item.done).length} / {criteria.length} complete</strong></div><div className="criteria-list">{criteria.map((item) => <span key={item.label} className={item.done ? 'done' : ''}><Icon name={item.done ? 'check' : 'close'} size={12} />{item.label}</span>)}</div>{lessonProgress?.completed && <Badge tone="success">LESSON COMPLETE · +100 XP</Badge>}</div></section><Tutor lesson={lesson} compact /></div>{assessmentOpen && <Modal title="Electronics skill check" onClose={() => setAssessmentOpen(false)} wide><p className="modal-intro">Five questions from the beginner track. Your best score and XP are saved locally.</p><div className="assessment-questions">{LESSONS.slice(0, 5).map((item, index) => <div key={item.id}><h3>{index + 1}. {item.quiz.question}</h3><div className="quiz-options">{item.quiz.options.map((option, optionIndex) => <button key={option} className={assessmentAnswers[item.id] === optionIndex ? 'selected' : ''} onClick={() => setAssessmentAnswers((current) => ({ ...current, [item.id]: optionIndex }))}><span>{String.fromCharCode(65 + optionIndex)}</span>{option}</button>)}</div></div>)}</div>{assessmentScore !== null && <div className="assessment-score">Score: {assessmentScore}/5 · {assessmentScore * 20}%</div>}<div className="modal-actions"><Button variant="ghost" onClick={() => setAssessmentOpen(false)}>Close</Button><Button variant="primary" icon="target" onClick={submitAssessment}>Submit skill check</Button></div></Modal>}</main>;
}
