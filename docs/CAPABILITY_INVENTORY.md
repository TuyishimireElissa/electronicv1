# Master capability inventory

Generated from `src/lab/capabilityInventory.ts` by `scripts/generate-capability-inventory.ts`. Edit the data file, then regenerate. The test `src/lab/capabilityInventory.test.ts` enforces the evidence rules.

Status meanings: **functional** = interaction works and a test file covers it; **modelled** = a tested solver, behavioural, or analytic model, not a physical equivalent; **partial** = some of the item works, the limitation says what is missing; **planned** = not implemented, no test claims.

Totals: 64 items · functional 19 · modelled 18 · partial 12 · planned 15. **No item is marked validated** against hardware, datasheets, or physical instruments.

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
| `pcb-layout-inspection` | PCB layout, tracks, and inspection view | partial | intermediate | yes | yes | yes | `src/pcb/hitTest.test.ts`<br>`src/pcb/geometry.test.ts`<br>`tests/browser/pcb-workspace.spec.ts` | Partial. A plain SVG drawing of the two sample boards: tracks, pads, vias and silkscreen, with zoom, pan, layers and a selection inspector. No layout editor, no Gerber, no calibrated magnification, and not a manufacturing layout. The mouse-repair teardown bench is a separate 2.5D view, not this model. |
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
| `repair-mission-low-voltage-pcb` | End-to-end PCB repair missions with hidden faults: five scenarios on the LED card | partial | intermediate | yes | yes | yes | `src/pcb/missions.test.ts`<br>`src/pcb/scenarios.test.ts`<br>`src/state/backup.test.ts`<br>`tests/browser/pcb-mission.spec.ts`<br>`tests/browser/pcb-scenarios.spec.ts` | Partial. Five single-fault scenarios on the LED card: open track, copper short, wrong value, failed LED and cracked return track. Simultaneous faults, other boards and a low-voltage multi-fault board are planned. Results are simulated against the board model, not physical hardware, and no physical repair is claimed. |

## L. PCB and board-level construction

