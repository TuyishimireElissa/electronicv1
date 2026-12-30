export type CatalogueCategory = 'tools' | 'breadboards' | 'components' | 'embedded' | 'sensors' | 'power' | 'computer' | 'network' | 'instruments';
export type CatalogueStatus = 'functional' | 'behavioral' | 'planned';

export interface CatalogueEntry {
  id: string;
  name: string;
  category: CatalogueCategory;
  status: CatalogueStatus;
  purpose: string;
  supportedFunctions: string[];
  parameters: string[];
  compatibleComponents: string[];
  exampleExercises: string[];
  simulationLimitations: string;
  modelReference: string;
  /** Generic model/image description; no manufacturer image or exact variant is implied. */
  model: string;
}

const existingReference = 'Existing Electronics Master Lab solver/instrument implementation; idealized educational model.';
const plannedReference = 'Learner specification; exact variant and manufacturer datasheet must be confirmed before assigning physical limits.';

function item(
  id: string,
  name: string,
  category: CatalogueCategory,
  status: CatalogueStatus,
  purpose: string,
  supportedFunctions: string[],
  parameters: string[],
  compatibleComponents: string[],
  exampleExercises: string[],
  simulationLimitations: string,
  modelReference = plannedReference,
): CatalogueEntry {
  return { id, name, category, status, purpose, supportedFunctions, parameters, compatibleComponents, exampleExercises, simulationLimitations, modelReference, model: status === 'planned' ? `Generic ${category} catalogue model; exact variant unconfirmed` : `Interactive ${category} educational model` };
}

const planned = (id: string, name: string, category: CatalogueCategory, purposeOrComponents: string | string[] = 'Virtual catalogue module', compatibleComponents: string[] = []): CatalogueEntry => {
  const purpose = typeof purposeOrComponents === 'string' ? purposeOrComponents : `Virtual ${name} catalogue module.`;
  const compatible = Array.isArray(purposeOrComponents) ? purposeOrComponents : compatibleComponents;
  return item(
    id, name, category, 'planned', purpose, ['Catalogue reference and physical-identification guidance'], ['Confirm exact variant, pinout, ratings, and dimensions before use'], compatible,
    ['Identify the part and inspect its documented connections'], 'Catalogue placeholder only; no interactive electrical or physical simulation is claimed.',
  );
};

