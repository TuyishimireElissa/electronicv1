import { useMemo, useState } from 'react';
import { CATALOGUE, PROFESSIONAL_PATHWAYS, catalogueCounts, type CatalogueCategory, type CatalogueEntry, type CatalogueStatus } from './catalogue';
import { MISSIONS } from '../data/missions';
import { Badge, Button } from '../components/ui';
import { Icon, type IconName } from '../components/Icon';

const categoryLabels: Record<CatalogueCategory, string> = {
  tools: 'Tool cabinet', breadboards: 'Breadboards & wiring', components: 'Components', embedded: 'Embedded boards',
  sensors: 'Sensors & displays', power: 'Power electronics', computer: 'Computer repair', network: 'Network & cabling', instruments: 'Measurement bench',
};
const categoryIcons: Record<CatalogueCategory, IconName> = {
  tools: 'repair', breadboards: 'grid', components: 'chip', embedded: 'chip', sensors: 'thermal',
  power: 'power', computer: 'mouse', network: 'wire', instruments: 'instrument',
};
const statusLabels: Record<CatalogueStatus, string> = { functional: 'FUNCTIONAL', behavioral: 'BEHAVIORAL', planned: 'PLANNED' };

const pathwayDetails: Record<string, { explanation: string; demonstration: string; task: string; assessment: string }> = {
  'basic-electronics': { explanation: 'Voltage, current, resistance, and safe low-voltage measurement.', demonstration: 'Existing DC circuit projects and solver.', task: 'Build and measure a divider in Circuit studio.', assessment: 'Existing lesson measurement and quiz.' },
  'breadboard-construction': { explanation: 'Internal row/rail nets, jumpers, orientation, and continuity.', demonstration: 'Interactive 830/400-point breadboard.', task: 'Build the LED example and measure two nets.', assessment: 'Solver-backed continuity and LED evidence.' },
  'multimeter-operation': { explanation: 'Probe placement, DC/AC, resistance, continuity, and warnings.', demonstration: 'Existing multimeter and breadboard meter.', task: 'Measure a known voltage and check continuity.', assessment: 'Solver-backed readings, not decorative values.' },
  'soldering-desoldering': { explanation: 'Joint inspection, hot-air/iron reflow, removal, replacement, and safe cooling.', demonstration: 'Existing repair missions, Arduino J2 rework, and KADA/8586 thermal missions with microscope evidence.', task: 'Diagnose, inspect, replace, reflow or solder, cool, and verify a real mission netlist.', assessment: 'The existing repair verifier must clear every declared fault and match its known-good measurement.' },
  'arduino-programming': { explanation: 'Behavioral setup/loop, GPIO, analog/PWM, serial, interrupts, and declared board profiles.', demonstration: 'Eight-board firmware editor and serial monitor.', task: 'Select a profile and run a supported GPIO, environmental, PWM, or interrupt exercise.', assessment: 'Exercise checks inspect live firmware state and reject unsupported pins.' },
  'esp32-embedded': { explanation: 'Declared ESP32 and ESP8266-style behavioral maps with explicit limits.', demonstration: 'Board-profile selector and pin-map panel.', task: 'Select ESP32 or WeMos/NodeMCU and inspect supported pins.', assessment: 'Behavioral only; no binary, Wi-Fi/Bluetooth, or peripheral emulation.' },
  'sensors-displays': { explanation: 'Environmental inputs and selected controller/peripheral readouts.', demonstration: 'Firmware environmental controls and Component drills peripheral models.', task: 'Change an input and inspect its behavioral output.', assessment: 'Only explicitly supported behavioral channels can pass; external-looking services stay offline.' },
  'motor-control': { explanation: 'Generic driver enable/PWM and solver-backed DC motor behavior.', demonstration: 'Component drills → DC motor & driver.', task: 'Change voltage, resistance, back-EMF, enable, or PWM and inspect current/power.', assessment: 'Numerical solver evidence; servo, chassis, and vendor driver models remain planned.' },
  'power-electronics': { explanation: 'Educational converter equations, current limiting, and safety boundaries.', demonstration: 'Existing DC source and Component drills power models.', task: 'Inspect regulator headroom or a buck/boost transfer.', assessment: 'Equation-based behavioral results; no vendor, ripple, thermal, or mains qualification.' },
  'computer-repair': { explanation: 'Generic assembly compatibility and a simulated POST gate.', demonstration: 'Component drills → PC compatibility bench.', task: 'Resolve memory, form-factor, clearance, or power-budget failures.', assessment: 'Behavioral compatibility checks only; individual PC parts and physical assembly remain planned.' },
  'cable-construction': { explanation: 'RJ45 wire maps, open/crimp state, continuity repair, and a two-unit cable-tester report.', demonstration: 'Component drills → RJ45 continuity repair and Network cable tester.', task: 'Repair the actual wire state, or classify open, uncrimped, and miswired wires on a training cable and submit a verified report.', assessment: 'Solver-backed educational checks and far-end map logic; physical crimping, length, crosstalk, PoE, and network qualification remain planned.' },
  'advanced-diagnosis': { explanation: 'Evidence-led faults, hypotheses, replacement, and verification.', demonstration: 'Existing repair missions and solver-backed measurements.', task: 'Complete a repair without leaving required faults.', assessment: 'Existing mission verification workflow.' },
};

