import type { ComponentDefinition, ComponentType, ParameterDefinition, PinDefinition } from './types';

const pin = (name: string, label: string, x: number, y: number): PinDefinition => ({ name, label, x, y });
const num = (key: string, label: string, unit?: string, min?: number, max?: number, step?: number): ParameterDefinition => ({ key, label, unit, kind: 'number', min, max, step });
const bool = (key: string, label: string): ParameterDefinition => ({ key, label, kind: 'boolean' });
const select = (key: string, label: string, options: { value: string | number | boolean; label: string }[]): ParameterDefinition => ({ key, label, kind: 'select', options });

const twoPins = () => [pin('1', '1', -42, 0), pin('2', '2', 42, 0)];
const sourcePins = () => [pin('+', '+', -42, 0), pin('-', '−', 42, 0)];
const transistorPins = () => [pin('C', 'C', 0, -42), pin('B', 'B', -42, 0), pin('E', 'E', 0, 42)];
const mosfetPins = () => [pin('D', 'D', 0, -42), pin('G', 'G', -42, 0), pin('S', 'S', 0, 42)];
const logicPins = () => [pin('A', 'A', -42, -15), pin('B', 'B', -42, 15), pin('Y', 'Y', 42, 0)];

const resistorParams: ParameterDefinition[] = [num('resistance', 'Resistance', 'Ω', 0.001, 1e9, 1), num('tolerance', 'Tolerance', '%', 0, 100, 1)];
const capacitorParams: ParameterDefinition[] = [num('capacitance', 'Capacitance', 'F', 1e-15, 1, 1e-6), num('esr', 'Equivalent series resistance', 'Ω', 0, 1e6, 0.1), num('tolerance', 'Tolerance', '%', 0, 100, 1)];
const inductorParams: ParameterDefinition[] = [num('inductance', 'Inductance', 'H', 1e-12, 100, 1e-3), num('resistance', 'Winding resistance', 'Ω', 0, 1e6, 0.1), num('tolerance', 'Tolerance', '%', 0, 100, 1)];
const diodeParams: ParameterDefinition[] = [num('vf', 'Forward knee voltage', 'V', 0.1, 5, 0.1), num('rd', 'Dynamic resistance', 'Ω', 0.01, 1000, 1), num('temperature', 'Junction temperature', '°C', -40, 150, 1)];