const tools: CatalogueEntry[] = [
  item('screwdriver-31', '31-in-1 screwdriver set', 'tools', 'behavioral', 'Remove and refit matching virtual enclosure screws.', ['Bit selection', 'Screw removal and refitting'], ['Virtual bit sizes; no physical torque claim'], ['Computer cases', 'Mouse enclosures', 'Small device enclosures'], ['Match a bit and remove a screw'], 'Simplified screw geometry and bit matching; does not model torque, stripping, or real fasteners.'),
  item('screwdriver-115', '115-in-1 precision screwdriver set', 'tools', 'behavioral', 'Handle small precision fasteners in device repair training.', ['Precision bit selection', 'Small screw removal'], ['Virtual bit sizes'], ['Computer mouse', 'Small electronics enclosures'], ['Inspect and open a precision enclosure'], 'No physical torque, wear, or fastener manufacturing model.'),
  item('helping-hands', 'Electronics clamp and helping hands', 'tools', 'behavioral', 'Hold a virtual circuit board steady during inspection.', ['Clamp toggle', 'Board stability state'], ['Virtual clamping state'], ['Breadboards', 'PCBs', 'Small repair boards'], ['Clamp a board before probing'], 'Mechanical stability is a UI state, not a physics simulation.'),
  item('dt830b-meter', 'DT-830B-style digital multimeter', 'tools', 'functional', 'Measure solver-backed voltage, resistance, continuity, and diode behavior.', ['A/B probes', 'DC/AC voltage', 'Resistance', 'Continuity', 'Diode test'], ['Educational ranges and warnings; not a calibrated DT-830B'], ['Existing circuit projects', 'Breadboard circuits'], ['Measure a loaded divider', 'Check continuity'], 'Ideal probes and educational uncertainty; not a manufacturer-specific meter model.', existingReference),
  item('logic-24mhz-8ch', '24 MHz 8-channel USB logic analyzer', 'tools', 'behavioral', 'Capture simulated digital transitions from a circuit or controller.', ['Channel selection', 'Thresholding', 'CSV export'], ['Existing analyzer supports four displayed channels; 24 MHz/8-channel variant is not claimed'], ['Simulated digital signals'], ['Capture a PWM or logic signal'], 'Current analyzer is a four-channel educational display, not a validated 24 MHz eight-channel instrument.', existingReference),
  item('esd15-tweezers', 'ESD-15 precision tweezers', 'tools', 'behavioral', 'Pick up and reposition small virtual components.', ['Pick up part', 'Place part', 'Connection preservation'], ['Virtual ESD handling state'], ['Small circuit components'], ['Move a resistor without changing its value'], 'Simplified pick/place state; no physical grip force or component damage model.'),
  item('soldering-iron', 'Electric soldering iron', 'tools', 'behavioral', 'Reflow virtual joints and install replacement parts.', ['Joint reflow', 'Component replacement', 'Power-isolated workflow'], ['Educational temperature range'], ['Repair mission PCBs'], ['Reflow a broken joint', 'Replace a resistor'], 'Does not simulate heat transfer, solder alloy physics, or fumes.', existingReference),
  item('solder-wire-08', '0.8 mm solder wire', 'tools', 'behavioral', 'Provide solder feed for the virtual joint-reflow workflow.', ['Solder feed selection', 'Joint reflow input'], ['0.8 mm is a catalogue label, not a measured feed rate'], ['Soldering iron', 'Rework station'], ['Feed solder and reflow a joint'], 'No solder mass, alloy, or wetting physics.'),
  item('desoldering-pump', 'Desoldering pump', 'tools', 'behavioral', 'Remove a virtual solder connection while preserving it for reflow.', ['Desolder joint', 'Restore joint'], ['Virtual suction state'], ['Repair mission PCBs'], ['Open a joint and verify the changed circuit'], 'Connection removal is discrete; no molten-solder fluid dynamics.'),
  item('kada-878d', 'KADA 878D++ rework station', 'tools', 'behavioral', 'Provide a temperature-controlled virtual rework workflow.', ['Temperature control', 'Joint reflow/removal'], ['Educational temperature range; confirm actual station variant'], ['Through-hole repair boards'], ['Reflow at a safe simulated temperature'], 'Generic behavioral controls; not a validated KADA 878D++ thermal model.'),
  item('station-8586', '8586 hot-air and soldering station', 'tools', 'behavioral', 'Practice hot-air and soldering tool selection on virtual joints.', ['Hot-air mode', 'Temperature control', 'Joint inspection'], ['Educational temperature range; confirm actual station variant'], ['Small virtual components and joints'], ['Inspect a joint before rework'], 'No airflow, convective heat transfer, or component thermal damage model.'),
  item('esd-mat-strap', 'ESD mat and wrist strap', 'tools', 'behavioral', 'Enable a visible ESD-safe workstate and soldering interlock.', ['Mat toggle', 'Wrist-strap toggle', 'Safety interlock'], ['Virtual safety state'], ['All bench tools'], ['Enable ESD protection before soldering'], 'A training interlock only; it does not certify physical ESD protection.'),
  item('heat-resistant-mat', 'Heat-resistant work mat', 'tools', 'behavioral', 'Define a protected virtual work surface for hot tools.', ['Work-surface toggle', 'Tool placement state'], ['Virtual surface state'], ['Soldering iron', 'Hot-air station'], ['Place a hot tool on the mat'], 'Surface appearance and interlock only; no heat resistance certification.'),
  item('fume-extractor', 'Fume extractor', 'tools', 'behavioral', 'Control a simulated extraction fan and fume warning during soldering.', ['Fan toggle', 'Simulated fume level'], ['Virtual airflow state'], ['Soldering tools'], ['Enable extraction before soldering'], 'Fume level is an educational indicator, not a measured air-quality model.'),
  item('inspection-microscope', 'Inspection microscope', 'tools', 'behavioral', 'Magnify the actual component and joint representation for inspection.', ['Zoom control', 'Component/joint selection'], ['Virtual magnification'], ['Circuit boards and repair PCBs'], ['Inspect pads and identify a missing joint'], 'Magnifies the same simplified vector representation; not an optical or manufacturer inspection model.'),
];

