import { BOARD_PROFILES, type BoardId } from './boards';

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
  /** Concrete unit/browser evidence for non-planned entries; planned entries are audit-only. */
  verification: string;
  /** Generic model/image description; no manufacturer image or exact variant is implied. */
  model: string;
}

const existingReference = 'Existing Electronics Master Lab solver/instrument implementation; idealized educational model.';
const plannedReference = 'Learner specification; exact variant and manufacturer datasheet must be confirmed before assigning physical limits.';

const verificationByCategory: Partial<Record<CatalogueCategory, string>> = {
  tools: 'src/lab/rework.test.ts, src/lab/thermal.test.ts, and tests/browser/rework.spec.ts / thermal-rework.spec.ts (tool state, interlocks, thermal behavior, and solver workflows)',
  breadboards: 'src/lab/breadboard.test.ts and tests/browser/professional-lab.spec.ts (hole nets, placement, and measurements)',
  embedded: 'src/lab/boards.test.ts and src/lab/firmware.test.ts (all declared profiles, aliases, ADC limits, and rejected pins)',
  sensors: 'src/lab/models.test.ts and tests/browser/component-drills.spec.ts (peripheral state and numerical readouts)',
  power: 'src/lab/models.test.ts (headroom, load, duty, efficiency, and power-balance equations)',
  computer: 'src/lab/models.test.ts and tests/browser/component-drills.spec.ts (compatibility and simulated POST gate)',
  network: 'src/lab/models.test.ts and tests/browser/component-drills.spec.ts (solver continuity and wire-state repair)',
  instruments: 'src/sim/*.test.ts and tests/browser/instruments.spec.ts (existing instrument workflows)',
};
const verificationById: Record<string, string> = {
  'network-cable-tester': 'src/lab/cableTester.test.ts and tests/browser/cable-tester.spec.ts (continuity readings, far-end map, crimp inspection, classification, and persistence)',
  'logic-24mhz-8ch': 'tests/browser/instruments.spec.ts (eight-channel initialization and thresholded CSV contents)',
  'mb102-power-module': 'src/lab/models.test.ts and tests/browser/component-drills.spec.ts (MB102 headroom and load-current equation)',
  'dt830b-meter': 'src/lab/rework.test.ts and tests/browser/rework.spec.ts (solver readings and OL evidence)',
  'hc-sr04': 'src/lab/firmware.test.ts (environmental distance input and serial readout)',
  dht11: 'src/lab/firmware.test.ts (temperature/humidity input and serial readout)',
  'isolated-bench-supply': 'src/sim/solver.test.ts, src/components/instruments/Sources.tsx, and tests/browser/instruments.spec.ts (real source/current-limit state; no isolation claim)',
  'kada-878d': 'src/lab/thermal.test.ts and tests/browser/thermal-rework.spec.ts (hot-air removal/reflow, cooling, safety, and existing-mission verification)',
  'station-8586': 'src/lab/thermal.test.ts and tests/browser/thermal-rework.spec.ts (iron/solder-feed workflow, thermal response, and existing-mission verification)',
  'inspection-microscope': 'src/lab/thermal.test.ts and tests/browser/thermal-rework.spec.ts (zoom/focus inspection evidence and mission integration)',
  'instrument-dmm': 'src/sim/measurements.test.ts and tests/browser/instruments.spec.ts',
  'instrument-scope': 'src/sim/scope.test.ts and tests/browser/instruments.spec.ts',
  'instrument-generator': 'src/sim/frequency.test.ts and tests/browser/instruments.spec.ts',
  'instrument-logic': 'tests/browser/instruments.spec.ts (eight-channel initialization and thresholded CSV)',
  'instrument-power': 'tests/browser/instruments.spec.ts (bench supply controls and solver state)',
  'instrument-tester': 'src/sim/measurements.test.ts and tests/browser/instruments.spec.ts',
  '2n2222a': 'src/lab/switchStage.test.ts and src/lab/SwitchDrill.tsx via tests/browser/switch-drill.spec.ts (saturation, active-region gain with Early effect, cutoff, and base-current challenge)',
  '2n3904': 'src/lab/switchStage.test.ts and tests/browser/switch-drill.spec.ts (preset selection, saturation, and gain-dependent base current)',
  irf3710: 'src/lab/switchStage.test.ts and tests/browser/switch-drill.spec.ts (gate divider, cutoff, ohmic and constant-current regions)',
  'push-buttons': 'src/lab/switchStage.test.ts and tests/browser/switch-drill.spec.ts (pressed and released states, pull-down, and off readout)',
  'instrument-microscope': 'src/lab/microscope.test.ts and tests/browser/microscope.spec.ts (optics thresholds, labelling, evidence, persistence, and repair-board links)',
};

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
  const verification = status === 'planned' ? 'Catalogue-only audit: status and limitations are tested; no interactive completion is claimed.' : verificationById[id] ?? verificationByCategory[category] ?? 'Verification reference required before release.';
  return { id, name, category, status, purpose, supportedFunctions, parameters, compatibleComponents, exampleExercises, simulationLimitations, modelReference, verification, model: status === 'planned' ? `Generic ${category} catalogue model; exact variant unconfirmed` : `Interactive ${category} educational model` };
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
  item('screwdriver-31', '31-in-1 screwdriver set', 'tools', 'behavioral', 'Select the 31-in-1 set and exercise bit matching; the mission rejects it for the PH1 enclosure screw.', ['Set and bit selection', 'Wrong-tool rejection'], ['Virtual bit sizes; no physical torque claim'], ['Computer cases', 'Mouse enclosures', 'Small device enclosures'], ['Select a set/bit and observe why the mission requires the 115-in-1 PH1 combination'], 'Simplified selection and mission rejection only; screw removal/refitting is not a complete 31-in-1 workflow and no torque, stripping, or real-fastener model is claimed.'),
  item('screwdriver-115', '115-in-1 precision screwdriver set', 'tools', 'behavioral', 'Handle small precision fasteners in device repair training.', ['Precision bit selection', 'Small screw removal'], ['Virtual bit sizes'], ['Computer mouse', 'Small electronics enclosures'], ['Inspect and open a precision enclosure'], 'No physical torque, wear, or fastener manufacturing model.'),
  item('helping-hands', 'Electronics clamp and helping hands', 'tools', 'behavioral', 'Toggle a virtual helping-hands clamp required by the rework safety interlock.', ['Clamp toggle', 'Rework safety interlock'], ['Virtual clamping state only'], ['Arduino rework mission'], ['Enable helping hands before desoldering or soldering'], 'No mechanical stability, grip, or physics simulation.'),
  item('dt830b-meter', 'DT-830B-style digital multimeter', 'tools', 'functional', 'Measure solver-backed DC voltage/current, resistance, continuity, and diode behavior in the rework mission and existing instrument bench.', ['A/B probes', 'DC voltage', 'DC current', 'Resistance', 'Continuity', 'Diode test'], ['Educational ranges and warnings; not a calibrated DT-830B'], ['Existing circuit projects', 'Breadboard circuits'], ['Measure a loaded divider', 'Check continuity'], 'Ideal probes and educational uncertainty; not a manufacturer-specific meter model or calibrated AC meter.', existingReference),
  item('logic-24mhz-8ch', '8-channel logic analyzer (24 MHz hardware label unvalidated)', 'tools', 'behavioral', 'Capture thresholded digital transitions from available transient-circuit signals and export them as CSV.', ['Eight selectable educational channels', 'Thresholding', 'CSV export'], ['Up to eight channels from the available transient signals; no validated 24 MHz sample rate'], ['Simulated digital signals'], ['Capture a PWM or logic signal', 'Export thresholded channel data'], 'Educational display and CSV only. The original 24 MHz hardware label is not a validated sample-rate, bandwidth, or manufacturer claim; no controller-specific capture is claimed.', 'Existing transient-signal analyzer in src/components/instruments/AdditionalInstruments.tsx; idealized educational sampling.'),
  item('esd15-tweezers', 'ESD-15 precision tweezers', 'tools', 'behavioral', 'Select tweezers and place a known-good replacement J2 link after the mission joint is desoldered.', ['Tool selection', 'Two-pad replacement placement'], ['Virtual mission placement only'], ['Arduino rework mission'], ['Place the replacement across the two J2 pads'], 'No general component picker, grip force, or component-damage model.'),
  item('soldering-iron', 'Electric soldering iron', 'tools', 'behavioral', 'Reflow the replacement J2 joint after placement and the mission safety checks; existing repair missions also support joint reflow.', ['Joint reflow', 'Power-isolated workflow'], ['Educational 300–360 °C mission setting'], ['Arduino rework mission', 'Existing repair missions'], ['Reflow the replacement J2 joint'], 'No heat transfer, solder alloy, or general component-installation physics.', existingReference),
  item('solder-wire-08', '0.8 mm solder wire', 'tools', 'behavioral', 'Provide the required solder-feed selection for the virtual J2 joint-reflow workflow.', ['Solder feed selection', 'Joint reflow input'], ['0.8 mm is a catalogue label, not a measured feed rate'], ['Soldering iron', 'Rework station'], ['Feed solder and reflow the J2 joint'], 'No solder mass, alloy, or wetting physics.'),
  item('desoldering-pump', 'Desoldering pump', 'tools', 'behavioral', 'Remove the mission J2 link after diagnosis and the safety interlocks; place a separate replacement with tweezers.', ['Desolder J2', 'Replacement placement'], ['Virtual discrete connection state'], ['Arduino rework mission', 'Existing repair missions'], ['Open J2 and place a replacement'], 'Connection removal is discrete; no molten-solder fluid dynamics or general joint restoration.'),
  item('kada-878d', 'KADA 878D++ rework station', 'tools', 'behavioral', 'Run a guided broken-joint repair with hot-air desoldering/reflow, temperature and airflow controls, cooling, and microscope evidence on an existing repair mission.', ['Hot-air temperature setpoint', 'Airflow and nozzle-distance controls', 'Deterministic heating/cooling pulses', 'Hot-air desoldering and reflow', 'Separate soldering-iron controls'], ['Declared exercise envelopes only; not manufacturer ratings'], ['Existing low-voltage repair missions'], ['Repair the mouse indicator joint', 'Inspect, desolder, replace, reflow, cool, and verify'], 'Simplified first-order thermal behavior and vector PCB geometry. No manufacturer calibration, physical convection, solder wetting, fume, ESD, component-damage, or hardware-validation claim.', 'Educational station model in src/lab/thermal.ts; confirm exact station and solder manufacturer datasheets before physical use.'),
  item('station-8586', '8586 hot-air and soldering station', 'tools', 'behavioral', 'Run a second guided station workflow with distinct thermal response, hot-air controls, iron temperature, solder feed, and safe replacement handling.', ['Hot-air and airflow controls', 'Iron temperature and solder feed', 'Cooling and handling interlocks', 'Failed-LED replacement mission'], ['Declared exercise envelopes only; not manufacturer ratings'], ['Existing low-voltage repair missions'], ['Replace the failed LED lamp component', 'Heat, solder, cool, restore power, and verify'], 'Behavioral station model only. The 8586 label does not imply validated manufacturer specifications, physical thermal dynamics, optical inspection, or repair qualification.', 'Educational station model in src/lab/thermal.ts; confirm exact station and solder manufacturer datasheets before physical use.'),
  item('esd-mat-strap', 'ESD mat and wrist strap', 'tools', 'behavioral', 'Enable a visible ESD-safe workstate and soldering interlock.', ['Mat toggle', 'Wrist-strap toggle', 'Safety interlock'], ['Virtual safety state'], ['All bench tools'], ['Enable ESD protection before soldering'], 'A training interlock only; it does not certify physical ESD protection.'),
  item('heat-resistant-mat', 'Heat-resistant work mat', 'tools', 'behavioral', 'Toggle the virtual heat-mat checklist item required before mission desoldering and soldering.', ['Heat-mat toggle', 'Rework safety interlock'], ['Virtual safety state only'], ['Arduino rework mission'], ['Enable the heat mat before rework'], 'No tool-placement, heat-transfer, or heat-resistance certification model.'),
  item('fume-extractor', 'Fume extractor', 'tools', 'behavioral', 'Toggle the virtual extraction checklist item required before mission desoldering and soldering.', ['Extraction toggle', 'Rework safety interlock'], ['Virtual safety state only'], ['Arduino rework mission'], ['Enable extraction before rework'], 'No fan, airflow, fume, or air-quality measurement model.'),
  item('inspection-microscope', 'Inspection microscope', 'tools', 'behavioral', 'Use zoom and focus controls to record cold-joint or open-component evidence in the Arduino and thermal repair missions.', ['Zoom control', 'Focus window', 'Mission-specific inspection evidence'], ['Simulated optical controls; no calibrated magnification'], ['Arduino rework mission', 'Hot-air repair missions'], ['Inspect the highlighted target before rework'], 'Simplified visual evidence and focus/zoom interlocks only; no optical physics, manufacturer inspection model, or physical defect detection.', 'Inspection model in src/lab/rework.ts and src/lab/thermal.ts; original vector scene artwork.'),
];