export const COMPONENT_LIBRARY: ComponentDefinition[] = [
  {
    type: 'resistor', name: 'Resistor', category: 'Passives', symbol: 'resistor', pins: twoPins(),
    description: 'Limits current and sets voltage division.',
    defaults: { resistance: 1000, tolerance: 5 }, parameters: resistorParams,
    model: 'Linear ohmic resistor; optional open/short fault flags are applied by the repair workshop.',
  },
  {
    type: 'capacitor', name: 'Capacitor', category: 'Passives', symbol: 'capacitor', pins: twoPins(),
    description: 'Stores energy in an electric field; blocks DC.',
    defaults: { capacitance: 1e-6, esr: 0.1, tolerance: 10 }, parameters: capacitorParams,
    model: 'Trapezoidal transient companion model with optional ESR; open circuit at DC operating point.',
  },
  {
    type: 'inductor', name: 'Inductor', category: 'Passives', symbol: 'inductor', pins: twoPins(),
    description: 'Stores energy in a magnetic field; opposes current changes.',
    defaults: { inductance: 0.01, resistance: 0.2, tolerance: 10 }, parameters: inductorParams,
    model: 'Trapezoidal inductor branch model with winding resistance.',
  },
  {
    type: 'led', name: 'LED', category: 'Diodes', symbol: 'led', pins: twoPins(),
    description: 'Light-emitting diode with a forward voltage knee.',
    defaults: { vf: 2, rd: 15, temperature: 25 }, parameters: diodeParams,
    model: 'Idealized soft-knee LED model; not a manufacturer-specific optical model.',
  },
  {
    type: 'diode', name: 'Silicon diode', category: 'Diodes', symbol: 'diode', pins: twoPins(),
    description: 'One-way conduction with a silicon forward knee.',
    defaults: { vf: 0.7, rd: 5, temperature: 25 }, parameters: diodeParams,
    model: 'Soft-knee junction model with reverse saturation, dynamic resistance, thermal voltage, and simplified bandgap saturation-current temperature scaling; not vendor-exact.',
  },
  {
    type: 'zener', name: 'Zener diode', category: 'Diodes', symbol: 'zener', pins: twoPins(),
    description: 'Regulates voltage in reverse breakdown.',
    defaults: { vf: 0.7, rd: 5, vz: 5.1, rz: 8, temperature: 25 }, parameters: [...diodeParams, num('vz', 'Zener voltage', 'V', 0.1, 100, 0.1), num('rz', 'Breakdown resistance', 'Ω', 0.01, 1000, 1)],
    model: 'Soft-knee forward model plus piecewise reverse breakdown; idealized, not a vendor model.',
  },
  {
    type: 'switch', name: 'Switch', category: 'Controls', symbol: 'switch', pins: twoPins(),
    description: 'Manual or periodically switching contact.',
    defaults: { closed: true, resistance: 0.05, period: 0, duty: 50, phase: 0 },
    parameters: [
      bool('closed', 'Closed (DC/AC state)'),
      num('resistance', 'Contact resistance', 'Ω', 0.001, 1e6, 0.01),
      num('period', 'Contact period (0 = manual)', 's', 0, 10, 0.001),
      num('duty', 'Closed duty cycle', '%', 0, 100, 1),
      num('phase', 'Phase offset', 'cycles', 0, 1, 0.01),
    ],
    model: 'Finite contact resistance. A positive period enables periodic transient contact; DC/AC use the manual closed state.',
  },
  {
    type: 'potentiometer', name: 'Potentiometer', category: 'Controls', symbol: 'potentiometer', pins: [pin('1', '1', -42, 0), pin('2', 'wiper', 0, 42), pin('3', '3', 42, 0)],
    description: 'Adjustable voltage divider with a wiper.',
    defaults: { resistance: 10000, wiper: 0.5 }, parameters: [num('resistance', 'Total resistance', 'Ω', 1, 1e9, 100), num('wiper', 'Wiper position', '%', 0, 100, 1)],
    model: 'Two linear resistance sections; wiper percentage is converted to a 0–1 fraction.',
  },
  {
    type: 'dc-source', name: 'DC source', category: 'Sources', symbol: 'dc-source', pins: sourcePins(),
    description: 'Adjustable bench DC voltage source.',
    defaults: { voltage: 5, enabled: true, currentLimit: 0 }, parameters: [num('voltage', 'Voltage', 'V', -100, 100, 0.1), bool('enabled', 'Output enabled'), num('currentLimit', 'Current limit (0 = off)', 'A', 0, 10, 0.01)],
    model: 'Ideal independent voltage source with optional iterative current limiting in the bench supply.',
  },
  {
    type: 'ac-source', name: 'AC source', category: 'Sources', symbol: 'ac-source', pins: sourcePins(),
    description: 'Sine, square or triangle signal source.',
    defaults: { amplitude: 2, offset: 0, frequency: 1000, phase: 0, waveform: 'sine', dc: 0, enabled: true },
    parameters: [num('amplitude', 'Amplitude', 'V', 0, 100, 0.1), num('offset', 'DC offset', 'V', -100, 100, 0.1), num('frequency', 'Frequency', 'Hz', 0.01, 1e7, 10), num('phase', 'Phase', '°', -180, 180, 1), select('waveform', 'Waveform', [{ value: 'sine', label: 'Sine' }, { value: 'square', label: 'Square' }, { value: 'triangle', label: 'Triangle' }]), num('dc', 'DC operating value', 'V', -100, 100, 0.1), bool('enabled', 'Output enabled')],
    model: 'Independent periodic source for transient and small-signal AC analysis.',
  },
  {
    type: 'pulse-source', name: 'Pulse source', category: 'Sources', symbol: 'pulse-source', pins: sourcePins(),
    description: 'Programmable pulse or clock signal.',
    defaults: { amplitude: 5, offset: 0, frequency: 1000, duty: 50, phase: 0, enabled: true },
    parameters: [num('amplitude', 'Pulse amplitude', 'V', 0, 100, 0.1), num('offset', 'Low level', 'V', -100, 100, 0.1), num('frequency', 'Frequency', 'Hz', 0.01, 1e7, 10), num('duty', 'Duty cycle', '%', 1, 99, 1), num('phase', 'Phase', '°', -180, 180, 1), bool('enabled', 'Output enabled')],
    model: 'Ideal periodic pulse source; rise and fall are evaluated at the transient sample times.',
  },
  {
    type: 'current-source', name: 'Current source', category: 'Sources', symbol: 'current-source', pins: sourcePins(),
    description: 'Independent DC or AC current source.',
    defaults: { current: 0.001, enabled: true }, parameters: [num('current', 'Current', 'A', -10, 10, 0.001), bool('enabled', 'Output enabled')],
    model: 'Independent DC current source; current leaves the + terminal. AC analysis treats it as a zero small-signal source.',
  },
  {
    type: 'ground', name: 'Ground', category: 'Sources', symbol: 'ground', pins: [pin('GND', 'GND', 0, 28)],
    description: 'Common 0 V reference node.', defaults: {}, parameters: [], model: 'All ground symbols are joined into one reference net.',
  },
  {
    type: 'bjt-npn', name: 'NPN transistor', category: 'Semiconductors', symbol: 'bjt-npn', pins: transistorPins(),
    description: 'NPN bipolar junction transistor switch or amplifier.',
    defaults: { beta: 100, saturation: 0.2, earlyVoltage: 100, temperature: 25 }, parameters: [num('beta', 'DC current gain', 'β', 1, 1000, 1), num('saturation', 'Saturation voltage', 'V', 0.05, 1, 0.01), num('earlyVoltage', 'Early voltage', 'V', 0, 10000, 10), num('temperature', 'Junction temperature', '°C', -40, 150, 1)],
    model: 'Forward-active BJT with beta, saturation knee, Early effect, thermal voltage, and simplified bandgap saturation-current temperature scaling; beta is fixed and reverse junction/charge-storage effects are not modeled.',
  },
  {
    type: 'bjt-pnp', name: 'PNP transistor', category: 'Semiconductors', symbol: 'bjt-pnp', pins: transistorPins(),
    description: 'PNP bipolar junction transistor.',
    defaults: { beta: 100, saturation: 0.2, earlyVoltage: 100, temperature: 25 }, parameters: [num('beta', 'DC current gain', 'β', 1, 1000, 1), num('saturation', 'Saturation voltage', 'V', 0.05, 1, 0.01), num('earlyVoltage', 'Early voltage', 'V', 0, 10000, 10), num('temperature', 'Junction temperature', '°C', -40, 150, 1)],
    model: 'Complementary forward-active BJT with Early effect, thermal voltage, and simplified bandgap saturation-current temperature scaling; beta is fixed and reverse junction/charge-storage effects are not modeled.',
  },
  {
    type: 'mosfet-n', name: 'N-channel MOSFET', category: 'Semiconductors', symbol: 'mosfet-n', pins: mosfetPins(),
    description: 'N-channel enhancement MOSFET.',
    defaults: { threshold: 2, transconductance: 0.02, channelLengthModulation: 0.01 }, parameters: [num('threshold', 'Threshold voltage', 'V', 0.1, 10, 0.1), num('transconductance', 'Transconductance', 'A/V²', 0.0001, 10, 0.001), num('channelLengthModulation', 'Channel-length modulation', '1/V', 0, 1, 0.001)],
    model: 'Long-channel square-law MOSFET with linear/saturation regions and optional channel-length modulation; no mobility temperature or body-diode model.',
  },
  {
    type: 'mosfet-p', name: 'P-channel MOSFET', category: 'Semiconductors', symbol: 'mosfet-p', pins: mosfetPins(),
    description: 'P-channel enhancement MOSFET.',
    defaults: { threshold: 2, transconductance: 0.02, channelLengthModulation: 0.01 }, parameters: [num('threshold', 'Threshold voltage', 'V', 0.1, 10, 0.1), num('transconductance', 'Transconductance', 'A/V²', 0.0001, 10, 0.001), num('channelLengthModulation', 'Channel-length modulation', '1/V', 0, 1, 0.001)],
    model: 'Complementary square-law MOSFET with optional channel-length modulation; no mobility temperature or body-diode model.',
  },
  {
    type: 'opamp', name: 'Operational amplifier', category: 'Integrated circuits', symbol: 'opamp', pins: [pin('IN+', '+', -42, -20), pin('IN-', '−', -42, 20), pin('OUT', 'OUT', 42, 0), pin('V+', 'V+', 0, -42), pin('V-', 'V−', 0, 42)],
    description: 'Ideal high-gain amplifier with supply-rail saturation.',
    defaults: { gain: 100000, bandwidth: 0, slewRate: 0, inputOffsetVoltage: 0, inputBiasCurrent: 0, railHeadroom: 1.5 }, parameters: [num('gain', 'Open-loop gain', 'V/V', 1, 1e8, 1000), num('bandwidth', 'Dominant pole (0 = ideal)', 'Hz', 0, 1e9, 1), num('slewRate', 'Transient slew rate (0 = ideal)', 'V/s', 0, 1e9, 1000000), num('inputOffsetVoltage', 'Input offset voltage', 'V', -1, 1, 0.001), num('inputBiasCurrent', 'Input bias current', 'A', 0, 0.001, 0.000001), num('railHeadroom', 'Rail headroom', 'V', 0, 5, 0.1)],
    model: 'High-gain differential amplifier with input offset/bias, rail headroom, saturation, optional single-pole small-signal AC bandwidth, and optional transient slew-rate limiting; output current limits and vendor compensation are not modeled.',
  },
  {
    type: 'relay', name: 'Relay', category: 'Controls', symbol: 'relay', pins: [pin('COIL+', 'COIL+', -42, -25), pin('COIL-', 'COIL−', -42, 25), pin('CONTACT1', 'CONTACT 1', 42, -25), pin('CONTACT2', 'CONTACT 2', 42, 25)],
    description: 'Electromagnetically operated switch.',
    defaults: { coilResistance: 400, pickupVoltage: 2.5, contactResistance: 0.1 }, parameters: [num('coilResistance', 'Coil resistance', 'Ω', 1, 1e6, 1), num('pickupVoltage', 'Pickup voltage', 'V', 0.1, 48, 0.1), num('contactResistance', 'Closed contact resistance', 'Ω', 0.001, 1000, 0.01)],
    model: 'Coil current controls an ideal contact; contact state follows coil voltage.',
  },
  ...(['logic-and', 'logic-or', 'logic-xor', 'logic-nand', 'logic-nor'] as ComponentType[]).map((type): ComponentDefinition => ({
    type, name: type.replace('logic-', '').toUpperCase() + ' gate', category: 'Digital', symbol: type,
    description: `${type.replace('logic-', '').toUpperCase()} digital logic gate with ideal output levels.`, pins: logicPins(),
    defaults: { high: 5, low: 0, delay: 0 }, parameters: [num('high', 'High level', 'V', 0.1, 24, 0.1), num('low', 'Low level', 'V', -10, 10, 0.1), num('delay', 'Propagation delay', 's', 0, 0.1, 0.0001)],
    model: 'Ideal combinational logic with a threshold of half the high level; optional sampled transient delay, default zero, not a vendor timing model.',
  })),
  {
    type: 'logic-not', name: 'NOT gate', category: 'Digital', symbol: 'logic-not', description: 'Inverts a digital input.',
    pins: [pin('A', 'A', -42, 0), pin('Y', 'Y', 42, 0)], defaults: { high: 5, low: 0, delay: 0 }, parameters: [num('high', 'High level', 'V', 0.1, 24, 0.1), num('low', 'Low level', 'V', -10, 10, 0.1), num('delay', 'Propagation delay', 's', 0, 0.1, 0.0001)],
    model: 'Ideal combinational inverter with optional sampled transient delay, default zero, not a vendor timing model.',
  },
  {
    type: 'd-flipflop', name: 'D flip-flop', category: 'Digital', symbol: 'd-flipflop', description: 'Positive-edge triggered D flip-flop.',
    pins: [pin('D', 'D', -42, -20), pin('CLK', 'CLK', -42, 20), pin('Q', 'Q', 42, -15), pin('Qbar', 'Q̄', 42, 15)],
    defaults: { high: 5, low: 0, state: false }, parameters: [num('high', 'High level', 'V', 0.1, 24, 0.1), num('low', 'Low level', 'V', -10, 10, 0.1), bool('state', 'Stored state')],
    model: 'Ideal positive-edge triggered state element; state updates between transient samples.',
  },
  {
    type: 'timer-555', name: '555 timer', category: 'Integrated circuits', symbol: 'timer-555', description: 'Educational astable timer model.',
    pins: [pin('VCC', 'VCC', 0, -42), pin('GND', 'GND', 0, 42), pin('OUT', 'OUT', 42, 0), pin('TRIG', 'TRIG', -42, -20), pin('THRESH', 'THRESH', -42, 20)],
    defaults: { frequency: 1000, high: 5, low: 0 }, parameters: [num('frequency', 'Output frequency', 'Hz', 0.1, 1e6, 10), num('high', 'High level', 'V', 0.1, 24, 0.1), num('low', 'Low level', 'V', -10, 10, 0.1)],
    model: 'Behavioral astable output; external RC timing components are not implicitly solved into this idealized IC model.',
  },
  {
    type: 'thermistor', name: 'Thermistor', category: 'Sensors', symbol: 'thermistor', pins: twoPins(),
    description: 'Temperature-dependent resistance.',
    defaults: { resistance: 10000, beta: 3950, temperature: 25 }, parameters: [num('resistance', 'Resistance at 25 °C', 'Ω', 1, 1e9, 100), num('beta', 'Beta constant', 'K', 1000, 6000, 10), num('temperature', 'Temperature', '°C', -40, 150, 1)],
    model: 'NTC beta equation R(T) = R25 × exp[β(1/T − 1/298.15)] with kelvin temperatures; not a vendor R-T curve.',
  },
  {
    type: 'temperature-sensor', name: 'Temperature sensor', category: 'Sensors', symbol: 'temperature-sensor', pins: [pin('VCC', 'VCC', -42, -20), pin('GND', 'GND', -42, 20), pin('OUT', 'OUT', 42, 0)],
    description: 'Linear temperature-to-voltage educational sensor.',
    defaults: { temperature: 25, scale: 0.01, offset: 0 }, parameters: [num('temperature', 'Temperature', '°C', -40, 150, 1), num('scale', 'Scale', 'V/°C', 0.0001, 1, 0.001), num('offset', 'Offset', 'V', -10, 10, 0.1)],
    model: 'Ideal affine sensor output V = offset + scale × temperature; supply pins are high impedance and no physical supply clamp is modeled.',
  },
  {
    type: 'connector', name: 'Connector', category: 'Connections', symbol: 'connector', pins: twoPins(),
    description: 'Two-pin board connection.', defaults: { resistance: 0.05 }, parameters: [num('resistance', 'Contact resistance', 'Ω', 0.001, 1e6, 0.01)],
    model: 'Low resistance connection between two pins.',
  },
  {
    type: 'motor', name: 'DC motor', category: 'Loads', symbol: 'motor', pins: twoPins(),
    description: 'Small low-voltage DC motor load.',
    defaults: { resistance: 12, backEmf: 0 }, parameters: [num('resistance', 'Winding resistance', 'Ω', 0.1, 10000, 1), num('backEmf', 'Back EMF', 'V', 0, 100, 0.1)],
    model: 'Resistive winding with optional constant back EMF; mechanical dynamics are not modeled.',
  },
  {
    type: 'speaker', name: 'Speaker', category: 'Loads', symbol: 'speaker', pins: twoPins(),
    description: 'Low-voltage audio load.', defaults: { resistance: 8 }, parameters: [num('resistance', 'Impedance', 'Ω', 0.1, 10000, 1)],
    model: 'Resistive audio load approximation.',
  },
  {
    type: 'lamp', name: 'Lamp', category: 'Loads', symbol: 'lamp', pins: twoPins(),
    description: 'Low-voltage incandescent lamp load.', defaults: { resistance: 20 }, parameters: [num('resistance', 'Hot resistance', 'Ω', 0.1, 10000, 1)],
    model: 'Resistive lamp approximation; no thermal filament dynamics.',
  },
  {
    type: 'fuse', name: 'Fuse', category: 'Controls', symbol: 'fuse', pins: twoPins(),
    description: 'Protects a low-voltage circuit.', defaults: { resistance: 0.1, blown: false }, parameters: [num('resistance', 'Resistance', 'Ω', 0.001, 1000, 0.01), bool('blown', 'Blown')],
    model: 'Low resistance when intact and an open circuit when blown.',
  },
  {
    type: 'usb', name: 'USB power connector', category: 'Connections', symbol: 'usb', pins: [pin('VBUS', 'VBUS', -42, -15), pin('GND', 'GND', -42, 15)],
    description: '5 V USB power input.', defaults: { voltage: 5 }, parameters: [num('voltage', 'Supply voltage', 'V', 0, 20, 0.1)],
    model: 'Ideal VBUS source referenced to the USB ground pin.',
  },
];