const breadboards: CatalogueEntry[] = [
  item('breadboard-830', '830-point breadboard', 'breadboards', 'behavioral', 'Build circuits with real internal row and rail connections.', ['830-point model', 'Row/rail nets', 'Jumper wires', 'Solver conversion'], ['63 terminal rows and four simplified continuous rails'], ['Resistors', 'LEDs', 'ICs', 'Jumpers', 'Power sources'], ['Build and measure an LED circuit'], 'Simplified continuous rails and terminal geometry; not a manufacturing drawing.', existingReference),
  item('breadboard-400', '400-point breadboard', 'breadboards', 'behavioral', 'Build smaller circuits with actual internal connections.', ['400-point model', 'Row/rail nets', 'Jumper wires'], ['30 terminal rows and four simplified continuous rails'], ['Small circuits', 'Jumpers', 'LEDs'], ['Build a compact divider'], 'Simplified continuous rails and terminal geometry.', existingReference),
  planned('mb102-power-module', 'MB102 3.3 V / 5 V breadboard power module', 'breadboards', ['Breadboards', 'Power sources']),
  planned('jumper-mm', 'Male-to-male jumper wires', 'breadboards', ['Breadboards', 'Components']),
  planned('jumper-mf', 'Male-to-female jumper wires', 'breadboards', ['Breadboards', 'Development boards']),
  planned('dc-connectors', 'DC connectors and sockets', 'components', 'Jumper and DC power connectors for breadboard and development-board circuits.', ['Power modules', 'Development boards']),
  planned('arduino-component-kit', 'General Arduino component kit', 'components', 'Starter components for Arduino learning projects.', ['Arduino boards', 'Sensors', 'Displays']),
  planned('sn74ls00n', 'SN74LS00N NAND IC', 'components', 'Quad two-input NAND logic for digital circuit experiments.', ['Logic circuits', 'Arduino projects']),
  planned('cd4049', 'CD4049 logic IC', 'components', 'Inverting buffer IC for digital experiments.', ['Logic circuits', 'Buffer/inverter exercises']),
  planned('2n2222a', '2N2222A transistor', 'components', 'Small-signal NPN transistor for switching exercises.', ['Switching and amplifier exercises']),
  planned('2n3904', '2N3904 transistor', 'components', 'Small-signal NPN transistor for switching exercises.', ['Switching and amplifier exercises']),
  planned('tip122', 'TIP122 Darlington transistor', 'components', 'Darlington transistor for educational motor-driver circuits.', ['Motor driver exercises']),
  planned('irf3710', 'IRF3710 MOSFET', 'components', 'Power MOSFET for educational switching circuits.', ['Power switching exercises']),
  planned('7809-regulator', '7809 regulator', 'components', 'Educational 9 V regulator circuit.', ['9 V regulator exercises']),
  planned('l7805-regulator', 'L7805 regulator', 'components', 'Educational 5 V regulator circuit.', ['5 V regulator exercises']),
  planned('zener-5v1', '5.1 V Zener diode', 'components', '5.1 V Zener diode for regulator and protection exercises.', ['Regulator and protection exercises']),
  planned('capacitor-100u-16v', '100 µF 16 V electrolytic capacitor', 'components', 'Electrolytic capacitor with polarity and voltage-rating guidance.', ['Power filtering and timing exercises']),
  planned('ldr-5528', '5528 LDR', 'components', 'Light-dependent resistor for light-sensor circuits.', ['Light-sensor exercises']),
  planned('buzzer-5v', '5 V active buzzer', 'components', '5 V buzzer for audible indication.', ['Audio indication exercises']),
  planned('push-buttons', 'Push buttons', 'components', 'Momentary switch for controller and breadboard inputs.', ['Arduino inputs', 'Breadboard circuits']),
  planned('magnet-wire', 'Magnet wire', 'components', 'Insulated wire for coil and motor exercises.', ['Coil and motor exercises']),
  planned('heat-shrink', 'Heat-shrink tubing', 'components', 'Insulation and strain relief for cable-repair exercises.', ['Cable and repair exercises']),
];

