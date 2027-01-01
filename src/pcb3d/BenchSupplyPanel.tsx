import { clampLimit, clampVolts, type BenchSupplyState } from '../pcb/benchSupply';
import type { PcbBoard } from '../pcb/model';
import { METER_STEP_MM, METER_TURN_DEG, type MeterPose } from './bench';
import { parkedConnectorPoint, slideSupplyPose, type SupplyDisplay, type SupplyPlacement, type SupplyTerminal } from './supply';

export interface BenchSupplyPanelProps {
  board: PcbBoard;
  supply: BenchSupplyState;
  shown: SupplyDisplay;
  placement: SupplyPlacement;
  /** The meter's pose, so the supply never slides onto it. */
  meterPose: MeterPose;
  /** True during a mission: the bench supply is not available then (the mission uses its own J1 switch). */
  locked: boolean;
  onSettings: (update: Partial<Pick<BenchSupplyState, 'volts' | 'limitAmps' | 'outputOn'>>) => void;
  /** Unplugs a cable (null). Plugging is done by dragging a connector to a pad in the 3D view. */
  onCable: (which: SupplyTerminal, elementId: string | null, quiet?: boolean) => { ok: boolean; message: string };
  onPlacement: (placement: SupplyPlacement) => void;
  onReset: () => void;
}

const TERMINAL_LABEL: Record<SupplyTerminal, string> = { plus: 'red (+)', minus: 'black (−)' };
const TERMINAL_SYMBOL: Record<SupplyTerminal, string> = { plus: '+', minus: '−' };

/** Keyboard and touch controls for the bench supply. They set the same store values the 3D controls set. */
export function BenchSupplyPanel(props: BenchSupplyPanelProps) {
  const { board, supply, shown, placement, meterPose, locked, onSettings, onCable, onPlacement, onReset } = props;
  const setVolts = (delta: number) => onSettings({ volts: clampVolts(supply.volts + delta) });
  const setLimit = (delta: number) => onSettings({ limitAmps: clampLimit(supply.limitAmps + delta) });
  const moveSupply = (dx: number, dz: number, turn: number) => {
    const pose = placement.pose;
    const next = slideSupplyPose(pose, { x: pose.x + dx, z: pose.z + dz, rotationDeg: pose.rotationDeg + turn }, board, meterPose);
    if (next !== pose) onPlacement({ ...placement, pose: next });
  };
  const unplug = (key: SupplyTerminal) => {
    onCable(key, null);
    onPlacement({ ...placement, free: { ...placement.free, [key]: parkedConnectorPoint(board, placement.pose, key) } });
  };
  const connectionText = (key: SupplyTerminal) => (supply.terminals[key] ? `on ${supply.terminals[key]}` : 'unplugged');

  return (
    <section className="pcb-panel pcb-supply" aria-label="Bench power supply" data-testid="bench-supply" data-mode={shown.mode} data-locked={locked ? 'yes' : 'no'}>
      <h3>Bench power supply <small>(low-voltage DC, simulated)</small></h3>
      <p className="pcb-note" data-testid="bench-supply-message">
        {locked ? 'Not available during a mission: the mission board uses its own J1 switch.' : shown.message}
      </p>
      <div className="pcb-supply-display" role="status" data-testid="bench-supply-display" data-tone={shown.tone}>
        <strong>{shown.mode}</strong>
        <span className="pcb-supply-lamps">
          <span data-lit={shown.cvLit ? 'yes' : 'no'}>CV</span>
          <span data-lit={shown.ccLit ? 'yes' : 'no'}>CC</span>
        </span>
        <dl>
          {shown.rows.map((row) => (
            <div key={row.label}>
              <dt>{row.label}{row.measured ? ' (measured)' : ''}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="pcb-probe-row" role="group" aria-label="Voltage and current limit">
        <button type="button" className="btn btn-ghost btn-small" aria-label="Voltage down 0.1 V" disabled={locked} onClick={() => setVolts(-0.1)}>V −0.1</button>
        <span className="pcb-note" data-testid="supply-set-volts">SET {supply.volts.toFixed(2)} V</span>
        <button type="button" className="btn btn-ghost btn-small" aria-label="Voltage up 0.1 V" disabled={locked} onClick={() => setVolts(0.1)}>V +0.1</button>
        <button type="button" className="btn btn-ghost btn-small" aria-label="Current limit down 10 mA" disabled={locked} onClick={() => setLimit(-0.01)}>I −10 mA</button>
        <span className="pcb-note" data-testid="supply-set-limit">LIMIT {supply.limitAmps.toFixed(3)} A</span>
        <button type="button" className="btn btn-ghost btn-small" aria-label="Current limit up 10 mA" disabled={locked} onClick={() => setLimit(0.01)}>I +10 mA</button>
      </div>
      <div className="pcb-probe-row" role="group" aria-label="Output, cables and reset">
        <button
          type="button"
          className={supply.outputOn ? 'btn btn-primary btn-small' : 'btn btn-ghost btn-small'}
          aria-pressed={supply.outputOn}
          aria-label={supply.outputOn ? 'Turn supply output off' : 'Turn supply output on'}
          disabled={locked}
          onClick={() => onSettings({ outputOn: !supply.outputOn })}
        >
          Output {supply.outputOn ? 'on' : 'off'}
        </button>
        {(['plus', 'minus'] as const).map((key) => (
          <button
            key={key}
            type="button"
            className="btn btn-ghost btn-small"
            aria-label={`Unplug ${TERMINAL_LABEL[key]} cable`}
            disabled={locked || supply.terminals[key] === null}
            onClick={() => unplug(key)}
          >
            Unplug {TERMINAL_SYMBOL[key]} ({connectionText(key)})
          </button>
        ))}
        <button type="button" className="btn btn-ghost btn-small" aria-label="Reset supply" disabled={locked} onClick={onReset}>Reset supply</button>
      </div>
      <div className="pcb-probe-row" role="group" aria-label="Move the supply">
        <button type="button" className="btn btn-ghost btn-small" aria-label="Move supply left" disabled={locked} onClick={() => moveSupply(-METER_STEP_MM, 0, 0)}>←</button>
        <button type="button" className="btn btn-ghost btn-small" aria-label="Move supply right" disabled={locked} onClick={() => moveSupply(METER_STEP_MM, 0, 0)}>→</button>
        <button type="button" className="btn btn-ghost btn-small" aria-label="Move supply forward" disabled={locked} onClick={() => moveSupply(0, -METER_STEP_MM, 0)}>↑</button>
        <button type="button" className="btn btn-ghost btn-small" aria-label="Move supply back" disabled={locked} onClick={() => moveSupply(0, METER_STEP_MM, 0)}>↓</button>
        <button type="button" className="btn btn-ghost btn-small" aria-label="Turn supply anticlockwise" disabled={locked} onClick={() => moveSupply(0, 0, -METER_TURN_DEG)}>⟲</button>
        <button type="button" className="btn btn-ghost btn-small" aria-label="Turn supply clockwise" disabled={locked} onClick={() => moveSupply(0, 0, METER_TURN_DEG)}>⟳</button>
      </div>
    </section>
  );
}
