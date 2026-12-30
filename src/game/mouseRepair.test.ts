import { describe, expect, it } from 'vitest';
import { MISSION_MAP } from '../data/missions';
import { probeKey, probeOptions } from '../sim/measurements';
import { verifyMission } from '../sim/repair';
import { simulateCircuit } from '../sim/solver';
import type { Circuit } from '../sim/types';
import {
  CRACK_VISIBLE_ZOOM, LED_LIT_CURRENT, MOUSE_JOINTS, MOUSE_PADS, MOUSE_TRACES, fitPart, inspectJointText, isMouseIndicatorMission,
  jointState, ledCurrent, ledLit, reflowJoint, removePart, restorationStatus,
} from './mouseRepair';

const mission = MISSION_MAP['mouse-indicator'];
const faulty = mission.circuit;
const healthy = mission.healthyCircuit;

function simulate(circuit: Circuit) {
  return simulateCircuit(circuit, { analysis: 'tran', duration: 0.005, maxPoints: 300 });
}

describe('mouse indicator repair model', () => {
  it('targets only the mouse-indicator mission', () => {
    expect(isMouseIndicatorMission(mission)).toBe(true);
    expect(isMouseIndicatorMission({ id: 'speaker-no-sound' })).toBe(false);
  });

  it('places a pad, trace and joint for every terminal and wire of the reference board', () => {
    const terminals = probeOptions(healthy).map((option) => probeKey(option.probe));
    for (const key of terminals) expect(MOUSE_PADS[key], `missing pad ${key}`).toBeDefined();
    for (const wire of healthy.wires) {
      expect(MOUSE_TRACES[wire.id], `missing trace ${wire.id}`).toBeDefined();
      expect(MOUSE_JOINTS[wire.id], `missing joint ${wire.id}`).toBeDefined();
      expect(MOUSE_PADS[`${wire.from.componentId}:${wire.from.pin}`]).toBeDefined();
      expect(MOUSE_PADS[`${wire.to.componentId}:${wire.to.pin}`]).toBeDefined();
    }
  });

  it('derives joint state from the live circuit, not from the fault label', () => {
    expect(jointState(faulty, 'W2')).toBe('open');
    expect(jointState(healthy, 'W2')).toBe('bonded');
    expect(jointState(faulty, 'W1')).toBe('bonded');
  });

  it('lights the indicator only when the solver reports current through D1', () => {
    expect(ledLit(simulate(healthy))).toBe(true);
    expect(ledCurrent(simulate(healthy))).toBeGreaterThan(0.007);
    expect(ledLit(simulate(faulty))).toBe(false);
    expect(Math.abs(ledCurrent(simulate(faulty)))).toBeLessThan(LED_LIT_CURRENT);
    expect(ledLit(null)).toBe(false);
  });

  it('reports restoration against the reference topology', () => {
    expect(restorationStatus(faulty, healthy)).toEqual({ restored: false, missingParts: [], openJoints: ['W2'] });
    expect(restorationStatus(healthy, healthy).restored).toBe(true);
  });

  it('reflows the open joint and passes final verification', () => {
    const before = verifyMission(mission, faulty);
    expect(before.passed).toBe(false);
    const result = reflowJoint(faulty, healthy, 'W2');
    expect(result.changed).toBe(true);
    expect(jointState(result.circuit, 'W2')).toBe('bonded');
    expect(restorationStatus(result.circuit, healthy).restored).toBe(true);
    expect(verifyMission(mission, result.circuit).passed).toBe(true);
    // The input board is never mutated.
    expect(jointState(faulty, 'W2')).toBe('open');
  });

  it('does not heat a joint that is already bonded or whose parts are missing', () => {
    expect(reflowJoint(healthy, healthy, 'W2')).toMatchObject({ changed: false });
    const withoutLed = removePart(healthy, 'D1').circuit;
    expect(reflowJoint(withoutLed, healthy, 'W2')).toMatchObject({ changed: false });
  });

  it('desolders the LED with its joints and a normal replacement restores the board', () => {
    const removed = removePart(healthy, 'D1');
    expect(removed.changed).toBe(true);
    expect(removed.circuit.components.some((part) => part.id === 'D1')).toBe(false);
    expect(removed.circuit.wires.map((wire) => wire.id)).toEqual(['W1', 'W4']);
    expect(restorationStatus(removed.circuit, healthy).missingParts).toEqual(['D1']);

    const fitted = fitPart(removed.circuit, healthy, 'D1', false);
    expect(fitted.changed).toBe(true);
    expect(restorationStatus(fitted.circuit, healthy).restored).toBe(true);
    expect(verifyMission(mission, fitted.circuit).passed).toBe(true);
  });

  it('a reversed LED replacement fails verification because no current flows', () => {
    const removed = removePart(faulty, 'D1').circuit;
    const reversed = fitPart(removed, healthy, 'D1', true);
    expect(reversed.changed).toBe(true);
    expect(verifyMission(mission, reversed.circuit).passed).toBe(false);
  });

  it('ignores fit requests for parts that are already on the board', () => {
    expect(fitPart(healthy, healthy, 'D1', false)).toMatchObject({ changed: false });
    expect(removePart(healthy, 'NOPE')).toMatchObject({ changed: false });
  });

  it('keeps inspection truthful: a crack is described only at magnification or after reveal', () => {
    expect(CRACK_VISIBLE_ZOOM).toBeGreaterThan(1);
    expect(inspectJointText('W2', 'open', 1, false)).toMatch(/bright/);
    expect(inspectJointText('W2', 'open', 1.6, false)).toMatch(/hairline crack/);
    expect(inspectJointText('W2', 'open', 1, true)).toMatch(/hairline crack/);
    expect(inspectJointText('W2', 'bonded', 1.6, false)).toMatch(/continuous/);
  });
});
