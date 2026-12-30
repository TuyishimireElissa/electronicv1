import { useLab } from '../state/LabContext';
import { CircuitEditor } from '../components/CircuitEditor';
import { Icon } from '../components/Icon';
import { Badge, Button } from '../components/ui';
import { Tutor } from '../components/Tutor';

export function Studio() {
  const { circuit, simulationError, navigate } = useLab();
  return <main className="page studio-page"><div className="page-heading compact-heading"><div><span className="eyebrow">CIRCUIT DESIGN STUDIO</span><h1>Schematic workspace</h1><p>Place parts, draw connections, inspect models, and measure the solved circuit.</p></div><div className="heading-actions"><Badge tone={simulationError ? 'danger' : 'success'}>{simulationError ? 'SIMULATION ERROR' : 'SOLVER ONLINE'}</Badge><Button variant="subtle" icon="library" onClick={() => navigate('library')}>Load a project</Button></div></div><CircuitEditor /><div className="studio-help"><Icon name="hint" size={16} /><span><strong>Quick start:</strong> drag a part from the parts bin, click one terminal then another to draw a wire, and select a part to edit its value. Use Ctrl+Z / Ctrl+Shift+Z for undo and redo.</span></div><div className="studio-tutor"><Tutor compact /></div></main>;
}
