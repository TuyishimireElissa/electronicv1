import { useEffect, useMemo, useState } from 'react';
import { useLab } from '../state/LabContext';
import { PROJECTS } from '../data/projects';
import { LESSONS } from '../data/lessons';
import { MISSION_MAP } from '../data/missions';
import { CircuitEditor } from '../components/CircuitEditor';
import { InstrumentDock } from '../components/InstrumentDock';
import { Onboarding } from '../components/Onboarding';
import { Icon } from '../components/Icon';
import { Badge, Button, Modal } from '../components/ui';
import { DeviceIllustration } from '../components/repair/DeviceIllustration';
import { WorkshopScene, type WorkshopStage, type WorkshopTool } from '../components/game/WorkshopScene';
import { MouseRepairBench } from '../components/game/MouseRepairBench';
import { isMouseIndicatorMission } from '../game/mouseRepair';
import { FEATURED_MISSION_IDS, WORKSHOP_ORDERS, WORKSHOP_UPGRADES, careerLevel, careerLevelProgress, isOrderComplete, orderForMission, ownedUpgrade, playWorkshopCue, rewardForMission } from '../game/career';
import { measureResistance, measureVoltage } from '../sim/measurements';
import { simulateCircuit } from '../sim/solver';
import type { Probe, RepairMission } from '../sim/types';

const featuredMissions = FEATURED_MISSION_IDS.map((id) => MISSION_MAP[id]).filter(Boolean);

function FreeBench() {
  const { circuit, simulation, simulationError, navigate, progress, profile } = useLab();
  const completedLessons = Object.values(progress.lessons).filter((lesson) => lesson.completed).length;
  const solvedMissions = Object.values(progress.missions).filter((mission) => mission.solved).length;
  return <>
    <div className="page-heading workshop-heading"><div><span className="eyebrow">MASTER WORKSHOP · LIVE BENCH</span><h1>Build. Measure. <em>Understand.</em></h1><p>A professional electronics workstation that runs locally in your browser. Every reading comes from the circuit solver.</p></div><div className="heading-actions"><Button variant="subtle" icon="academy" onClick={() => navigate('academy')}>Guided lab</Button><Button variant="primary" icon="circuit" onClick={() => navigate('studio')}>Open circuit studio</Button></div></div>
    <div className="workshop-stats"><div><span className="stat-icon"><Icon name="bolt" size={17} /></span><span><small>SIMULATION</small><strong className={simulationError ? 'text-danger' : 'text-success'}>{simulationError ? 'Needs attention' : simulation ? 'Operating point solved' : 'Ready to run'}</strong></span><Badge tone={simulationError ? 'danger' : 'success'}>{simulationError ? 'ERROR' : 'LIVE'}</Badge></div><div><span className="stat-icon"><Icon name="circuit" size={17} /></span><span><small>CURRENT BENCH</small><strong>{circuit.components.length} parts · {circuit.wires.length} wires</strong></span><span className="stat-meta">{circuit.name}</span></div><div><span className="stat-icon"><Icon name="library" size={17} /></span><span><small>PROJECT LIBRARY</small><strong>{PROJECTS.length} ready-to-run circuits</strong></span><button onClick={() => navigate('library')}>Browse <Icon name="arrow" size={13} /></button></div><div><span className="stat-icon"><Icon name="academy" size={17} /></span><span><small>LEARNING PROGRESS</small><strong>{completedLessons}/{LESSONS.length} lessons · {solvedMissions} repairs</strong></span><span className="stat-meta">{profile.xp} XP</span></div></div>
    <div className="workshop-grid"><div className="workshop-editor"><CircuitEditor compact showInspector={false} /></div><InstrumentDock /></div>
    <div className="workshop-bottom-note"><Icon name="info" size={15} /><span>Free laboratory mode keeps every essential instrument unlocked. Save a project locally, export a versioned file, or continue a guided lesson.</span><button onClick={() => navigate('settings')}>Lab settings <Icon name="arrow" size={13} /></button></div>
  </>;
}

