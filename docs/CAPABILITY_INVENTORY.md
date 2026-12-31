# Master capability inventory

Generated from `src/lab/capabilityInventory.ts` by `scripts/generate-capability-inventory.ts`. Edit the data file, then regenerate. The test `src/lab/capabilityInventory.test.ts` enforces the evidence rules.

Status meanings: **functional** = interaction works and a test file covers it; **modelled** = a tested solver, behavioural, or analytic model, not a physical equivalent; **partial** = some of the item works, the limitation says what is missing; **planned** = not implemented, no test claims.

Totals: 41 items · functional 8 · modelled 16 · partial 8 · planned 9. **No item is marked validated** against hardware, datasheets, or physical instruments.

## A. Electronics fundamentals

| Item | Title | Status | Level | Researched | Implemented | Tested | Tests | Limitations |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `dc-circuits` | DC circuits: Ohm, Kirchhoff, series and parallel | functional | beginner | yes | yes | yes | `src/sim/solver.test.ts`<br>`src/sim/validation.test.ts` | Ideal sources and wires. A voltage source short-circuited by an ideal wire is reported as an error, not solved. |
| `transient-rc-rl` | RC and RL transient response | modelled | intermediate | yes | yes | yes | `src/sim/regression.test.ts`<br>`src/sim/accuracy.test.ts` | Fixed-step integration. No measured component data. |
| `ac-frequency-response` | AC analysis and frequency response (Bode) | modelled | intermediate | yes | yes | yes | `src/sim/ac.test.ts`<br>`src/sim/frequency.test.ts` | Linear small-signal model around the operating point. No parasitics or measured passives. |
| `semiconductor-devices` | Diodes, BJT and MOSFET models | modelled | intermediate | yes | yes | yes | `src/sim/devices.test.ts`<br>`src/lab/switchStage.test.ts` | Generic educational models (fixed beta, square-law MOSFET). No datasheet curves, temperature, or ratings. |
| `opamp-dynamics` | Op-amp bandwidth and slew rate | modelled | intermediate | yes | yes | yes | `src/sim/opamp-bandwidth.test.ts`<br>`src/sim/opamp-slew.test.ts` | Single-pole and slew-limited behaviour only. No offset, noise, or rail-to-rail detail. |
| `digital-logic` | Digital logic gates and sequential behaviour | modelled | beginner | yes | yes | yes | `src/sim/digital.test.ts` | Event-free logic levels. Timing and propagation delay are not modelled. |
| `current-limited-supply` | Current-limited DC supply | modelled | beginner | yes | yes | yes | `src/sim/solver.test.ts` | Constant-current limit only. No foldback, load regulation, or thermal shutdown. |
| `regulators-smps` | Linear and switching regulators (LDO, buck, boost) | planned | advanced | yes | no | no | — | Not implemented. Needs switching-cycle averaging or a transient solver with PWM control. |
| `filters-resonance` | Passive filters and resonance | partial | intermediate | yes | yes | yes | `src/sim/frequency.test.ts` | Filters follow from the AC model. No dedicated filter designer or parts-value synthesis. |

## B. Components and construction

| Item | Title | Status | Level | Researched | Implemented | Tested | Tests | Limitations |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `breadboard-830-400` | Breadboard connectivity: 830 and 400 points with real rail and row nets | functional | beginner | yes | yes | yes | `src/lab/breadboard.test.ts`<br>`src/lab/breadboardStore.test.ts`<br>`tests/browser/professional-lab.spec.ts` | Hole contact is ideal. Contact resistance, insertion wear, and bent pins are not modelled. |
| `breadboard-to-solver` | Breadboard board drives the solver and the bench instruments | functional | beginner | yes | yes | yes | `src/lab/benchSource.test.ts`<br>`src/lab/benchProbes.test.ts`<br>`tests/browser/bench-source.spec.ts` | DC only for the board. AC and transient readings on the board are not offered. |
| `resistors-capacitors-leds` | Resistors, capacitors, LEDs, push buttons on the board | modelled | beginner | yes | yes | yes | `src/lab/breadboard.test.ts` | Generic values. Tolerance is recorded on the resistor but not sampled per run. |
| `pcb-layout-inspection` | PCB layout, tracks, and inspection view | planned | intermediate | yes | no | no | — | Not implemented. The mouse-repair teardown bench is a 2.5D view, not a PCB model. |
| `smd-packages` | SMD packages, markings, and polarity | planned | intermediate | yes | no | no | — | Not implemented. |

## C. Instruments

