import { useEffect, useState } from 'react';
import { useLab } from '../state/LabContext';
import { Badge, Button } from '../components/ui';
import { Icon } from '../components/Icon';
import { BreadboardWorkspace } from '../lab/BreadboardWorkspace';
import { FirmwareWorkspace } from '../lab/FirmwareWorkspace';
import { CatalogueWorkspace } from '../lab/CatalogueWorkspace';
import { ReworkWorkspace } from '../lab/ReworkWorkspace';
import { ComponentDrills } from '../lab/ComponentDrills';
import { ThermalWorkspace } from '../lab/ThermalWorkspace';
import { MicroscopeWorkspace, type MicroscopeRequest } from '../lab/MicroscopeWorkspace';
import { WorkshopCabinet } from '../lab/WorkshopCabinet';
import { PcbWorkspace } from '../lab/PcbWorkspace';

type LabTab = 'cabinet' | 'pcb' | 'bench' | 'rework' | 'thermal' | 'microscope' | 'firmware' | 'drills' | 'catalogue';

export function ProfessionalLab({ initialTab = 'bench' }: { initialTab?: LabTab }) {
  const { navigate, profile } = useLab();
  const [tab, setTab] = useState<LabTab>(initialTab);
  const [microscopeRequest, setMicroscopeRequest] = useState<MicroscopeRequest | null>(null);
  useEffect(() => { setTab(initialTab); }, [initialTab]);
  const openMicroscopeForMission = (missionId: string) => {
    setMicroscopeRequest({ exerciseId: `mission:${missionId}`, nonce: Date.now() });
    setTab('microscope');
  };
  const openTab = (target: 'bench' | 'rework' | 'thermal' | 'firmware' | 'drills' | 'academy' | 'repairs') => {
    if (target === 'bench' || target === 'rework' || target === 'thermal' || target === 'firmware' || target === 'drills') setTab(target);
    else if (target === 'academy') navigate('academy');
    else navigate('repairs');
  };
  return <main className="page professional-lab-page">
    <div className="professional-heading"><div><span className="eyebrow">ELECTRONICS MASTER LAB · PROFESSIONAL VIRTUAL LABORATORY</span><h1>Practice the equipment. <em>Prove the repair.</em></h1><p>A local-first workbench for breadboards, behavioral firmware, measurements, components, and honest learning coverage. No account or network connection is required.</p></div><div className="professional-heading-actions"><Badge tone="success">FREE LAB MODE</Badge><Button variant="subtle" icon="academy" onClick={() => navigate('academy')}>Full Academy</Button><Button variant="subtle" icon="repair" onClick={() => navigate('repairs')}>Repair missions</Button></div></div>
    <div className="professional-status-strip"><div><Icon name="workshop" size={17}/><span><small>WORKSPACE</small><strong>Offline · local browser</strong></span></div><div><Icon name="award" size={17}/><span><small>LEARNER PROFILE</small><strong>{profile.name} · {profile.xp} XP</strong></span></div><div><Icon name="info" size={17}/><span><small>SAFETY BOUNDARY</small><strong>Low-voltage training only</strong></span></div><div><Icon name="library" size={17}/><span><small>EXISTING PROJECTS</small><strong>Preserved & compatible</strong></span></div></div>
    <div className="professional-tabs" role="tablist" aria-label="Professional laboratory areas">{([{ id: 'cabinet', label: 'ESD bench & cabinet', icon: 'workshop' }, { id: 'pcb', label: 'PCB board', icon: 'circuit' }, { id: 'bench', label: 'Breadboard workbench', icon: 'grid' }, { id: 'rework', label: 'Arduino rework', icon: 'repair' }, { id: 'thermal', label: 'Hot-air & microscope', icon: 'thermal' }, { id: 'microscope', label: 'Inspection microscope', icon: 'zoom' }, { id: 'firmware', label: 'Firmware & sensors', icon: 'chip' }, { id: 'drills', label: 'Component drills', icon: 'motor' }, { id: 'catalogue', label: 'Catalogue & academy', icon: 'library' }] as { id: LabTab; label: string; icon: 'workshop' | 'grid' | 'repair' | 'thermal' | 'zoom' | 'chip' | 'motor' | 'library' }[]).map((item) => <button key={item.id} role="tab" aria-selected={tab === item.id} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}><Icon name={item.icon} size={16}/>{item.label}</button>)}</div>
    <div role="tabpanel" className="professional-tab-panel">{tab === 'cabinet' && <WorkshopCabinet onOpenTab={setTab}/>}{tab === 'pcb' && <PcbWorkspace/>}{tab === 'bench' && <BreadboardWorkspace/>}{tab === 'rework' && <ReworkWorkspace/>}{tab === 'thermal' && <ThermalWorkspace onOpenMicroscope={openMicroscopeForMission}/>}{tab === 'microscope' && <MicroscopeWorkspace request={microscopeRequest} onOpenThermal={() => setTab('thermal')}/>}{tab === 'firmware' && <FirmwareWorkspace/>}{tab === 'drills' && <ComponentDrills/>}{tab === 'catalogue' && <CatalogueWorkspace onOpenTab={openTab}/>}</div>
    <footer className="professional-footer"><Icon name="warning" size={14}/><span>Educational simulation only. Real soldering, ESD, mains, batteries, and hardware validation still require qualified physical equipment and supervision.</span><button onClick={() => navigate('settings')}>Lab settings <Icon name="arrow" size={12}/></button></footer>
  </main>;
}
