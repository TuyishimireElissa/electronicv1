/**
 * Master capability inventory for Electronics Master Lab.
 *
 * Each item records what the application actually does, the evidence for it, and what it does not do.
 * Rules enforced by `capabilityInventory.test.ts`:
 * - `functional`: the interaction works and at least one existing test file covers it.
 * - `modelled`: a solver, behavioural, or analytic model exists and is tested. It is not a physical equivalent.
 * - `partial`: some of the item works; the limitation text says what is missing.
 * - `planned`: nothing is implemented. Planned items may not list tests.
 * - `validated` is never claimed without an external reference recorded in `validation`.
 *
 * Add a new discovery as a new item. Do not mark an item functional without a test file.
 */
export type CapabilityStatus = 'functional' | 'modelled' | 'partial' | 'planned';
export type CapabilityLevel = 'beginner' | 'intermediate' | 'advanced' | 'professional';

export interface CapabilityItem {
  id: string;
  domain: string;
  title: string;
  status: CapabilityStatus;
  level: CapabilityLevel;
  researched: boolean;
  documented: boolean;
  implemented: boolean;
  tested: boolean;
  validated: boolean;
  /** Test files (unit under src/, browser under tests/browser/) that cover this item. */
  tests: string[];
  /** Research references: name, licence, and link. Required when `researched` is true. */
  sources: string[];
  /** Plain statement of what is not covered. */
  limitations: string;
  /** External reference used for validation, when `validated` is true. */
  validation?: string;
}

export const SOURCES = {
  circuitjs: 'CircuitJS1, GPL-2.0 (concepts only; code not reused) https://github.com/pfalstad/circuitjs1',
  ngspice: 'ngspice developer notes, modified BSD with GPL/LGPL exceptions per file (external tool only) https://ngspice.sourceforge.io/devel.html',
  wokwi: 'Wokwi supported hardware (hosted service; UX reference only, source not reused) https://docs.wokwi.com/getting-started/supported-hardware',
  wokwiEsp32: 'Wokwi ESP32 simulation guide (behaviour reference; no emulation claimed here) https://docs.wokwi.com/guides/esp32',
  internal: 'Project roadmap and design notes (internal record) docs/DEVELOPMENT_ROADMAP.md',
  rapier: 'Rapier physics, Apache-2.0 (candidate for mechanical interaction) https://rapier.rs/docs/',
  threePhysics: 'three.js physics overview, MIT (rendering and physics add-ons) https://threejs.org/manual/pages/physics.html',
} as const;