| Item | Title | Status | Level | Researched | Implemented | Tested | Tests | Limitations |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `dmm-dc-resistance-diode` | Digital multimeter: DC V, resistance, continuity, diode, DC A | functional | beginner | yes | yes | yes | `src/sim/measurements.test.ts`<br>`src/lab/benchProbes.test.ts`<br>`tests/browser/instruments.spec.ts`<br>`tests/browser/bench-source.spec.ts` | Educational k=2 uncertainty estimate only; no calibration. On the breadboard, DC V, resistance, continuity and diode are tested; DC A maps to the board current model but has no dedicated test yet. |
| `dmm-ac-voltage` | Multimeter AC voltage | partial | intermediate | yes | yes | no | — | Studio schematic only; not modelled on the breadboard bench (the dock says so). No dedicated test and no instrument-referenced RMS check yet. |
| `oscilloscope-transient` | Oscilloscope: transient waveforms, cursors, measurements | modelled | intermediate | yes | yes | yes | `src/sim/scope.test.ts`<br>`src/sim/scopeMeasure.test.ts`<br>`tests/browser/oscilloscope-bench.spec.ts` | Readings derive from the simulated waveform. No calibrated bandwidth, noise floor, or probe loading model. |
| `function-generator` | Function generator | modelled | beginner | yes | yes | yes | `tests/browser/instruments.spec.ts` | Ideal sources only in the studio. Not yet routed through the breadboard board. |
| `logic-analyzer` | 8-channel logic analyzer with timing display | partial | intermediate | yes | yes | no | — | Thresholded CSV export exists; the multi-channel timing display driven by solver transients is not built. The 24 MHz figure is unvalidated. |
| `lcr-counter-tester` | LCR meter, frequency counter, component tester | partial | intermediate | yes | yes | yes | `src/lab/benchProbes.test.ts` | LCR meter reads two studio pins or two board holes (AC impedance, analytic resistor test only). Frequency counter and component tester stay studio-only; the counter needs a timed source and the tester has no board mode. |
| `bench-power-supply` | Bench power supply with current limit readout | modelled | beginner | yes | yes | yes | `src/sim/solver.test.ts`<br>`tests/browser/bench-source.spec.ts` | Studio source is edited in the studio. On the breadboard bench the board DC source is read here and edited in the breadboard inspector. No thermal or regulation model for the supply. |
| `thermal-camera` | Thermal camera and dissipation view | modelled | intermediate | yes | yes | yes | `src/lab/thermal.test.ts`<br>`tests/browser/thermal-rework.spec.ts`<br>`tests/browser/instruments.spec.ts` | Steady-state dissipation estimate for studio or board parts. Not a radiometric measurement; emissivity and optics are not modelled. |
| `curve-tracer-esr-spectrum-load` | Curve tracer, ESR meter, spectrum analyzer, electronic load | planned | advanced | yes | no | no | — | Not implemented. |

## D. Workshop tools

| Item | Title | Status | Level | Researched | Implemented | Tested | Tests | Limitations |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `microscope-inspection` | Microscope inspection of joints and markings | modelled | intermediate | yes | yes | yes | `src/lab/microscope.test.ts`<br>`tests/browser/microscope.spec.ts` | Not calibrated magnification. Evidence is scripted per fault, not optical simulation. |
| `rework-iron-desolder-hot-air` | Soldering iron, desoldering pump, hot-air rework | modelled | intermediate | yes | yes | yes | `src/lab/rework.test.ts`<br>`src/lab/thermal.test.ts`<br>`tests/browser/rework.spec.ts`<br>`tests/browser/thermal-rework.spec.ts` | Joint state is a scripted fault and repair state, not a thermal solve of solder or flux. |
| `screwdrivers-tweezers` | Screwdriver sets and precision tweezers that match screws and parts | modelled | beginner | yes | yes | yes | `src/game/mouseRepair.test.ts`<br>`tests/browser/mouse-repair.spec.ts` | Bench-scoped interaction. No general 3D rigid-body handling of tools yet. |
| `esd-mat-storage-cabinet` | ESD bench, storage, and tool cabinet | partial | beginner | yes | yes | yes | `src/lab/toolCabinet.test.ts`<br>`tests/browser/workshop-cabinet.spec.ts` | A two-dimensional cabinet scene. 15 tools open existing working views. Four are planned and cannot be opened: the ESD mat and wrist strap (guidance only, no strap or grounding model), PCB inspection, helping hands, and BGA rework. The mat is not an ESD model. |

## E. Networking and cabling

| Item | Title | Status | Level | Researched | Implemented | Tested | Tests | Limitations |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `cable-continuity-rj45` | Cable construction and continuity testing | modelled | beginner | yes | yes | yes | `src/lab/cableTester.test.ts`<br>`tests/browser/cable-tester.spec.ts` | Wire-map and continuity only. No crosstalk, impedance, or Ethernet signalling. |
| `fiber-rf-wireless` | Fibre, RF, antennas, wireless | planned | advanced | yes | no | no | — | Not implemented. |

## F. Embedded systems

