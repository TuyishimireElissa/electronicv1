# Electronics Master Lab

A local-first electronics learning workbench and repair-career game built with React, TypeScript, and Vite. It combines a modified-nodal-analysis circuit solver with a schematic editor, virtual instruments, guided lessons, eight legacy learning pathways, a detailed 2.5D repair workshop, measurement-driven repair missions, and a professional Virtual lab with connected breadboards, Arduino and KADA/8586 thermal rework missions, a mission microscope and standalone inspection microscope bench, eight behavioral board profiles, component drills with a network cable tester, and an audited catalogue. No account, API key, microphone, camera, or network simulation service is required. See [the game controls and visual model](docs/GAME.md), [the professional laboratory guide](docs/PROFESSIONAL_LAB.md), and [its complete coverage checklist](docs/PROFESSIONAL_LAB_COVERAGE.md).

## Run locally

Use Node.js 20 or a newer current LTS release.

```bash
npm ci
npm run dev
```

Open **http://localhost:5173**. Vite binds to `0.0.0.0`, so the same development server also works in a forwarded-development environment. The original **Workshop** is the default; choose **Virtual lab** for connected breadboards, Arduino and KADA/8586 thermal rework, behavioral firmware, component drills, and the audited professional catalogue.

Other useful commands:

```bash
npm run typecheck  # TypeScript project check
npm test           # Vitest unit and numerical suite (browser specs excluded)
npm run build      # Typecheck and production bundle in dist/
npm run preview    # Serve the production build on 0.0.0.0
```

## Portable Windows release (version 1.12.0)

Normal Windows users do **not** need Node.js, Python, a development server, administrator rights, or an internet connection. Node 20 is needed only to build a release from this repository.

From the repository root, with Node 20 installed, run in PowerShell or Command Prompt:

```powershell
npm ci
npm run release:windows
```

`release:windows` runs the typechecked production build and then the dependency-free packaging script in `scripts/package-windows.mjs`. It creates:

```text
release/Electronics-Master-Lab-1.12.0-windows.zip
release/Electronics-Master-Lab-1.12.0-windows/
  index.html                 # self-contained JS + CSS; open directly
  START-WINDOWS.cmd          # double-click browser launcher
  START-WINDOWS.ps1          # alternate PowerShell launcher
  README.txt                 # package-specific startup notes
  version.json               # app version and offline-release metadata
```

To start the lab, extract the **complete ZIP folder** to a writable location, then double-click `START-WINDOWS.cmd`. The default browser opens `index.html`. If the launcher does not open, open `index.html` directly from that folder. The PowerShell alternative is `.\START-WINDOWS.ps1` when PowerShell script execution is permitted. No local web server is required.

The HTML embeds the production JavaScript and CSS and uses relative/no external runtime assets. `version.json` and the Settings page report app version `1.9.0`; the backup schema is version `1`. The package is a portable browser application, not a native Windows executable or installer.

### Download a CI-built release

The Windows GitHub Actions job publishes the release as a workflow artifact named `electronics-master-lab-windows-<run_id>-<run_attempt>`. To download it:

1. Open the repository’s **Actions** tab and choose a completed **Verify Electronics Master Lab** run for this branch/commit.
2. Open the run summary and scroll to **Artifacts**. Download `electronics-master-lab-windows-<run_id>-<run_attempt>.zip` from the Windows job.
3. Extract that downloaded artifact ZIP. Inside it is `Electronics-Master-Lab-1.12.0-windows.zip`.
4. Extract the inner release ZIP as well, then double-click `START-WINDOWS.cmd` inside the extracted `Electronics-Master-Lab-1.12.0-windows` folder. Alternatively, run `.\START-WINDOWS.ps1` in PowerShell or open `index.html` directly.

The artifact is produced only after the Windows job’s launcher probe and browser workflows succeed. A local build can instead be copied directly from `release/Electronics-Master-Lab-1.12.0-windows.zip`.

### Offline and data checks

For a normal Playwright installation, the tracked offline test builds the package automatically and opens the exact packaged HTML with the browser context offline:

```powershell
npm run test:browser -- tests/browser/offline-release.spec.ts
```

It verifies startup, project save/reload, full-lab backup export, and restore with the page loaded from `file://` and browser networking disabled (the test runner may still start its development server for the other specs). The sandbox-only command used for this checkout was:

```bash
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/tmp/chromium LD_LIBRARY_PATH=/tmp/al2023/lib npm run test:browser -- tests/browser/offline-release.spec.ts
```

That override is not a tracked dependency or a CI requirement. Standard local and CI runs use Playwright's own Chromium installation.

The Windows CI job also runs `scripts/verify-windows-launchers.ps1`. That script extracts the actual ZIP, checks all five deliverables and version metadata, runs both generated launchers with a diagnostic probe and a system-only PATH, and verifies that each launcher receives the extracted `index.html` path. This verifies launcher routing without requiring Node.js; it is not a claim that a desktop browser opened during the probe. The same Windows job runs the offline Playwright workflow for actual browser startup and project saving. Neither Windows result has been executed in this Linux checkout.

Browser storage is local to the browser profile and can depend on the browser and file location. It does not synchronize between devices, browsers, or profiles. In **Settings → Full-lab backup**, export a versioned JSON backup before moving the folder, clearing site data, or upgrading. **Choose backup to restore** validates the entire file and asks for confirmation before replacing the local lab. Individual project import/export remains available in Circuit Studio.

`dist/` can still be served by any static web server for development or hosted use; it is not the required Windows startup path.

## Reproducible browser tests and CI

The tracked suite uses the standard `@playwright/test` dependency and configuration in `playwright.config.ts`. It runs one worker, starts Vite on port 5173, retains failure traces, and does not depend on ignored `.arena` scripts or a sandbox-specific Chromium package. The `pretest:browser` and `pretest:browser:ui` hooks build the portable package before the specs, so the offline spec works from a fresh checkout.

For a normal local installation:

```bash
npx playwright install chromium
npm run test:browser
# Optional interactive runner:
npm run test:browser:ui
```

`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` is an optional override for a preinstalled local Chromium binary; it is not needed by CI. The Ubuntu workflow installs Chromium and system libraries with `npx playwright install --with-deps chromium`. The Windows workflow uses `npx playwright install chromium`, runs the launcher probe, and uploads the portable ZIP as a downloadable artifact. Both workflows include a portable-package step, but remote CI has not been executed in this checkout; configured jobs are not remote release certification. Actual Windows launcher execution has also not been performed here.

Vitest explicitly excludes `tests/browser/**`, so `npm test` never tries to execute Playwright specs. Run browser workflows separately and serially; parallel Chromium workflows can exhaust sandbox resources.

## Completed work

