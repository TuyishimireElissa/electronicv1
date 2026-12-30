import { PROJECT_MAP } from './projects';
import { applyFaults } from '../sim/repair';
import { cloneCircuit } from '../sim/circuit';
import type { FaultSpec, RepairMission } from '../sim/types';

function makeMission(
  id: string, device: string, title: string, difficulty: RepairMission['difficulty'], symptom: string,
  projectId: string, fault: FaultSpec, testPoints: RepairMission['testPoints'], verification: RepairMission['verification'], safetyNote: string,
  prepare?: (circuit: RepairMission['healthyCircuit']) => void,
  options: { additionalFaults?: FaultSpec[]; faultVariants?: FaultSpec[] } = {},
): RepairMission {
  const project = PROJECT_MAP[projectId];
  if (!project) throw new Error(`Unknown mission project ${projectId}`);
  const healthyCircuit = cloneCircuit(project.circuit);
  healthyCircuit.name = `${device} · known-good reference`;
  prepare?.(healthyCircuit);
  const additionalFaults = options.additionalFaults ?? [];
  const faultyCircuit = applyFaults(healthyCircuit, [fault, ...additionalFaults]);
  faultyCircuit.name = `${device} · ${title}`;
  return { id, device, title, difficulty, symptom, circuit: faultyCircuit, healthyCircuit, fault, additionalFaults, faultVariants: options.faultVariants ?? [], testPoints, verification, safetyNote };
}

const setDcInput = (circuit: RepairMission['healthyCircuit'], value = 0.1) => {
  const source = circuit.components.find((component) => component.id === 'VIN');
  if (source) source.params.dc = value;
};
const closeSwitch = (circuit: RepairMission['healthyCircuit']) => {
  const switchComponent = circuit.components.find((component) => component.id === 'S1');
  if (switchComponent) switchComponent.params.closed = true;
};