| Item | Title | Status | Level | Researched | Implemented | Tested | Tests | Limitations |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `embedded-profiles` | Arduino Uno, Nano, ESP32 and ESP8266 profiles (pins, GPIO, ADC, PWM) | partial | intermediate | yes | yes | yes | `src/lab/firmware.test.ts`<br>`src/lab/boards.test.ts` | Behavioural profiles only. No AVR, ESP32, or ESP8266 instruction-set emulation; firmware is not executed. |
| `embedded-peripherals` | LEDs, buttons, LDR, temperature and humidity, ultrasonic, LCD and OLED, DC and servo motors | planned | intermediate | yes | no | no | — | Not implemented as modelled peripherals. Some LED and button behaviour exists on the breadboard. |
| `firmware-execution` | Firmware execution on a simulated microcontroller | planned | advanced | yes | no | no | — | Not implemented. Do not claim emulation until an instruction-level model exists and is tested. |

## G. Computer hardware

| Item | Title | Status | Level | Researched | Implemented | Tested | Tests | Limitations |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `computer-hardware-repair` | PC assembly, POST, and board-level fault scenarios | partial | intermediate | yes | yes | no | — | Behavioural scenarios in the catalogue. No BIOS, POST code, or component compatibility engine. |

## I. Power electronics

| Item | Title | Status | Level | Researched | Implemented | Tested | Tests | Limitations |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `power-electronics-low-voltage` | Low-voltage power stages: supply, diode, MOSFET switch | modelled | intermediate | yes | yes | yes | `src/lab/switchStage.test.ts`<br>`src/sim/devices.test.ts` | Low-voltage generic stages only. No switching converters, thermal runaway, or mains-level work. |

## J-K. Solar and industrial

| Item | Title | Status | Level | Researched | Implemented | Tested | Tests | Limitations |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `solar-mppt-industrial` | Solar PV, MPPT, PLCs, VFDs, PID loops | planned | advanced | yes | no | no | — | Not implemented. Mains and grid work would need explicit safety scope before any model is added. |

## Z. Learning and persistence

| Item | Title | Status | Level | Researched | Implemented | Tested | Tests | Limitations |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `workspace-sessions` | Saved sessions per workbench, repair order, and diagnostic case | functional | beginner | yes | yes | yes | `src/game/workspaceSessions.test.ts`<br>`tests/browser/workspace-sessions.spec.ts` | Local browser storage only. |
| `backup-restore` | Full-lab backup and restore | functional | beginner | yes | yes | yes | `src/state/backup.test.ts`<br>`tests/browser/backup.spec.ts` | Schema version 1. Restore replaces local data after confirmation. |
| `diagnostic-cases` | Diagnostic cases with evidence, diagnosis, repair, and verification | functional | intermediate | yes | yes | yes | `src/game/diagnosticCases.test.ts`<br>`tests/browser/diagnostic-cases.spec.ts` | Scripted faults. Hints and advanced challenges exist for the switch drill; not yet for every case. |
| `offline-windows-release` | Offline single-file HTML for Windows | functional | beginner | yes | yes | yes | `tests/browser/offline-release.spec.ts` | Not executed on physical Windows in this environment. Verified in a Chromium browser on Linux. |
| `academy-missions-linked` | Academy lessons and missions linked to the workbench | partial | beginner | yes | yes | yes | `tests/browser/academy.spec.ts`<br>`tests/browser/practical-assessment.spec.ts` | Lessons exist; the full objectives, equipment, and completion-criteria structure is not applied to every practical lesson. |
| `repair-mission-low-voltage-pcb` | End-to-end repair of a low-voltage PCB with several faults | planned | intermediate | yes | no | no | — | Not implemented. This is the next major milestone after the shared bench and the PCB model. |

## Research references

Each reference is recorded with its licence. Only concepts and public behaviour are used; no third-party source code is copied into this project.

- `circuitjs`: CircuitJS1, GPL-2.0 (concepts only; code not reused) https://github.com/pfalstad/circuitjs1
- `ngspice`: ngspice developer notes, modified BSD with GPL/LGPL exceptions per file (external tool only) https://ngspice.sourceforge.io/devel.html
- `wokwi`: Wokwi supported hardware (hosted service; UX reference only, source not reused) https://docs.wokwi.com/getting-started/supported-hardware
- `wokwiEsp32`: Wokwi ESP32 simulation guide (behaviour reference; no emulation claimed here) https://docs.wokwi.com/guides/esp32
- `internal`: Project roadmap and design notes (internal record) docs/DEVELOPMENT_ROADMAP.md
- `rapier`: Rapier physics, Apache-2.0 (candidate for mechanical interaction) https://rapier.rs/docs/
- `threePhysics`: three.js physics overview, MIT (rendering and physics add-ons) https://threejs.org/manual/pages/physics.html

## Adding a discovery

1. Add an item to `CAPABILITY_INVENTORY` with its domain, level, sources, and limitations.
2. Set `implemented` and `tested` only when code and a test file exist. Set `status` to `planned` otherwise.
3. Run `npx vite-node scripts/generate-capability-inventory.ts`, then `npx vitest run src/lab/capabilityInventory.test.ts`.
