import { useMemo, useState } from 'react';
import { PROJECTS } from '../data/projects';
import { useLab } from '../state/LabContext';
import { cloneCircuit } from '../sim/circuit';
import { Icon } from '../components/Icon';
import { Badge, Button, EmptyState } from '../components/ui';

export function Library() {
  const { replaceCircuit, navigate, notify, projects, loadProject } = useLab();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const categories = ['All', ...new Set(PROJECTS.map((project) => project.category))];
  const filtered = useMemo(() => PROJECTS.filter((project) => (category === 'All' || project.category === category) && `${project.name} ${project.description} ${project.category}`.toLowerCase().includes(query.toLowerCase())), [category, query]);
  const open = (id: string) => {
    const project = PROJECTS.find((candidate) => candidate.id === id);
    if (!project) return;
    replaceCircuit(cloneCircuit(project.circuit));
    notify(`Opened “${project.name}” in the studio.`, 'success');
    navigate('studio');
  };
  return <main className="page library-page"><div className="page-heading compact-heading"><div><span className="eyebrow">PROJECT LIBRARY · ORIGINAL CIRCUITS</span><h1>Start with a working bench.</h1><p>{PROJECTS.length} reusable circuits with learning objectives, expected results, measurements, and fault variants.</p></div><Button variant="subtle" icon="save" onClick={() => navigate('studio')}>Open current circuit</Button></div><div className="library-toolbar"><div className="palette-search"><Icon name="search" size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search circuits, topics, or components…" aria-label="Search projects" /></div><div className="category-tabs">{categories.map((item) => <button key={item} className={category === item ? 'active' : ''} onClick={() => setCategory(item)}>{item}</button>)}</div></div>{filtered.length ? <div className="project-grid">{filtered.map((project) => <article className="project-card" key={project.id}><div className="project-card-top"><Badge tone={project.difficulty === 'Beginner' ? 'success' : project.difficulty === 'Intermediate' ? 'warning' : 'accent'}>{project.difficulty}</Badge><span>{project.category}</span></div><h2>{project.name}</h2><p>{project.description}</p><div className="project-objectives">{project.objectives.slice(0, 2).map((objective) => <span key={objective}><Icon name="check" size={12} />{objective}</span>)}</div><details><summary>Expected results & measurements <Icon name="chevron" size={13} /></summary><ul>{project.expectedResults.map((item) => <li key={item}>{item}</li>)}</ul><strong>Suggested measurements</strong><ul>{project.suggestedMeasurements.map((item) => <li key={item}>{item}</li>)}</ul><strong>Optional fault variants</strong><p>{project.faultVariants.join(' · ')}</p></details><div className="project-card-actions"><Button size="small" variant="primary" icon="play" onClick={() => open(project.id)}>Open in studio</Button>{projects.some((saved) => saved.circuit.id === project.id) && <Button size="small" variant="ghost" onClick={() => loadProject(project.id)}>Saved copy</Button>}</div></article>)}</div> : <EmptyState icon="search" title="No circuits found">Try another search or category.</EmptyState>}</main>;
}