const embeddedNames: [string, string, string][] = [
  ['arduino-uno-r3', 'Arduino Uno R3', 'ATmega328P behavioral pin map'],
  ['arduino-nano', 'Arduino Nano', 'Compact Arduino-compatible behavioral pin map'],
  ['arduino-mega-2560', 'Arduino Mega 2560', 'Expanded GPIO behavioral pin map'],
  ['arduino-leonardo', 'Arduino Leonardo', 'USB/native-pin behavioral map'],
  ['arduino-micro', 'Arduino Micro', 'Compact USB/native-pin behavioral map'],
  ['arduino-starter-kit', 'Arduino starter kit', 'Board plus generic starter components'],
  ['arduino-30-experiments', '30-experiment Arduino training kit', 'Exercise catalogue; no 30 prebuilt firmware models claimed'],
  ['arduino-tinyml', 'Arduino TinyML training kit', 'Exercise catalogue; no TinyML runtime claimed'],
  ['esp32-devkit', 'ESP32 development board', 'Generic 3.3 V ESP32 behavioral map'],
  ['wemos-d1-esp8266', 'WeMos D1 ESP8266', 'Generic ESP8266 behavioral map'],
  ['nodemcu-v3', 'ESP8266 NodeMCU V3', 'Generic NodeMCU behavioral map'],
  ['cp2102-module', 'CP2102 USB-to-TTL module', 'UART bridge behavioural model'],
  ['atmega328p-pu', 'ATmega328P-PU', 'Standalone microcontroller behavioural model'],
  ['arduino-ethernet-shield', 'Arduino Ethernet shield', 'Network peripheral catalogue model'],
  ['arduino-usb-host-shield', 'Arduino USB host shield', 'USB peripheral catalogue model'],
  ['mcp2515-can', 'MCP2515 CAN module', 'CAN peripheral catalogue model'],
];
const embedded: CatalogueEntry[] = embeddedNames.map(([id, name, note]) => item(
  id, name, 'embedded', id === 'arduino-uno-r3' ? 'behavioral' : 'planned',
  `${name} virtual development-board training. ${note}.`,
  id === 'arduino-uno-r3' ? ['Behavioral Arduino-like firmware', 'GPIO', 'Analog input', 'PWM', 'Serial monitor', 'Timers and transitions'] : ['Catalogue reference and board-identification guidance'],
  id === 'arduino-uno-r3' ? ['5 V logic behavioral supply', 'D0–D13', 'A0–A5', 'PWM pins 3, 5, 6, 9, 10, 11'] : ['Confirm exact board variant, voltage, pinout, and peripheral support'],
  ['LEDs', 'Buttons', 'Sensors', 'Displays', 'Motors'],
  id === 'arduino-uno-r3' ? ['Blink an LED', 'Read a button', 'Read a sensor', 'Generate PWM'] : ['Identify board pins and plan an exercise'],
  id === 'arduino-uno-r3' ? 'Behavioral Arduino-like interpreter, not AVR binary emulation. Supported functions are listed in the embedded lab.' : 'Catalogue placeholder; no firmware execution or board-specific peripheral simulation is claimed.',
  id === 'arduino-uno-r3' ? 'Generic Arduino Uno R3 educational pin map; verify the exact board revision and vendor documentation.' : plannedReference,
));