export const COMPONENT_MAP: Record<string, ComponentDefinition> = Object.fromEntries(
  COMPONENT_LIBRARY.map((definition) => [definition.type, definition]),
);

export const COMPONENT_CATEGORIES = [...new Set(COMPONENT_LIBRARY.map((definition) => definition.category))];

export function getComponentDefinition(type: ComponentType): ComponentDefinition {
  const definition = COMPONENT_MAP[type];
  if (!definition) throw new Error(`Unknown component type: ${type}`);
  return definition;
}

export function makeComponent(type: ComponentType, id: string, refdes: string, x = 0, y = 0, overrides: Record<string, string | number | boolean> = {}): import('./types').CircuitComponent {
  const definition = getComponentDefinition(type);
  return { id, refdes, type, x, y, rotation: 0, params: { ...definition.defaults, ...overrides } };
}

export function nextRefdes(components: { refdes: string; type: ComponentType }[], type: ComponentType): string {
  const prefix = type.startsWith('dc-source') || type.startsWith('ac-source') || type.startsWith('pulse-source') ? 'V'
    : type === 'current-source' ? 'I'
      : type === 'ground' ? 'GND'
        : type.startsWith('logic') || type === 'd-flipflop' ? 'U'
          : type === 'opamp' || type === 'timer-555' || type === 'temperature-sensor' ? 'U'
            : type.startsWith('bjt') || type.startsWith('mosfet') ? 'Q'
              : type === 'led' || type === 'diode' || type === 'zener' ? 'D'
                : type === 'capacitor' ? 'C'
                  : type === 'inductor' ? 'L'
                    : type === 'resistor' || type === 'potentiometer' || type === 'thermistor' ? 'R'
                      : type === 'switch' || type === 'relay' || type === 'fuse' ? 'S'
                        : 'X';
  let index = 1;
  const used = new Set(components.map((component) => component.refdes));
  while (used.has(`${prefix}${index}`)) index += 1;
  return `${prefix}${index}`;
}