const breadboards: CatalogueEntry[] = [
  item('breadboard-830', '830-point breadboard', 'breadboards', 'behavioral', 'Build circuits with real internal row and rail connections.', ['830-point model', 'Row/rail nets', 'Jumper wires', 'Solver conversion'], ['63 terminal rows and four simplified continuous rails'], ['Resistors', 'LEDs', 'ICs', 'Jumpers', 'Power sources'], ['Build and measure an LED circuit'], 'Simplified continuous rails and terminal geometry; not a manufacturing drawing.', existingReference),
  item('breadboard-400', '400-point breadboard', 'breadboards', 'behavioral', 'Build smaller circuits with actual internal connections.', ['400-point model', 'Row/rail nets', 'Jumper wires'], ['30 terminal rows and four simplified continuous rails'], ['Small circuits', 'Jumpers', 'LEDs'], ['Build a compact divider'], 'Simplified continuous rails and terminal geometry.', existingReference),
  item('mb102-power-module', 'MB102-style 3.3 V / 5 V breadboard power module', 'breadboards', 'behavioral', 'Explore input headroom and a simplified regulated-output exercise.', ['3.3 V or 5 V selection', 'Input-headroom check', 'Load-current calculation'], ['Educational 0.7 V dropout; no vendor regulation curve'], ['Breadboards', 'Low-voltage power sources'], ['Select 5 V output and inspect insufficient-headroom behavior'], 'Generic MB102-style behavioral transfer only; not a validated MB102, regulator IC, thermal, or physical breadboard-power model.', 'Educational equation in src/lab/models.ts; confirm the exact module and regulator datasheet for hardware.'),
  planned('jumper-mm', 'Male-to-male jumper wires', 'breadboards', ['Breadboards', 'Components']),
  planned('jumper-mf', 'Male-to-female jumper wires', 'breadboards', ['Breadboards', 'Development boards']),
];