const sensorNames: [string, string, string][] = [
  ['hc-sr04', 'HC-SR04 ultrasonic sensor', 'Distance based on a virtual environmental distance control'],
  ['hc-sr501', 'HC-SR501 PIR motion sensor', 'Motion state based on a virtual occupancy control'],
  ['barometric-pressure', 'Digital barometric pressure sensor', 'Pressure based on a virtual environmental control'],
  ['dht11', 'DHT11 temperature and humidity sensor', 'Temperature and humidity based on environmental controls'],
  ['ds3231-rtc', 'DS3231 RTC', 'Virtual real-time clock peripheral'],
  ['i2c-lcd-16x2', '16×2 I2C LCD', 'Controller-generated text display'],
  ['oled-1-3', '1.3-inch OLED display', 'Controller-generated graphics/text display'],
  ['tm1637-display', 'TM1637 four-digit display', 'Controller-generated numeric display'],
  ['keypad-4x5', '4×5 matrix keypad', 'Virtual keypad input matrix'],
  ['rfid-1356', '13.56 MHz RFID reader', 'Simulated tag identification without RF hardware'],
  ['sim800l-gsm', 'SIM800L GSM module', 'Simulated cellular data; no external service'],
  ['micro-sd-module', 'Micro SD module', 'Simulated file storage'],
  ['load-cell-hx711', '1 kg load cell with HX711', 'Weight based on a virtual load control'],
  ['l298n-driver', 'L298N motor driver', 'Virtual motor-driver control'],
  ['dc-motor-3v', '3 V DC motor', 'Virtual motor speed/load response'],
  ['mg995-servo', 'MG995 servo', 'Virtual servo angle control'],
  ['dc-motor-24v', '24 V DC motor', 'Virtual high-voltage motor exercise; simulation only'],
  ['robot-chassis-4wd', '4WD robot chassis', 'Virtual four-wheel robot model'],
  ['robot-chassis-2wd', '2WD robot chassis', 'Virtual two-wheel robot model'],
  ['sensor-kit-37', '37-in-1 sensor kit', 'Catalogue grouping; individual models remain separately tracked'],
];
const sensors: CatalogueEntry[] = sensorNames.map(([id, name, note]) => item(
  id, name, 'sensors', id === 'dht11' || id === 'hc-sr04' ? 'behavioral' : 'planned', `${name}: ${note}.`,
  id === 'dht11' ? ['Environmental temperature/humidity input', 'Firmware sensor functions', 'Serial output'] : id === 'hc-sr04' ? ['Environmental distance input', 'Virtual distance function'] : ['Catalogue reference and module-identification guidance'],
  ['Confirm exact module variant and electrical limits'], ['Arduino Uno', 'ESP32', 'Breadboard circuits'],
  id === 'dht11' ? ['Read temperature and humidity from firmware'] : id === 'hc-sr04' ? ['Change distance and read the simulated result'] : ['Identify module pins and plan an exercise'],
  id === 'dht11' || id === 'hc-sr04' ? 'Behavioral environmental model, not a calibrated sensor or RF/ultrasonic physics model.' : 'Catalogue placeholder; no interactive sensor, display, motor, or peripheral simulation is claimed.',
  id === 'dht11' || id === 'hc-sr04' ? 'Generic educational module model; confirm manufacturer datasheet and wiring.' : plannedReference,
));

