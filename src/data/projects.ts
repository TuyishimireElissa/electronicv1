import { makeComponent } from '../sim/library';
import type { Circuit, CircuitProject, ComponentType, ParamValue } from '../sim/types';

class Builder {
  circuit: Circuit;
  private wireCount = 0;
  constructor(id: string, name: string, description = '') {
    this.circuit = { id, name, description, components: [], wires: [] };
  }
  component(type: ComponentType, refdes: string, x?: number, y?: number, params: Record<string, ParamValue> = {}, rotation: 0 | 90 | 180 | 270 = 0): string {
    const index = this.circuit.components.length;
    const component = makeComponent(type, refdes, refdes, x ?? 120 + (index % 4) * 190, y ?? 120 + Math.floor(index / 4) * 150, params);
    component.rotation = rotation;
    this.circuit.components.push(component);
    return refdes;
  }
  wire(from: string, fromPin: string, to: string, toPin: string): void {
    this.wireCount += 1;
    this.circuit.wires.push({ id: `W${this.wireCount}`, from: { componentId: from, pin: fromPin }, to: { componentId: to, pin: toPin } });
  }
  ground(refdes = 'GND', x?: number, y?: number): string { return this.component('ground', refdes, x, y); }
}

interface ProjectInput {
  id: string; name: string; category: string; difficulty: CircuitProject['difficulty']; description: string;
  objectives: string[]; expectedResults: string[]; suggestedMeasurements: string[]; faultVariants: string[];
  setup: (builder: Builder) => void;
}
function define(input: ProjectInput): CircuitProject {
  const builder = new Builder(input.id, input.name, input.description);
  input.setup(builder);
  return {
    id: input.id, name: input.name, category: input.category, difficulty: input.difficulty,
    description: input.description, objectives: input.objectives, expectedResults: input.expectedResults,
    suggestedMeasurements: input.suggestedMeasurements, faultVariants: input.faultVariants, circuit: builder.circuit,
  };
}

/** The opening bench contains a DC LED branch and an independently driven RC
 * branch, so both a multimeter and an oscilloscope have real signals on load. */
export function createDefaultCircuit(): Circuit {
  const b = new Builder('default-bench', 'LED + RC signal bench', 'A ready-to-run bench with a DC LED branch and a biased RC filter.');
  b.component('dc-source', 'V1', 100, 110, { voltage: 5, currentLimit: 0 });
  b.component('resistor', 'R1', 290, 110, { resistance: 330 });
  b.component('led', 'D1', 500, 110);
  b.ground('GND1', 700, 190);
  b.wire('V1', '+', 'R1', '1'); b.wire('R1', '2', 'D1', '1'); b.wire('D1', '2', 'GND1', 'GND'); b.wire('V1', '-', 'GND1', 'GND');
  b.component('ac-source', 'V2', 100, 390, { amplitude: 2, offset: 0, dc: 0, frequency: 1000, waveform: 'sine' });
  b.component('resistor', 'R2', 300, 390, { resistance: 1000 });
  b.component('capacitor', 'C1', 510, 390, { capacitance: 1e-6, esr: 0.1 });
  b.ground('GND2', 700, 470);
  b.wire('V2', '+', 'R2', '1'); b.wire('R2', '2', 'C1', '1'); b.wire('C1', '2', 'GND2', 'GND'); b.wire('V2', '-', 'GND2', 'GND');
  return b.circuit;
}

