import { useLab } from '../../state/LabContext';
import { benchSourceLabel, type BenchSource } from '../../lab/benchSource';

const OPTIONS: { id: BenchSource; label: string; hint: string }[] = [
  { id: 'studio', label: 'Studio schematic', hint: 'Measure the circuit built in Circuit studio.' },
  { id: 'breadboard', label: 'Breadboard board', hint: 'Measure the board on the Breadboard workbench.' },
];

/** Chooses which circuit the Multimeter and Oscilloscope measure. Editing always stays on the studio schematic. */
export function BenchSourceSwitch() {
  const { benchSource, setBenchSource } = useLab();
  return <div className="bench-source-switch" role="radiogroup" aria-label="Measurement source">
    <span className="bench-source-label">Measure</span>
    {OPTIONS.map((option) => <button
      key={option.id}
      type="button"
      role="radio"
      aria-checked={benchSource === option.id}
      title={option.hint}
      className={benchSource === option.id ? 'active' : ''}
      onClick={() => { if (benchSource !== option.id) setBenchSource(option.id); }}
    >{option.label}</button>)}
  </div>;
}

/** Short statement of what the instruments currently measure, for the dock header. */
export function BenchSourceNote() {
  const { benchSource } = useLab();
  return <p className="bench-source-note" role="status"><strong>Measuring: {benchSourceLabel(benchSource)}.</strong> Editing always happens on the source you choose; the breadboard board is edited on the Breadboard workbench.</p>;
}