- [x] Professional Virtual lab: exact 830/400-point hole models with internal nets, solver-backed measurements, parts placement/orientation, keyboard navigation, and separate versioned board persistence.
- [x] Guided dark-LED repair with isolated forward-bias evidence, replacement, failed verification while the open fault remains, and fresh passing verification after repair.
- [x] Behavioral firmware interpreter with code editor, serial monitor, GPIO/analog/PWM/timers/interrupts, environmental inputs, eight declared board profiles, and clearly labelled Wire/SPI traces; no compiled AVR/ESP32 emulation is claimed.
- [x] Arduino rework mission with PH1/115-in-1 enforcement, isolation and safety interlocks, microscope/meter evidence, desoldering, tweezers placement, solder feed/temperature checks, and fresh solver verification.
- [x] Component drills for selected peripherals, solver-backed DC motor/driver behavior, MB102/buck/boost equations, generic PC compatibility, RJ45 continuity repair, and a two-unit network cable tester with far-end map and crimp inspection.
- [x] **Standalone inspection microscope bench:** pan, zoom, focus, and light-mode controls, three learning board surveys plus a board for each repair mission, evidence capture, labelled findings, scoring, persistent progress, and a link from the thermal repair mission. Optics are a simplified model with no calibrated magnification.
- [x] Eight educational logic-analyzer channels with thresholded CSV export and a bounded DC-source current-limiting regression; no validated 24 MHz hardware rate or physical isolation is claimed.
- [x] Searchable **111-entry** professional catalogue (**8 functional / 44 behavioral / 59 planned**), verification metadata, 12-pathway coverage map, item-by-item checklist, modeling boundaries, and development roadmap. Planned items remain explicitly incomplete. See [the coverage checklist](docs/PROFESSIONAL_LAB_COVERAGE.md).
- [x] **KADA 878D and 8586 behavioral rework bench:** guided mouse-indicator and failed-LED missions with hot-air/iron pulses, temperature, airflow, nozzle distance, safe handling, microscope zoom/focus, cooling, replacement/reflow, scoring, persistent local progress, and existing repair verification. See [the professional lab guide](docs/PROFESSIONAL_LAB.md).
- [x] DC operating-point solving with MNA, diagnostics, component currents, and invalid-input rejection.
- [x] Transient simulation with ground/node/source signal capture, digital edge history, consistent dynamic initial states, AC analysis, and AC-coupled measurements.
- [x] Optional sampled logic propagation delay for combinational gates, with zero-delay DC/AC and default transient behavior preserved.
- [x] Analytical RC charge/discharge, RL transient, low-pass/high-pass AC, op-amp, loaded logic/relay switching, NPN, timer, and catalog transient/AC reference tests.
- [x] Numerical R/L/C impedance, normalized phase, waveform RMS/frequency, cursor interpolation, and Bode cutoff interpolation references.
- [x] Documented semiconductor and temperature models: simplified junction/BJT temperature scaling, BJT Early effect, MOSFET channel-length modulation, thermistor beta equation, and linear sensor calibration. See [the modeling reference](docs/MODELING.md).
- [x] Optional single-pole op-amp small-signal AC bandwidth, checked against an independent closed-loop transfer function, plus optional transient slew-rate limiting with DC/default-model regressions. Output-current limits and vendor compensation remain unimplemented.
- [x] Numerical error reports for Academy experiments: absolute error, relative/percentage error where meaningful, and tolerance status.
- [x] Component tolerance ranges, divider-corner estimates, and explicitly educational meter uncertainty (expanded uncertainty, k=2).
- [x] Schematic editor with consistent snap-enabled placement/duplication, terminal wiring, selectable/deleteable wires, Shift-click/Shift+Enter multi-selection and multi-delete, reusable named subcircuits with expanded editable instances and focused hierarchical schematic views, value editing, undo/redo, keyboard controls, and a breadboard preview.
- [x] Ten instrument views: multimeter, oscilloscope with interpolated triggering/cursors and a labeled finite-timestep sampling guide, function generator, bench power, logic analyzer, LCR meter, frequency counter, thermal estimate, component tester, and complex-AC Bode plots.
- [x] Frequency-counter gate acquisition using a fresh transient run and interpolated rising crossings.
- [x] Numerical waveform CSV formatting and browser-verified oscilloscope CSV/SVG and Bode CSV downloads.
- [x] Periodic intermittent-switch transient modeling with phase/duty controls, true-RMS repair verification, replacement cleanup, and legacy-board compatibility.
- [x] Repair diagnosis with faulty-board and fresh known-good probe comparisons, non-revealing hints, a deterministic hypothesis rubric, joint reflow, component removal/replacement, and independent verification.
- [x] Seventeen repair missions with hidden faults, diagnostic test points, joint reflow, component removal/replacement, independent verification, multiple independent multi-fault boards, randomized fault variants, and intermittent-contact missions.
- [x] Default repair-career Workshop with a detailed wooden/ESD 2.5D workbench, device enclosures, PCB traces and joints, tools, lighting/shadows, rotation, continuous zoom, storage drawer, optional synthesized sound, and accessible schematic view.
- [x] Three featured fictional customer orders (mouse, speaker, low-voltage board), solver-backed preview measurements, inspection stages, career/practice modes, one-time fictional payments, local XP/credits, completed orders, upgrades, and free practice while retaining every existing mission and lab route.
- [x] Game documentation in [docs/GAME.md](docs/GAME.md), including keyboard controls, simplified physical geometry, measurement boundaries, and visual limitations.
- [x] Academy containing 36 lessons with demonstrations and solver-backed experiments for biasing, amplifiers, frequency response, digital timing/delay, tolerance, uncertainty, temperature, and systematic diagnosis, plus a five-task practical final assessment graded against fresh simulations.
- [x] Eight complete learning pathways covering every lesson exactly once: DC/measurement, passives/transients, diodes/semiconductors, analog/amplifiers, signals/filters, digital/timing, sensors/temperature, and repair/diagnosis. Pathway progress and next-lesson actions are saved with lesson progress.
- [x] A 28-project local library plus the opening bench, with structural checks and finite transient/AC sweeps for every dynamic catalog project.
- [x] A dismissible first-run welcome guide, replayable from Settings, responsive graphite/contrast themes, reduced-motion support, visible focus states, keyboard-operable instrument tabs, and a mobile navigation menu.
- [x] Local persistence for the current circuit, saved projects, settings, profile, XP, achievements, lessons, mission diagnosis/verification status, and the active randomized mission, with versioned full-lab backup/restore and compatibility checks.
- [x] Tracked Playwright configuration/specs and GitHub Actions workflows for Ubuntu and Windows verification, including a self-contained offline HTML/ZIP launcher package.

## Release notes — 1.12.0