const power: CatalogueEntry[] = [
  planned('dc-adapter-12v2a', '12 V 2 A DC adapter', 'power', ['Low-voltage loads', 'Power experiments']),
  planned('buck-converter', 'Buck converter', 'power', ['Voltage reduction exercises']),
  planned('xl6009-boost', 'XL6009 boost converter', 'power', ['Voltage increase exercises']),
  planned('battery-holder-8aa', 'Eight-AA battery holder', 'power', ['Battery-powered circuits']),
  planned('tp4056-charger', 'TP4056 charging module', 'power', ['Educational battery charging exercises']),
  planned('battery-holder-18650', 'Three-slot 18650 battery holder', 'power', ['Battery-powered circuits']),
  item('isolated-bench-supply', 'Isolated current-limited DC bench supply', 'power', 'functional', 'Provide an isolated, current-limited educational DC source.', ['Voltage control', 'Current limit', 'Isolated output warning'], ['Existing bench-supply model; not a safety certification'], ['Breadboards', 'Circuit projects'], ['Set a safe low-voltage supply and measure a load'], 'Idealized source and current limit; not a certified isolated physical supply or mains-training qualification.', existingReference),
];

const computer: CatalogueEntry[] = [
  planned('desktop-motherboard', 'Desktop motherboard', 'computer', ['PC assembly and repair']),
  planned('cpu', 'CPU', 'computer', ['PC assembly and compatibility exercises']),
  planned('cpu-cooler', 'CPU cooler', 'computer', ['PC assembly exercises']),
  planned('ram', 'RAM', 'computer', ['Memory installation and compatibility exercises']),
  planned('ssd', 'SSD', 'computer', ['Storage installation exercises']),
  planned('psu-training-model', 'Power supply training model', 'computer', ['Low-voltage PC assembly training only']),
  planned('pc-case', 'PC case', 'computer', ['PC assembly and disassembly']),
  planned('motherboard-mounting', 'Motherboard mounting hardware', 'computer', ['PC assembly exercises']),
  planned('computer-cables', 'Computer cables', 'computer', ['PC assembly and connector identification']),
  planned('graphics-card', 'Graphics card', 'computer', ['PC assembly and compatibility exercises']),
  planned('server-hardware', 'Server hardware', 'computer', ['Server identification exercises']),
  planned('server-racks', 'Server racks', 'computer', ['Rack-layout exercises']),
  planned('rack-accessories', 'Rack installation accessories', 'computer', ['Rack installation exercises']),
  planned('pc-psu-tester', 'Computer PSU tester', 'computer', ['Simulated PSU diagnostics only']),
  planned('pc-diagnostic-instrument', 'PC diagnostic instruments', 'computer', ['Simulated boot-state diagnostics']),
];

const network: CatalogueEntry[] = [
  planned('rj45-crimping-tool', 'RJ45 crimping tool', 'network', ['Cable-making exercises']),
  planned('network-cable-tester', 'Network cable tester', 'network', ['Continuity and wire-map exercises']),
  planned('punch-down-tool', 'Punch-down tool', 'network', ['Cable termination exercises']),
  planned('ethernet-training-cables', 'Ethernet training cables', 'network', ['Cable identification exercises']),
  planned('rj45-connectors', 'RJ45 connectors', 'network', ['Cable-making exercises']),
  planned('managed-network-switch', 'Managed network switch hardware', 'network', ['Virtual port indicator exercises']),
  planned('router-hardware', 'Router hardware', 'network', ['Virtual port and link exercises']),
];

