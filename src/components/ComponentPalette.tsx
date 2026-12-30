import { useMemo, useState } from 'react';
import { COMPONENT_CATEGORIES, COMPONENT_LIBRARY } from '../sim/library';
import type { ComponentDefinition, ComponentType } from '../sim/types';
import { Icon } from './Icon';

function partGlyph(definition: ComponentDefinition): string {
  const type = definition.type;
  if (type === 'resistor') return 'Ω';
  if (type === 'capacitor') return 'C';
  if (type === 'inductor') return 'L';
  if (type.includes('source')) return '∿';
  if (type === 'ground') return 'G';
  if (type.startsWith('logic')) return definition.name[0];
  if (type === 'opamp') return '△';
  if (['led', 'diode', 'zener'].includes(type)) return 'D';
  if (type.startsWith('bjt') || type.startsWith('mosfet')) return 'Q';
  return '•';
}

export function ComponentPalette({ onAdd }: { onAdd: (type: ComponentType) => void }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const filtered = useMemo(() => COMPONENT_LIBRARY.filter((definition) =>
    (category === 'All' || definition.category === category) &&
    `${definition.name} ${definition.type} ${definition.description}`.toLowerCase().includes(query.toLowerCase()),
  ), [category, query]);
  const groups = [...new Set(filtered.map((definition) => definition.category))];
  return <aside className="component-palette">
    <div className="palette-heading">
      <div><span className="eyebrow">COMPONENT LIBRARY</span><h2>Parts bin</h2></div>
      <span className="count-badge">{COMPONENT_LIBRARY.length}</span>
    </div>
    <div className="palette-search">
      <Icon name="search" size={15} />
      <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search parts…" aria-label="Search components" />
      {query && <button onClick={() => setQuery('')} aria-label="Clear component search">×</button>}
    </div>
    <div className="category-tabs">
      <button className={category === 'All' ? 'active' : ''} onClick={() => setCategory('All')}>All</button>
      {COMPONENT_CATEGORIES.map((item) => <button key={item} className={category === item ? 'active' : ''} onClick={() => setCategory(item)}>{item}</button>)}
    </div>
    <div className="palette-list">
      {filtered.length === 0 ? <div className="palette-empty">No parts match “{query}”.</div> : groups.map((group) => {
        const definitions = filtered.filter((definition) => definition.category === group);
        return <div className="palette-group" key={group}>
          <div className="palette-group-title"><span>{group}</span><span>{definitions.length}</span></div>
          {definitions.map((definition) => <button
            key={definition.type}
            className="palette-item"
            draggable
            onDragStart={(event) => {
              event.dataTransfer.setData('application/x-eml-component', definition.type);
              event.dataTransfer.effectAllowed = 'copy';
            }}
            onClick={() => onAdd(definition.type)}
            title={`${definition.description} ${definition.model}`}
          >
            <span className={`part-glyph part-${definition.symbol}`}><i />{partGlyph(definition)}</span>
            <span className="part-copy"><strong>{definition.name}</strong><small>{definition.pins.length} terminals · {definition.category}</small></span>
            <Icon name="plus" size={13} />
          </button>)}
        </div>;
      })}
    </div>
    <div className="palette-footer"><Icon name="info" size={14} /><span>Drag onto the canvas or click to place. Hover for model notes.</span></div>
  </aside>;
}