| Item | Title | Status | Level | Researched | Implemented | Tested | Tests | Limitations |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `pcb-board-model` | PCB board model: outline, layers, tracks, pads, vias, zones, silkscreen | functional | intermediate | yes | yes | yes | `src/pcb/connectivity.test.ts`<br>`src/pcb/solver.test.ts`<br>`tests/browser/pcb-workspace.spec.ts` | Rectangular outline, two copper layers, through-hole and top-only SMD pads, plated vias, rectangular and polygon zones. No blind or buried vias, no solder paste, no drill files, no manufacturing rules. Two sample boards only. |
| `pcb-copper-connectivity` | Copper connectivity: tracks, layer-aware vias, zones, pads, opens and shorts | functional | intermediate | yes | yes | yes | `src/pcb/connectivity.test.ts`<br>`src/pcb/solver.test.ts` | Copper is joined by geometric overlap on a shared layer, with a 0.3 mm tolerance. The solver receives ideal copper: track resistance is not added to the circuit (see pcb-track-resistance). |
| `pcb-fault-injection` | Board fault injection and exact recovery (open, crack, bridge, short, damaged via, missing, wrong value, damaged part, lifted pad) | functional | intermediate | yes | yes | yes | `src/pcb/solver.test.ts`<br>`src/pcb/inspect.test.ts`<br>`tests/browser/pcb-workspace.spec.ts` | Each fault changes the solver circuit and is removed exactly. Electrical values are behavioural: a crack is a fixed resistor, a bridge is a fixed low-ohm link. No failure physics, no time-dependent damage, no thermal stress. |
| `pcb-trace` | Terminal-to-terminal trace across copper and fault links | functional | beginner | yes | yes | yes | `src/pcb/solver.test.ts`<br>`tests/browser/pcb-workspace.spec.ts` | Reports the copper path, or the fault links that join two nets. It does not trace through components, and it does not measure continuity physically. |
| `pcb-meter-board` | Multimeter on the PCB board: DC volts, resistance, continuity, diode, DC current through one part | functional | intermediate | yes | yes | yes | `src/pcb/solver.test.ts`<br>`src/pcb/inspect.test.ts`<br>`src/pcb/scenarios.test.ts`<br>`tests/browser/pcb-workspace.spec.ts` | Simulated DC readings from the board solver, labelled as simulated. Continuity is a simulated resistance between two nets on the unpowered board, with a 30 Ω beep threshold that is a labelled model assumption, not a meter specification. A diode that does not conduct at the 1 mA test current reads OL. The diode mode reads every path connected to the probes, as the studio meter does, so an in-circuit diode test can be affected by parallel paths. Current is read only through one part with probes on its two pads. Bench resistance keeps its earlier reading, which can differ from an isolated test while the supply is connected. No AC, no meter loading or tolerance model. |
| `pcb-workspace-ui` | PCB workspace in Virtual lab: zoom, pan, select, layers, inspector | functional | beginner | yes | yes | yes | `src/pcb/hitTest.test.ts`<br>`tests/browser/pcb-workspace.spec.ts` | Plain SVG, schematic-style drawing in millimetres. Not a manufacturing plot and not Gerber output. Element choice is also available as a list for keyboard users. Not tested on a physical touch device. |
| `pcb-persistence` | PCB board saved in the browser, with confirmed sample replacement | functional | beginner | yes | yes | yes | `src/pcb/solver.test.ts`<br>`tests/browser/pcb-workspace.spec.ts` | The board and its faults are saved under eml:pcb-workspace-v1. The full-lab backup does not include the PCB board yet. Probe choices are session state and are not saved. |
| `pcb-fault-missions` | PCB fault mission workflow: assignment, inspection, measurement, diagnosis, repair, verification and scoring | functional | intermediate | yes | yes | yes | `src/pcb/missions.test.ts`<br>`src/pcb/scenarios.test.ts`<br>`tests/browser/pcb-mission.spec.ts`<br>`tests/browser/pcb-scenarios.spec.ts` | The workflow is shared by five LED-card scenarios. Diagnosis and repair are checked against the board model, and the score is a rubric over the simulated evidence. Hints are scripted text. No timer and no instructor reporting. Not hardware-validated. |
| `pcb-mission-scenarios` | Six single-fault scenarios: five on the LED card (open track, copper short, wrong value, failed LED, cracked return track) and one on the transistor switch card (open base track) | functional | intermediate | yes | yes | yes | `src/pcb/scenarios.test.ts`<br>`src/pcb/transistorCard.test.ts`<br>`tests/browser/pcb-scenarios.spec.ts`<br>`tests/browser/pcb-transistor.spec.ts` | Each scenario is one hidden fault from the fault engine on a fixed board, with analytical expected values checked against the solver. The copper short and the cracked track are resistive models (1 Ω and 60 Ω). Reversed polarity and multi-fault boards are not in this set. No physical board, meter or repair is involved. |
| `pcb-power-isolation` | Shared power state for the PCB bench and missions: energised, isolated and stored-charge states; resistance, continuity and diode refused unless isolated; one supply switch | functional | beginner | yes | yes | yes | `src/pcb/power.test.ts`<br>`src/pcb/missions.test.ts`<br>`src/pcb/solver.test.ts`<br>`tests/browser/pcb-power.spec.ts`<br>`tests/browser/pcb-mission.spec.ts` | A rule of the simulated meter. Passive readings use the displayed circuit, so a reading never comes from a hidden unpowered copy. Charge storage is modelled only as a capacitor flag: the LED and transistor boards have no capacitor, and the charge state is not saved (a reload starts charged, the safe state). Meter lead resistance and meter loading are not modelled. No hardware is involved. |
| `pcb-mission-persistence` | PCB mission progress: saved in the browser, resumed after reload, and included in the full-lab backup with a recovery snapshot | functional | beginner | yes | yes | yes | `src/pcb/missions.test.ts`<br>`src/state/backup.test.ts`<br>`tests/browser/pcb-mission.spec.ts` | Mission progress is in the backup. The free bench board is not (as in 1.10.0). A backup restore that replaces mission progress keeps the previous missions in a recovery slot first. Older backups without the section leave local progress unchanged. |
| `pcb-transistor-board` | Second PCB board: NPN transistor switch card, a different topology from the LED card (base drive sets the LED current) | modelled | intermediate | yes | yes | yes | `src/pcb/transistorCard.test.ts`<br>`tests/browser/pcb-transistor.spec.ts`<br>`tests/browser/pcb-power.spec.ts` | DC operating point only. The NPN is the library model: forward-active with a fixed β, a saturation knee and an Early term. Reverse-junction and charge-storage effects are not modelled. Expected values are analytic (diode equation with library parameters) and checked in tests. Not validated against a physical board. |
| `pcb-multi-fault` | Multi-fault PCB missions: several hidden faults, individual diagnosis and repair, recalculation after each repair | planned | advanced | yes | no | no | — | Not built. Missions hold one hidden fault today. Planned: a list of faults per mission, a repair that clears only its own fault, and scoring per fault. |
| `pcb-reversed-polarity` | Reversed-polarity fault on a polarised part (diode or LED) | planned | intermediate | yes | no | no | — | Not built. Would be modelled only where the pin mapping is explicit in the footprint and the part definition, and would be tested with a diode reading. |
| `pcb-footprints` | Footprint library: axial, SMD 0805, 5 mm LED, two-pin header, test point, three-pin transistor (TO-92 style) | modelled | intermediate | yes | yes | yes | `src/pcb/geometry.test.ts` | Educational dimensions chosen for this model, not IPC-7351 land patterns and not taken from any library. Five footprints only. |
| `pcb-3d-bench` | 3D PCB bench: a WebGL 2 view of the board model; a 3D multimeter with dial, body, ring, probe tips and lead plugs whose readings come from the same board solver as the 2D panel | partial | intermediate | yes | yes | yes | `src/pcb3d/scene.test.ts`<br>`src/pcb3d/PcbBench3D.test.tsx`<br>`src/pcb3d/bench.test.ts`<br>`src/pcb3d/multimeter.test.ts`<br>`src/pcb/meterLeads.test.ts`<br>`tests/browser/pcb-bench3d.spec.ts`<br>`tests/browser/pcb-multimeter3d.spec.ts` | Partial. The 3D multimeter is operable: the dial (drag, click, keyboard, snapping to 6 detents shared with the 2D Function selector), the body (drag, keyboard, bench bounds, no overlap with the board), the ring, probe tips snapped to real test-point and pad IDs, and lead plugs in VΩ or COM. Readings come only from the board solver through the probe nodes. The leads are a visual approximation (not cable physics), the component bodies are simplified boxes, and the DC current function shares the VΩ and COM sockets. Instrument arrangement is session state and is not in the backup. Tested in headless Chromium with SwiftShader, not on physical Windows GPUs and not calibrated. WebGL 2 is required; without it the 2D board is used. |
| `pcb-bench-supply` | Bench DC power supply on the PCB: voltage and current-limit settings, output enable, + and − cables to J1 or test points, polarity, constant-voltage and constant-current states, 3D body and 2D panel, as a real solver source | partial | intermediate | yes | yes | yes | `src/pcb/benchSupply.test.ts`<br>`src/pcb3d/supply.test.ts`<br>`tests/browser/pcb-supply3d.spec.ts`<br>`tests/browser/pcb-supply-screens.spec.ts` | Partial. Operable in the 3D workshop and the 2D panel; output drives the board solver. Not calibrated or validated. Teaching-model ranges, not manufacturer specifications. Leads are a fixed 0.05 Ω, not cable physics. No overvoltage, overcurrent or thermal trip; no isolation or floating output. Current limit is a voltage-reduction model. Bench settings are session-only (not saved). Locked during a mission. The meter has no series current input. See docs/PCB_POWER_SUPPLY.md and docs/BENCH_SUPPLY_RESEARCH.md. |
| `pcb-oscilloscope` | Oscilloscope on the PCB board (waveforms) | planned | advanced | yes | no | no | — | Not built. The board solver has no time-domain analysis, so the oscilloscope is shown as not supported on the board. |
| `pcb-thermal-board` | Thermal camera on the PCB board | planned | advanced | yes | no | no | — | Not built. No credible thermal model for copper or parts exists yet, so no thermal image is produced for the board. |
| `pcb-lcr-board` | LCR meter on the PCB board (impedance, capacitance, inductance) | planned | advanced | yes | no | no | — | Not built. The board has no AC or impedance analysis. |
| `pcb-track-resistance` | Copper track resistance inside the solver | planned | advanced | yes | no | no | — | Not built. Track resistance is shown as a material estimate in the inspector, but the solver treats copper as ideal, so long or thin tracks do not yet change the reading. |
| `pcb-gerber-export` | Gerber and drill export for manufacturing | planned | professional | yes | no | no | — | Not built. The Gerber specification is recorded as a possible future export target only. No Gerber compatibility is claimed. |
| `pcb-kicad-import` | Import of KiCad or Fritzing board files | planned | professional | yes | no | no | — | Not built. Both are design references under their own licences; no library data is bundled, and no import is claimed. |