const instruments: CatalogueEntry[] = [
  item('instrument-dmm', 'Digital multimeter', 'instruments', 'functional', 'Place virtual probes and measure actual circuit behavior.', ['DC/AC voltage', 'DC current', 'Resistance', 'Continuity', 'Diode'], ['Educational ranges and warnings'], ['All solver-backed circuits'], ['Measure a divider and check continuity'], 'Idealized probes and educational uncertainty; not a calibrated instrument.', existingReference),
  item('instrument-scope', 'Oscilloscope', 'instruments', 'functional', 'Inspect simulated waveforms with channels, triggering, scales, cursors, and measurements.', ['Channels', 'Triggering', 'Time/voltage scales', 'Cursors', 'Waveform metrics'], ['Finite-timestep educational sampling'], ['Transient circuit signals'], ['Measure a generated waveform'], 'Idealized sampled signals; not a validated physical oscilloscope.', existingReference),
  item('instrument-generator', 'Function generator', 'instruments', 'functional', 'Generate simulated waveforms for circuit experiments.', ['Waveforms', 'Frequency', 'Amplitude', 'Offset'], ['Educational source parameters'], ['Solver-backed circuits'], ['Generate a sine wave and measure it'], 'Idealized signal source; not a calibrated arbitrary waveform generator.', existingReference),
  item('instrument-logic', 'Logic analyzer', 'instruments', 'functional', 'Display thresholded digital transitions from transient solver data.', ['Channel selection', 'Threshold', 'CSV export'], ['Four displayed educational channels'], ['Digital and PWM signals'], ['Capture a logic transition'], 'Not the requested 24 MHz eight-channel hardware variant.', existingReference),
  item('instrument-power', 'DC power supply', 'instruments', 'functional', 'Set an educational DC source and current limit.', ['Voltage', 'Current limit', 'Isolation warning'], ['Low-voltage educational model'], ['Circuit projects and breadboards'], ['Power a low-voltage LED circuit'], 'Not a certified isolated physical bench supply.', existingReference),
  item('instrument-microscope', 'Inspection microscope', 'instruments', 'behavioral', 'Magnify actual vector component and joint representations.', ['Zoom', 'Component inspection'], ['Virtual magnification'], ['Circuit boards'], ['Inspect solder joints'], 'Simplified vector magnification only.'),
  item('instrument-tester', 'Component tester', 'instruments', 'functional', 'Run non-destructive educational component tests.', ['Continuity', 'Junction test', 'Impedance', 'Operating point'], ['Copied-circuit test measurements'], ['Existing circuit components'], ['Test a resistor or diode'], 'Plausible educational results are not manufacturer validation.', existingReference),
];

export const CATALOGUE: CatalogueEntry[] = [...tools, ...breadboards, ...embedded, ...sensors, ...power, ...computer, ...network, ...instruments];

export const PROFESSIONAL_PATHWAYS = [
  { id: 'basic-electronics', name: 'Basic electronics', status: 'existing' as const, note: 'Existing DC and measurement lessons can support this pathway.' },
  { id: 'breadboard-construction', name: 'Breadboard circuit construction', status: 'behavioral' as const, note: 'New breadboard workspace; exercises are being verified.' },
  { id: 'multimeter-operation', name: 'Multimeter operation', status: 'existing' as const, note: 'Existing solver-backed multimeter lessons.' },
  { id: 'soldering-desoldering', name: 'Soldering and desoldering', status: 'behavioral' as const, note: 'Existing soldering plus new desoldering tool workflow.' },
  { id: 'arduino-programming', name: 'Arduino programming', status: 'behavioral' as const, note: 'Behavioral firmware exercises; not binary emulation.' },
  { id: 'esp32-embedded', name: 'ESP32 and embedded electronics', status: 'planned' as const, note: 'Catalogue and pin-map planning only.' },
  { id: 'sensors-displays', name: 'Sensors and displays', status: 'behavioral' as const, note: 'DHT11/HC-SR04 behavioral inputs work; displays and remaining modules are planned.' },
  { id: 'motor-control', name: 'Motor control', status: 'planned' as const, note: 'Catalogue planning only.' },
  { id: 'power-electronics', name: 'Power electronics', status: 'planned' as const, note: 'Catalogue planning and safety boundaries.' },
  { id: 'computer-repair', name: 'Computer assembly and repair', status: 'planned' as const, note: 'Catalogue planning only.' },
  { id: 'cable-construction', name: 'Cable construction', status: 'planned' as const, note: 'Catalogue planning only.' },
  { id: 'advanced-diagnosis', name: 'Advanced circuit diagnosis', status: 'existing' as const, note: 'Existing repair missions and diagnosis tools.' },
];

export function catalogueCounts(): Record<CatalogueStatus, number> {
  return CATALOGUE.reduce((counts, entry) => ({ ...counts, [entry.status]: counts[entry.status] + 1 }), { functional: 0, behavioral: 0, planned: 0 } as Record<CatalogueStatus, number>);
}