const repairCoverage: { name: string; status: CatalogueStatus | 'existing'; detail: string; missionId?: string }[] = [
  { name: 'Mouse', status: 'existing', detail: 'Indicator LED and scroll-indicator faults.', missionId: 'mouse-indicator' },
  { name: 'Speaker', status: 'existing', detail: 'No-sound and low-volume variants.', missionId: 'speaker-no-sound' },
  { name: 'LED', status: 'behavioral', detail: 'Existing LED missions plus breadboard open-LED, Arduino J2, and 8586 hot-air/iron replacement workflows.' },
  { name: 'Regulator', status: 'existing', detail: 'Low-voltage Zener regulation faults.', missionId: 'power-board-regulation' },
  { name: 'Keyboard', status: 'existing', detail: 'Backlight and logic faults.', missionId: 'keyboard-backlight' },
  { name: 'Arduino sensor', status: 'planned', detail: 'Existing temperature-module mission is not labelled as a complete Arduino sensor mission.' },
  { name: 'LCD', status: 'planned', detail: 'No interactive 16×2 LCD repair mission yet.' },
  { name: 'Motor', status: 'existing', detail: 'DC motor winding and enable-switch faults.', missionId: 'battery-motor' },
  { name: 'Jumper', status: 'behavioral', detail: 'Breadboard jumpers and the KADA hot-air broken-joint mission work; other jumper-fault variants remain planned.' },
  { name: 'Orientation', status: 'behavioral', detail: 'LED/source pin orientation and swap control work; a dedicated orientation mission is planned.' },
  { name: 'PC startup', status: 'behavioral', detail: 'Generic compatibility/POST gate is in Component drills; no full PC boot or physical startup mission.' },
];

function EntryCard({ entry }: { entry: CatalogueEntry }) {
  return <details className="catalogue-entry" data-catalogue-id={entry.id}><summary><span className={`catalogue-category-icon ${entry.category}`}><Icon name={categoryIcons[entry.category]} size={15}/></span><span className={`status-dot ${entry.status}`}/><span><strong>{entry.name}</strong><small>{categoryLabels[entry.category]}</small></span><Badge tone={entry.status === 'functional' ? 'success' : entry.status === 'behavioral' ? 'accent' : 'neutral'}>{statusLabels[entry.status]}</Badge><Icon name="chevron" size={14}/></summary><div className="catalogue-entry-body"><p>{entry.purpose}</p><dl><div><dt>Model / image</dt><dd>{entry.model} · generic category vector icon; no manufacturer image is claimed</dd></div><div><dt>Supported functions</dt><dd>{entry.supportedFunctions.join(' · ')}</dd></div><div><dt>Parameters / limits</dt><dd>{entry.parameters.join(' · ')}</dd></div><div><dt>Compatibility</dt><dd>{entry.compatibleComponents.join(' · ') || 'Confirm before use'}</dd></div><div><dt>Example exercises</dt><dd>{entry.exampleExercises.join(' · ')}</dd></div><div><dt>Limitations</dt><dd>{entry.simulationLimitations}</dd></div><div><dt>Model reference</dt><dd>{entry.modelReference}</dd></div><div><dt>Verification / tests</dt><dd>{entry.verification}</dd></div></dl></div></details>;
}

