import { InstrumentDock } from '../components/InstrumentDock';
import { Icon } from '../components/Icon';
import { Badge } from '../components/ui';
import { useLab } from '../state/LabContext';

export function Instruments() {
  const { circuit, simulation } = useLab();
  return <main className="page instruments-page"><div className="page-heading compact-heading"><div><span className="eyebrow">VIRTUAL LABORATORY · INSTRUMENT RACK</span><h1>Measure what the circuit is doing.</h1><p>Nine interconnected instruments. All essential tools are available in free laboratory mode.</p></div><Badge tone={simulation ? 'success' : 'neutral'}>{simulation ? 'SIGNAL SOURCE LIVE' : 'RUN A CIRCUIT'}</Badge></div><div className="instrument-rack-note"><Icon name="info" size={16} /><span>Instrument readings use <strong>{circuit.name}</strong>. Select a different tab to change tools without losing your circuit or probe setup.</span></div><InstrumentDock full /></main>;
}