## Research references

Each reference is recorded with its licence. Only concepts and public behaviour are used; no third-party source code is copied into this project.

- `circuitjs`: CircuitJS1, GPL-2.0 (concepts only; code not reused) https://github.com/pfalstad/circuitjs1
- `ngspice`: ngspice developer notes, modified BSD with GPL/LGPL exceptions per file (external tool only) https://ngspice.sourceforge.io/devel.html
- `wokwi`: Wokwi supported hardware (hosted service; UX reference only, source not reused) https://docs.wokwi.com/getting-started/supported-hardware
- `wokwiEsp32`: Wokwi ESP32 simulation guide (behaviour reference; no emulation claimed here) https://docs.wokwi.com/guides/esp32
- `internal`: Project roadmap and design notes (internal record) docs/DEVELOPMENT_ROADMAP.md
- `rapier`: Rapier physics, Apache-2.0 (candidate for mechanical interaction) https://rapier.rs/docs/
- `threePhysics`: three.js physics overview, MIT (rendering and physics add-ons) https://threejs.org/manual/pages/physics.html
- `kicadLicence`: KiCad licence page (primary, fetched): program GPLv3 or later, documentation GPLv3 or later or CC-BY 3.0 or later, libraries CC-BY-SA 4.0. Design reference only; no KiCad code or library data is bundled https://www.kicad.org/about/licenses/
- `fritzingLicence`: Fritzing parts LICENSE.txt (primary, fetched): graphics and documentation CC-BY-SA 3.0. No part files are bundled https://github.com/fritzing/fritzing-parts/blob/master/LICENSE.txt
- `threeCore`: three.js 0.188.0, MIT (npm registry and GitHub licence API, checked in this cycle; pinned in package.json) https://github.com/mrdoob/three.js
- `threeMit`: three.js LICENSE (primary, fetched): MIT. Not adopted for the PCB view, which is plain SVG https://github.com/mrdoob/three.js/blob/dev/LICENSE
- `ltspiceLicence`: LTspice licence agreement (excerpt from the primary PDF via search; forbids redistribution and use with excluded open-source licences). External tool only; nothing bundled https://ltspice.analog.com/software/License.pdf
- `copperResistivity`: Electrical resistivity table, copper 1.68e-8 ohm·m at 20 °C (Wikipedia, secondary; hyperphysics) https://en.wikipedia.org/wiki/Electrical_resistivity_and_conductivity
- `ipcStandards`: IPC-7351 and IPC-2221 (copyrighted standards). Cited only: no text or tables reproduced; footprint dimensions are our own educational values
- `flukeContinuity`: Fluke, How to test for continuity (primary manufacturer guidance, fetched): continuity and resistance need a de-energised circuit, and a part should be isolated from parallel branches. Cited for mission text only; no content copied https://www.fluke.com/en-us/learn/blog/digital-multimeters/how-to-test-for-continuity
- `flukeDiode`: Fluke, How to Test Diodes with a Digital Multimeter (manufacturer guidance; search excerpt, not fetched in full): a bad or open diode reads OL in both directions, a good silicon diode shows about 0.5 to 0.8 V forward, and power and capacitors must be off and discharged. Cited for the OL meaning only; no content copied https://www.fluke.com/en-us/learn/blog/digital-multimeters/how-to-test-diodes
- `gerberSpec`: Ucamco Gerber Layer Format Specification (downloads page, search excerpt; not implemented) https://www.ucamco.com/en/gerber/downloads

## Adding a discovery

1. Add an item to `CAPABILITY_INVENTORY` with its domain, level, sources, and limitations.
2. Set `implemented` and `tested` only when code and a test file exist. Set `status` to `planned` otherwise.
3. Run `npx vite-node scripts/generate-capability-inventory.ts`, then `npx vitest run src/lab/capabilityInventory.test.ts`.
