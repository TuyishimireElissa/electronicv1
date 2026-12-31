# Integration roadmap

Status as of cycle 2 on branch `arena/a6221a08-electronicv1`. "Done" means implemented and tested in this repository. "Planned" means not started. Nothing here is claimed as validated on physical hardware or on Windows GPUs.

## Phases

| Phase | Goal | Status | Evidence |
| --- | --- | --- | --- |
| 0. Protect and baseline | Recovery bundle, baseline checks, branch verified | **Done** | Bundle `/home/user/recovery-2.0/electronicv1-73e7262.bundle` (verified, exit 0); typecheck 0; Vitest 707 at the baseline |
| 1. Technology evidence | Registry, licence and browser checks; proofs of concept | **Partial** (the register covers about six columns per entry, not the full 24 fields; sections A–M are incomplete; Babylon.js and ammo.js licence reads open; `@google/model-viewer` and Vite/Vitest versions unverified) | `docs/MASTER_TECHNOLOGY_REGISTER.md`; `docs/architecture/proofs/three-bundle-poc/README.md` |
| 2. Architecture decisions | ADRs 0001–0006 | **Done** | `docs/architecture/decisions/` |
| 3. First integration: 3D PCB bench preview | Board model drawn in 3D; pick sets a probe through the store; keyboard alternative | **Done (preview)** | `src/pcb3d/`; 14 unit tests; 4 browser tests |
| 4. Physical multimeter and leads | Multimeter knob and leads as objects; mode changes the operation; leads move with the probe | **Partial**. Operable in headless Chromium: the dial turns by drag, click or keyboard and snaps to six detents shared with the 2D selector; the body moves on the bench and stays off the board; probe tips snap to test-point and pad IDs; red and black leads plug into VΩ or COM; readings come only from the board solver at the probe nodes; OL, over-range, lead and contact states are shown. Not done: cable physics (the leads are a visual approximation), calibration, physical Windows GPU validation, DC current on its own socket | `src/pcb3d/bench.ts`, `src/pcb3d/multimeter.ts`, `src/pcb/meterLeads.ts`, `src/pcb3d/PcbBench3D.tsx`, `tests/browser/pcb-multimeter3d.spec.ts` (20 tests) |
| 5. Bench supply | Voltage, current limit, output enable, changes to the electrical state | **Planned** | — |
| 6. Board holder and two-sided inspection | Holder slot, flip, component identity shared with the model | **Planned** | — |
| 7. Repair tools | Soldering station, hot-air, inspection tools as objects with real effects | **Planned** (no soldering physics claimed) | — |
| 8. One complete repair workflow | Enter the workshop, receive, inspect, measure, repair, verify, return tools | **Planned** | — |
| 9. Room and navigation | Room, bench, shelving; mobile navigation alternative | **Planned** (after phases 4–8) | — |
| 10. Reference engine check | ngspice or eecircuit-engine checks of solver netlists | **Planned** (dev-only) | ADR 0004 |
| 11. Asset pipeline | Compressed, embedded models with a file-URL browser test | **Planned** | ADR 0002 |
| 12. Other domains | Power, solar, PLC, embedded, computer hardware | **Planned**, see table below | — |

## What the 3D bench preview does and does not do (phase 3)

Does:

- Draws the PCB model from the same data as the 2D board: pads, tracks (F.Cu orange, B.Cu blue), vias, simplified component bodies.
- Places probe leads where the store's probe ids touch.
- Picks a pad, via or track by click, and sets the active probe (A or B). A keyboard list gives the same targets.
- Shows nothing that the 2D board or the solver does not know.

Does not:

- Show a reading in 3D. Readings stay in the 2D panel, reading the same store.
- Move any object physically. The camera orbits.
- Render component models from manufacturers.
- Work without WebGL 2 (it shows a message; the 2D board remains).

## Thirty engineering domains (Part 9 of the brief)

Status key: **Implemented** = working features with tests; **Partial** = some features; **Planned** = not started. "Relevant technology" points to the register. No domain beyond the first three is implemented.