const components: CatalogueEntry[] = [
  planned('dc-connectors', 'DC connectors and sockets', 'components', 'Jumper and DC power connectors for breadboard and development-board circuits.', ['Power modules', 'Development boards']),
  planned('arduino-component-kit', 'General Arduino component kit', 'components', 'Starter components for Arduino learning projects.', ['Arduino boards', 'Sensors', 'Displays']),
  planned('sn74ls00n', 'SN74LS00N NAND IC', 'components', 'Quad two-input NAND logic for digital circuit experiments.', ['Logic circuits', 'Arduino projects']),
  planned('cd4049', 'CD4049 logic IC', 'components', 'Inverting buffer IC for digital experiments.', ['Logic circuits', 'Buffer/inverter exercises']),
  item('2n2222a', '2N2222A transistor', 'components', 'behavioral', 'Small-signal NPN transistor in the switching drill, shown as a generic NPN preset.', ['Generic NPN switch preset (gain 150)', 'Saturation and off-region readout', 'Base-current design challenge'], ['Preset gain 150, saturation 0.2 V, Early voltage 100 V'], ['Switching drill load stage'], ['Fully switch a 100 Ω load with the base resistor'], 'Generic bipolar preset; not the 2N2222A datasheet. Gain is fixed, and package, temperature, storage charge, and ratings are not modeled.', 'Educational preset in src/lab/switchStage.ts; confirm the exact device datasheet before any hardware use.'),
  item('2n3904', '2N3904 transistor', 'components', 'behavioral', 'Small-signal NPN transistor in the switching drill, shown as a generic NPN preset with a different gain.', ['Generic NPN switch preset (gain 100)', 'Saturation and off-region readout'], ['Preset gain 100, saturation 0.2 V, Early voltage 100 V'], ['Switching drill load stage'], ['Compare the base current needed by the 2N3904 and 2N2222A presets'], 'Generic bipolar preset; not the 2N3904 datasheet. Gain is fixed, and package, temperature, storage charge, and ratings are not modeled.', 'Educational preset in src/lab/switchStage.ts; confirm the exact device datasheet before any hardware use.'),
  planned('tip122', 'TIP122 Darlington transistor', 'components', 'Darlington transistor for educational motor-driver circuits.', ['Motor driver exercises']),
  item('irf3710', 'IRF3710 MOSFET', 'components', 'behavioral', 'Power MOSFET in the switching drill, shown as a generic N-channel square-law preset.', ['Generic N-channel preset', 'Gate-divider readout', 'Off, ohmic, and constant-current regions'], ['Preset threshold 2 V, transconductance 20 mA/V²'], ['Switching drill load stage'], ['Turn on a 100 Ω load from a 5 V gate drive'], 'Generic square-law preset; not the IRF3710 datasheet. RDS(on), gate charge, switching speed, body diode, and thermal limits are not modeled.', 'Educational preset in src/lab/switchStage.ts; confirm the exact device datasheet before any hardware use.'),
  planned('7809-regulator', '7809 regulator', 'components', 'Educational 9 V regulator circuit.', ['9 V regulator exercises']),
  planned('l7805-regulator', 'L7805 regulator', 'components', 'Educational 5 V regulator circuit.', ['5 V regulator exercises']),
  planned('zener-5v1', '5.1 V Zener diode', 'components', '5.1 V Zener diode for regulator and protection exercises.', ['Regulator and protection exercises']),
  planned('capacitor-100u-16v', '100 µF 16 V electrolytic capacitor', 'components', 'Electrolytic capacitor with polarity and voltage-rating guidance.', ['Power filtering and timing exercises']),
  planned('ldr-5528', '5528 LDR', 'components', 'Light-dependent resistor for light-sensor circuits.', ['Light-sensor exercises']),
  planned('buzzer-5v', '5 V active buzzer', 'components', '5 V buzzer for audible indication.', ['Audio indication exercises']),
  item('push-buttons', 'Push buttons', 'components', 'behavioral', 'Momentary push button in the switching drill: pressed closes the drive path, and released lets the pull-down hold the control terminal low.', ['Pressed and released contact state', 'Pull-down behavior'], ['Closed contact resistance 0.05 Ω; open contact is ideal'], ['Switching drill', 'Breadboard circuits'], ['Press the button and observe the load switch on and off'], 'No contact bounce, debounce, mechanical life, or actuation force is modeled. The contact is an ideal closed or open switch with finite closed resistance.'),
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
const embeddedBoardIds: Record<string, BoardId> = {
  'arduino-uno-r3': 'uno', 'arduino-nano': 'nano', 'arduino-mega-2560': 'mega',
  'arduino-leonardo': 'leonardo', 'arduino-micro': 'micro', 'esp32-devkit': 'esp32',
  'wemos-d1-esp8266': 'wemos', 'nodemcu-v3': 'nodemcu',
};
const embedded: CatalogueEntry[] = embeddedNames.map(([id, name, note]) => {
  const profile = embeddedBoardIds[id] ? BOARD_PROFILES[embeddedBoardIds[id]] : null;
  return item(
    id, name, 'embedded', profile ? 'behavioral' : 'planned',
    `${name} virtual development-board training. ${note}.`,
    profile ? ['Behavioral Arduino-like firmware', `${profile.digitalPins.length} declared digital pins`, `${profile.analogPins.length} declared analog aliases`, 'PWM and serial output', 'Unsupported-pin rejection'] : ['Catalogue reference and board-identification guidance'],
    profile ? [`${profile.logicVoltage}`, `${profile.adcBits}-bit educational ADC`, `PWM: ${profile.pwmPins.join(', ')}`] : ['Confirm exact board variant, voltage, pinout, and peripheral support'],
    ['LEDs', 'Buttons', 'Sensors', 'Displays', 'Motors'],
    profile ? ['Select this board profile in the firmware workbench', 'Run a supported GPIO/PWM example', 'Check an unsupported pin error'] : ['Identify board pins and plan an exercise'],
    profile ? `${profile.limitations} ${profile.reference}` : 'Catalogue placeholder; no firmware execution or board-specific peripheral simulation is claimed.',
    profile ? profile.reference : plannedReference,
  );
});

const sensorNames: [string, string, string][] = [
  ['hc-sr04', 'HC-SR04 ultrasonic sensor', 'Distance based on a virtual environmental distance control'],
  ['hc-sr501', 'HC-SR501 PIR motion sensor', 'Motion state based on a virtual occupancy control'],
  ['barometric-pressure', 'Digital barometric pressure sensor', 'Catalogue reference only; no interactive pressure input or sensor transfer function'],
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
  ['l298n-driver', 'Generic motor driver (L298N variant unvalidated)', 'Generic enable/PWM control for a solver-backed DC motor; exact L298N behavior is planned'],
  ['dc-motor-3v', '3 V DC motor', 'Virtual motor speed/load response'],
  ['mg995-servo', 'MG995 servo', 'Virtual servo angle control'],
  ['dc-motor-24v', '24 V DC motor', 'Virtual high-voltage motor exercise; simulation only'],
  ['robot-chassis-4wd', '4WD robot chassis', 'Virtual four-wheel robot model'],
  ['robot-chassis-2wd', '2WD robot chassis', 'Virtual two-wheel robot model'],
  ['sensor-kit-37', '37-in-1 sensor kit', 'Catalogue grouping; individual models remain separately tracked'],
];
const behavioralSensors = new Set(['hc-sr04', 'hc-sr501', 'dht11', 'ds3231-rtc', 'i2c-lcd-16x2', 'oled-1-3', 'tm1637-display', 'keypad-4x5', 'rfid-1356', 'sim800l-gsm', 'micro-sd-module', 'load-cell-hx711', 'l298n-driver', 'dc-motor-3v', 'dc-motor-24v']);
const sensors: CatalogueEntry[] = sensorNames.map(([id, name, note]) => {
  const behavioral = behavioralSensors.has(id);
  const functions = id === 'dht11' ? ['Environmental temperature/humidity input', 'Firmware sensor functions', 'Serial output']
    : id === 'hc-sr04' ? ['Environmental distance input', 'Virtual distance function']
      : behavioral ? ['Selectable peripheral state', 'Educational readout or solver-backed motor behavior', 'Offline limitation notice'] : ['Catalogue reference and module-identification guidance'];
  return item(
    id, name, 'sensors', behavioral ? 'behavioral' : 'planned', `${name}: ${note}.`, functions,
    behavioral ? ['Educational input ranges; confirm exact module variant and electrical limits'] : ['Confirm exact module variant and electrical limits'], ['Arduino Uno', 'ESP32', 'Breadboard circuits'],
    behavioral ? ['Open Component drills → Sensor & display peripherals', 'Change the input and inspect the behavioral output'] : ['Identify module pins and plan an exercise'],
    behavioral ? (id === 'dht11' || id === 'hc-sr04' ? 'Behavioral environmental model, not a calibrated sensor or RF/ultrasonic physics model. No vendor protocol or external service is claimed.' : 'Explicit educational model only. No calibrated sensor, RF/ultrasonic physics, vendor protocol, external service, physical card, or manufacturer-specific motor/driver fidelity is claimed.') : 'Catalogue placeholder; no interactive sensor, display, motor, or peripheral simulation is claimed.',
    behavioral ? 'Generic educational module model in src/lab/models.ts and ComponentDrills.tsx; confirm manufacturer datasheet and wiring.' : plannedReference,
  );
});

const power: CatalogueEntry[] = [
  planned('dc-adapter-12v2a', '12 V 2 A DC adapter', 'power', ['Low-voltage loads', 'Power experiments']),
  item('buck-converter', 'Generic buck converter', 'power', 'behavioral', 'Explore an open-loop educational voltage-reduction transfer.', ['Input voltage', 'Duty cycle', 'Load resistance', 'Efficiency estimate', 'Input/output current'], ['Idealized duty × input; user-selected efficiency; no ripple or regulation loop'], ['Low-voltage loads', 'Breadboard power exercises'], ['Set 12 V input and 0.5 duty; inspect 6 V output'], 'Generic equation only; not an XL6009, manufacturer converter, thermal model, or regulated power design.', 'Educational equation in src/lab/models.ts; confirm the exact converter datasheet for hardware.'),
  item('xl6009-boost', 'XL6009-style boost converter', 'power', 'behavioral', 'Explore an explicitly simplified educational voltage-increase transfer.', ['Input voltage', 'Duty cycle', 'Load resistance', 'Efficiency estimate', '24 V display cap'], ['Idealized boost transfer with efficiency and output cap; no switching dynamics'], ['Low-voltage loads', 'Breadboard power exercises'], ['Set 5 V input and inspect the calculated output'], 'Generic XL6009-style label only; no validated XL6009 regulation, inductor, ripple, thermal, or manufacturer model.', 'Educational equation in src/lab/models.ts; confirm the exact converter datasheet for hardware.'),
  planned('battery-holder-8aa', 'Eight-AA battery holder', 'power', ['Battery-powered circuits']),
  planned('tp4056-charger', 'TP4056 charging module', 'power', ['Educational battery charging exercises']),
  planned('battery-holder-18650', 'Three-slot 18650 battery holder', 'power', ['Battery-powered circuits']),
  item('isolated-bench-supply', 'Educational current-limited DC bench supply', 'power', 'functional', 'Provide a current-limited educational DC source with an output-enable control.', ['Voltage control', 'Current limit', 'Output enable'], ['Existing low-voltage bench-supply model; no physical isolation claim'], ['Breadboards', 'Circuit projects'], ['Set a safe low-voltage supply and measure a load'], 'Idealized source and current limit; not a certified isolated physical supply or mains-training qualification.', existingReference),
];

const computer: CatalogueEntry[] = [
  planned('desktop-motherboard', 'Desktop motherboard', 'computer', ['PC assembly and repair']),
  planned('cpu', 'CPU', 'computer', ['PC assembly and compatibility exercises']),
  planned('cpu-cooler', 'CPU cooler', 'computer', ['PC assembly exercises']),
  planned('ram', 'RAM', 'computer', ['Memory installation and compatibility exercises']),
  planned('ssd', 'SSD', 'computer', ['Storage installation exercises']),
  planned('psu-training-model', 'Power supply training model', 'computer', ['Low-voltage PC assembly training only']),
  planned('pc-case', 'PC case', 'computer', ['PC assembly and disassembly']),
  item('pc-assembly-compatibility', 'PC assembly compatibility bench', 'computer', 'behavioral', 'Select generic motherboard, CPU, memory, cooler, case, PSU, graphics, and storage options and receive compatibility feedback.', ['Socket and memory checks', 'Form-factor and cooler-clearance checks', 'Educational power budget', 'Simulated POST gate'], ['Generic AM4/ATX/ITX exercise options; no physical assembly or BIOS execution'], ['Generic PC assembly learners'], ['Resolve a DDR5 mismatch and a low-wattage PSU selection, then verify simulated POST'], 'Compatibility rules are intentionally simplified. Individual component catalogue entries remain planned; no hardware boot, physical assembly, or PSU qualification is claimed.', 'Compatibility rules and tests in src/lab/models.ts and ComponentDrills.tsx.'),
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
  item('network-cable-tester', 'Network cable tester (two-unit wire map)', 'network', 'behavioral', 'Test continuity and the far-end wire map for eight RJ45 wires, inspect crimps, and classify open, uncrimped, miswired, or pass states on training cables.', ['Continuity readings', 'Far-end pin map', 'Visual crimp inspection', 'Classification report'], ['Solver-backed continuity; no length, crosstalk, PoE, or link-speed measurement'], ['RJ45 training cables', 'Eight-wire cable assemblies'], ['Find the open wire on Cable A', 'Separate an uncrimped wire from an open wire on Cable C'], 'Training instrument only: continuity uses the RJ45 behavioral solver model and the wire map is a declared destination list. No TIA/IEC conformance, cable length, crosstalk, PoE, link speed, or certified tester behavior is claimed.', 'Educational wire-map model in src/lab/cableTester.ts with the existing RJ45 continuity model in src/lab/models.ts.'),
  planned('punch-down-tool', 'Punch-down tool', 'network', ['Cable termination exercises']),
  planned('ethernet-training-cables', 'Ethernet training cables', 'network', ['Cable identification exercises']),
  item('rj45-continuity-repair', 'RJ45 continuity and wire-map repair drill', 'network', 'behavioral', 'Inspect eight T568B-style wire destinations, open faults, and crimp state, then measure and repair the actual wire state.', ['Eight wire destinations', 'Solver-backed continuity', 'Open/crimp state', 'Repair and verification'], ['Idealized low-resistance continuity; no physical cable certification'], ['RJ45 cable learners'], ['Find four mismapped/open faults and repair them', 'Verify all eight continuity checks'], 'Educational wire-map exercise only; no physical crimping, network link, or cable qualification.', 'Cable state, solver measurement, and tests in src/lab/models.ts and ComponentDrills.tsx.'),
  planned('rj45-connectors', 'RJ45 connectors', 'network', ['Cable-making exercises']),
  planned('managed-network-switch', 'Managed network switch hardware', 'network', ['Virtual port indicator exercises']),
  planned('router-hardware', 'Router hardware', 'network', ['Virtual port and link exercises']),
];

const instruments: CatalogueEntry[] = [
  item('instrument-dmm', 'Digital multimeter', 'instruments', 'functional', 'Place virtual probes and measure actual circuit behavior.', ['DC/AC voltage', 'DC current', 'Resistance', 'Continuity', 'Diode'], ['Educational ranges and warnings'], ['All solver-backed circuits'], ['Measure a divider and check continuity'], 'Idealized probes and educational uncertainty; not a calibrated instrument.', existingReference),
  item('instrument-scope', 'Oscilloscope', 'instruments', 'functional', 'Inspect simulated waveforms with channels, triggering, scales, cursors, and measurements.', ['Channels', 'Triggering', 'Time/voltage scales', 'Cursors', 'Waveform metrics'], ['Finite-timestep educational sampling'], ['Transient circuit signals'], ['Measure a generated waveform'], 'Idealized sampled signals; not a validated physical oscilloscope.', existingReference),
  item('instrument-generator', 'Function generator', 'instruments', 'functional', 'Generate simulated waveforms for circuit experiments.', ['Waveforms', 'Frequency', 'Amplitude', 'Offset'], ['Educational source parameters'], ['Solver-backed circuits'], ['Generate a sine wave and measure it'], 'Idealized signal source; not a calibrated arbitrary waveform generator.', existingReference),
  item('instrument-logic', 'Logic analyzer', 'instruments', 'functional', 'Display thresholded digital transitions from transient solver data.', ['Up to eight selectable educational channels', 'Threshold', 'CSV export'], ['Finite transient sample set; no validated 24 MHz sample rate'], ['Digital and PWM signals'], ['Capture a logic transition', 'Export thresholded channel data'], 'Educational analyzer only; the 24 MHz hardware sample-rate claim is withheld.', 'Existing transient-signal analyzer in src/components/instruments/AdditionalInstruments.tsx; idealized sampling.'),
  item('instrument-power', 'DC power supply', 'instruments', 'functional', 'Set an educational DC source, output enable, and current limit.', ['Voltage', 'Current limit', 'Output enable'], ['Low-voltage educational model; no physical isolation claim'], ['Circuit projects and breadboards'], ['Power a low-voltage LED circuit'], 'Not a certified isolated physical bench supply.', existingReference),
  item('instrument-microscope', 'Inspection microscope (standalone bench)', 'instruments', 'behavioral', 'Pan, zoom, focus, and light a simplified board; examine sites, label visible findings, and capture evidence frames. Electrical-only faults are flagged for measurement.', ['Pan and zoom', 'Focus window with blur', 'Ring, coaxial, and raking light', 'Intensity control', 'Site examination and labelling', 'Evidence capture and export'], ['Simulated optical controls; no calibrated magnification, working distance, or depth of field'], ['Repair-mission boards', 'Guided sample boards'], ['Find a cold joint with raking light', 'Capture evidence for a tombstoned part'], 'Simplified vector artwork and declared visibility thresholds only. No calibrated optics, lens quality, true depth of field, flux, solder metallurgy, or physical defect detection; electrical faults cannot be confirmed optically.', 'Educational optical model in src/lab/microscope.ts; original vector artwork in src/lab/MicroscopeScene.tsx.'),
  item('instrument-tester', 'Component tester', 'instruments', 'functional', 'Run non-destructive educational component tests.', ['Continuity', 'Junction test', 'Impedance', 'Operating point'], ['Copied-circuit test measurements'], ['Existing circuit components'], ['Test a resistor or diode'], 'Plausible educational results are not manufacturer validation.', existingReference),
];

export const CATALOGUE: CatalogueEntry[] = [...tools, ...breadboards, ...components, ...embedded, ...sensors, ...power, ...computer, ...network, ...instruments];

export const PROFESSIONAL_PATHWAYS: { id: string; name: string; status: 'existing' | 'behavioral' | 'planned'; note: string }[] = [
  { id: 'basic-electronics', name: 'Basic electronics', status: 'existing' as const, note: 'Existing DC and measurement lessons can support this pathway.' },
  { id: 'breadboard-construction', name: 'Breadboard circuit construction', status: 'behavioral' as const, note: 'Connected 830/400-point hole models, solver measurements, placement, and browser-tested LED repair.' },
  { id: 'multimeter-operation', name: 'Multimeter operation', status: 'existing' as const, note: 'Existing solver-backed multimeter lessons.' },
  { id: 'soldering-desoldering', name: 'Soldering and desoldering', status: 'behavioral' as const, note: 'Arduino J2 rework plus KADA/8586 hot-air and microscope missions using the existing repair verifier.' },
  { id: 'arduino-programming', name: 'Arduino programming', status: 'behavioral' as const, note: 'Eight declared board profiles with behavioral firmware exercises; not compiled AVR/ESP32 binary emulation.' },
  { id: 'esp32-embedded', name: 'ESP32 and embedded electronics', status: 'behavioral' as const, note: 'ESP32 and ESP8266-style behavioral maps and pin validation; no binary, wireless, or vendor peripheral emulation.' },
  { id: 'sensors-displays', name: 'Sensors and displays', status: 'behavioral' as const, note: 'Environmental inputs and selected peripheral readouts work; barometric, servo, chassis, and kit groupings remain planned.' },
  { id: 'motor-control', name: 'Motor control', status: 'behavioral' as const, note: 'Generic solver-backed DC motor/driver drill; servo, chassis, and exact L298N behavior remain planned.' },
  { id: 'power-electronics', name: 'Power electronics', status: 'behavioral' as const, note: 'Educational converter equations and current-limited supply; no vendor, ripple, thermal, isolation, or mains qualification.' },
  { id: 'computer-repair', name: 'Computer assembly and repair', status: 'behavioral' as const, note: 'Generic compatibility/POST gate works; individual PC parts and physical assembly remain planned.' },
  { id: 'cable-construction', name: 'Cable construction', status: 'behavioral' as const, note: 'RJ45 wire-map and continuity drill works; physical crimping and network qualification remain planned.' },
  { id: 'advanced-diagnosis', name: 'Advanced circuit diagnosis', status: 'existing' as const, note: 'Existing repair missions and diagnosis tools.' },
];

export function catalogueCounts(): Record<CatalogueStatus, number> {
  return CATALOGUE.reduce((counts, entry) => ({ ...counts, [entry.status]: counts[entry.status] + 1 }), { functional: 0, behavioral: 0, planned: 0 } as Record<CatalogueStatus, number>);
}
