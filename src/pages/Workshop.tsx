import { useLab } from '../state/LabContext';
import { PROJECTS } from '../data/projects';
import { LESSONS } from '../data/lessons';
import { CircuitEditor } from '../components/CircuitEditor';
import { InstrumentDock } from '../components/InstrumentDock';
import { Onboarding } from '../components/Onboarding';
import { Icon } from '../components/Icon';
import { Badge, Button } from '../components/ui';

export function Workshop() {
  const { circuit, simulation, simulationError, navigate, progress, profile } = useLab();
  const completedLessons = Object.values(progress.lessons).filter((lesson) => lesson.completed).length;
  const solvedMissions = Object.values(progress.missions).filter((mission) => mission.solved).length;
  return <main className="page workshop-page">
    <div className="page-heading workshop-heading"><div><span className="eyebrow">MASTER WORKSHOP · LIVE BENCH</span><h1>Build. Measure. <em>Understand.</em></h1><p>A professional electronics workstation that runs locally in your browser. Every reading comes from the circuit solver.</p></div><div className="heading-actions"><Button variant="subtle" icon="academy" onClick={() => navigate('academy')}>Guided lab</Button><Button variant="primary" icon="circuit" onClick={() => navigate('studio')}>Open circuit studio</Button></div></div>
    <Onboarding />
    <div className="workshop-stats"><div><span className="stat-icon"><Icon name="bolt" size={17} /></span><span><small>SIMULATION</small><strong className={simulationError ? 'text-danger' : 'text-success'}>{simulationError ? 'Needs attention' : simulation ? 'Operating point solved' : 'Ready to run'}</strong></span><Badge tone={simulationError ? 'danger' : 'success'}>{simulationError ? 'ERROR' : 'LIVE'}</Badge></div><div><span className="stat-icon"><Icon name="circuit" size={17} /></span><span><small>CURRENT BENCH</small><strong>{circuit.components.length} parts · {circuit.wires.length} wires</strong></span><span className="stat-meta">{circuit.name}</span></div><div><span className="stat-icon"><Icon name="library" size={17} /></span><span><small>PROJECT LIBRARY</small><strong>{PROJECTS.length} ready-to-run circuits</strong></span><button onClick={() => navigate('library')}>Browse <Icon name="arrow" size={13} /></button></div><div><span className="stat-icon"><Icon name="academy" size={17} /></span><span><small>LEARNING PROGRESS</small><strong>{completedLessons}/{LESSONS.length} lessons · {solvedMissions} repairs</strong></span><span className="stat-meta">{profile.xp} XP</span></div></div>
    <div className="workshop-grid"><div className="workshop-editor"><CircuitEditor compact showInspector={false} /></div><InstrumentDock /></div>
    <div className="workshop-bottom-note"><Icon name="info" size={15} /><span>Free laboratory mode keeps every essential instrument unlocked. Save a project locally, export a versioned file, or continue a guided lesson.</span><button onClick={() => navigate('settings')}>Lab settings <Icon name="arrow" size={13} /></button></div>
  </main>;
}
