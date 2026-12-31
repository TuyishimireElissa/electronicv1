# Development roadmap

## Current checkpoint

- Branch: `arena/a6221a08-electronicv1`.
- Current milestone: professional Virtual lab audit, Arduino/thermal rework, board-profile validation, component drills, documentation reconciliation, and portable-release verification.
- The original Workshop, Free bench, saved-project format, and schema-1 full-lab backup are preserved.

The catalogue is an audit of behavior, not a claim that every requested hardware item is simulated. Planned entries remain reference-only until their interactive behavior and tests exist.

## Completed in this milestone

- [x] Add the separate Virtual lab route while retaining Workshop as the default.
- [x] Model exactly 830 and 400 breadboard holes, internal row nets, separate centre channels, and documented continuous educational rails.
- [x] Translate breadboard placements into the existing solver and support solver-backed meter measurements, placement, orientation, probes, and versioned import/export.
- [x] Add the guided dark-LED repair mission with evidence, replacement, failed verification while the fault remains, and passing verification after repair.
- [x] Add the Arduino Uno rework mission with PH1/115-in-1 enforcement, isolation and safety interlocks, microscope/meter evidence, desoldering, tweezers placement, solder feed/temperature checks, and fresh solver verification.
- [x] Add KADA 878D and 8586 behavioral rework missions with temperature, airflow, standoff, heating/cooling, safe handling, microscope zoom/focus, replacement/reflow, scoring, persistent progress, and existing repair verification.
- [x] Add a restricted behavioral Arduino-like firmware interpreter, code editor, serial monitor, GPIO/analog/PWM/timers/interrupts, and Wire/SPI event traces.
- [x] Add eight declared board profiles with board-specific GPIO/PWM/analog maps, ESP8266 aliases, ADC saturation, and unsupported-pin errors; no compiled AVR/ESP32 emulation is claimed.
- [x] Add environmental controls and working DHT11-style and HC-SR04-style serial examples.
- [x] Add selected component drills for peripherals, DC motor/driver behavior, MB102/buck/boost equations, generic PC compatibility, and RJ45 continuity repair.
- [x] Verify eight educational logic-analyzer channels and thresholded CSV export; the 24 MHz hardware sample-rate claim remains unvalidated.
- [x] Replace proportional current-limit voltage jumps with a bounded solver search and add numerical/browser regressions for a nonlinear LED load.
- [x] Audit the searchable catalogue to **111 entries: 8 functional, 44 behavioral, 59 planned**, with verification metadata and an item-by-item generated checklist.
- [x] Reconcile the professional lab, modeling, coverage, README, and Windows-release documentation with implemented behavior and limitations.

## Next systematic slices

### 1. Complete exact embedded and peripheral variants

- Confirm exact board revisions and manufacturer pinouts before promoting any behavioral profile to a hardware-accurate model.
- Add barometric pressure, MG995 servo, 2WD/4WD chassis, sensor-kit groupings, and component-specific peripheral fault exercises.
- Add exact L298N behavior only after a datasheet-backed model and tests exist; the current motor drill is generic.
- Add genuine AVR/ESP32 emulation only with a validated emulator and test corpus. Otherwise retain explicit behavioral labels.
- Keep RFID, SIM800L, Micro SD, RTC, displays, and load-cell models offline and clearly educational; do not imply RF, carrier, filesystem, or calibrated hardware behavior.

### 2. Expand power electronics and diagnostics

- Implement the 12 V/2 A adapter, battery holders, TP4056 charging, and exact converter variants only with datasheet references and analytical tests.
- Add charging simplifications, fault injection, and diagnostics with explicit safety limits.
- The existing bench supply has voltage/current limiting, but physical isolation, mains qualification, thermal behavior, and damaged-battery safety remain unimplemented.
- Keep mains and damaged-battery operations simulated and excluded from qualification.

### 3. Expand computer repair and networking

- Add individual motherboard/CPU/cooler/RAM/SSD/PSU/case/cable/GPU catalogue models and physical assembly/disassembly exercises.
- Add executed boot-state simulation or clearly labelled simulated POST variants and simulated PSU testing; no BIOS execution or PSU qualification is currently claimed.
- Add server/rack identification and accessories.
- Add RJ45 crimping, punch-down, physical cable testing, switch/router port indicators, and fault exercises. The RJ45 drill and the network cable tester are wire-map/continuity training models only (the tester adds a far-end map and crimp-inspection check, but no length, crosstalk, PoE, or link-speed measurement).