| No. | Domain | Status | Teaching requirement (summary) | Relevant technology | Limitation / prerequisite |
| --- | --- | --- | --- | --- | --- |
| 1 | Electronics fundamentals | Partial | Ohm's law, dividers, measurement | Solver (ADOPT) | DC only in the PCB board |
| 2 | Analog circuits | Partial | Transistor switch, LED drive | Solver; BJT model | DC operating point; no AC analysis |
| 3 | Digital electronics | Partial | Logic gates in the breadboard and studio | Solver logic gates | No timing or mixed-signal engine |
| 4 | PCB design and repair | Partial | Faults, measurement, repair missions | PCB model (ADOPT); three.js preview | No layout tools, no manufacturing export |
| 5 | Embedded systems | Planned | Pin I/O, timers, serial | FreeRTOS, Zephyr, Renode (future) | No firmware execution |
| 6 | Microcontrollers | Planned | Architecture, peripherals | Renode, QEMU (external, future) | No emulation claimed |
| 7 | Firmware | Planned | Build, flash, debug | PlatformIO, OpenOCD (future) | No toolchain integrated |
| 8 | Computer hardware | Planned | Power rails, buses, BIOS concepts | QEMU (external) | Whole-machine emulation does not model board repair |
| 9 | Motherboard engineering | Planned | Rail faults, decoupling, diagnostics | PCB solver (future larger netlist) | Needs a rail and load model |
| 10 | Networking | Planned | Ethernet, TCP/IP basics | Not selected | Outside the electrical model |
| 11 | Communication systems | Planned | UART, SPI, I2C, CAN | Protocol models (future) | Needs clocked models |
| 12 | Power electronics | Planned | Buck and boost, switching | Solver transient (future) | No switching-loss model |
| 13 | Batteries | Planned | Charge, discharge, equivalent circuit | Solver (future) | No state-of-charge model |
| 14 | Solar energy | Planned | Irradiance, PV curves | pvlib (future, BSD-3) | Needs precomputed data or WASM path |
| 15 | Inverters | Planned | DC-AC stages | Power model (future) | Mains-adjacent: virtual only (ADR 0006) |
| 16 | Household AC and DC systems | Planned | Principles, protection, calculations | Solver (future) | Virtual only (ADR 0006) |
| 17 | Industrial electronics | Planned | Sensors, actuators | OpenPLC reference (GPL, no code) | No model yet |
| 18 | PLCs | Planned | IEC 61131-3 languages | Reference only (standard copyrighted) | No runtime |
| 19 | Automation | Planned | Sequences, interlocks | Not selected | No runtime |
| 20 | Robotics | Planned | Kinematics, sensors | ROS 2, Gazebo, Webots (not relevant now) | Desktop-scale tools |
| 21 | Control engineering | Planned | PID, step response | Not selected | No control model |
| 22 | FPGA | Planned | HDL, logic synthesis | Not selected | Out of current scope |
| 23 | DSP | Planned | Filters, sampling | Not selected | Out of current scope |
| 24 | RF | Planned | Impedance, transmission lines | Not selected | Out of current scope |
| 25 | Semiconductor engineering | Partial | Diode, BJT, MOSFET models | Solver library parts | Simplified models, labelled in the inventory |
| 26 | Signal integrity | Planned | Reflection, impedance control | Not selected | Requires a transmission-line model |
| 27 | Hardware security | Planned | Secure boot concepts | Not selected | Teaching only, no claims |
| 28 | AI hardware | Planned | Accelerators, memory bandwidth | Not selected | Out of current scope |
| 29 | Thermal engineering | Planned | Thermal resistance, heatsinks | Educational approximation (future) | Not a physical model |
| 30 | Advanced electrical testing | Partial | Multimeter rules, safety, refusal | `src/pcb/measure.ts` (ADOPT) | Virtual instruments only; not calibrated |

Domains D–H in the earlier research brief (embedded, computer hardware, power and mains, industrial, advanced) are covered by rows 5–24 above. The research for each is recorded only as far as the register records it. Row-level research depth is **not** complete for rows 5–24; the register marks each unverified item NV.

## Missing capabilities (Part 12, item M)

Not implemented, in priority order for the realism brief:

1. Physical multimeter with a selector, terminals and leads (phase 4).
2. Bench supply with voltage, current limit and output enable (phase 5).
3. Board holder with two-sided inspection (phase 6).
4. Repair tools with real effects (phase 7). No soldering physics is claimed.
5. One complete repair workflow from entering the workshop to returning tools (phase 8).
6. Room and navigation, including a mobile navigation alternative (phase 9).
7. Sound (optional, user-controlled, off by default).
8. Lower-performance mode for ordinary Windows computers.
9. Performance budget measured on Windows hardware.
10. Accessibility audit with a screen reader.
11. Reference engine comparison (ngspice or eecircuit-engine).
12. Asset pipeline with compressed embedded models and a file-URL test.
13. Domains 5–24 (table above).
14. Multi-fault missions and board generalisation from the 1.13.0 plan (`docs/DEVELOPMENT_ROADMAP.md`).
15. Wired ESD-bench and cabinet objects in 3D.

## Constraints that bind every phase

- Single offline HTML release; no external asset URL (ADR 0002).
- WebGL 2 required for 3D; 2D path must remain (ADR 0005).
- No physics engine unless a measured case appears (ADR 0003).
- One source of truth: readings come from the solver through `readPcb`.
- Mains and high-voltage content is virtual only (ADR 0006).
- Licences recorded before any asset is added (`docs/ASSET_AND_LICENCE_REGISTER.md`).