export function CatalogueWorkspace({ onOpenTab }: { onOpenTab: (tab: 'bench' | 'rework' | 'thermal' | 'firmware' | 'drills' | 'academy' | 'repairs') => void }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | CatalogueCategory>('all');
  const [status, setStatus] = useState<'all' | CatalogueStatus>('all');
  const counts = catalogueCounts();
  const filtered = useMemo(() => CATALOGUE.filter((entry) => {
    const matchesQuery = !query.trim() || `${entry.name} ${entry.purpose} ${entry.supportedFunctions.join(' ')}`.toLowerCase().includes(query.toLowerCase());
    return matchesQuery && (category === 'all' || entry.category === category) && (status === 'all' || entry.status === status);
  }), [query, category, status]);
  const missionById = useMemo(() => new Map(MISSIONS.map((mission) => [mission.id, mission])), []);

  return <div className="catalogue-workspace">
    <div className="lab-section-heading"><div><span className="eyebrow">CATALOGUE · HONEST COVERAGE</span><h2>Every requested item, with its real status</h2><p>Search functions, parameters, compatibility, exercises, limitations, and references. Planned entries are not interactive completions.</p></div><Badge tone="accent">{CATALOGUE.length} CATALOGUE ENTRIES</Badge></div>
    <div className="coverage-summary"><div><small>FUNCTIONAL</small><strong>{counts.functional}</strong><span>Existing solver/instrument workflows</span></div><div><small>BEHAVIORAL</small><strong>{counts.behavioral}</strong><span>Explicit educational models</span></div><div><small>PLANNED</small><strong>{counts.planned}</strong><span>Catalogue only · not complete</span></div><div><small>ACADEMY PATHWAYS</small><strong>12</strong><span>Existing, behavioral, and planned</span></div></div>
    <div className="catalogue-filters"><label><Icon name="search" size={15}/><input aria-label="Search catalogue" placeholder="Search parts, functions, exercises…" value={query} onChange={(event) => setQuery(event.target.value)}/></label><select aria-label="Catalogue category" value={category} onChange={(event) => setCategory(event.target.value as 'all' | CatalogueCategory)}><option value="all">All categories</option>{Object.entries(categoryLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select><select aria-label="Catalogue status" value={status} onChange={(event) => setStatus(event.target.value as 'all' | CatalogueStatus)}><option value="all">All statuses</option><option value="functional">Functional</option><option value="behavioral">Behavioral</option><option value="planned">Planned</option></select><span>{filtered.length} shown</span></div>
    <div className="catalogue-list">{filtered.map((entry) => <EntryCard key={entry.id} entry={entry}/>)}</div>
    {filtered.length === 0 && <p className="empty-state">No catalogue entries match this search.</p>}
    <section className="pathway-coverage"><div className="lab-panel-heading"><div><span className="eyebrow">ACADEMY · 12 PATHWAYS</span><h2>Learning coverage and completion rules</h2><p>Explanations and demonstrations are linked to real tasks where available. Planned pathways cannot be marked complete.</p></div></div><div className="pathway-grid">{PROFESSIONAL_PATHWAYS.map((pathway) => { const detail = pathwayDetails[pathway.id]; const target = ['arduino-programming', 'esp32-embedded'].includes(pathway.id) ? 'firmware'
    : ['sensors-displays', 'motor-control', 'power-electronics', 'computer-repair', 'cable-construction'].includes(pathway.id) ? 'drills'
      : pathway.id === 'soldering-desoldering' ? 'thermal'
        : ['breadboard-construction', 'multimeter-operation'].includes(pathway.id) ? 'bench'
          : pathway.id === 'advanced-diagnosis' ? 'repairs' : 'academy'; return <article key={pathway.id} className={`pathway-card ${pathway.status}`}><div><Badge tone={pathway.status === 'existing' ? 'success' : pathway.status === 'behavioral' ? 'accent' : 'neutral'}>{pathway.status.toUpperCase()}</Badge><h3>{pathway.name}</h3></div><p>{detail.explanation}</p><dl><div><dt>Demonstration</dt><dd>{detail.demonstration}</dd></div><div><dt>Practical task</dt><dd>{detail.task}</dd></div><div><dt>Assessment / feedback</dt><dd>{detail.assessment}</dd></div></dl><Button size="small" variant="subtle" onClick={() => onOpenTab(target as 'bench' | 'rework' | 'thermal' | 'firmware' | 'drills' | 'academy' | 'repairs')}>{pathway.status === 'planned' ? 'View planned reference' : 'Open related lab'}</Button></article>; })}</div></section>
    <section className="repair-coverage"><div className="lab-panel-heading"><div><span className="eyebrow">REPAIR MISSION COVERAGE</span><h2>Requested faults and variants</h2><p>Existing missions retain their solver-backed workflows. Missing device-specific missions remain planned.</p></div><Button size="small" variant="subtle" onClick={() => onOpenTab('repairs')}>Open repair missions</Button></div><div className="repair-coverage-grid">{repairCoverage.map((item) => <div key={item.name}><Badge tone={item.status === 'existing' ? 'success' : item.status === 'behavioral' ? 'accent' : 'neutral'}>{item.status.toUpperCase()}</Badge><strong>{item.name}</strong><p>{item.detail}</p>{item.missionId && missionById.get(item.missionId) && <small>{missionById.get(item.missionId)!.title} · {missionById.get(item.missionId)!.difficulty}</small>}</div>)}</div></section>
    <p className="catalogue-footnote"><Icon name="warning" size={14}/> No exact manufacturer specifications are invented. Confirm the exact variant, pinout, dimensions, ratings, and datasheet before using a planned module or physical hardware. Hazardous operations and damaged-battery work remain simulated and are not live-mains training qualifications.</p>
  </div>;
}