- **Five LED-card fault scenarios.** The PCB fault missions now offer five hidden faults on the same LED card: open track, copper short, wrong value (R1 at 1 kΩ), failed LED (open diode), and a cracked return track (60 Ω). Each one runs through the same fault engine and solver, and each has its own assignment, checks, hints and explanation.
- **Continuity is simulated.** Two probes on one copper net read 0 Ω. Otherwise the meter measures the resistance between the two nets on the unpowered board. A reading at or below 30 Ω beeps (a labelled model threshold, not a meter specification). A cracked track above the threshold does not beep and is not reported as open. On the divider card, TP1 to TP2 now reads 1000 Ω with no beep, instead of open.
- **Open diode reads OL.** A diode that does not conduct at the 1 mA test current reads OL.
- **Pad-level part faults.** Diagnosing a damaged LED or a wrong-value R1 accepts either pad of that part.
- **Scoring fix.** Two checks that measure the same nets each get their own reading. A perfect run now scores 100 in every scenario (tested).
- **Limits.** Five single-fault scenarios on one board. No reversed polarity and no multi-fault boards in this release. Simulated results only. Not validated on physical hardware, and no physical repair is claimed.
- **Docs.** `docs/ENGINEERING_RESEARCH.md` (new: research status for domains A to H, sources with access dates, and what was not researched), the 1.12.0 update in `docs/PCB_MISSION_ARCHITECTURE.md`, the roadmap, and the regenerated capability inventory (59 items).

## Release notes — 1.11.0

- **PCB fault diagnosis and repair missions (roadmap 2.0, step c).** A new **PCB fault missions** panel sits above the PCB board in Virtual lab. Each mission gives a faulty board, its assignment (without the fault), and the existing simulated instruments. The learner inspects, measures, names the fault, repairs it in the board model, and verifies recovery. Scoring covers eight categories, and the explanation appears after completion.
- **One scenario.** The LED card with an open track (T3, between R1 and the LED anode). The symptom is an LED that stays off with the supply at 5 V. The recovered board reads 2.13 V at the LED node and about 8.70 mA through R1.
- **Learning modes.** Beginner (scripted hints, tool explanations), independent practice (no hints), and assessment (one hint, explanation after verification).
- **Power isolation in missions.** Resistance, continuity and diode readings are refused while the supply is connected, and a refused reading is counted. The supply is removed from the solver for those modes.
- **Mission progress in the full-lab backup.** An optional section stores the active run, its readings, scores and the bench board it set aside. Restoring it keeps the previous missions in a recovery slot first. Older backups restore unchanged.
- **Workshop link.** The ESD bench cabinet's **PCB inspection view** entry is now available and opens the PCB board tab. It was planned in 1.9.0 and 1.10.0.
- **Limits.** One scenario only. Simulated results, not hardware. No soldering or thermal physics. The free bench board is still not in the full-lab backup. Nothing has been checked on physical hardware or a physical repair.
- **Docs.** `docs/PCB_MISSION_ARCHITECTURE.md` (new), the step c section of `docs/PCB_RESEARCH.md`, and the roadmap and inventory are updated.

## Release notes — 1.10.0

- **PCB board model (roadmap 2.0, step b).** A new **PCB board** tab in Virtual lab (`src/lab/PcbWorkspace.tsx`). One physical board model (outline, layers, tracks, pads, vias, zones, footprints, silkscreen, faults) compiles to the existing solver circuit. Copper connectivity is layer-aware. Nine fault kinds are stored on the board, change the solver circuit, and are removed exactly.
- **Board meter, trace, inspector.** DC volts, resistance, continuity, diode, and DC current through one part, all read from the solved board and labelled simulated. Trace reports the copper path or the fault links between two points.
- **Instruments.** The multimeter reads the board. The oscilloscope, LCR meter, thermal camera, bench supply, and AC or digital instruments are shown as not supported on the board, with reasons.
- **Research.** `docs/PCB_RESEARCH.md` records each source's capability, compatibility, licence, and reuse decision. `docs/PCB_ARCHITECTURE.md` gives the architecture and the visual-to-electrical mapping.
- **Limits.** Tracks are ideal in the solver. The board is saved in the browser and is not in the full-lab backup yet. Footprints are educational dimensions. The drawing is not Gerber output. Nothing has been checked on physical hardware.

## Release notes — 1.9.0

- **ESD bench and tool cabinet.** The Virtual lab has a new **ESD bench & cabinet** tab (`src/lab/WorkshopCabinet.tsx`). It is a two-dimensional scene with a static-dissipative mat and a cabinet of 19 tools in five drawers, with each tool's limits stated. The registry is `src/lab/toolCabinet.ts`.
- **15 tools open working views.** Instruments open on the instrument rack. Lab tools open their Virtual lab tab (breadboard, rework, thermal, microscope, catalogue).
- **4 tools are planned and cannot be opened:** ESD mat and wrist strap (guidance only), PCB inspection view, helping hands and flux, and BGA rework. The mat is guidance text, not an ESD model. The mission ESD interlock is unchanged.
- The capability inventory item `esd-mat-storage-cabinet` moved from planned to **partial**. The inventory now holds 41 items: functional 8, modelled 16, partial 8, planned 9. None is validated.
- Not in this release: the PCB model with fault injection, the low-voltage repair mission on that model, and board AC or transient support.

## Release notes — 1.8.0

- **Instrument bench routing.** Each dock instrument is now classified in `src/lab/instrumentBench.ts`. Five follow the bench source switch: Multimeter, Oscilloscope, Bench power, LCR meter, and Thermal camera. Five stay on the studio schematic and say why: Function generator, Logic analyzer, Frequency counter, Component tester, and Bode plot. The dock shows the reason; it does not show a board reading.
- **Bench power supply on the board.** On the breadboard source it reads the board DC source (output voltage and delivered current from the board solution). Its voltage and current-limit inputs are removed: edit the source in the Breadboard workbench inspector, so an instrument never changes the board. The studio supply is unchanged.
- **LCR meter on the board.** Its two probes are the board probe holes, mapped to circuit probes by `boardProbePair`. Verified analytically: a 1 kΩ resistor between two board holes reads 1000 Ω at 0° (unit test).
- **Thermal camera.** Reads the board DC solution when the breadboard source is selected.
- Not in this release: AC and transient readings on the board (the board has only DC parts), board-side frequency counter, logic analyzer, component tester, and Bode plot. Their studio-only status is recorded in the capability inventory.

## Release notes — 1.7.0