export function Workshop() {
  const { navigate, profile, progress, projects, settings, updateProfile, startMission, missionId, circuit, notify } = useLab();
  const [mode, setMode] = useState<'game' | 'bench'>('game');
  const [selectedId, setSelectedId] = useState(() => missionId && MISSION_MAP[missionId] ? missionId : FEATURED_MISSION_IDS[0]);
  const [stage, setStage] = useState<WorkshopStage>('intake');
  const [tool, setTool] = useState<WorkshopTool>('inspect');
  const [previewMode, setPreviewMode] = useState<'dcv' | 'resistance' | 'continuity'>('dcv');
  const [previewProbeA, setPreviewProbeA] = useState<Probe | null>(null);
  const [previewProbeB, setPreviewProbeB] = useState<Probe | null>(null);
  const [schematicOpen, setSchematicOpen] = useState(false);
  const selected: RepairMission = MISSION_MAP[selectedId] ?? featuredMissions[0];
  const order = orderForMission(selected.id);
  const previewSimulation = useMemo(() => {
    try { return simulateCircuit(selected.circuit, { analysis: 'tran', duration: 0.005, maxPoints: 300 }); }
    catch { return null; }
  }, [selected]);
  const previewReading = useMemo(() => {
    if (!previewProbeA || !previewProbeB) return { value: Number.NaN, unit: previewMode === 'dcv' ? 'V' : 'Ω', warning: 'Place probes A and B on the board to take a solver-backed measurement.' };
    if (previewMode !== 'dcv') {
      try { return measureResistance(selected.circuit, previewProbeA, previewProbeB); }
      catch { return { value: Number.NaN, unit: 'Ω', warning: 'The selected terminals do not have a resistance measurement.' }; }
    }
    if (!previewSimulation) return { value: Number.NaN, unit: 'V', warning: 'The preview solver is unavailable.' };
    try { return measureVoltage(previewSimulation, selected.circuit, previewProbeA, previewProbeB, 'dc'); }
    catch { return { value: Number.NaN, unit: 'V', warning: 'The selected terminals do not have a solved voltage.' }; }
  }, [previewSimulation, selected.circuit, previewProbeA, previewProbeB, previewMode]);
  const solvedCount = Object.values(progress.missions).filter((mission) => mission.solved).length;
  const completedOrders = profile.completedOrders ?? [];
  const completedFeaturedOrders = WORKSHOP_ORDERS.filter((item) => completedOrders.includes(item.missionId)).length;
  const level = careerLevel(profile.xp);
  const displayValue = Number.isNaN(previewReading.value) ? '—' : !Number.isFinite(previewReading.value) ? 'OL' : previewReading.value.toFixed(3);

  useEffect(() => {
    setStage('intake'); setTool('inspect'); setPreviewMode('dcv'); setPreviewProbeA(null); setPreviewProbeB(null); setSchematicOpen(false);
  }, [selectedId]);

  const selectOrder = (mission: RepairMission) => { setSelectedId(mission.id); };
  const beginRepair = (missionMode: 'career' | 'practice') => {
    playWorkshopCue(missionMode === 'career' ? 'success' : 'click', settings.sound);
    startMission(selected, { mode: missionMode });
  };
  const changeTool = (next: WorkshopTool) => {
    setTool(next);
    if (next === 'meter') setPreviewMode('dcv');
  };
  const placePreviewProbe = (componentId: string, pin: string, which: 'A' | 'B') => {
    const probe = { componentId, pin };
    if (which === 'A') setPreviewProbeA(probe); else setPreviewProbeB(probe);
    setStage('diagnose');
  };
  const purchaseUpgrade = (id: string) => {
    const upgrade = WORKSHOP_UPGRADES.find((candidate) => candidate.id === id);
    if (!upgrade || ownedUpgrade(profile, id)) return;
    if ((profile.credits ?? 0) < upgrade.cost) { notify(`You need ${upgrade.cost - (profile.credits ?? 0)} more credits for ${upgrade.name}.`, 'info'); return; }
    updateProfile({ credits: (profile.credits ?? 0) - upgrade.cost, upgrades: [...(profile.upgrades ?? []), id] });
    playWorkshopCue('success', settings.sound);
    notify(`${upgrade.name} purchased and equipped locally.`, 'success');
  };

  if (mode === 'bench') return <main className="page workshop-page bench-page"><div className="game-mode-switch"><button onClick={() => setMode('game')}>Repair game</button><button className="active" onClick={() => setMode('bench')}>Free bench</button></div><Onboarding /><FreeBench /></main>;

  return <main className="page workshop-page game-workshop-page">
    <div className="game-heading">
      <div><span className="eyebrow">ELECTRONICS MASTER LAB · REPAIR CAREER</span><h1>Your workshop. <em>Your next repair.</em></h1><p>Receive a device, inspect the board, prove the fault, and bring it back to life. Every measurement is solved locally.</p></div>
      <div className="game-heading-actions"><div className="game-mode-switch"><button className="active" onClick={() => setMode('game')}>Repair game</button><button onClick={() => setMode('bench')}>Free bench</button></div><Button variant="subtle" icon="library" onClick={() => navigate('library')}>Saved projects</Button><Button variant="ghost" icon="settings" onClick={() => navigate('settings')}>Lab settings</Button></div>
    </div>
    <div className="game-career-strip">
      <div><span className="career-stat-icon"><Icon name="award" size={18}/></span><span><small>CAREER LEVEL</small><strong>Level {level} · {profile.name}</strong></span><div className="career-xp-track"><i style={{ width: `${careerLevelProgress(profile.xp)}%` }}/></div><span className="career-stat-meta">{profile.xp} XP</span></div>
      <div><span className="career-stat-icon credits"><Icon name="bolt" size={18}/></span><span><small>FICTIONAL CREDITS</small><strong>{profile.credits ?? 0} cr</strong></span><span className="career-stat-meta">Earned from verified orders</span></div>
      <div><span className="career-stat-icon"><Icon name="repair" size={18}/></span><span><small>ORDERS COMPLETED</small><strong>{completedFeaturedOrders} / {WORKSHOP_ORDERS.length} featured</strong></span><span className="career-stat-meta">{solvedCount} total repairs solved</span></div>
      <div><span className="career-stat-icon"><Icon name="library" size={18}/></span><span><small>LOCAL STORAGE</small><strong>{projects.length} saved projects</strong></span><button onClick={() => navigate('library')}>Open library <Icon name="arrow" size={13}/></button></div>
    </div>
    <div className="game-current-bench"><div className="project-identity"><span className="eyebrow">CURRENT CIRCUIT · SAVED LOCALLY</span><strong>{circuit.name}</strong></div><div><Button variant="ghost" icon="academy" onClick={() => navigate('academy')}>Guided lab</Button><Button variant="subtle" icon="circuit" onClick={() => navigate('studio')}>Open circuit studio</Button></div></div>
    <div className="game-layout">
      <div className="game-main-column">
        {isMouseIndicatorMission(selected)
          ? <MouseRepairBench mission={selected} circuit={selected.circuit} simulation={previewSimulation} stage={stage} onStageChange={setStage} tool={tool} onToolChange={changeTool} probeA={previewProbeA} probeB={previewProbeB} onTestPoint={placePreviewProbe} onSoldering={() => beginRepair('career')} onSchematic={() => setSchematicOpen(true)} displayName={order?.deviceLabel ?? selected.device} className="game-scene" />
          : <WorkshopScene device={selected.device} displayName={order?.deviceLabel ?? selected.device} circuit={selected.circuit} stage={stage} onStageChange={setStage} tool={tool} onToolChange={changeTool} probeA={previewProbeA} probeB={previewProbeB} onTestPoint={placePreviewProbe} onSoldering={() => beginRepair('career')} onSchematic={() => setSchematicOpen(true)} className="game-scene" />}
        <section className="order-tray" aria-label="Featured customer orders"><div className="order-tray-heading"><div><span className="eyebrow">INCOMING WORK</span><h2>Choose a device</h2></div><span>3 featured orders · more in Repair missions</span></div><div className="order-card-grid">{featuredMissions.map((mission) => { const item = orderForMission(mission.id); const complete = isOrderComplete(profile, mission.id); return <button key={mission.id} className={`order-card ${selected.id === mission.id ? 'active' : ''} ${complete ? 'complete' : ''}`} data-order={mission.id} onClick={() => selectOrder(mission)}><span className="order-card-icon"><Icon name={mission.device === 'Computer mouse' ? 'mouse' : mission.device === 'Speaker' ? 'speaker' : 'chip'} size={23}/></span><span><small>{item?.customer ?? 'Walk-in customer'}</small><strong>{item?.deviceLabel ?? mission.device}</strong><em>{mission.title}</em></span><span className="order-card-reward"><b>{item?.credits ?? rewardForMission(mission)} cr</b>{complete ? <Icon name="check" size={15}/> : <Icon name="arrow" size={15}/>}</span></button>; })}</div></section>
      </div>
      <aside className="game-order-panel">
        <div className="order-panel-heading"><div><span className="eyebrow">ACTIVE ORDER · {order ? 'CUSTOMER WORK' : 'FREE REPAIR'}</span><h2>{selected.title}</h2><p>{order?.deviceLabel ?? selected.device} · {selected.difficulty}</p></div><Badge tone={isOrderComplete(profile, selected.id) ? 'success' : 'accent'}>{isOrderComplete(profile, selected.id) ? 'COMPLETED' : 'READY'}</Badge></div>
        <div className="customer-note"><span className="customer-avatar">{order?.customer.slice(0, 1) ?? 'W'}</span><div><strong>{order?.customer ?? 'Workshop practice'}</strong><p>“{order?.request ?? selected.symptom}”</p></div></div>
        <div className="order-reward-row"><span><small>PAYMENT ON VERIFICATION</small><strong>+{order?.credits ?? rewardForMission(selected)} fictional credits</strong></span><span><small>CAREER REWARD</small><strong>+150 XP</strong></span></div>
        <div className="order-progress-list">{['Receive device', 'Inspect exterior', 'Open enclosure', 'Examine PCB', 'Diagnose & repair', 'Test & collect'].map((label, index) => { const stageNames: WorkshopStage[] = ['intake', 'exterior', 'enclosure', 'pcb', 'diagnose', 'test']; const current = stageNames.indexOf(stage); return <div key={label} className={index < current ? 'done' : index === current ? 'active' : ''}><span>{index < current ? <Icon name="check" size={12}/> : index + 1}</span><small>{label}</small></div>; })}</div>
        <div className="preview-meter"><div className="preview-meter-heading"><span><Icon name="meter" size={16}/>SOLVER PREVIEW · {previewMode === 'dcv' ? 'DC VOLTAGE' : previewMode === 'resistance' ? 'RESISTANCE' : 'CONTINUITY'}</span><Badge tone={previewMode === 'dcv' && !previewSimulation ? 'warning' : 'success'}>{previewMode === 'dcv' && !previewSimulation ? 'UNAVAILABLE' : 'LIVE'}</Badge></div><div className="preview-mode-grid" aria-label="Preview measurement mode">{([{ id: 'dcv', label: 'DC voltage' }, { id: 'resistance', label: 'Resistance' }, { id: 'continuity', label: 'Continuity' }] as const).map((item) => <button key={item.id} type="button" className={previewMode === item.id ? 'active' : ''} aria-pressed={previewMode === item.id} onClick={() => setPreviewMode(item.id)}>{item.label}</button>)}</div><div className="preview-meter-reading"><strong>{displayValue}</strong><span>{previewReading.unit || 'V'}</span></div><p>{previewReading.warning ?? 'Measured between the two placed probes using the existing circuit solver.'}</p><div className="preview-probe-labels"><span>A · {previewProbeA ? `${previewProbeA.componentId}.${previewProbeA.pin}` : 'not placed'}</span><span>B · {previewProbeB ? `${previewProbeB.componentId}.${previewProbeB.pin}` : 'not placed'}</span></div></div>
        <div className="order-actions"><Button variant="primary" icon="repair" className="full-width" onClick={() => beginRepair('career')}>{isOrderComplete(profile, selected.id) ? 'Replay customer order' : 'Accept order & start repair'}</Button><Button variant="subtle" icon="play" className="full-width" onClick={() => beginRepair('practice')}>Free practice</Button><Button variant="ghost" icon="circuit" className="full-width" onClick={() => setSchematicOpen(true)}>Accessible schematic view</Button></div>
        <p className="practice-note"><Icon name="info" size={14}/>Practice uses the same faults and measurements, but does not pay customer credits or duplicate career rewards.</p>
      </aside>
    </div>
    <Onboarding />
    <div className="game-lower-grid">
      <section className="upgrade-panel"><div className="lower-panel-heading"><div><span className="eyebrow">WORKBENCH UPGRADES</span><h2>Make the bench yours</h2></div><span>{profile.credits ?? 0} cr available</span></div><div className="upgrade-grid">{WORKSHOP_UPGRADES.map((upgrade) => { const owned = ownedUpgrade(profile, upgrade.id); return <div key={upgrade.id} className={owned ? 'owned' : ''}><span className="upgrade-icon"><Icon name={upgrade.id === 'task-light' ? 'lamp' : upgrade.id === 'magnifier' ? 'zoom' : 'grid'} size={19}/></span><div><strong>{upgrade.name}</strong><p>{upgrade.description}</p></div><button disabled={owned || (profile.credits ?? 0) < upgrade.cost} onClick={() => purchaseUpgrade(upgrade.id)}>{owned ? <><Icon name="check" size={13}/>Equipped</> : `${upgrade.cost} cr`}</button></div>; })}</div></section>
      <section className="career-note-panel"><span className="eyebrow">HOW THE LOOP WORKS</span><h2>Measure first. Replace second.</h2><ol><li><span>01</span><div><strong>Receive & inspect</strong><p>Use the exterior and enclosure stages to understand the device.</p></div></li><li><span>02</span><div><strong>Prove the fault</strong><p>Place A/B probes and compare real solver readings.</p></div></li><li><span>03</span><div><strong>Repair & verify</strong><p>Remove or replace parts, reflow joints, then run verification.</p></div></li></ol><Button variant="subtle" icon="repair" onClick={() => navigate('repairs')}>Browse all {Object.keys(MISSION_MAP).length} missions</Button></section>
    </div>
    {schematicOpen && <Modal title="Accessible schematic view" onClose={() => setSchematicOpen(false)} wide><p className="modal-intro">This is the same circuit used by the workbench preview. Probe controls remain keyboard accessible.</p><DeviceIllustration device={selected.device} circuit={selected.circuit} onTestPoint={placePreviewProbe}/></Modal>}
  </main>;
}