### 4. Complete the tool and measurement cabinet

- Validate the behavioral KADA 878D/8586 models against exact manufacturer datasheets and physical calibration before claiming manufacturer-specific accuracy. Their current thermal, airflow, damage, and safety behavior is educational and locally tested only.
- The standalone inspection-microscope bench is now behavioral (pan, zoom, focus, light modes, evidence, and guided surveys). Calibrated optical magnification and physical defect detection remain planned.
- Validate a real 24 MHz eight-channel analyzer acquisition model before claiming its hardware sample rate.
- Add component-specific models only after datasheet references and analytical tests are available.
- Preserve the existing oscilloscope, generator, multimeter, logic analyzer, LCR, counter, thermal, tester, and Bode workflows.

### 5. Complete academy and mission coverage

- Turn each behavioral pathway into explanations, demonstrations, practical tasks, assessments, feedback, and persisted actual task completion.
- Add the missing Arduino sensor, LCD, jumper, orientation, and full PC startup missions with variants and evidence-led workflows.
- Never pass a mission while any required fault remains.

## Verification and release discipline

Run the following from the repository root after each completed slice:

```bash
npm run typecheck
npm test -- --reporter=dot
npm run build
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/tmp/chromium LD_LIBRARY_PATH=/tmp/al2023/lib npm run test:browser -- --workers=1
npm run release:windows
unzip -t release/Electronics-Master-Lab-1.7.0-windows.zip
```

The Chromium override is sandbox-specific. Normal development and CI use the Playwright-installed browser. `release:windows` also runs the production build and package script. Inspect screenshots after visual changes and test the exact packaged HTML offline where supported. The tracked offline-release spec builds the package and opens it from `file://` with browser networking disabled.

Do not claim remote CI, physical Windows launcher execution, real-hardware validation, or manufacturer-specific accuracy without executing and recording those checks separately. Record the actual final test counts, package path, and ZIP integrity result in README.md only after they pass.

## Resume instructions

If a tool-call limit interrupts this work:

1. Stay on `arena/a6221a08-electronicv1`; do not create or switch branches. Push only the current branch if a push is explicitly requested.
2. Run `git status --short` and inspect `docs/PROFESSIONAL_LAB_COVERAGE.md` for unfinished items.
3. Preserve all existing tracked and untracked work, including the Rework and drill files; commit only intended source, tests, and documentation.
4. Preserve the Workshop, Free bench, solver, saved-project format, and schema-1 full-lab backup.
5. Resume with the next unchecked slice above. Keep planned catalogue entries labelled **P** until their interactive behavior and tests exist.
6. Re-run focused tests after edits, then the full unit/browser/build/package checks before committing completed work.
7. Professional storage keys are `eml:professional-breadboard-v1`, `eml:professional-firmware-v1`, `eml:professional-rework-v1`, and `eml:professional-thermal-v1`. Component-drill controls are local panel state. Existing project and backup formats must remain compatible.

## Professional workshop: status and resume plan (1.5.0)

The 1.5.0 slice added the solver-backed transistor and MOSFET switch drill with a push button, plus the catalogue promotions for 2N2222A, 2N3904, IRF3710, and push buttons. Catalogue status is now 111 entries: 8 functional, 50 behavioral, 53 planned. The coverage document is regenerated from `src/lab/catalogue.ts` by `.arena/generate-coverage.ts` (local only; run it with `npx vite-node .arena/generate-coverage.ts` after catalogue changes).

Not yet done from the full workshop request, in suggested order:

1. **Workshop scene upgrade.** Circuit-board zoom, rotation, and component inspection exist in the thermal and mouse benches. Still missing: a single bench that combines screwdriver, tweezers, and clamp interactions with a visible multimeter probe on every board.
2. **Logic analyzer.** The 8-channel analyzer exists with thresholded CSV export. A visible multi-channel timing display driven by solver transients is still missing, and the 24 MHz label stays unvalidated.
3. **Catalogue planned items (53).** Candidates with an existing solver model: 5.1 V Zener (`zener`), SN74LS00N and CD4049 (`logic-nand`, `logic-not`), and push-button debounce as a separate exercise. Regulators (L7805, 7809), LDR, buzzer, and electrolytic capacitor need new component models before promotion. Arduino Nano, Mega, Leonardo, and Micro have declared profiles; ESP32 and ESP8266 remain behavioral by declared profile only.
4. **Training missions.** Diagnostic cases have evidence, diagnosis, repair, and verification. Beginner hints and saved progress exist in the switch drill only. Next: add beginner hints and an advanced challenge to each diagnostic case, with saved progress in `eml:diagnostic-cases-v1`.
5. **Tools already listed as behavioral** (screwdrivers, tweezers, clamp, desoldering pump, KADA 878D, 8586, microscope) keep their existing bench-scoped models; a unified tool cabinet is not yet built.

Verification commands for the next slice are unchanged: `npm run typecheck`, `npx vitest run`, `npm run build`, the Playwright command in this file, and `npm run release:windows`.

## Workbench 2.0 status (1.6.0)

The 2.0 request has eight phases. This section records what is verified now and what is not. Nothing below is marked done unless a test covers it.

| Phase | Status | Evidence |
| --- | --- | --- |
| 0. Verify repository and reported state | Done | Remote, branch, commit, and clean-tree checks. The handover counts were stale (1.5.0 tree: 440 unit tests, 67 browser tests). |
| 1. Functionality coverage audit | Partial | Shared-state map below. The per-item audit table is not complete. |
| 2. Unified workbench (ESD bench, mat, storage, cabinet, tools) | Partial | Only the shared breadboard bench is done (1.6.0). Multimeter and Oscilloscope measure the breadboard board or the studio schematic. Not built: ESD bench, cabinet, zoom and camera, probe contact on real test points, screwdriver, tweezers, microscope, soldering, desoldering, hot-air, logic analyzer, and component tester in one scene. |
| 3. Complete repair experience | Not started | Existing repair missions and diagnostic cases are unchanged from 1.4.0 and 1.5.0. |
| 4. Simulation foundation | Partial | DC and transient solver, measurements, and analytic tests exist. Tolerances, uncertainty, and a shared fault-injection layer are not built. |
| 5. Embedded training | Not started | Existing firmware and peripheral bench models are behavioural. ESP32 and ESP8266 remain planned. |
| 6. Academy and missions linked to the workbench | Not started | |
| 7. QA | In progress | At 1.6.0: typecheck, 450 unit tests, production build, 69 browser tests. Windows execution, hardware validation, and calibrated accuracy are not claimed. |
| 8. Documentation and release | In progress | README, roadmap, and modelling notes updated for 1.6.0. Coverage matrix not regenerated for this slice. |

### Shared state map (Phase 1, partial)

- **Breadboard board** (`src/lab/breadboardStore.ts`): shared by the Breadboard workbench and by the instrument bench when the Breadboard source is selected.
- **Studio circuit** (`LabContext.circuit`): the schematic, saved projects, lessons, and repair missions use it. Editing controls act on it.
- **Bench circuit** (`LabContext.benchCircuit` and `benchSimulation`): the studio circuit or the breadboard circuit, chosen by `eml:bench-source-v1`. The Multimeter and Oscilloscope read it.
- **Explicit results**: the repair panels and the diagnostic case panel pass their own result to the Multimeter. Oscilloscope exercises use their own circuit.
- **Not yet shared**: Sources, Bode plot, LCR meter, frequency counter, logic analyzer, thermal camera, component tester, and the workshop tool cabinet read the studio circuit.

### Main architectural limits

- The solver runs once for the studio circuit and once for the breadboard bench. No single netlist serves every tool.
- Breadboard connectivity comes from the hole model in `src/lab/breadboard.ts`. Contact resistance and wire resistance are not modelled.
- The breadboard workbench keeps its own probe state (its `probeA` and `probeB`), separate from the dock probes.

### Next slices (in order, as at 1.7.0; step 1 is complete at 1.8.0)

1. Complete the Phase 1 audit table for every catalogue item, using the coverage matrix status definitions.
2. Route the remaining instruments (Sources, Bode, LCR, counter, logic) through the bench circuit, or label them as studio-only where that is the honest answer.
3. ~~Add probe contact on real breadboard holes for the dock multimeter.~~ Done in 1.7.0: the dock Multimeter reads the workbench probe holes (DC V, resistance, continuity, diode, DC A). AC voltage is refused on the board. See `src/lab/benchProbes.ts`.
4. Build the workbench scene (ESD bench, storage, tool cabinet) and the tool interactions, one tool at a time, each with a test.
5. Build one complete low-voltage repair mission only after items 1 to 4.