export const MISSIONS: RepairMission[] = [
  makeMission('mouse-indicator', 'Computer mouse', 'Indicator LED is dark', 'Beginner', 'The mouse works, but its small power indicator never lights. The cable and battery are known good.', 'led-circuit', { kind: 'broken-joint', wireId: 'W2', description: 'A solder joint between R1 and D1 is open.' }, [{ componentId: 'V1', pin: '+' }, { componentId: 'D1', pin: '1' }, { componentId: 'D1', pin: '2' }], { componentId: 'D1', quantity: 'current', expected: 0.0087, tolerance: 0.002, unit: 'A' }, 'Disconnect battery power before handling the virtual board. Never probe a mains-powered device.'),
  makeMission('keyboard-backlight', 'Keyboard', 'Backlight does not turn on', 'Beginner', 'Every key works, but the backlight remains dark when the keyboard is switched on.', 'led-lamp', { kind: 'faulty-switch', componentId: 'S1', description: 'The backlight switch contact is stuck open.' }, [{ componentId: 'S1', pin: '1' }, { componentId: 'S1', pin: '2' }, { componentId: 'L1', pin: '1' }], { componentId: 'L1', quantity: 'voltage', expected: 11.5, tolerance: 0.6, unit: 'V' }, 'Use low-voltage USB power only. Keep liquids away from the keyboard and board.'),
  makeMission('keyboard-intermittent-backlight', 'Keyboard', 'Backlight flickers when the case is moved', 'Advanced', 'The backlight works in short bursts and dims when the keyboard case is vibrated. The supply and lamp are known good.', 'led-lamp', { kind: 'intermittent-switch', componentId: 'S1', period: 0.001, duty: 25, phase: 0, description: 'The switch contact periodically opens and closes instead of remaining closed.' }, [{ componentId: 'S1', pin: '1' }, { componentId: 'S1', pin: '2' }, { componentId: 'L1', pin: '1' }], { componentId: 'L1', pin: '1', quantity: 'rms', expected: 11.97, tolerance: 0.08, unit: 'V' }, 'Disconnect the keyboard before handling the board and use only its low-voltage supply.', undefined, { faultVariants: [
    { kind: 'intermittent-switch', componentId: 'S1', period: 0.002, duty: 40, phase: 0.25, description: 'The contact has a slower periodic opening and closing cycle with a phase offset.' },
    { kind: 'faulty-switch', componentId: 'S1', description: 'The intermittent contact has become stuck open.' },
  ] }),
  makeMission('speaker-no-sound', 'Speaker', 'No audio from the speaker', 'Intermediate', 'The audio source is good, but the speaker is silent while the amplifier supply remains present.', 'audio-amplifier', { kind: 'wrong-value', componentId: 'R1', parameter: 'resistance', value: 1000000, description: 'The feedback resistor has an incorrect extremely high value.' }, [{ componentId: 'VIN', pin: '+' }, { componentId: 'U1', pin: 'OUT' }, { componentId: 'SP1', pin: '1' }], { componentId: 'SP1', quantity: 'current', expected: 0.1375, tolerance: 0.05, unit: 'A' }, 'Start with a low-volume source and never connect a speaker to a mains amplifier.', (circuit) => setDcInput(circuit), { faultVariants: [
    { kind: 'wrong-value', componentId: 'R1', parameter: 'resistance', value: 100000, description: 'The feedback resistor has drifted to an incorrect high value.' },
    { kind: 'wrong-value', componentId: 'SP1', parameter: 'resistance', value: 800, description: 'The speaker load has an incorrect resistance.' },
  ] }),
  makeMission('amplifier-distortion', 'Audio amplifier', 'Output is distorted and weak', 'Advanced', 'The amplifier produces a weak, distorted output even though the input signal is clean.', 'opamp-inverter', { kind: 'broken-joint', wireId: 'W4', description: 'The feedback network connection to IN− is broken.' }, [{ componentId: 'VIN', pin: '+' }, { componentId: 'U1', pin: 'IN-' }, { componentId: 'U1', pin: 'OUT' }], { componentId: 'U1', pin: 'OUT', quantity: 'voltage', expected: -1, tolerance: 0.35, unit: 'V' }, 'Use a current-limited bench supply and keep the input amplitude small during diagnosis.', (circuit) => setDcInput(circuit), { faultVariants: [
    { kind: 'wrong-value', componentId: 'R1', parameter: 'resistance', value: 100, description: 'The feedback resistor has an incorrect low value.' },
  ] }),
  makeMission('battery-motor', 'Battery-powered device', 'Motor runs very slowly', 'Beginner', 'The battery reads correctly, but the small motor turns slowly and draws unusual current.', 'dc-motor', { kind: 'wrong-value', componentId: 'M1', parameter: 'resistance', value: 1200, description: 'The motor winding has an incorrect resistance value.' }, [{ componentId: 'V1', pin: '+' }, { componentId: 'M1', pin: '1' }, { componentId: 'M1', pin: '2' }], { componentId: 'M1', quantity: 'current', expected: 0.5, tolerance: 0.12, unit: 'A' }, 'Remove batteries before replacement work and observe polarity.'),
  makeMission('led-lamp-failure', 'LED lamp', 'Lamp has no light', 'Beginner', 'The lamp receives supply voltage at its input, but the LED branch remains dark.', 'led-circuit', { kind: 'failed-diode', componentId: 'D1', description: 'The LED junction has failed open.' }, [{ componentId: 'V1', pin: '+' }, { componentId: 'R1', pin: '2' }, { componentId: 'D1', pin: '1' }, { componentId: 'D1', pin: '2' }], { componentId: 'D1', quantity: 'current', expected: 0.0087, tolerance: 0.002, unit: 'A' }, 'Disconnect power before replacing an LED and observe its polarity.'),
  makeMission('usb-gadget', 'USB-powered gadget', 'USB indicator is off', 'Beginner', 'A known-good USB cable supplies 5 V, but the gadget indicator does not illuminate.', 'usb-led', { kind: 'broken-joint', wireId: 'W1', description: 'The VBUS connection to the indicator resistor is open.' }, [{ componentId: 'USB1', pin: 'VBUS' }, { componentId: 'R1', pin: '1' }, { componentId: 'D1', pin: '1' }], { componentId: 'D1', quantity: 'current', expected: 0.0087, tolerance: 0.002, unit: 'A' }, 'Do not open a USB power supply or probe mains-side circuitry.'),
  makeMission('dc-motor-intermittent', 'Small DC motor', 'Motor stops intermittently', 'Beginner', 'The motor runs sometimes and stops when the housing is moved, suggesting a control connection fault.', 'dc-motor', { kind: 'faulty-switch', componentId: 'S1', description: 'The motor enable switch is stuck open.' }, [{ componentId: 'S1', pin: '1' }, { componentId: 'S1', pin: '2' }, { componentId: 'M1', pin: '1' }], { componentId: 'M1', quantity: 'current', expected: 0.5, tolerance: 0.12, unit: 'A' }, 'Disconnect the motor supply before inspecting switches or solder joints.'),
  makeMission('digital-clock', 'Digital clock', 'Clock runs at the wrong speed', 'Intermediate', 'The clock display is present but its time base runs much too slowly.', 'timer-555', { kind: 'wrong-value', componentId: 'U1', parameter: 'frequency', value: 100, description: 'The timer time-base parameter is incorrect.' }, [{ componentId: 'U1', pin: 'OUT' }, { componentId: 'U1', pin: 'VCC' }, { componentId: 'R1', pin: '1' }], { componentId: 'U1', pin: 'OUT', quantity: 'frequency', expected: 1000, tolerance: 50, unit: 'Hz' }, 'Use a low-voltage supply and verify the clock frequency before reconnecting the display.'),
  makeMission('temperature-module', 'Sensor module', 'Temperature reading is wrong', 'Intermediate', 'The sensor module output changes in the wrong proportion to temperature.', 'temperature-sensor', { kind: 'wrong-value', componentId: 'U1', parameter: 'scale', value: 0.01, description: 'The sensor scale parameter is ten times too small.' }, [{ componentId: 'U1', pin: 'OUT' }, { componentId: 'U1', pin: 'VCC' }, { componentId: 'D1', pin: '1' }], { componentId: 'U1', pin: 'OUT', quantity: 'voltage', expected: 2.5, tolerance: 0.08, unit: 'V' }, 'Keep the sensor away from heaters and never probe a live mains sensor interface.'),
  makeMission('power-board-regulation', 'Low-voltage power board', 'Regulated output is wrong', 'Intermediate', 'The power board output rises above its intended regulated voltage under load.', 'zener-regulator', { kind: 'failed-diode', componentId: 'D1', description: 'The Zener diode has failed open, removing regulation.' }, [{ componentId: 'R1', pin: '2' }, { componentId: 'D1', pin: '1' }, { componentId: 'R2', pin: '1' }], { componentId: 'R2', quantity: 'voltage', expected: 5.1, tolerance: 0.5, unit: 'V' }, 'Use a current-limited low-voltage supply and discharge capacitors before handling.', undefined, { faultVariants: [
    { kind: 'wrong-value', componentId: 'R1', parameter: 'resistance', value: 10000, description: 'The series bias resistor has drifted to an incorrect high value.' },
    { kind: 'wrong-value', componentId: 'R1', parameter: 'resistance', value: 100, description: 'The series bias resistor has an incorrect low value.' },
  ] }),
  makeMission('speaker-volume', 'Speaker', 'Volume is abnormally low', 'Intermediate', 'The amplifier input is normal, but speaker current is far below the known-good value.', 'audio-amplifier', { kind: 'wrong-value', componentId: 'SP1', parameter: 'resistance', value: 800, description: 'The speaker load has an incorrect resistance.' }, [{ componentId: 'U1', pin: 'OUT' }, { componentId: 'SP1', pin: '1' }, { componentId: 'SP1', pin: '2' }], { componentId: 'SP1', quantity: 'current', expected: 0.1375, tolerance: 0.04, unit: 'A' }, 'Begin at low volume and use a current-limited supply when testing a speaker.', (circuit) => setDcInput(circuit), { faultVariants: [
    { kind: 'wrong-value', componentId: 'R1', parameter: 'resistance', value: 1000000, description: 'The feedback resistor has an incorrect extremely high value.' },
    { kind: 'wrong-value', componentId: 'SP1', parameter: 'resistance', value: 8000, description: 'The speaker load has drifted to an incorrect high resistance.' },
  ] }),
  makeMission('mouse-scroll-led', 'Computer mouse', 'Scroll indicator is dark', 'Beginner', 'The scroll wheel works but its separate indicator LED is not lit.', 'led-circuit', { kind: 'broken-joint', wireId: 'W3', description: 'The LED return connection is broken.' }, [{ componentId: 'R1', pin: '2' }, { componentId: 'D1', pin: '1' }, { componentId: 'D1', pin: '2' }], { componentId: 'D1', quantity: 'current', expected: 0.0087, tolerance: 0.002, unit: 'A' }, 'Disconnect the mouse battery before repair and avoid excessive soldering temperature.'),
  makeMission('keyboard-logic', 'Keyboard', 'Key indicator is stuck on', 'Intermediate', 'The key indicator remains on even when the corresponding key input is high.', 'logic-not', { kind: 'broken-joint', wireId: 'W2', description: 'The switch signal is disconnected from the inverter input.' }, [{ componentId: 'S1', pin: '2' }, { componentId: 'U1', pin: 'A' }, { componentId: 'U1', pin: 'Y' }], { componentId: 'U1', pin: 'Y', quantity: 'voltage', expected: 0, tolerance: 0.2, unit: 'V' }, 'Use USB low voltage only and verify logic levels before replacing an IC.', (circuit) => closeSwitch(circuit)),
  makeMission('power-board-short', 'Low-voltage power board', 'Supply current is excessive', 'Advanced', 'The supply enters current limit and the regulated output collapses when the board is powered. Two independent faults may be present.', 'zener-regulator', { kind: 'short', componentId: 'R2', description: 'The load resistor is shorted, creating excessive current.' }, [{ componentId: 'V1', pin: '+' }, { componentId: 'R1', pin: '2' }, { componentId: 'R2', pin: '1' }], { componentId: 'R1', quantity: 'current', expected: 0.0069, tolerance: 0.001, unit: 'A' }, 'Use the bench current limit and disconnect power before inspecting for a short.', undefined, {
    additionalFaults: [{ kind: 'failed-diode', componentId: 'D1', description: 'The Zener diode has also failed open, removing regulation.' }],
    faultVariants: [
      { kind: 'wrong-value', componentId: 'R1', parameter: 'resistance', value: 10000, description: 'The series bias resistor has drifted to an incorrect high value.' },
      { kind: 'wrong-value', componentId: 'R2', parameter: 'resistance', value: 100, description: 'The load resistor has an incorrect low value.' },
    ],
  }),
  makeMission('sensor-divider-dual-fault', 'Sensor interface', 'Divider output is stuck low', 'Advanced', 'The sensor interface receives the correct supply, but its divided output remains near zero. Two independent faults are present.', 'voltage-divider', { kind: 'wrong-value', componentId: 'R1', parameter: 'resistance', value: 2000, description: 'The upper divider resistor has drifted to an incorrect value.' }, [{ componentId: 'V1', pin: '+' }, { componentId: 'R1', pin: '2' }, { componentId: 'R2', pin: '1' }], { componentId: 'R1', pin: '2', quantity: 'voltage', expected: 5, tolerance: 0.05, unit: 'V' }, 'Disconnect the low-voltage sensor supply before inspecting joints or replacing resistors.', undefined, {
    additionalFaults: [{ kind: 'broken-joint', wireId: 'W2', description: 'The connection between the divider resistors is also open.' }],
    faultVariants: [
      { kind: 'wrong-value', componentId: 'R2', parameter: 'resistance', value: 2000, description: 'The lower divider resistor has drifted to an incorrect value.' },
    ],
  }),
];

export const MISSION_MAP: Record<string, RepairMission> = Object.fromEntries(MISSIONS.map((mission) => [mission.id, mission]));