- **Breadboard probes now reach the instrument rack.** The two probe holes placed with the workbench's Place probe A / Place probe B tools are shared through the breadboard store. When the breadboard source is selected, the dock Multimeter reads those holes directly: DC voltage, resistance, continuity, diode, and DC current use the same board netlist and DC solution as the workbench. The Probe A and Probe B pin pickers are replaced by a board probe status line.
- **AC voltage is refused on the board.** The dock shows "not modelled on the breadboard bench" instead of inventing a value. Studio schematic AC readings are unchanged.
- **Probe pins do not leak between circuits.** Studio component-pin probes are no longer overwritten while the breadboard source is active, and they return when the studio source is selected.
- **Master capability inventory.** `src/lab/capabilityInventory.ts` records 41 items across electronics fundamentals, components, instruments, workshop tools, networking, embedded systems, computer hardware, power, solar and industrial, and project features. Each item carries a status (functional 8, modelled 16, partial 7, planned 10), sources with licence notes, and limitations. `docs/CAPABILITY_INVENTORY.md` is generated from it. A unit test rejects any functional item without an existing test file, any planned item that claims tests, and any validation claim.
- Research findings are recorded in the inventory's source list. CircuitJS1 is GPL-2.0, so only its concepts are used. ngspice's core is BSD-style, but some parts are GPL or LGPL, so it can only be an optional external tool. Rapier is Apache-2.0 and is a candidate for future mechanical interaction.
- Not in this release: the full 2.0 workbench, the ESD bench, the PCB repair mission, firmware execution, and academy restructuring. These remain planned, as listed in the roadmap.

## Release notes — 1.6.0

- **One breadboard board, shared with the instrument bench.** The Breadboard workbench and the instrument rack now read the same board through a shared store (`src/lab/breadboardStore.ts`). The storage key `eml:professional-breadboard-v1` is unchanged, so boards saved by earlier versions still load.
- **Measurement source switch.** The Multimeter and Oscilloscope measure either the **Studio schematic** (default, unchanged behaviour) or the **Breadboard board**. The choice is saved under `eml:bench-source-v1`. Probes are cleared when the source changes, because they name components of one circuit. The instruments never edit a circuit; editing stays on the studio schematic or on the breadboard workbench.
- **Honest labelling.** Each instrument tab states what it measures. The generator, bench power, LCR, frequency counter, thermal camera, component tester, logic analyzer, and Bode plot still measure the studio schematic and say so. They are not connected to the breadboard yet.
- Repair missions keep their own circuit: the repair panels still pass an explicit result to the Multimeter, so the bench switch does not affect them.
- Verified: unit tests cover the shared store, saved-board fallback, bench-source parsing, and a 1 kΩ / 1 kΩ breadboard divider measured through the solver (2.5 V, analytic). Browser tests cover the bench switch, clearing the board on the workbench, persistence across reload, and the studio label on non-bench instruments.
- Not in this release: the full 2.0 request. The remaining work is listed in the roadmap section "Workbench 2.0 status".

## Release notes — 1.5.0

- Added a **Transistor & MOSFET switch** drill to Component drills. A generic NPN or N-MOSFET stage is driven through a momentary push button, a base or gate resistor, and a 10 kΩ pull-down. Every reading (load current, collector or drain voltage, V(CE) or V(DS), V(BE) or V(GS), base current, and drive-resistor current) comes from the shared DC solver on the exact netlist. The operating region (off, active, saturated, ohmic, or constant-current) is classified from those solved values. A live schematic recolours with the region.
- Added beginner hints tied to the solved region and one advanced challenge: saturate the load with at most 1 mA of base current. Attempts are recorded only on **Check challenge**, and the best passing base current is saved under `eml:switch-drill-v1`, with corrupt storage ignored.
- Promoted four planned catalogue entries to behavioral, each with a limitation and a real test reference: the 2N2222A and 2N3904 NPN presets, the IRF3710 N-MOSFET preset, and the push button. The catalogue now reads 111 entries: **8 functional, 50 behavioral, 53 planned**. The 2N2222A, 2N3904, and IRF3710 are generic educational presets, not datasheet models.
- Simulation limits: no datasheet curves, switching speed, RDS(on), temperature, packages, or ratings; no contact bounce for the push button. The drill is not a physical transistor test, and no hardware validation is claimed.

## Release notes — 1.4.0

- Made workspace switching safe. The workbench, each repair order, and each diagnostic case now keep their own saved session, including edits, evidence, repairs, and paid status. Opening a case or a repair order resumes that board. It no longer replaces unsaved edits on another board. Every edit saves as you make it. The **Your boards** list, shown above both tracks on Repair missions, lists each board with **Resume** and **Return to bench**, and lists recovered copies.
- A replaced bench, a restarted repair order, and a reloaded case board are kept as **recovered copies** (up to 8) rather than discarded. Load a recovered copy back to the bench, or discard it after a confirmation. Live boards cannot be discarded from the list.
- **Reload faulty board** on a case now asks first. Keeping the repair cancels with nothing changed. Confirming clears the case evidence and diagnosis and keeps the edited board as a recovered copy.
- Payments remain once per case or order. A repeated verification, a reload, or a restore from backup does not pay again.
- The full-lab backup carries the saved workspaces in `labProgress.workspace`. Schema version 1 is unchanged. Older backups still restore, and a bench is built from their saved circuit. Session data is stored under `eml:workspace-sessions-v1`, and Reset clears it.
- Verification: unit tests cover sessions, switching, restart and bench archives, caps, persistence, backup/restore, and payment settlement. Browser specs cover unsaved edits, an interrupted case repair across a switch and reload, paying once, the reload confirmation, switching repair boards, bench replacement and discard, the backup round trip, and a phone layout.
- Simulation limits are unchanged. Saved sessions are local browser storage, not cloud or multi-device sync. No physical Windows launch, remote CI, hardware validation, or physical repair qualification is claimed.

## Release notes — 1.3.0

