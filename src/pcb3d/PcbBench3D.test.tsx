import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SAMPLE_BOARDS } from '../pcb/samples';
import { buildBoardScene } from './scene';
import { restInstrument } from './bench';
import { PcbBench3D, pickTargets, webgl2Available } from './PcbBench3D';
import { DEFAULT_BENCH_SUPPLY } from '../pcb/benchSupply';
import { restSupplyPlacement, supplyDisplay } from './supply';

const led = () => SAMPLE_BOARDS.find((item) => item.id === 'led-card')!.create();

describe('PcbBench3D', () => {
  it('lists every pad of the LED card as a keyboard target, using the model ids', () => {
    const targets = pickTargets(buildBoardScene(led())).map((target) => target.elementId);
    // Expected from the card definition: header J1 (pads 1 and 2), resistor R1, LED D1, test points TP1 and TP2.
    expect(targets).toEqual(['J1:1', 'J1:2', 'R1:1', 'R1:2', 'D1:1', 'D1:2', 'TP1:1', 'TP2:1']);
  });

  it('reports the missing WebGL 2 path in jsdom and keeps the 2D board available instead', () => {
    // Make the absence of WebGL explicit (jsdom would otherwise log a 'not implemented' error).
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    // jsdom does not provide WebGL, so the component must take its fallback route and never call three.js.
    expect(webgl2Available()).toBe(false);
    const onPick = vi.fn();
    const board = led();
    const reading = { value: Number.NaN, unit: 'V', label: 'Lead check', warning: 'x', status: 'lead' as const };
    render(
      <PcbBench3D
        board={board}
        probeA={null}
        probeB={null}
        activeProbe="a"
        onPick={onPick}
        onProbeContact={vi.fn()}
        onActiveProbeChange={vi.fn()}
        meterMode="dcv"
        onMeterModeChange={vi.fn()}
        instrument={restInstrument(board)}
        onInstrumentChange={vi.fn()}
        reading={reading}
        onResetInstrument={vi.fn()}
        supply={DEFAULT_BENCH_SUPPLY}
        supplyShown={supplyDisplay(DEFAULT_BENCH_SUPPLY, null, null)}
        supplyPlacement={restSupplyPlacement(board)}
        supplyLocked={false}
        onSupplySettings={vi.fn()}
        onSupplyCable={vi.fn()}
        onSupplyPlacementChange={vi.fn()}
        onResetSupply={vi.fn()}
      />,
    );
    expect(screen.getByTestId('pcb-bench3d-unsupported')).toHaveTextContent('3D bench needs WebGL 2');
    expect(screen.getByRole('status')).toHaveTextContent('2D board view');
    expect(onPick).not.toHaveBeenCalled();
  });
});