const commonLed = (b: Builder, voltage = 5, resistance = 330) => {
  b.component('dc-source', 'V1', 100, 130, { voltage });
  b.component('resistor', 'R1', 300, 130, { resistance });
  b.component('led', 'D1', 510, 130);
  b.ground('GND', 700, 220);
  b.wire('V1', '+', 'R1', '1'); b.wire('R1', '2', 'D1', '1'); b.wire('D1', '2', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
};

export const PROJECTS: CircuitProject[] = [
  define({ id: 'led-circuit', name: 'LED current-limit circuit', category: 'Beginner bench', difficulty: 'Beginner', description: 'A 5 V supply, series resistor and LED show why a current-limiting resistor is necessary.', objectives: ['Calculate LED current', 'Measure forward voltage', 'Relate resistor power to brightness'], expectedResults: ['LED current is a few milliamps', 'The resistor drops the remaining supply voltage'], suggestedMeasurements: ['Measure V1 and D1 with DC voltage mode', 'Measure R1 current with a current probe'], faultVariants: ['Open series resistor', 'Reversed LED', 'Incorrect resistor value'], setup: (b) => commonLed(b) }),
  define({ id: 'voltage-divider', name: 'Loaded voltage divider', category: 'Beginner bench', difficulty: 'Beginner', description: 'Two equal resistors divide a 10 V supply into a measurable midpoint.', objectives: ['Predict the unloaded divider ratio', 'Measure the loaded midpoint', 'Compare calculation with simulation'], expectedResults: ['The midpoint is approximately 5 V', 'Equal resistors carry equal current'], suggestedMeasurements: ['Measure R1.2 to ground', 'Measure supply current'], faultVariants: ['Open R2', 'Short R1', 'Wrong R2 value'], setup: (b) => {
    b.component('dc-source', 'V1', 100, 130, { voltage: 10 }); b.component('resistor', 'R1', 310, 130, { resistance: 1000 }); b.component('resistor', 'R2', 520, 130, { resistance: 1000 }); b.ground('GND', 700, 230);
    b.wire('V1', '+', 'R1', '1'); b.wire('R1', '2', 'R2', '1'); b.wire('R2', '2', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
  } }),
  define({ id: 'series-resistors', name: 'Series resistance', category: 'Beginner bench', difficulty: 'Beginner', description: 'Series resistors add while the same current flows through each one.', objectives: ['Calculate equivalent resistance', 'Verify voltage division', 'Measure branch current'], expectedResults: ['Total resistance is 3 kΩ for 1 kΩ and 2 kΩ', 'Current is 3 mA from a 9 V source'], suggestedMeasurements: ['Measure each resistor voltage', 'Measure source current'], faultVariants: ['Open one resistor', 'Short one resistor'], setup: (b) => {
    b.component('dc-source', 'V1', 100, 130, { voltage: 9 }); b.component('resistor', 'R1', 300, 130, { resistance: 1000 }); b.component('resistor', 'R2', 510, 130, { resistance: 2000 }); b.ground('GND', 700, 230);
    b.wire('V1', '+', 'R1', '1'); b.wire('R1', '2', 'R2', '1'); b.wire('R2', '2', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
  } }),
  define({ id: 'parallel-resistors', name: 'Parallel resistance', category: 'Beginner bench', difficulty: 'Beginner', description: 'Two parallel branches share the same voltage and divide the supply current.', objectives: ['Calculate parallel equivalent resistance', 'Compare branch currents', 'Measure voltage across both branches'], expectedResults: ['1 kΩ || 2 kΩ is approximately 667 Ω', 'Both branches have 6 V across them'], suggestedMeasurements: ['Measure each branch current', 'Measure common voltage'], faultVariants: ['Open one branch', 'Short a branch'], setup: (b) => {
    b.component('dc-source', 'V1', 100, 130, { voltage: 6 }); b.component('resistor', 'R1', 330, 100, { resistance: 1000 }); b.component('resistor', 'R2', 330, 260, { resistance: 2000 }); b.ground('GND', 650, 180);
    b.wire('V1', '+', 'R1', '1'); b.wire('V1', '+', 'R2', '1'); b.wire('R1', '2', 'GND', 'GND'); b.wire('R2', '2', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
  } }),
  define({ id: 'rc-delay', name: 'RC charging delay', category: 'Transient lab', difficulty: 'Beginner', description: 'A pulse source charges a capacitor through a resistor; the output follows an exponential curve.', objectives: ['Calculate the RC time constant', 'Observe charging on the scope', 'Measure voltage at one time constant'], expectedResults: ['τ = R × C = 1 ms', 'Capacitor voltage approaches the pulse high level'], suggestedMeasurements: ['Measure C1 voltage with the scope', 'Measure frequency with the counter'], faultVariants: ['Open resistor', 'Degraded capacitor', 'Short capacitor'], setup: (b) => {
    b.component('pulse-source', 'V1', 100, 130, { amplitude: 5, offset: 0, frequency: 100, duty: 90 }); b.component('resistor', 'R1', 310, 130, { resistance: 1000 }); b.component('capacitor', 'C1', 520, 130, { capacitance: 1e-6, esr: 0 }); b.ground('GND', 700, 230);
    b.wire('V1', '+', 'R1', '1'); b.wire('R1', '2', 'C1', '1'); b.wire('C1', '2', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
  } }),
  define({ id: 'rc-discharging', name: 'RC discharge and hold', category: 'Transient lab', difficulty: 'Intermediate', description: 'A short pulse charges a capacitor and the following low interval demonstrates discharge through the resistor.', objectives: ['Compare charge and discharge slopes', 'Identify the time constant', 'Use cursors to measure decay'], expectedResults: ['Voltage decays toward zero during the low interval', 'The decay rate depends on R and C'], suggestedMeasurements: ['Use scope cursors during discharge', 'Measure peak-to-peak voltage'], faultVariants: ['Open discharge path', 'Wrong capacitance'], setup: (b) => {
    b.component('pulse-source', 'V1', 100, 130, { amplitude: 5, offset: 0, frequency: 100, duty: 15 }); b.component('resistor', 'R1', 310, 130, { resistance: 1000 }); b.component('capacitor', 'C1', 520, 130, { capacitance: 1e-6, esr: 0 }); b.ground('GND', 700, 230);
    b.wire('V1', '+', 'R1', '1'); b.wire('R1', '2', 'C1', '1'); b.wire('C1', '2', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
  } }),
  define({ id: 'low-pass-filter', name: 'RC low-pass filter', category: 'Signals and filters', difficulty: 'Intermediate', description: 'A series resistor and shunt capacitor attenuate high frequencies while passing low frequencies.', objectives: ['Find the cutoff frequency', 'Measure magnitude at cutoff', 'Compare transient and AC views'], expectedResults: ['fc = 1/(2πRC) ≈ 159 Hz for 1 kΩ and 1 µF', 'Output magnitude at cutoff is about 0.707 of input'], suggestedMeasurements: ['Run AC analysis at fc', 'Measure input and output amplitude'], faultVariants: ['Open capacitor', 'Wrong resistance'], setup: (b) => {
    b.component('ac-source', 'V1', 100, 130, { amplitude: 1, frequency: 159.155, offset: 0, dc: 0 }); b.component('resistor', 'R1', 310, 130, { resistance: 1000 }); b.component('capacitor', 'C1', 520, 130, { capacitance: 1e-6, esr: 0 }); b.ground('GND', 700, 230);
    b.wire('V1', '+', 'R1', '1'); b.wire('R1', '2', 'C1', '1'); b.wire('C1', '2', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
  } }),
  define({ id: 'high-pass-filter', name: 'RC high-pass filter', category: 'Signals and filters', difficulty: 'Intermediate', description: 'A series capacitor and shunt resistor pass high frequencies and block DC.', objectives: ['Identify the filter topology', 'Calculate cutoff', 'Measure output phase and magnitude'], expectedResults: ['Low frequencies are attenuated', 'The output is taken across the resistor'], suggestedMeasurements: ['Sweep frequency with AC analysis', 'Measure resistor voltage'], faultVariants: ['Open capacitor', 'Short resistor'], setup: (b) => {
    b.component('ac-source', 'V1', 100, 130, { amplitude: 1, frequency: 1000, offset: 0, dc: 0 }); b.component('capacitor', 'C1', 310, 130, { capacitance: 1e-6, esr: 0 }); b.component('resistor', 'R1', 520, 130, { resistance: 1000 }); b.ground('GND', 700, 230);
    b.wire('V1', '+', 'C1', '1'); b.wire('C1', '2', 'R1', '1'); b.wire('R1', '2', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
  } }),
  define({ id: 'transistor-switch', name: 'NPN transistor switch', category: 'Semiconductors', difficulty: 'Intermediate', description: 'A base resistor drives an NPN transistor to switch a collector load.', objectives: ['Calculate base current', 'Observe collector saturation', 'Use a switch as the input control'], expectedResults: ['Closing S1 pulls the collector low', 'Opening S1 turns the transistor off'], suggestedMeasurements: ['Measure base-emitter voltage', 'Measure collector voltage'], faultVariants: ['Open base resistor', 'Failed transistor', 'Short collector load'], setup: (b) => {
    b.component('dc-source', 'V1', 80, 100, { voltage: 5 }); b.component('switch', 'S1', 240, 100, { closed: true }); b.component('resistor', 'R1', 390, 100, { resistance: 10000 }); b.component('bjt-npn', 'Q1', 560, 210); b.component('resistor', 'R2', 560, 60, { resistance: 1000 }); b.ground('GND', 760, 310);
    b.wire('V1', '+', 'S1', '1'); b.wire('S1', '2', 'R1', '1'); b.wire('R1', '2', 'Q1', 'B'); b.wire('V1', '+', 'R2', '2'); b.wire('R2', '1', 'Q1', 'C'); b.wire('Q1', 'E', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
  } }),
  define({ id: 'opamp-inverter', name: 'Inverting op-amp', category: 'Analog design', difficulty: 'Advanced', description: 'An ideal high-gain op-amp with feedback performs a scaled, inverted input.', objectives: ['Calculate closed-loop gain', 'Identify negative feedback', 'Measure input and output phase'], expectedResults: ['Gain magnitude is approximately 10 for the chosen resistors', 'Output is inverted relative to input'], suggestedMeasurements: ['Measure IN− and OUT with the scope', 'Run an AC sweep'], faultVariants: ['Open feedback resistor', 'Incorrect input resistor'], setup: (b) => {
    b.component('ac-source', 'VIN', 70, 250, { amplitude: 0.1, frequency: 1000, offset: 0, dc: 0 }); b.component('resistor', 'R1', 220, 250, { resistance: 1000 }); b.component('opamp', 'U1', 480, 250); b.component('resistor', 'R2', 480, 80, { resistance: 10000 }); b.component('resistor', 'R3', 700, 250, { resistance: 1000 }); b.component('dc-source', 'VCC', 480, 20, { voltage: 5 }); b.component('dc-source', 'VEE', 480, 480, { voltage: -5 }); b.ground('GND', 750, 400);
    b.wire('VIN', '+', 'R1', '1'); b.wire('R1', '2', 'U1', 'IN-'); b.wire('U1', 'OUT', 'R2', '1'); b.wire('R2', '2', 'U1', 'IN-'); b.wire('U1', 'IN+', 'GND', 'GND'); b.wire('U1', 'OUT', 'R3', '1'); b.wire('R3', '2', 'GND', 'GND'); b.wire('VCC', '+', 'U1', 'V+'); b.wire('VCC', '-', 'GND', 'GND'); b.wire('VEE', '+', 'U1', 'V-'); b.wire('VEE', '-', 'GND', 'GND'); b.wire('VIN', '-', 'GND', 'GND');
  } }),
  define({ id: 'opamp-noninverting', name: 'Non-inverting amplifier', category: 'Analog design', difficulty: 'Advanced', description: 'Negative feedback sets a non-inverting gain from two resistors.', objectives: ['Calculate noise gain', 'Compare inverting and non-inverting topologies', 'Measure output swing'], expectedResults: ['Gain is approximately 1 + R2/R1', 'Input and output are in phase'], suggestedMeasurements: ['Measure feedback node', 'Measure output amplitude'], faultVariants: ['Open feedback path', 'Wrong feedback resistor'], setup: (b) => {
    b.component('ac-source', 'VIN', 70, 250, { amplitude: 0.1, frequency: 1000, offset: 0, dc: 0 }); b.component('opamp', 'U1', 450, 250); b.component('resistor', 'R1', 450, 430, { resistance: 1000 }); b.component('resistor', 'R2', 450, 80, { resistance: 9000 }); b.component('resistor', 'R3', 680, 250, { resistance: 1000 }); b.component('dc-source', 'VCC', 450, 20, { voltage: 5 }); b.component('dc-source', 'VEE', 450, 540, { voltage: -5 }); b.ground('GND', 720, 430);
    b.wire('VIN', '+', 'U1', 'IN+'); b.wire('U1', 'OUT', 'R2', '1'); b.wire('R2', '2', 'U1', 'IN-'); b.wire('U1', 'IN-', 'R1', '1'); b.wire('R1', '2', 'GND', 'GND'); b.wire('U1', 'OUT', 'R3', '1'); b.wire('R3', '2', 'GND', 'GND'); b.wire('VCC', '+', 'U1', 'V+'); b.wire('VCC', '-', 'GND', 'GND'); b.wire('VEE', '+', 'U1', 'V-'); b.wire('VEE', '-', 'GND', 'GND'); b.wire('VIN', '-', 'GND', 'GND');
  } }),
  define({ id: 'logic-and', name: 'AND gate trainer', category: 'Digital lab', difficulty: 'Intermediate', description: 'Two switched inputs with pull-down resistors drive an ideal AND gate and a load.', objectives: ['Build a truth table', 'Understand pull-down resistors', 'Measure logic high and low'], expectedResults: ['Output is high only when both switches are closed', 'High level is 5 V'], suggestedMeasurements: ['Test all four input combinations', 'Measure U1.Y'], faultVariants: ['Open input switch', 'Short output load'], setup: (b) => logicTrainer(b, 'logic-and') }),
  define({ id: 'logic-or', name: 'OR gate trainer', category: 'Digital lab', difficulty: 'Intermediate', description: 'An OR gate produces a high output when either switched input is high.', objectives: ['Compare AND and OR truth tables', 'Measure logic levels', 'Predict switch combinations'], expectedResults: ['Output is low only when both inputs are low', 'Output high is 5 V'], suggestedMeasurements: ['Test all input combinations', 'Measure output with a multimeter'], faultVariants: ['Open pull-down', 'Failed gate output'], setup: (b) => logicTrainer(b, 'logic-or') }),
  define({ id: 'logic-not', name: 'Inverter trainer', category: 'Digital lab', difficulty: 'Intermediate', description: 'A NOT gate reverses a switched logic input.', objectives: ['Predict the inverted output', 'Measure threshold behavior', 'Use a pull-down resistor'], expectedResults: ['Input low produces output high', 'Input high produces output low'], suggestedMeasurements: ['Toggle S1 and measure U1.Y', 'Measure input high level'], faultVariants: ['Open input', 'Short output'], setup: (b) => {
    b.component('dc-source', 'V1', 80, 100, { voltage: 5 }); b.component('switch', 'S1', 230, 100, { closed: false }); b.component('resistor', 'R1', 230, 260, { resistance: 10000 }); b.component('logic-not', 'U1', 480, 180); b.component('resistor', 'R2', 690, 180, { resistance: 1000 }); b.ground('GND', 760, 300);
    b.wire('V1', '+', 'S1', '1'); b.wire('S1', '2', 'U1', 'A'); b.wire('U1', 'A', 'R1', '1'); b.wire('R1', '2', 'GND', 'GND'); b.wire('U1', 'Y', 'R2', '1'); b.wire('R2', '2', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
  } }),
  define({ id: 'd-flipflop', name: 'D flip-flop trainer', category: 'Digital lab', difficulty: 'Advanced', description: 'A clock and data input demonstrate positive-edge triggered storage.', objectives: ['Identify setup and clock edges', 'Observe Q and Q̄', 'Build a timing diagram'], expectedResults: ['Q follows D on a rising clock edge', 'Q̄ is the complement of Q'], suggestedMeasurements: ['Use the logic analyzer on CLK, D and Q', 'Toggle D between clock edges'], faultVariants: ['Open clock connection', 'Incorrect stored state'], setup: (b) => {
    b.component('dc-source', 'V1', 70, 80, { voltage: 5 }); b.component('pulse-source', 'CLK', 70, 400, { amplitude: 5, offset: 0, frequency: 10, duty: 50 }); b.component('switch', 'S1', 230, 80, { closed: false }); b.component('resistor', 'R1', 230, 230, { resistance: 10000 }); b.component('d-flipflop', 'U1', 480, 230); b.component('resistor', 'R2', 690, 180, { resistance: 1000 }); b.component('resistor', 'R3', 690, 280, { resistance: 1000 }); b.ground('GND', 780, 390);
    b.wire('V1', '+', 'S1', '1'); b.wire('S1', '2', 'U1', 'D'); b.wire('U1', 'D', 'R1', '1'); b.wire('R1', '2', 'GND', 'GND'); b.wire('CLK', '+', 'U1', 'CLK'); b.wire('CLK', '-', 'GND', 'GND'); b.wire('U1', 'Q', 'R2', '1'); b.wire('R2', '2', 'GND', 'GND'); b.wire('U1', 'Qbar', 'R3', '1'); b.wire('R3', '2', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
  } }),
  define({ id: 'timer-555', name: '555 timer output', category: 'Integrated circuits', difficulty: 'Intermediate', description: 'An educational astable 555 model generates a square wave for timing experiments.', objectives: ['Measure output frequency', 'Calculate period and duty cycle', 'Distinguish behavioral IC models from vendor models'], expectedResults: ['Output alternates between 0 and 5 V', 'Frequency is set by the timer parameter'], suggestedMeasurements: ['Measure OUT with the scope', 'Measure frequency with the counter'], faultVariants: ['Open output load', 'Incorrect frequency'], setup: (b) => {
    b.component('dc-source', 'V1', 80, 100, { voltage: 5 }); b.component('timer-555', 'U1', 400, 220, { frequency: 1000, high: 5, low: 0 }); b.component('resistor', 'R1', 650, 220, { resistance: 1000 }); b.component('resistor', 'R2', 400, 400, { resistance: 10000 }); b.component('capacitor', 'C1', 600, 400, { capacitance: 1e-6 }); b.ground('GND', 760, 330);
    b.wire('V1', '+', 'U1', 'VCC'); b.wire('V1', '-', 'GND', 'GND'); b.wire('U1', 'GND', 'GND', 'GND'); b.wire('U1', 'OUT', 'R1', '1'); b.wire('R1', '2', 'GND', 'GND'); b.wire('U1', 'THRESH', 'R2', '1'); b.wire('R2', '2', 'C1', '1'); b.wire('C1', '2', 'GND', 'GND'); b.wire('U1', 'TRIG', 'C1', '1');
  } }),
  define({ id: 'temperature-sensor', name: 'Temperature sensor circuit', category: 'Sensors', difficulty: 'Intermediate', description: 'A linear temperature sensor produces a voltage that drives an LED through a resistor.', objectives: ['Relate temperature to output voltage', 'Calculate sensor scale', 'Measure a sensor circuit'], expectedResults: ['At 25 °C the sensor output is 2.5 V with 0.1 V/°C scale', 'LED current is small but measurable'], suggestedMeasurements: ['Measure U1.OUT', 'Change temperature and observe LED current'], faultVariants: ['Open sensor output', 'Wrong sensor scale'], setup: (b) => {
    b.component('dc-source', 'V1', 80, 100, { voltage: 5 }); b.component('temperature-sensor', 'U1', 350, 220, { temperature: 25, scale: 0.1, offset: 0 }); b.component('resistor', 'R1', 540, 220, { resistance: 330 }); b.component('led', 'D1', 700, 220); b.ground('GND', 820, 330);
    b.wire('V1', '+', 'U1', 'VCC'); b.wire('U1', 'GND', 'GND', 'GND'); b.wire('U1', 'OUT', 'R1', '1'); b.wire('R1', '2', 'D1', '1'); b.wire('D1', '2', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
  } }),
  define({ id: 'dc-motor', name: 'DC motor driver', category: 'Loads and motors', difficulty: 'Beginner', description: 'A switch connects a low-voltage DC motor to a bench supply.', objectives: ['Calculate winding current', 'Use a switch as a control', 'Measure motor power'], expectedResults: ['Current is approximately supply voltage divided by winding resistance', 'Opening the switch stops current'], suggestedMeasurements: ['Measure motor voltage and current', 'Toggle S1'], faultVariants: ['Open switch', 'Short motor winding'], setup: (b) => {
    b.component('dc-source', 'V1', 100, 130, { voltage: 6 }); b.component('switch', 'S1', 300, 130, { closed: true }); b.component('motor', 'M1', 520, 130, { resistance: 12, backEmf: 0 }); b.ground('GND', 700, 230);
    b.wire('V1', '+', 'S1', '1'); b.wire('S1', '2', 'M1', '1'); b.wire('M1', '2', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
  } }),
  define({ id: 'audio-amplifier', name: 'Audio amplifier stage', category: 'Analog design', difficulty: 'Advanced', description: 'A small signal is amplified by an op-amp and delivered to a resistive speaker load.', objectives: ['Calculate voltage gain', 'Measure audio waveform', 'Understand load current'], expectedResults: ['Output is a scaled version of the input', 'Speaker current follows output voltage'], suggestedMeasurements: ['Measure VIN and speaker voltage', 'Measure speaker current'], faultVariants: ['Open feedback', 'Short speaker'], setup: (b) => {
    b.component('ac-source', 'VIN', 60, 260, { amplitude: 0.05, frequency: 1000, offset: 0, dc: 0 }); b.component('opamp', 'U1', 370, 260); b.component('resistor', 'R1', 370, 90, { resistance: 10000 }); b.component('resistor', 'R2', 370, 430, { resistance: 1000 }); b.component('speaker', 'SP1', 640, 260, { resistance: 8 }); b.component('dc-source', 'VCC', 370, 20, { voltage: 5 }); b.component('dc-source', 'VEE', 370, 540, { voltage: -5 }); b.ground('GND', 790, 400);
    b.wire('VIN', '+', 'U1', 'IN+'); b.wire('U1', 'OUT', 'R1', '1'); b.wire('R1', '2', 'U1', 'IN-'); b.wire('U1', 'IN-', 'R2', '1'); b.wire('R2', '2', 'GND', 'GND'); b.wire('U1', 'OUT', 'SP1', '1'); b.wire('SP1', '2', 'GND', 'GND'); b.wire('VCC', '+', 'U1', 'V+'); b.wire('VCC', '-', 'GND', 'GND'); b.wire('VEE', '+', 'U1', 'V-'); b.wire('VEE', '-', 'GND', 'GND'); b.wire('VIN', '-', 'GND', 'GND');
  } }),
  define({ id: 'usb-led', name: 'USB-powered indicator', category: 'USB and low voltage', difficulty: 'Beginner', description: 'A USB VBUS input powers an LED through a series resistor.', objectives: ['Identify VBUS and ground', 'Calculate LED current', 'Measure a USB-powered load'], expectedResults: ['VBUS is approximately 5 V', 'LED current is limited by R1'], suggestedMeasurements: ['Measure USB VBUS to ground', 'Measure LED current'], faultVariants: ['Open VBUS connection', 'Reversed LED'], setup: (b) => {
    b.component('usb', 'USB1', 100, 130, { voltage: 5 }); b.component('resistor', 'R1', 310, 130, { resistance: 330 }); b.component('led', 'D1', 520, 130); b.ground('GND', 700, 230);
    b.wire('USB1', 'VBUS', 'R1', '1'); b.wire('R1', '2', 'D1', '1'); b.wire('D1', '2', 'GND', 'GND'); b.wire('USB1', 'GND', 'GND', 'GND');
  } }),
  define({ id: 'led-lamp', name: 'Switched LED lamp', category: 'Loads and motors', difficulty: 'Beginner', description: 'A low-voltage lamp is controlled by a simple series switch.', objectives: ['Trace a complete circuit', 'Measure switch state', 'Calculate lamp current'], expectedResults: ['Closed switch allows current', 'Open switch produces zero lamp current'], suggestedMeasurements: ['Measure lamp voltage in both switch states', 'Check continuity across S1'], faultVariants: ['Broken switch connection', 'Blown fuse'], setup: (b) => {
    b.component('dc-source', 'V1', 100, 130, { voltage: 12 }); b.component('switch', 'S1', 300, 130, { closed: true }); b.component('lamp', 'L1', 520, 130, { resistance: 20 }); b.ground('GND', 700, 230);
    b.wire('V1', '+', 'S1', '1'); b.wire('S1', '2', 'L1', '1'); b.wire('L1', '2', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
  } }),
  define({ id: 'lcr-tank', name: 'LC resonant tank', category: 'Signals and filters', difficulty: 'Advanced', description: 'An inductor and capacitor in parallel form a frequency-selective resonant load.', objectives: ['Calculate resonant frequency', 'Measure impedance versus frequency', 'Observe inductor and capacitor behavior'], expectedResults: ['Resonance is near 1/(2π√LC)', 'Impedance peaks near resonance in this ideal model'], suggestedMeasurements: ['Use the LCR meter at several frequencies', 'Run an AC sweep'], faultVariants: ['Open inductor', 'Degraded capacitor'], setup: (b) => {
    b.component('ac-source', 'V1', 100, 130, { amplitude: 1, frequency: 1591.55, offset: 0, dc: 0 }); b.component('inductor', 'L1', 350, 100, { inductance: 0.01, resistance: 0.2 }); b.component('capacitor', 'C1', 350, 260, { capacitance: 1e-6, esr: 0.1 }); b.ground('GND', 650, 180);
    b.wire('V1', '+', 'L1', '1'); b.wire('V1', '+', 'C1', '1'); b.wire('L1', '2', 'GND', 'GND'); b.wire('C1', '2', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
  } }),
  define({ id: 'zener-regulator', name: 'Zener voltage regulator', category: 'Diodes', difficulty: 'Intermediate', description: 'A series resistor biases a Zener diode to hold a load near its breakdown voltage.', objectives: ['Calculate series resistance', 'Observe reverse breakdown', 'Measure loaded regulation'], expectedResults: ['Output is near the 5.1 V Zener voltage when current is sufficient', 'Excess voltage is dropped across R1'], suggestedMeasurements: ['Measure Zener voltage', 'Measure load current'], faultVariants: ['Open Zener', 'Wrong series resistor'], setup: (b) => {
    b.component('dc-source', 'V1', 80, 130, { voltage: 12 }); b.component('resistor', 'R1', 280, 130, { resistance: 1000 }); b.component('zener', 'D1', 500, 100, { vz: 5.1 }); b.component('resistor', 'R2', 500, 260, { resistance: 1000 }); b.ground('GND', 700, 180);
    // The cathode (pin 2) faces the positive bias node and the anode (pin 1)
    // faces ground, so the Zener operates in reverse breakdown.
    b.wire('V1', '+', 'R1', '1'); b.wire('R1', '2', 'D1', '2'); b.wire('R1', '2', 'R2', '1'); b.wire('D1', '1', 'GND', 'GND'); b.wire('R2', '2', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
  } }),
  define({ id: 'diode-rectifier', name: 'Half-wave rectifier', category: 'Diodes', difficulty: 'Intermediate', description: 'A diode and capacitor convert an AC input into a pulsating DC-like output.', objectives: ['Identify forward conduction', 'Observe capacitor smoothing', 'Measure ripple'], expectedResults: ['Output follows positive input peaks', 'Capacitor holds voltage between peaks'], suggestedMeasurements: ['Measure output with the scope', 'Measure diode forward voltage'], faultVariants: ['Reversed diode', 'Degraded capacitor'], setup: (b) => {
    b.component('ac-source', 'V1', 80, 130, { amplitude: 5, frequency: 50, offset: 0, dc: 0 }); b.component('diode', 'D1', 280, 130); b.component('capacitor', 'C1', 500, 100, { capacitance: 1e-6 }); b.component('resistor', 'R1', 500, 260, { resistance: 1000 }); b.ground('GND', 700, 180);
    b.wire('V1', '+', 'D1', '1'); b.wire('D1', '2', 'C1', '1'); b.wire('D1', '2', 'R1', '1'); b.wire('C1', '2', 'GND', 'GND'); b.wire('R1', '2', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
  } }),
  define({ id: 'potentiometer-divider', name: 'Potentiometer divider', category: 'Controls', difficulty: 'Beginner', description: 'A potentiometer acts as an adjustable voltage divider with a loaded wiper.', objectives: ['Calculate wiper voltage', 'Understand loading effect', 'Measure wiper position'], expectedResults: ['Unloaded wiper voltage follows wiper percentage', 'A load resistor pulls the wiper voltage down'], suggestedMeasurements: ['Change wiper and measure pin 2', 'Measure total resistance'], faultVariants: ['Open wiper connection', 'Wrong total resistance'], setup: (b) => {
    b.component('dc-source', 'V1', 80, 130, { voltage: 5 }); b.component('potentiometer', 'P1', 330, 180, { resistance: 10000, wiper: 50 }); b.component('resistor', 'R1', 580, 280, { resistance: 10000 }); b.ground('GND', 740, 180);
    b.wire('V1', '+', 'P1', '1'); b.wire('P1', '3', 'GND', 'GND'); b.wire('P1', '2', 'R1', '1'); b.wire('R1', '2', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
  } }),
  define({ id: 'relay-driver', name: 'Relay-switched lamp', category: 'Controls', difficulty: 'Intermediate', description: 'A low-voltage coil operates a relay contact that switches a separate lamp circuit.', objectives: ['Trace coil and contact circuits', 'Measure pickup voltage', 'Understand electrical isolation'], expectedResults: ['Closing S1 energizes the coil and closes the contacts', 'Lamp turns on when contacts close'], suggestedMeasurements: ['Measure coil voltage', 'Measure lamp voltage'], faultVariants: ['Open coil', 'Damaged contact joint'], setup: (b) => {
    b.component('dc-source', 'V1', 60, 80, { voltage: 5 }); b.component('switch', 'S1', 210, 80, { closed: true }); b.component('relay', 'K1', 430, 200); b.component('dc-source', 'V2', 600, 70, { voltage: 5 }); b.component('lamp', 'L1', 790, 200, { resistance: 20 }); b.ground('GND1', 230, 300); b.ground('GND2', 900, 300);
    b.wire('V1', '+', 'S1', '1'); b.wire('S1', '2', 'K1', 'COIL+'); b.wire('K1', 'COIL-', 'GND1', 'GND'); b.wire('V1', '-', 'GND1', 'GND'); b.wire('V2', '+', 'K1', 'CONTACT1'); b.wire('K1', 'CONTACT2', 'L1', '1'); b.wire('L1', '2', 'GND2', 'GND'); b.wire('V2', '-', 'GND2', 'GND');
  } }),
  define({ id: 'connector-demo', name: 'Connector continuity', category: 'Connections', difficulty: 'Beginner', description: 'A two-pin connector demonstrates continuity and contact resistance.', objectives: ['Use continuity mode', 'Identify an open connector', 'Measure small contact resistance'], expectedResults: ['Continuity beeps for a closed connection', 'An open connector reads infinite resistance'], suggestedMeasurements: ['Check continuity across CN1', 'Measure voltage after the connector'], faultVariants: ['Broken connector joint', 'High contact resistance'], setup: (b) => {
    b.component('dc-source', 'V1', 80, 130, { voltage: 3 }); b.component('connector', 'CN1', 290, 130); b.component('resistor', 'R1', 510, 130, { resistance: 1000 }); b.ground('GND', 700, 230);
    b.wire('V1', '+', 'CN1', '1'); b.wire('CN1', '2', 'R1', '1'); b.wire('R1', '2', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
  } }),
  define({ id: 'thermistor-divider', name: 'Thermistor temperature divider', category: 'Sensors', difficulty: 'Intermediate', description: 'An NTC thermistor changes the midpoint of a 5 V resistor divider as its temperature changes.', objectives: ['Apply the beta equation', 'Predict the divider direction', 'Measure temperature-dependent voltage'], expectedResults: ['At 25 °C the equal 10 kΩ divider is approximately 2.5 V', 'At 85 °C the thermistor resistance falls and the midpoint approaches 0.49 V'], suggestedMeasurements: ['Measure RT1 pin 1 at 25 °C and 85 °C', 'Compare the reading with R = R25 × exp(β(1/T − 1/T25))'], faultVariants: ['Open thermistor connection', 'Incorrect beta value'], setup: (b) => {
    b.component('dc-source', 'V1', 80, 130, { voltage: 5 });
    b.component('resistor', 'R1', 300, 130, { resistance: 10000 });
    b.component('thermistor', 'RT1', 540, 130, { resistance: 10000, beta: 3950, temperature: 25 });
    b.ground('GND', 740, 230);
    b.wire('V1', '+', 'R1', '1'); b.wire('R1', '2', 'RT1', '1'); b.wire('RT1', '2', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
  } }),
];

function logicTrainer(b: Builder, type: 'logic-and' | 'logic-or'): void {
  b.component('dc-source', 'V1', 60, 70, { voltage: 5 });
  b.component('switch', 'S1', 210, 70, { closed: false }); b.component('switch', 'S2', 210, 250, { closed: false });
  b.component('resistor', 'R1', 210, 410, { resistance: 10000 }); b.component('resistor', 'R2', 390, 410, { resistance: 10000 });
  b.component(type, 'U1', 520, 160); b.component('resistor', 'R3', 740, 160, { resistance: 1000 }); b.ground('GND', 850, 300);
  b.wire('V1', '+', 'S1', '1'); b.wire('S1', '2', 'U1', 'A'); b.wire('U1', 'A', 'R1', '1'); b.wire('R1', '2', 'GND', 'GND');
  b.wire('V1', '+', 'S2', '1'); b.wire('S2', '2', 'U1', 'B'); b.wire('U1', 'B', 'R2', '1'); b.wire('R2', '2', 'GND', 'GND');
  b.wire('U1', 'Y', 'R3', '1'); b.wire('R3', '2', 'GND', 'GND'); b.wire('V1', '-', 'GND', 'GND');
}

export const PROJECT_MAP: Record<string, CircuitProject> = Object.fromEntries(PROJECTS.map((project) => [project.id, project]));
export function getProject(id: string): CircuitProject | undefined { return PROJECT_MAP[id]; }