export const CAPABILITY_INVENTORY: CapabilityItem[] = [
  // A. Electronics fundamentals
  { id: 'dc-circuits', domain: 'A. Electronics fundamentals', title: 'DC circuits: Ohm, Kirchhoff, series and parallel', status: 'functional', level: 'beginner', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/sim/solver.test.ts', 'src/sim/validation.test.ts'], sources: [SOURCES.circuitjs], limitations: 'Ideal sources and wires. A voltage source short-circuited by an ideal wire is reported as an error, not solved.' },
  { id: 'transient-rc-rl', domain: 'A. Electronics fundamentals', title: 'RC and RL transient response', status: 'modelled', level: 'intermediate', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/sim/regression.test.ts', 'src/sim/accuracy.test.ts'], sources: [SOURCES.circuitjs], limitations: 'Fixed-step integration. No measured component data.' },
  { id: 'ac-frequency-response', domain: 'A. Electronics fundamentals', title: 'AC analysis and frequency response (Bode)', status: 'modelled', level: 'intermediate', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/sim/ac.test.ts', 'src/sim/frequency.test.ts'], sources: [SOURCES.circuitjs], limitations: 'Linear small-signal model around the operating point. No parasitics or measured passives.' },
  { id: 'semiconductor-devices', domain: 'A. Electronics fundamentals', title: 'Diodes, BJT and MOSFET models', status: 'modelled', level: 'intermediate', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/sim/devices.test.ts', 'src/lab/switchStage.test.ts'], sources: [SOURCES.circuitjs], limitations: 'Generic educational models (fixed beta, square-law MOSFET). No datasheet curves, temperature, or ratings.' },
  { id: 'opamp-dynamics', domain: 'A. Electronics fundamentals', title: 'Op-amp bandwidth and slew rate', status: 'modelled', level: 'intermediate', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/sim/opamp-bandwidth.test.ts', 'src/sim/opamp-slew.test.ts'], sources: [SOURCES.circuitjs], limitations: 'Single-pole and slew-limited behaviour only. No offset, noise, or rail-to-rail detail.' },
  { id: 'digital-logic', domain: 'A. Electronics fundamentals', title: 'Digital logic gates and sequential behaviour', status: 'modelled', level: 'beginner', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/sim/digital.test.ts'], sources: [SOURCES.ngspice], limitations: 'Event-free logic levels. Timing and propagation delay are not modelled.' },
  { id: 'current-limited-supply', domain: 'A. Electronics fundamentals', title: 'Current-limited DC supply', status: 'modelled', level: 'beginner', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/sim/solver.test.ts'], sources: [SOURCES.circuitjs], limitations: 'Constant-current limit only. No foldback, load regulation, or thermal shutdown.' },
  { id: 'regulators-smps', domain: 'A. Electronics fundamentals', title: 'Linear and switching regulators (LDO, buck, boost)', status: 'planned', level: 'advanced', researched: true, documented: false, implemented: false, tested: false, validated: false, tests: [], sources: [SOURCES.ngspice], limitations: 'Not implemented. Needs switching-cycle averaging or a transient solver with PWM control.' },
  { id: 'filters-resonance', domain: 'A. Electronics fundamentals', title: 'Passive filters and resonance', status: 'partial', level: 'intermediate', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/sim/frequency.test.ts'], sources: [SOURCES.circuitjs], limitations: 'Filters follow from the AC model. No dedicated filter designer or parts-value synthesis.' },

  // B. Components, breadboard and construction
  { id: 'breadboard-830-400', domain: 'B. Components and construction', title: 'Breadboard connectivity: 830 and 400 points with real rail and row nets', status: 'functional', level: 'beginner', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/lab/breadboard.test.ts', 'src/lab/breadboardStore.test.ts', 'tests/browser/professional-lab.spec.ts'], sources: [SOURCES.wokwi], limitations: 'Hole contact is ideal. Contact resistance, insertion wear, and bent pins are not modelled.' },
  { id: 'breadboard-to-solver', domain: 'B. Components and construction', title: 'Breadboard board drives the solver and the bench instruments', status: 'functional', level: 'beginner', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/lab/benchSource.test.ts', 'src/lab/benchProbes.test.ts', 'tests/browser/bench-source.spec.ts'], sources: [SOURCES.wokwi], limitations: 'DC only for the board. AC and transient readings on the board are not offered.' },
  { id: 'resistors-capacitors-leds', domain: 'B. Components and construction', title: 'Resistors, capacitors, LEDs, push buttons on the board', status: 'modelled', level: 'beginner', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/lab/breadboard.test.ts'], sources: [SOURCES.wokwi], limitations: 'Generic values. Tolerance is recorded on the resistor but not sampled per run.' },
  { id: 'pcb-layout-inspection', domain: 'B. Components and construction', title: 'PCB layout, tracks, and inspection view', status: 'planned', level: 'intermediate', researched: true, documented: false, implemented: false, tested: false, validated: false, tests: [], sources: [SOURCES.circuitjs], limitations: 'Not implemented. The mouse-repair teardown bench is a 2.5D view, not a PCB model.' },
  { id: 'smd-packages', domain: 'B. Components and construction', title: 'SMD packages, markings, and polarity', status: 'planned', level: 'intermediate', researched: true, documented: false, implemented: false, tested: false, validated: false, tests: [], sources: [SOURCES.internal], limitations: 'Not implemented.' },

  // C. Instruments
  { id: 'dmm-dc-resistance-diode', domain: 'C. Instruments', title: 'Digital multimeter: DC V, resistance, continuity, diode, DC A', status: 'functional', level: 'beginner', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/sim/measurements.test.ts', 'src/lab/benchProbes.test.ts', 'tests/browser/instruments.spec.ts', 'tests/browser/bench-source.spec.ts'], sources: [SOURCES.circuitjs], limitations: 'Educational k=2 uncertainty estimate only; no calibration. On the breadboard, DC V, resistance, continuity and diode are tested; DC A maps to the board current model but has no dedicated test yet.' },
  { id: 'dmm-ac-voltage', domain: 'C. Instruments', title: 'Multimeter AC voltage', status: 'partial', level: 'intermediate', researched: true, documented: true, implemented: true, tested: false, validated: false, tests: [], sources: [SOURCES.circuitjs], limitations: 'Studio schematic only; not modelled on the breadboard bench (the dock says so). No dedicated test and no instrument-referenced RMS check yet.' },
  { id: 'oscilloscope-transient', domain: 'C. Instruments', title: 'Oscilloscope: transient waveforms, cursors, measurements', status: 'modelled', level: 'intermediate', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/sim/scope.test.ts', 'src/sim/scopeMeasure.test.ts', 'tests/browser/oscilloscope-bench.spec.ts'], sources: [SOURCES.circuitjs], limitations: 'Readings derive from the simulated waveform. No calibrated bandwidth, noise floor, or probe loading model.' },
  { id: 'function-generator', domain: 'C. Instruments', title: 'Function generator', status: 'modelled', level: 'beginner', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['tests/browser/instruments.spec.ts'], sources: [SOURCES.circuitjs], limitations: 'Ideal sources only in the studio. Not yet routed through the breadboard board.' },
  { id: 'logic-analyzer', domain: 'C. Instruments', title: '8-channel logic analyzer with timing display', status: 'partial', level: 'intermediate', researched: true, documented: true, implemented: true, tested: false, validated: false, tests: [], sources: [SOURCES.wokwi], limitations: 'Thresholded CSV export exists; the multi-channel timing display driven by solver transients is not built. The 24 MHz figure is unvalidated.' },
  { id: 'lcr-counter-tester', domain: 'C. Instruments', title: 'LCR meter, frequency counter, component tester', status: 'partial', level: 'intermediate', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/lab/benchProbes.test.ts'], sources: [SOURCES.circuitjs], limitations: 'LCR meter reads two studio pins or two board holes (AC impedance, analytic resistor test only). Frequency counter and component tester stay studio-only; the counter needs a timed source and the tester has no board mode.' },
  { id: 'bench-power-supply', domain: 'C. Instruments', title: 'Bench power supply with current limit readout', status: 'modelled', level: 'beginner', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/sim/solver.test.ts', 'tests/browser/bench-source.spec.ts'], sources: [SOURCES.circuitjs], limitations: 'Studio source is edited in the studio. On the breadboard bench the board DC source is read here and edited in the breadboard inspector. No thermal or regulation model for the supply.' },
  { id: 'thermal-camera', domain: 'C. Instruments', title: 'Thermal camera and dissipation view', status: 'modelled', level: 'intermediate', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/lab/thermal.test.ts', 'tests/browser/thermal-rework.spec.ts', 'tests/browser/instruments.spec.ts'], sources: [SOURCES.circuitjs], limitations: 'Steady-state dissipation estimate for studio or board parts. Not a radiometric measurement; emissivity and optics are not modelled.' },
  { id: 'curve-tracer-esr-spectrum-load', domain: 'C. Instruments', title: 'Curve tracer, ESR meter, spectrum analyzer, electronic load', status: 'planned', level: 'advanced', researched: true, documented: false, implemented: false, tested: false, validated: false, tests: [], sources: [SOURCES.ngspice], limitations: 'Not implemented.' },

  // D. Workshop tools
  { id: 'microscope-inspection', domain: 'D. Workshop tools', title: 'Microscope inspection of joints and markings', status: 'modelled', level: 'intermediate', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/lab/microscope.test.ts', 'tests/browser/microscope.spec.ts'], sources: [SOURCES.wokwi], limitations: 'Not calibrated magnification. Evidence is scripted per fault, not optical simulation.' },
  { id: 'rework-iron-desolder-hot-air', domain: 'D. Workshop tools', title: 'Soldering iron, desoldering pump, hot-air rework', status: 'modelled', level: 'intermediate', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/lab/rework.test.ts', 'src/lab/thermal.test.ts', 'tests/browser/rework.spec.ts', 'tests/browser/thermal-rework.spec.ts'], sources: [SOURCES.circuitjs], limitations: 'Joint state is a scripted fault and repair state, not a thermal solve of solder or flux.' },
  { id: 'screwdrivers-tweezers', domain: 'D. Workshop tools', title: 'Screwdriver sets and precision tweezers that match screws and parts', status: 'modelled', level: 'beginner', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/game/mouseRepair.test.ts', 'tests/browser/mouse-repair.spec.ts'], sources: [SOURCES.rapier], limitations: 'Bench-scoped interaction. No general 3D rigid-body handling of tools yet.' },
  { id: 'esd-mat-storage-cabinet', domain: 'D. Workshop tools', title: 'ESD bench, storage, and tool cabinet', status: 'partial', level: 'beginner', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/lab/toolCabinet.test.ts', 'tests/browser/workshop-cabinet.spec.ts'], sources: [SOURCES.threePhysics, SOURCES.internal], limitations: 'A two-dimensional cabinet scene. 15 tools open existing working views. Four are planned and cannot be opened: the ESD mat and wrist strap (guidance only, no strap or grounding model), PCB inspection, helping hands, and BGA rework. The mat is not an ESD model.' },

  // E. Cables and networking
  { id: 'cable-continuity-rj45', domain: 'E. Networking and cabling', title: 'Cable construction and continuity testing', status: 'modelled', level: 'beginner', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/lab/cableTester.test.ts', 'tests/browser/cable-tester.spec.ts'], sources: [SOURCES.circuitjs], limitations: 'Wire-map and continuity only. No crosstalk, impedance, or Ethernet signalling.' },
  { id: 'fiber-rf-wireless', domain: 'E. Networking and cabling', title: 'Fibre, RF, antennas, wireless', status: 'planned', level: 'advanced', researched: true, documented: false, implemented: false, tested: false, validated: false, tests: [], sources: [SOURCES.internal], limitations: 'Not implemented.' },

  // F. Embedded systems
  { id: 'embedded-profiles', domain: 'F. Embedded systems', title: 'Arduino Uno, Nano, ESP32 and ESP8266 profiles (pins, GPIO, ADC, PWM)', status: 'partial', level: 'intermediate', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/lab/firmware.test.ts', 'src/lab/boards.test.ts'], sources: [SOURCES.wokwi, SOURCES.wokwiEsp32], limitations: 'Behavioural profiles only. No AVR, ESP32, or ESP8266 instruction-set emulation; firmware is not executed.' },
  { id: 'embedded-peripherals', domain: 'F. Embedded systems', title: 'LEDs, buttons, LDR, temperature and humidity, ultrasonic, LCD and OLED, DC and servo motors', status: 'planned', level: 'intermediate', researched: true, documented: false, implemented: false, tested: false, validated: false, tests: [], sources: [SOURCES.wokwi], limitations: 'Not implemented as modelled peripherals. Some LED and button behaviour exists on the breadboard.' },
  { id: 'firmware-execution', domain: 'F. Embedded systems', title: 'Firmware execution on a simulated microcontroller', status: 'planned', level: 'advanced', researched: true, documented: false, implemented: false, tested: false, validated: false, tests: [], sources: [SOURCES.wokwi, SOURCES.wokwiEsp32], limitations: 'Not implemented. Do not claim emulation until an instruction-level model exists and is tested.' },

  // G-I. Computer, power, solar, industrial
  { id: 'computer-hardware-repair', domain: 'G. Computer hardware', title: 'PC assembly, POST, and board-level fault scenarios', status: 'partial', level: 'intermediate', researched: true, documented: true, implemented: true, tested: false, validated: false, tests: [], sources: [SOURCES.internal], limitations: 'Behavioural scenarios in the catalogue. No BIOS, POST code, or component compatibility engine.' },
  { id: 'power-electronics-low-voltage', domain: 'I. Power electronics', title: 'Low-voltage power stages: supply, diode, MOSFET switch', status: 'modelled', level: 'intermediate', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/lab/switchStage.test.ts', 'src/sim/devices.test.ts'], sources: [SOURCES.circuitjs], limitations: 'Low-voltage generic stages only. No switching converters, thermal runaway, or mains-level work.' },
  { id: 'solar-mppt-industrial', domain: 'J-K. Solar and industrial', title: 'Solar PV, MPPT, PLCs, VFDs, PID loops', status: 'planned', level: 'advanced', researched: true, documented: false, implemented: false, tested: false, validated: false, tests: [], sources: [SOURCES.internal], limitations: 'Not implemented. Mains and grid work would need explicit safety scope before any model is added.' },

  // Cross-cutting learning and project features
  { id: 'workspace-sessions', domain: 'Z. Learning and persistence', title: 'Saved sessions per workbench, repair order, and diagnostic case', status: 'functional', level: 'beginner', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/game/workspaceSessions.test.ts', 'tests/browser/workspace-sessions.spec.ts'], sources: [SOURCES.internal], limitations: 'Local browser storage only.' },
  { id: 'backup-restore', domain: 'Z. Learning and persistence', title: 'Full-lab backup and restore', status: 'functional', level: 'beginner', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/state/backup.test.ts', 'tests/browser/backup.spec.ts'], sources: [SOURCES.internal], limitations: 'Schema version 1. Restore replaces local data after confirmation.' },
  { id: 'diagnostic-cases', domain: 'Z. Learning and persistence', title: 'Diagnostic cases with evidence, diagnosis, repair, and verification', status: 'functional', level: 'intermediate', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['src/game/diagnosticCases.test.ts', 'tests/browser/diagnostic-cases.spec.ts'], sources: [SOURCES.internal], limitations: 'Scripted faults. Hints and advanced challenges exist for the switch drill; not yet for every case.' },
  { id: 'offline-windows-release', domain: 'Z. Learning and persistence', title: 'Offline single-file HTML for Windows', status: 'functional', level: 'beginner', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['tests/browser/offline-release.spec.ts'], sources: [SOURCES.internal], limitations: 'Not executed on physical Windows in this environment. Verified in a Chromium browser on Linux.' },
  { id: 'academy-missions-linked', domain: 'Z. Learning and persistence', title: 'Academy lessons and missions linked to the workbench', status: 'partial', level: 'beginner', researched: true, documented: true, implemented: true, tested: true, validated: false, tests: ['tests/browser/academy.spec.ts', 'tests/browser/practical-assessment.spec.ts'], sources: [SOURCES.internal], limitations: 'Lessons exist; the full objectives, equipment, and completion-criteria structure is not applied to every practical lesson.' },
  { id: 'repair-mission-low-voltage-pcb', domain: 'Z. Learning and persistence', title: 'End-to-end repair of a low-voltage PCB with several faults', status: 'planned', level: 'intermediate', researched: true, documented: false, implemented: false, tested: false, validated: false, tests: [], sources: [SOURCES.internal], limitations: 'Not implemented. This is the next major milestone after the shared bench and the PCB model.' },
];

export function inventoryDomains(): string[] {
  return [...new Set(CAPABILITY_INVENTORY.map((item) => item.domain))];
}

export function countByStatus(): Record<CapabilityStatus, number> {
  const counts: Record<CapabilityStatus, number> = { functional: 0, modelled: 0, partial: 0, planned: 0 };
  for (const item of CAPABILITY_INVENTORY) counts[item.status] += 1;
  return counts;
}
