import { useState } from 'react';
import { useLab } from '../state/LabContext';
import { createLedBoard, ledRepairPasses, ledRepairReading, type BoardMeasurement, type BreadboardState } from './breadboard';
import { Badge, Button } from '../components/ui';
import { Icon } from '../components/Icon';

type RepairPhase = 'idle' | 'diagnose' | 'evidence' | 'replaced' | 'passed' | 'failed';

export function LedRepairPanel({ board, onBoardChange }: { board: BreadboardState; onBoardChange: (board: BreadboardState) => void }) {
  const { addXp, notify } = useLab();
  const [phase, setPhase] = useState<RepairPhase>('idle');
  const [reading, setReading] = useState<BoardMeasurement | null>(null);
  const [rewarded, setRewarded] = useState(false);

  const start = () => {
    onBoardChange(createLedBoard(board.size, true));
    setPhase('diagnose');
    setReading(null);
    setRewarded(false);
    notify('Broken LED mission loaded. Measure before replacing anything.', 'info');
  };
  const test = () => {
    const result = ledRepairReading(board);
    setReading(result);
    if (!result.faultEvidence && result.warning) {
      setPhase('failed');
      notify(result.warning, 'error');
      return;
    }
    setPhase('evidence');
    notify('Diode evidence recorded. Form a hypothesis before replacement.', 'success');
  };
  const replace = () => {
    if (phase !== 'evidence' && phase !== 'failed') {
      notify('Run the diode test and record evidence before replacing the LED.', 'info');
      return;
    }
    const repairedBoard = { ...board, placements: board.placements.map((placement) => placement.kind === 'led' ? { ...placement, params: { ...placement.params, open: false } } : placement) };
    onBoardChange(repairedBoard);
    setReading(ledRepairReading(repairedBoard));
    setPhase('replaced');
    notify('Tweezers placed a known-good LED. Reflow the joint and verify the complete circuit.', 'success');
  };
  const verify = () => {
    const result = ledRepairPasses(board);
    setPhase(result.passed ? 'passed' : 'failed');
    setReading(ledRepairReading(board));
    if (result.passed && !rewarded) {
      addXp(150, 'Professional LED repair verified');
      setRewarded(true);
      notify('+150 XP · repair verified by the circuit solver.', 'success');
    } else if (!result.passed) notify(result.message, 'error');
  };

  const phaseLabel = phase === 'idle' ? 'NOT STARTED' : phase === 'diagnose' ? 'DIAGNOSE' : phase === 'evidence' ? 'EVIDENCE RECORDED' : phase === 'replaced' ? 'REPLACEMENT INSTALLED' : phase === 'passed' ? 'VERIFIED' : 'NOT VERIFIED';
  return <section className="led-repair-panel" aria-label="Broken LED repair mission">
    <div className="lab-panel-heading"><div><span className="eyebrow">PRIORITY REPAIR · BROKEN DEVICE</span><h2>Dark LED indicator</h2><p>A known-good 5 V supply and closed button. Find the open LED fault, replace it, and prove the repair.</p></div><Badge tone={phase === 'passed' ? 'success' : phase === 'failed' ? 'danger' : 'accent'}>{phaseLabel}</Badge></div>
    <div className="repair-workflow" aria-label="Repair workflow">
      <div className={phase !== 'idle' ? 'done' : 'active'}><span>1</span><div><strong>Inspect & measure</strong><small>Use the diode test on D1 pins 1 and 2.</small></div></div>
      <div className={phase === 'evidence' || phase === 'replaced' || phase === 'passed' ? 'done' : ''}><span>2</span><div><strong>Replace with tweezers</strong><small>Preserve orientation: pin 1 anode, pin 2 cathode.</small></div></div>
      <div className={phase === 'passed' ? 'done' : ''}><span>3</span><div><strong>Solder & verify</strong><small>All required faults must be cleared.</small></div></div>
    </div>
    <div className="repair-actions">
      <Button variant="subtle" icon="repair" onClick={start}>Start broken-device mission</Button>
      <Button variant="default" icon="meter" onClick={test} disabled={phase === 'idle'}>Test LED with multimeter</Button>
      <Button variant="subtle" icon="cursor" onClick={replace} disabled={phase !== 'evidence' && phase !== 'failed'}>Replace LED with tweezers</Button>
      <Button variant="primary" icon="check" onClick={verify} disabled={phase === 'idle' || phase === 'diagnose'}>Solder & verify repair</Button>
    </div>
    {reading && <div className={`repair-evidence ${reading.warning ? 'warning' : ''}`}><Icon name={reading.warning ? 'warning' : 'meter'} size={16}/><div><strong>Measured evidence</strong><p>{reading.warning ?? `${reading.label}: ${Number.isFinite(reading.value) ? reading.value.toFixed(3) : 'OL'} ${reading.unit}`}</p></div></div>}
    {phase === 'failed' && <p className="repair-failure" role="alert">Repair not verified. A required fault or open connection remains; repeat the measurement and repair workflow.</p>}
    {phase === 'passed' && <p className="repair-success" role="status"><Icon name="check" size={15}/> Verification passed from the solved circuit. This is a virtual repair, not a physical safety qualification.</p>}
  </section>;
}