### Capability inventory (1.7.0)

The master inventory is `src/lab/capabilityInventory.ts`, generated into `docs/CAPABILITY_INVENTORY.md` by `scripts/generate-capability-inventory.ts`. It holds 41 items: 8 functional, 16 modelled, 7 partial, 10 planned. None is validated against hardware or datasheets. The test `src/lab/capabilityInventory.test.ts` enforces the evidence rules and fails on missing test files.

Step 1 is done in 1.8.0: the bench power supply, LCR meter and thermal camera read the board; the function generator, logic analyzer, frequency counter, component tester and Bode plot are labelled studio-only with reasons (`src/lab/instrumentBench.ts`).

Step (a) is done in 1.9.0 (see the next section). Step (b) is done in 1.10.0 (see the PCB section below). Step (c) is done in 1.11.0 (see the PCB fault missions section). Next: (d) add board AC or transient support only if the board gains timed parts.

## ESD bench and tool cabinet (1.9.0)

The Virtual lab has a new **ESD bench & cabinet** tab (`src/lab/WorkshopCabinet.tsx`, styles in `src/lab/workshopCabinet.css`). It is a two-dimensional bench scene: a static-dissipative mat with a selected-tool panel, and a cabinet of 19 tools in five drawers (measure, build and probe, inspect, rework, storage and safety). The registry is `src/lab/toolCabinet.ts`.

- **15 available tools** open an existing working view. Instruments open on the instrument rack (`instrumentBench` tab ids). Lab tools open their Virtual lab tab (`bench`, `rework`, `thermal`, `microscope`, `catalogue`). The registry test checks that every target resolves.
- **4 planned tools** are listed with their limits and have **no open action**: ESD mat and wrist strap (guidance only), PCB inspection view (no PCB model yet), helping hands and flux, and BGA rework (needs a package and thermal model first).
- The ESD mat is guidance text. It is not an ESD model, and it does not replace the mission ESD interlock. That interlock is a separate behavioural catalogue item, `ESD mat and wrist strap`, in `docs/PROFESSIONAL_LAB_COVERAGE.md`.
- Tests: `src/lab/toolCabinet.test.ts` (5 unit tests: unique ids and groups, priority tools available, targets resolve, planned tools have no target, limits stated) and `tests/browser/workshop-cabinet.spec.ts` (tab opens, instrument hand-off, lab hand-off, planned tool disabled).
- The inventory item `esd-mat-storage-cabinet` moved from planned to **partial** in `src/lab/capabilityInventory.ts`.

Note for 1.11.0: the cabinet's **PCB inspection view** entry is now **available** and opens the PCB board tab (see the 1.11.0 section). The four-planned count above is from 1.9.0 and is no longer current.

## PCB fault missions (1.11.0, step c)

**Done and tested** (inventory items are in `src/lab/capabilityInventory.ts`):

- A receiving-to-verification workflow on the LED card: assignment, inspection, measurement, diagnosis, repair and verification, with a completion report and a score. `src/pcb/missions.ts`, `src/lab/PcbMissionPanel.tsx`. Item `pcb-fault-missions`.
- Power isolation for resistance, continuity and diode readings in a mission. The supply is removed from the compiled circuit for those modes. Item `pcb-power-isolation`.
- Mission progress saved in the browser, resumed after reload, and included in the full-lab backup with a recovery snapshot. `src/pcb/missionStore.ts`, `src/state/backup.ts`. Item `pcb-mission-persistence`.
- The cabinet's PCB inspection view opens the PCB board tab (`src/lab/toolCabinet.ts`).
- Inventory: `repair-mission-low-voltage-pcb` moved from planned to **partial** (one scenario, one fault). `pcb-layout-inspection` moved from planned to **partial** (a board drawing and inspector, not a layout editor).