- Added the advanced **diagnostic cases** career track to the Repair Workshop (switch from Mission board to Diagnostic cases). Four cases unlock in order: an open divider joint, a drifted LED resistor, a shorted zener load, and a feedback resistor that clips an inverting amplifier. Each case logs readings from the multimeter, microscope, oscilloscope, and solver, then requires a diagnosis, a repair, and a solver-backed verification. Grading reads the simulated board state, and each case pays fictional credits and XP exactly once. Progress is stored locally under `eml:diagnostic-cases-v1`. See [docs/GAME.md](docs/GAME.md#diagnostic-cases-advanced-career-track).
- Moved the keyboard Shortcuts control into the top bar so it no longer covers scope exercise controls.
- The full-lab backup now carries newer local progress (`labProgress`): microscope session, cable tester, scope exercise progress, and diagnostic case records. Schema version 1 is unchanged; older backups without this section still restore, and newer schemas are still rejected.
- Simulation limits are unchanged: the cases are educational solver-backed scenarios with fictional payment, not calibrated instruments, physical repair qualification, or hardware validation. No physical Windows launch, remote CI, AVR/ESP32 emulation, or optical or calibrated magnification is claimed.

## Release notes — 1.2.0

- Upgraded the Instruments oscilloscope into a front-panel bench: independent CH1/CH2 with DC/AC/GND coupling, ×1/×10/×100 probe attenuation, volts/div and position, time/div from 10 µs to 10 ms with its own three-screen acquisition, rising/falling edge trigger with AUTO and NORMAL modes and visible no-trigger feedback, keyboard- and pointer-operable time and voltage cursors, and frequency, period, duty, amplitude, Vpp, mean and RMS measured from simulated samples. Four guided troubleshooting exercises grade answers against solver readings and save progress locally. See [docs/OSCILLOSCOPE.md](docs/OSCILLOSCOPE.md) for the model and limits.
- Added the interactive 2.5D computer-mouse teardown for the indicator-LED order: open the enclosure, inspect joints with camera zoom, place probes on the live board, diagnose, desolder and fit a replacement LED (orientation matters), reflow open joints with the virtual iron, and verify through the existing solver check. The schematic view, lessons, and progress are preserved. The bench is SVG illustration, not a 3D engine or physical teardown.
- Added the interactive KADA 878D and 8586 behavioral hot-air/soldering bench with microscope inspection, guided mouse-indicator and failed-LED missions, thermal/airflow controls, safe handling, cooling, replacement/reflow, scoring, persistent local progress, and existing repair verification.
- Added responsive thermal scene/workspace styling, versioned mission import/export and schematic handoff, honest behavioural catalogue statuses, focused unit/browser coverage, and an offline Windows package rebuild.
- Added the standalone behavioral inspection microscope (pan, zoom, focus, light modes, evidence capture, and guided surveys linked to the thermal repair boards) and the two-unit network cable tester (continuity, far-end wire map, and crimp inspection). Calibrated optical magnification, physical Windows launch, remote CI, and hardware repair qualification remain outside this local result.

## Release notes — 1.1.0

- Added a self-contained offline HTML package, ZIP writer, Windows `.cmd`/PowerShell launchers, and version metadata. Runtime startup needs no Node or development tools. The Windows CI job now probes both launcher targets with Node absent from PATH and publishes the ZIP as a workflow artifact.
- Added versioned full-lab backup export/restore in Settings, including projects, current circuit, profile, settings, and progress. Schema 1 accepts older app-release backups and rejects newer/unsupported schemas before data is replaced.
- Added practical simulation-backed final assessment, solver-derived timed-challenge grading, consistent editor snapping, selectable wires, multi-selection/multi-delete, reusable named subcircuits with unique expanded instances and focused hierarchical schematic views, and clearer duplication placement. Saved project and backup formats remain backward-compatible.
- Added oscilloscope trigger status and an explicitly numerical sampling guide; added optional op-amp transient slew-rate limiting while preserving ideal defaults and AC behavior.
- Added the Arduino rework workflow, eight board-profile maps with alias/ADC regressions, selected component drills, and an executable 111-entry catalogue audit. The bench supply now uses a bounded current-limiting solve and the limited netlist is reused for transient/AC analysis.

### Game visual and physical-model boundaries

The repair scene is an original 2.5D SVG/CSS illustration, not a 3D engine or a manufacturing-accurate device model. Bench wood, ESD mat, enclosure geometry, copper traces, component placement, tools, lighting, and shadows are simplified for legibility. Camera and lighting controls affect only the view; inspection stages do not simulate real screws, thermal stress, electric shock, fire, or safe handling of physical hardware. Fault overlays use declared mission fault IDs, while circuit edits and solver verification remain authoritative. Customers, payments, credits, and upgrades are fictional game mechanics. The accessible schematic and ordinary browser controls remain available; see [docs/GAME.md](docs/GAME.md) for the complete limitations.

## Remaining roadmap

- [ ] Add vendor data and regression references before treating semiconductor or logic timing results as design-grade.
- [ ] Review dependency advisories and perform a broader visual/accessibility audit before public deployment. No forced audit fix has been applied.
- [ ] Expand deployment and physical-hardware validation; this checkout remains a local educational workbench.
- [ ] Execute the configured remote Ubuntu and Windows CI jobs and record their results.

### Not currently implemented

- Cloud synchronization, accounts, collaborative editing, or a multi-user backend.
- Vendor-exact SPICE models for every semiconductor or integrated circuit.
- Manufacturer-calibrated or physical thermal transient simulation; the thermal camera and new rework station are explicitly educational models.
- Remote AI tutoring; the tutor is local and rule-based.
- A native Windows installer or a physical-hardware release.
- Exact manufacturer-calibrated KADA 878D/8586 specifications, calibrated optical magnification, and a validated 24 MHz analyzer acquisition rate remain planned. The new behavioral thermal models do not claim manufacturer or hardware validation.
- Exact manufacturer board/peripheral variants, physical isolation, compiled AVR/ESP32 emulation, and physical repair qualification.
- Live-linked nested subcircuit hierarchy; focused schematic views edit expanded flat instances only.

## Using the workbench

- **Circuit studio:** drag parts from the parts bin, select one terminal and then another to draw a wire, and select a component to edit its parameters. Placement, dragging, keyboard movement, and duplication honor the snap setting; select a wire and press Delete to remove it. Shift-click or Shift+Enter selects multiple parts and Delete removes the selection and its wires. In **Reusable circuits**, select at least two parts, enter a name, and choose **Save selection as subcircuit**; **Insert** creates an independent flat instance with fresh component/terminal/wire IDs and a labeled group outline. Instances remain editable and can be connected to external parts through their terminals. Use **Schematic views** to open a definition or instance as a focused hierarchy view; **Full circuit** restores the root view. Focused views support selection, parameter editing, and internal wire deletion/creation, while external connections and new parts are handled in the root view. Hierarchy focus is UI state, not a project-format change. The solver remains a flat netlist; nested live-linked hierarchy is not claimed. Keyboard users can place parts with Enter, move a focused component with arrow keys (Shift for fine movement), activate terminals with Enter/Space, and press Escape to cancel a pending wire or probe. A switch with `period = 0` is manual; a positive period in seconds enables transient contact switching with duty cycle and phase controls. Use **Run** to solve. Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z provide undo and redo.
- **Instruments:** place multimeter/LCR probes with the A/B controls. Select signals in the oscilloscope, counter, and logic analyzer. The oscilloscope supports edge/level triggering with explicit no-crossing feedback, interpolated cursors, and an optional conservative sampling guide labeled as numerical interpolation guidance rather than calibrated uncertainty; the Bode instrument runs a logarithmic complex-AC sweep and exports response CSV. Signal names beginning with `pin:` identify component terminals; `node:` entries identify nets. Readings come from the solver or from copied-circuit test measurements, not predefined display values.
- **Repair career game:** the default Workshop opens a 2.5D order board with mouse, speaker, and low-voltage-board orders. Choose a device, use the inspection/enclosure/PCB stages, place A/B probes, and inspect the solver preview. The camera supports rotation, continuous zoom, reset, and work-light control; the storage drawer links to saved projects. **Accept order & start repair** enters career mode, while **Free practice** uses the same circuit without customer payment. The Multimeter preview supports DC voltage, resistance, and continuity using the existing measurement functions. Optional sound is synthesized locally and off by default.
- **Repair missions:** start with A/B measurements, compare them with fresh known-good reference readings, optionally open the non-revealing diagnostic hint, score a written diagnosis, reveal practice faults only if needed, then open the soldering station. Reflow missing joints or remove and install replacements. **New randomized fault** rebuilds the board from its healthy reference and declared fault pool. Verification runs a fresh simulation against the healthy reference and reports remaining faults; multi-fault missions pass only after every injected fault is cleared. Intermittent missions use true-RMS transient probe evidence and verification over four contact cycles. Career orders pay fictional credits once after a fresh passing verification; practice and repeated verification do not duplicate customer payments. The accessible **Schematic view** remains available alongside the immersive scene.
- **Free bench and Virtual lab:** switch from **Repair game** to **Free bench** on the Workshop page to use the original compact circuit editor and instrument dock. The separate **Virtual lab** route provides seven tabs: connected breadboards, Arduino rework, KADA/8586 hot-air and microscope missions, a standalone inspection microscope, firmware/sensors with eight board profiles, component drills (including the network cable tester), and the audited catalogue/academy map. Circuit Studio, Instruments, Library, Academy, Progress, Settings, project import/export, and full-lab backup remain available through the existing navigation. See [the professional lab guide](docs/PROFESSIONAL_LAB.md) for the exact workflows and storage keys.
- **Academy and pathways:** choose one of eight pathway cards to open its next incomplete lesson. Load a demonstration, choose **Run experiment**, and inspect the solver-backed value, numerical error report, analysis details, and model note. Enter a reading to check it against that fresh simulation; the documented calculation target is shown separately and is never presented as a simulated measurement. **Practical assessment** runs five fresh experiments and grades numerical answers with per-task error/model feedback; the original quiz **Skill check** remains available. Completion, assessment scores, and pathway progress are saved locally. Free laboratory mode remains available from the main navigation.
- **Settings:** preferences and learner data remain in this browser. **Show welcome guide** replays onboarding. **Full-lab backup** exports/restores the complete local workbench after validation and confirmation. **Reset local data** permanently removes saved local projects and progress; export a backup first.

## Persistence and data

The current circuit is written immediately to `localStorage` so a quick reload does not restore an older circuit. The active mission, including randomized fault metadata, is retained in session storage so Studio navigation and reloads do not change which faults are being verified; loading another project explicitly ends the repair session. Saved projects use IndexedDB, with a local-storage fallback where available. Preferences, profile, lesson progress, diagnosis scores, verification status, and assessments use namespaced local-storage keys. Optional career fields (fictional credits, completed order IDs, and purchased upgrade IDs) are sanitized with the profile; older profiles without them remain valid and schema-1 full-lab backups retain compatibility.

Full-lab backups use format `electronics-master-lab-full-backup`, schema `1`, and include saved projects, the current circuit and project reference, profile, settings, and progress. Reusable-circuit definitions and group metadata travel with the circuit JSON; hierarchy focus itself is intentionally not persisted. Older project files without those optional fields remain valid. Restore validates every project, circuit, and reusable-circuit section before replacing existing data. An older app-release version with the same schema can be restored; when that legacy release predates profile/settings/progress, omitted sections receive documented defaults. A malformed current backup, a newer schema, or an unknown older schema is rejected with an upgrade/compatibility message rather than partially loaded.

Project import/export, full-lab backup, and instrument CSV/SVG downloads are browser-local features. Clearing site data or using a different browser/profile does not carry this workbench’s saved data across devices.

## Project layout

```text
src/
  components/       Editor, instruments, repair station, 2.5D workbench scene, onboarding, dialogs, and shared UI
  game/             Fictional orders, career progression, upgrades, and optional offline sound cues
  data/             Projects, lessons, eight pathways, missions, and catalog tests
  pages/            Workshop, professional Virtual lab, studio, library, academy, repair, instruments, and progress
  lab/              Breadboard nets, behavioral firmware, catalogue, workbench panels, and analytical tests
  sim/              Circuit utilities, MNA/AC/transient solver, models, experiments, and repair logic
  state/            Lab state, routing, persistence, versioned full-lab backup, and shared context
scripts/            Portable Windows package builder and Windows launcher verifier
docs/MODELING.md    Equations, numerical references, sources, and modeling boundaries
tests/browser/      Tracked serial Playwright workflows
.github/workflows/  Ubuntu and Windows verification
src/styles.css      Application theme, responsive layout, canvas, and instrument styling
src/game.css        Repair-game scene, career board, and responsive visual styling
docs/GAME.md        Game controls, physical-model simplifications, and visual limitations
docs/PROFESSIONAL_LAB.md          Professional lab models, persistence, and safety boundaries
docs/PROFESSIONAL_LAB_COVERAGE.md Item-by-item request coverage and honest status
docs/PCB_ARCHITECTURE.md          PCB board model, visual-to-electrical mapping, and limits
docs/PCB_MISSION_ARCHITECTURE.md  PCB fault missions: stages, scoring, isolation, persistence
docs/PCB_RESEARCH.md              PCB research records: sources, licences, reuse decisions
docs/DEVELOPMENT_ROADMAP.md       Next slices, verification commands, and resume instructions
```

## Verification

Last verified locally on **2026-12-30** on branch `arena/a6221a08-electronicv1` for release **1.12.0** (five PCB fault scenarios):

- `npx vitest run` (unit suite): **58 test files, 661 tests passed**, including the scenario tests (`src/pcb/scenarios.test.ts`, 55 tests), the mission and solver tests, the backup mission section, and the capability inventory evidence rules.
- `npm run typecheck`: **passed** (exit 0). `npm run build`: **passed** (exit 0).
- Playwright, serial (`npx playwright test`), against the dev server with a local Chromium build: **82 of 82 passed**, including `tests/browser/pcb-scenarios.spec.ts` (3 tests) and the offline `file://` spec against the packaged 1.12.0 HTML.
- `npm run release:windows`: built `release/Electronics-Master-Lab-1.12.0-windows.zip` (365,234 bytes; SHA-256 `016ff983073a59845cb1cd4bc82b7b1ee6b8c94a10568aa42db37fafb74fe012`); `unzip -t` is clean and the extracted `version.json` reads 1.12.0 with `offline: true`. Not executed on physical Windows.
- Known observation, not confirmed as a regression: at 1440 px the professional tab strip scrolls the page horizontally by 154 px on the PCB tab (measured once, 2026-12-30). Mobile width (390 px) showed 0 px overflow.

Verification for 1.11.0 (historical, at commit `1dcbfce`):


- `npx vitest run` (unit suite): **57 test files, 606 tests passed**, including the mission unit tests (`src/pcb/missions.test.ts`), the backup mission section (`src/state/backup.test.ts`), the tool cabinet registry, and the capability inventory evidence rules.
- `npm run typecheck`: **passed**. `npm run build`: **passed**.
- Playwright, serial (`npx playwright test`), against the dev server with a local Chromium build: **79 of 79 passed**, including `tests/browser/pcb-mission.spec.ts` (receipt to verified repair, with a reload mid-repair, a refused reading, wrong and right diagnoses and repairs, the completion report and the bench board returned on leaving; independent practice; assessment; a 390 px layout check) and the updated `tests/browser/workshop-cabinet.spec.ts` (PCB inspection view opens the PCB tab). Playwright's own browser download is blocked in this sandbox, so the run used a Chromium 158 binary from the public npm package `@sparticuz/chromium`.
- `npm run release:windows`: built `release/Electronics-Master-Lab-1.11.0-windows.zip` (362,361 bytes; SHA-256 `28737dd443232f7f264853719d4cef2383a5672d6d4fc89b7a716c089c9cbc55`); `unzip -t` is clean and the extracted `version.json` reads 1.11.0. Not executed on physical Windows.

Earlier 1.10.0 verification (at commit `da74919`):

- `npx vitest run` (unit suite): **56 test files, 559 tests passed**, including the tool cabinet registry (5 tests) and the capability inventory evidence rules.
- `npm run typecheck`: **passed**. `npm run build`: **passed**.
- Playwright, serial, against the dev server with a local Chromium: **75 of 75 passed**, including `tests/browser/workshop-cabinet.spec.ts` (tab opens, available tools hand off to their target, planned tool cannot be opened) and the offline `file://` spec against the packaged 1.9.0 HTML.
- `npm run release:windows`: built `release/Electronics-Master-Lab-1.10.0-windows.zip` (331,348 bytes; SHA-256 `2842e20ff3e01a785328cd6e5866fd3cec38153c95479e0635a5bd103263bd0c`); `unzip -t` is clean. Not executed on physical Windows. (The archive size and hash recorded at the time of 1.10.0 QA are being reconciled; the 1.11.0 values above are the ones for this release.)

Earlier 1.8.0 verification:

- `npx vitest run` (unit suite): **50 test files, 472 tests passed**, including the instrument bench registry (4 tests), the board LCR and probe mapping (analytic 1 kΩ at 0°), and the capability inventory evidence rules (10 tests).
- `npm run typecheck`: **passed**. `npm run build`: **passed**.
- Playwright, serial, against the dev server with a local Chromium: **71 of 71 passed**, including `tests/browser/bench-source.spec.ts` (bench switch, workbench probes read by the dock, AC refused on the board, board power readout without inputs) and the offline `file://` spec against the packaged 1.8.0 HTML.
- `npm run release:windows`: built `release/Electronics-Master-Lab-1.8.0-windows.zip`; `unzip -t` is clean. Not executed on physical Windows.

- `npx vitest run` (unit suite): **49 test files, 466 tests passed**, including the breadboard probe reader (6 tests), the shared bench store and source, and the capability inventory evidence rules (10 tests).
- `npm run typecheck`: **passed**. `npm run build`: **passed**.
- `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=<local Chromium> LD_LIBRARY_PATH=<libs> npx playwright test --workers=1`: **70 of 70 serial Playwright tests passed**, including `tests/browser/bench-source.spec.ts` (switch, probe holes on the workbench read by the dock, AC refused on the board) and the offline `file://` spec against the packaged 1.7.0 HTML.
- `npm run release:windows`: built `release/Electronics-Master-Lab-1.8.0-windows.zip`; `unzip -t` is clean. Not executed on physical Windows.

- `npx vitest run` (unit suite): **45 test files, 440 tests passed**, including the switch model (analytic gain, pull-down, MOSFET divider, clamping, challenge, and saved progress) and the catalogue counts (111 entries: 8 functional, 50 behavioral, 53 planned).
- `npm run typecheck`: **passed**.
- `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/tmp/chromium LD_LIBRARY_PATH=/tmp/al2023/lib npx playwright test --workers=1`: **67 of 67 serial Playwright tests passed**, including `tests/browser/switch-drill.spec.ts` and the offline `file://` spec against the packaged HTML.
- `npm run release:windows`: **passed**. The offline HTML is **1,176,273 bytes** (SHA-256 `4750915f3e2655ade9da8d919b9414d230ef8d5d9d8c825ec9168731a4fdc87e`). The ZIP is **326,140 bytes** (SHA-256 `4eb4ef8e41663f59660cddee463366d8a0598c0d56f65d6b99735b08c8bdd706`) and passed `unzip -t` with 5 files.
- Desktop and 390px layouts of the switch drill were inspected in screenshots. The screenshots are simulated browser captures only; they are not physical Windows execution, remote CI, or hardware validation.

Earlier 1.3.0 totals (`npm test`: 43 files, 403 tests; Playwright 60/60) are kept in the 1.3.0 release notes.
- `npm run typecheck`: **passed**.
- `npm run build`: **passed** (122 modules transformed; Vite production bundle).
- `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/tmp/chromium LD_LIBRARY_PATH=/tmp/al2023/lib npm run test:browser -- --workers=1 --reporter=line`: **56 serial Playwright tests passed**, including the oscilloscope bench and troubleshooting exercises, the mouse teardown workflow, both thermal missions, and the offline `file://` startup/save/restore spec. No browser console errors or uncaught exceptions were reported by the final specs.
- `npm run release:windows`: **passed** as part of the browser pretest. The five-file ZIP passed `unzip -t`; the self-contained offline HTML is **1,103,379 bytes**, and the ZIP is **307,351 bytes**. ZIP SHA-256: `d6102c6e3fdbe76202f01ed6296d8749f33303c5f320ec6f706c11ec0ee96907`.
- Fresh thermal desktop and 390 px screenshots were inspected: `.arena/thermal-start-desktop.png`, `.arena/thermal-active-desktop.png`, and `.arena/thermal-active-mobile.png`. The mobile capture reported **0 px horizontal document overflow**. The scenes remain simplified illustrations; no physical Windows desktop execution or hardware validation is claimed.
- The GitHub Actions Ubuntu and Windows jobs are tracked, including the Windows launcher probe and downloadable ZIP artifact. **No remote CI was run in this session, and the Windows launcher probe was not executed locally.**

The Chromium override is sandbox-specific and is not part of the tracked test dependency or CI setup. Standard local and CI runs use Playwright’s own browser installation. No result in this section is a claim of physical Windows execution, remote CI success, calibrated hardware validation, or physical repair qualification.

### Numerical experiment references

The regressions in `src/sim/experiments.test.ts`, `src/sim/devices.test.ts`, `src/sim/thermal.test.ts`, and `src/sim/opamp-bandwidth.test.ts` run the experiments and compare solver results with documented equations or targets. Representative values are:

| Experiment | Simulated or checked result | Documented reference |
| --- | ---: | ---: |
| LED branch current | 0.00869569565128081 A | approximately 0.0087 A |
| Professional breadboard source probes | 5 V | ideal 5 V educational DC source |
| Professional repaired LED forward test | approximately 2.044 V at approximately 2.95 mA | isolated 5 V / 1 kΩ forward-bias solve |
| PWM example simulated time | 1.500 s | six 250 ms loop iterations |
| Loaded divider midpoint | 5 V | 5 V |
| Inverting amplifier magnitude | 9.998900120985692 V/V | approximately 10 V/V |
| RC cutoff from a 100-point sweep | 159.06707768935743 Hz | 159.155 Hz analytical; regression allows 0.2 Hz interpolation error |
| High-pass phase at cutoff | 45.000000028647946° | approximately 45° |
| Timer output period | 0.001 s | 0.001 s |
| RC time constant inferred from transient samples | 0.0009999916673293777 s | 0.001 s |
| Buffer propagation delay | 0.00020000000000007002 s | 0.0002 s programmed behavioral delay |
| Thermistor divider at 85 °C | approximately 0.490079841 V | independent beta/divider equation |
| Linear sensor at 85 °C | 4.25 V | 0.05 V/°C × 85 °C |
| Divider tolerance corners | approximately 4.75–5.25 V | independent ±5% resistor corners |

These are solver outputs or independently checked equations, not manually entered expected readings. Idealized educational models and vendor-specific behavior remain explicitly distinguished.

## Resume from this checkout

The active development branch is `arena/a6221a08-electronicv1`. From `/home/user/electronicv1`:

```bash
git status --short
npm ci
npm test -- --reporter=dot
npm run typecheck
npm run build
npx playwright install chromium
npm run test:browser
npm run dev
```

Open `http://localhost:5173`. Preserve the existing editor, instruments, missions, and lessons; add focused regressions before changing solver behavior. The opening bench restores automatically in a fresh browser, while an existing browser restores its last saved current circuit. Professional board and firmware drafts use separate versioned keys documented in [docs/PROFESSIONAL_LAB.md](docs/PROFESSIONAL_LAB.md). For unfinished scope and exact resume steps, see [docs/DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md). Use `git log -1 --oneline` to identify the latest checkpoint.

## Modeling limits

This is an educational simulator, not a certification-grade SPICE engine. The complete equations, source references, and numerical validation contract are in [docs/MODELING.md](docs/MODELING.md). In particular:

- Nonlinear devices use simplified junction, forward-active, square-law, and piecewise models; vendor parasitics, charge storage, reverse junction behavior, and exact manufacturer parameters are not represented.
- BJT beta is fixed with temperature. The simplified saturation-current law and thermal voltage are educational approximations, not a vendor transistor model.
- Op-amps include offset, input bias, rail headroom, saturation, an optional single-pole small-signal AC bandwidth, and an optional behavioral transient slew-rate limit. The AC pole does **not** add transient bandwidth; slew limiting is not a vendor large-signal model. Output-current limits, vendor compensation, and large-signal distortion are not modeled.
- AC analysis linearizes the solved DC operating point. Bode magnitude/phase results do not predict large-signal distortion, thermal drift, or switching behavior. Cutoff interpolation is used only when adjacent samples bracket −3 dB; otherwise the readout is explicitly a nearest-point hint.
- LCR measurements use a copied circuit with independent source branches removed and a 1 V AC test source. Equivalent L/C values are single-frequency educational estimates, not a full impedance-analyzer or parasitic model.
- Logic gates retain instantaneous ideal combinational behavior in DC and small-signal AC. Their optional `delay` parameter is a sampled, zero-order-held transient approximation quantized by the transient timestep; the default is zero. It is not a vendor propagation-delay model and does not include setup/hold, metastability, or analog rise-time effects.
- Switches with `period = 0` are manual. A positive period is sampled as a piecewise-constant contact state during transient analysis; DC and small-signal AC retain the manual `closed` state. Contact bounce, parasitic capacitance, and vendor switching characteristics are not modeled. Coarse timesteps that cannot resolve a contact produce an explicit warning. Intermittent repair verification samples four cycles at 500 samples per cycle and computes true RMS including DC content.
- The thermal camera is a steady-state educational power estimate (25 °C ambient + 18 °C/W × calculated power), not a physical thermal transient or infrared measurement.
- Tolerance corners and meter uncertainty are transparent educational estimates, not manufacturer specifications or a complete metrological uncertainty budget.
- The local tutor and diagnosis rubric are deterministic training aids, not remote AI or an authoritative fault diagnosis.

Always treat results as learning aids rather than hardware design or safety validation.

## Work in progress: 1.13.0 (not released)

The version is still 1.12.0. The repository now has a shared power-state rule for PCB measurements (resistance, continuity and
diode are refused while the board is energised or charged), and a second board: the transistor switch card, with a beginner
repair mission. Multi-fault missions, reversed polarity, research for domains D–H and Rwanda requirements, and the 1.13.0 release
are not done. See `docs/DEVELOPMENT_ROADMAP.md` for the status of each part. The simulation is software only. No physical Windows run,
hardware validation or physical repair qualification is claimed.

## Cycle 2 (unreleased): 3D bench preview and technology register

- **3D PCB bench (preview):** on the PCB board tab, switch to **3D bench (preview)** to see the board model in WebGL 2. Click a pad, via or track to set probe A or B, or use the keyboard list. Probes and readings use the same store as the 2D board. Requires WebGL 2; without it the 2D board is used. Components are simplified boxes.
- **Documentation:** `docs/MASTER_TECHNOLOGY_REGISTER.md` (every technology, its verification and decision), `docs/ENGINEERING_ARCHITECTURE.md`, `docs/INTEGRATION_ROADMAP.md`, `docs/ASSET_AND_LICENCE_REGISTER.md`, `docs/architecture/decisions/` (ADRs 0001–0006), and the proof of concept in `docs/architecture/proofs/three-bundle-poc/`.
- **Dependency:** `three` 0.188.0 (MIT, pinned) and `@types/three` 0.188.0 (dev). The offline HTML is larger as a result.
- **Not yet:** a physical multimeter, bench supply, board holder, repair tools and a complete repair workflow (see the integration roadmap). Version 1.12.0 remains the last release; this cycle is not released.