**Verified by:** `src/pcb/missions.test.ts` (analytical values, the faulty and repaired board, the diagnostic path, scoring, hints by mode, isolation, persistence), `src/state/backup.test.ts` (mission section export, restore, older backups, damaged section, recovery snapshot), and `tests/browser/pcb-mission.spec.ts` (receipt to verified repair, with a reload during the repair, and the bench board returned on leaving).

**Partial or not done:**

- One scenario only. Several simultaneous faults and further boards are planned.
- No soldering, reflow, or heat physics. Repairs are model edits.
- The free bench board is still not in the full-lab backup. Only the board kept aside by an active mission is.
- Track resistance, board AC, LCR, oscilloscope and thermal on the board remain planned (`pcb-track-resistance`, `pcb-oscilloscope`, `pcb-lcr-board`, `pcb-thermal-board`).
- Gerber export and KiCad or Fritzing import remain planned.

**Research:** the step c section of `docs/PCB_RESEARCH.md`. **Architecture:** `docs/PCB_MISSION_ARCHITECTURE.md`.

**Next:** step (d), board AC or transient support, only if timed parts are added to the board.

## PCB board model (1.10.0, step b)

**Done and tested** (inventory items are in `src/lab/capabilityInventory.ts`):

- Physical board model with layers, tracks, pads, through-hole and SMD footprints, plated vias, zones, silkscreen, and placement and rotation. `src/pcb/model.ts`, `footprints.ts`, `samples.ts`. Item `pcb-board-model`.
- Layer-aware copper connectivity and nets. `src/pcb/connectivity.ts`. Item `pcb-copper-connectivity`.
- Compilation of the board to the existing solver circuit, with no change to the solver. `src/pcb/compile.ts`.
- Nine fault kinds stored as data on real elements, each with a visible mark, a measurable change, removal that restores the design exactly, and a repair that fits the correct part. `src/pcb/faults.ts`, `repair.ts`. Item `pcb-fault-injection`.
- Trace across copper and fault links. `src/pcb/trace.ts`. Item `pcb-trace`.
- Board multimeter: DC volts, resistance, continuity, diode, and DC current through one part. Item `pcb-meter-board`.
- PCB workspace in Virtual lab, with zoom, pan, layers, selection, inspector, probes, trace, faults, and instrument status. `src/lab/PcbWorkspace.tsx`, `PcbBoardView.tsx`. Item `pcb-workspace-ui`.
- Board saved in the browser with confirmed sample replacement. `src/pcb/store.ts`. Item `pcb-persistence`.
- Footprint geometry is **modelled**, not IPC-derived. Item `pcb-footprints`.

**Verified by:** unit tests in `src/pcb/` (analytical checks, one per fault kind, exact recovery, trace, meter, hit-testing, persistence) and 3 browser specs in `tests/browser/pcb-workspace.spec.ts`.

**Partial or not done:**

- Track resistance is not in the solver. Tracks are ideal, and the inspector shows a material estimate only. Item `pcb-track-resistance` is **planned**.
- Oscilloscope, LCR meter, and thermal camera on the board are **planned**, and the board says so. Items `pcb-oscilloscope`, `pcb-lcr-board`, `pcb-thermal-board`.
- The full-lab backup does not include the PCB board.
- Gerber export and KiCad or Fritzing import are **planned** (`pcb-gerber-export`, `pcb-kicad-import`).

**Research:** `docs/PCB_RESEARCH.md`. **Architecture and mapping:** `docs/PCB_ARCHITECTURE.md`.

**Next:** step (c), the low-voltage repair mission. It uses this model, and it is not started in 1.10.0.

## PCB fault scenarios and simulated continuity (1.12.0)

Delivered in this stage (see `docs/PCB_MISSION_ARCHITECTURE.md`, 1.12.0 update, and `docs/ENGINEERING_RESEARCH.md`):

- Five LED-card scenarios: open track, copper short, wrong value, failed LED, cracked return track. Each uses the same fault engine and solver.
- Continuity is a simulated resistance on the unpowered board, with a labelled 30 Ω beep threshold. A cracked track above the threshold does not beep but is not open.
- An open diode reads OL. Part faults accept any pad of the part.
- A scoring error (two checks on the same nets) was found and fixed, with a regression test.
- Inventory: 59 items (functional 19, modelled 17, partial 10, planned 13). The new item `pcb-mission-scenarios` is functional with tests. The mission item is partial, because other boards and multi-fault boards are not done.

Not done in this stage (planned, prioritised):

1. **Multi-fault and reversed-polarity scenarios.** Needs a polarity fault in the engine and tests for simultaneous faults. Highest value for the PCB track.
2. **Second board with a different design** (for example the divider card with a mission), to show the engine is not tied to the LED card.
3. **Research for domains D to H** (embedded, computer hardware, power and solar, industrial control, advanced fields). Each needs primary sources, a licence record and a decision before any content is added. Rwanda electrical and safety requirements need authoritative sources before any statement is made.
4. **Virtual household and high-energy DC modules.** Virtual only, no live-work instructions, and only after step 3 research.
5. **Desktop tab-strip overflow.** The professional tab strip extends past the right edge at 1440 px (a 154 px horizontal overflow was measured on the PCB tab). Not confirmed as pre-existing against 1.11.0. To check and fix in the next stage.

## Electronics Master Lab 1.13.0 — in progress (not released)

Status at the time of writing. The version is still 1.12.0 and no 1.13.0 portable release has been built. The
release gate (typecheck, unit tests, browser tests, build, Windows package) runs only after every part below is
complete or is labelled as not done.

Done in this cycle:

- **Shared power state (Part 2).** The PCB bench and the missions use one rule in `src/pcb/power.ts`. Resistance, continuity
  and diode readings are refused while the board is energised, or while a capacitor holds stored charge. Only an isolated
  board takes passive readings. The reading is taken on the displayed circuit, so no hidden unpowered copy is measured.
  The bench has a supply switch and a discharge action. Tests: `src/pcb/power.test.ts`, `src/pcb/solver.test.ts`,
  `src/pcb/missions.test.ts`, `tests/browser/pcb-power.spec.ts`.
- **Second board (Part 4, partial).** The transistor switch card (`createTransistorCard`) is a different topology: base
  drive through an NPN sets the LED current. Its expected values are analytic (diode equation, library parameters) and
  tested in `src/pcb/transistorCard.test.ts`. A beginner repair mission (`transistor-open-base`) uses the same workshop
  tools and mission rules as the LED card, and runs end to end in `tests/browser/pcb-transistor.spec.ts`.
- **Board-agnostic missions (Part 3, partial).** Each mission builds its board from `mission.base()`. The engine has no LED
  logic; the LED-specific tests now check each check's elements against that mission's own board.

Not done in this cycle (honest status):

- **Multi-fault missions (Part 5)**: planned, not built. Missions still hold one hidden fault. See the inventory item `pcb-multi-fault`.
- **Reversed polarity**: planned, not built. See `pcb-reversed-polarity`.
- **Full board and mission definition fields (Part 3)**: metadata, pads and nets are generated from the data, but a
  registry with difficulty, hints per board and scoring per board is not built.
- **Research for domains D–H and Rwanda electrical and safety requirements (Part 6)**: not done in this cycle. No new sources
  were fetched for this step, and no new source is recorded in `docs/ENGINEERING_RESEARCH.md` for it.
- **Unified architecture document, visual interaction and curriculum (Parts 7–9)**: not done in this cycle.
- **Windows portable release for 1.13.0 (Part 12)**: not built. No version bump has been made.

## Cycle 2: technology programme (unreleased, version still 1.12.0)

Status and evidence are in `docs/INTEGRATION_ROADMAP.md`. Summary:

- **Done:** recovery bundle and baseline (typecheck 0, Vitest 707 before this cycle's additions); technology register with licence checks; six ADRs; proof of concept for three.js against React Three Fiber and for GLB over `file://`; the 3D PCB bench preview (`src/pcb3d/`) with 14 unit tests and 4 browser tests.
- **Measured:** three.js adds about 142 kB gzip to the main JavaScript; the offline release HTML grew from 1,316,190 to 1,893,707 bytes.
- **Open:** physical multimeter, bench supply, board holder, repair tools, the complete repair workflow, room and navigation, sound, lower-performance mode, Windows performance budget, accessibility audit, reference engine comparison, asset pipeline, domains 5–24.
- **Open from 1.13.0 (unchanged):** generalised board and mission definitions, multi-fault missions, polarity fault (only if consistent across solver, compile and measurement), research domains D–H, Rwanda requirement sources (conflict on the standard number to be resolved with RSB), and the version bump (not made; the release is not claimed).
