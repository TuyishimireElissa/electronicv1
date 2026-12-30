# Electronics Master Lab

A local-first electronics learning workbench built with React, TypeScript, and Vite. It combines an MNA circuit solver with a schematic editor, virtual instruments, guided lessons, and measurement-driven repair missions. No account, API key, microphone, camera, or network simulation service is required.

## Run locally

Use a current Node.js LTS release (Node 20 or newer recommended).

```bash
npm install
npm run dev
```

Open **http://localhost:5173**. The Vite server binds to `0.0.0.0`, so it also works in a forwarded-development environment.

Other useful commands:

```bash
npm run typecheck  # TypeScript project check
npm test           # Complete Vitest suite
npm run build      # Typecheck and production bundle in dist/
npm run preview    # Serve the production build on 0.0.0.0
```

## Current roadmap

### Completed

- [x] DC operating-point solving with modified nodal analysis, diagnostics, component currents, and invalid-input rejection.
- [x] Transient simulation with ground/node/source signal capture, digital edge history, consistent dynamic initial states, AC analysis, and AC-coupled measurements.
- [x] Optional sampled logic propagation delay for combinational gates, with zero-delay DC/AC and default transient behavior preserved; delayed edges are measured from transient input/output history.
- [x] Analytical RC charge/discharge, RL transient, low-pass/high-pass AC, op-amp, loaded logic/relay switching, NPN, timer, and catalog transient/AC reference tests.
- [x] Numerical R/L/C impedance, normalized phase, waveform RMS/frequency, and cursor-interpolation references; Bode cutoff interpolation uses bracketing log-frequency samples.
- [x] Temperature-dependent diode/BJT behavior, BJT Early effect, MOSFET channel-length modulation, and op-amp offset, input bias, rail headroom, and saturated small-signal handling.
- [x] Component tolerance ranges, divider-corner estimates, and explicitly educational meter uncertainty (expanded uncertainty, k=2).
- [x] Schematic editor with component placement, terminal wiring, selection, value editing, undo/redo, and a breadboard preview.
- [x] Ten instrument views: multimeter, oscilloscope with triggering/cursors, function generator, bench power, logic analyzer, LCR meter, frequency counter, thermal estimate, component tester, and complex-AC Bode plots.
- [x] Frequency-counter gate acquisition using a fresh transient run and interpolated rising crossings.
- [x] Numerical waveform CSV formatting and browser-verified oscilloscope CSV/SVG and Bode CSV downloads.
- [x] Periodic intermittent-switch transient modeling with phase/duty controls, true-RMS repair verification, replacement cleanup, and legacy-board compatibility.
- [x] Keyboard-operable instrument tabs with roving focus and ARIA tab relationships, keyboard component movement and terminal wiring, Escape cancellation, plus an accessible mobile navigation menu.
- [x] Local project library containing 27 reusable projects plus the opening bench, with structural checks and finite transient/AC sweeps for every dynamic catalog project.
- [x] Academy containing 34 lessons with demonstrations and solver-backed experiments for biasing, amplifier frequency response, digital timing/delay, tolerance, uncertainty, and systematic diagnosis; measurement entry is checked against a fresh simulated reading rather than a fabricated result.
- [x] Seventeen repair missions with hidden faults, diagnostic test points, non-revealing hints, joint reflow, component removal/replacement, independent verification, multiple independent multi-fault boards, randomized fault variants, intermittent-contact missions, and a scored diagnosis rubric.
- [x] Local persistence for the current circuit, saved projects, settings, profile, XP, achievements, lessons, and mission progress.
- [x] Responsive graphite/contrast themes, reduced-motion support, visible focus states, and local contextual tutoring.

### Remaining roadmap

- [ ] Add vendor data and regression references before treating semiconductor or logic timing results as design-grade.
- [ ] Review dependency advisories and perform a broader visual/accessibility audit before public deployment.
- [ ] Expand deployment and physical-hardware validation; this checkout remains a local educational workbench.

### Not currently implemented

- Cloud synchronization, accounts, collaborative editing, or a multi-user backend.
- Vendor-exact SPICE models for every semiconductor or integrated circuit.
- Physical thermal transient simulation; the thermal camera is explicitly an educational power-based estimate.
- Remote AI tutoring; the tutor is local and rule-based.

## Using the workbench

- **Circuit studio:** drag parts from the parts bin, select one terminal and then another to draw a wire, and select a component to edit its parameters. Keyboard users can place parts with Enter, move a focused component with arrow keys (Shift for fine movement), activate terminals with Enter/Space, and press Escape to cancel a pending wire or probe. A switch with `period = 0` is manual; a positive period in seconds (for example, `1ms`) enables transient contact switching with duty cycle and phase controls. Use **Run** to solve. Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z provide undo and redo.
- **Instruments:** place multimeter/LCR probes with the A/B controls. Select signals in the oscilloscope, counter, and logic analyzer. The oscilloscope supports edge/level triggering and interpolated cursors; the Bode instrument runs a logarithmic complex-AC sweep and exports response CSV. Signal names beginning with `pin:` identify component terminals; `node:` entries identify nets.
- **Repair missions:** start with A/B measurements, optionally open the non-revealing diagnostic hint, score a written diagnosis, reveal practice faults only if needed, then open the soldering station. Reflow missing joints or remove and install replacements. **New randomized fault** rebuilds the board from its healthy reference and declared fault pool. Verification runs a fresh simulation against the healthy reference and reports remaining faults; multi-fault missions pass only after every injected fault is cleared. Intermittent missions use true-RMS transient probe evidence and verification over four contact cycles.
- **Academy:** load a demonstration, choose **Run experiment**, and inspect the solver-backed value, analysis details, and model note. Enter a reading to check it against that fresh simulation; the documented calculation target is shown separately and is never presented as a simulated measurement. Completion and assessment scores are saved locally.
- **Settings:** preferences and learner data remain in this browser. **Reset local data** permanently removes saved local projects and progress; export important circuits first.

## Persistence and data

The current circuit is written immediately to `localStorage` so a quick reload does not restore an older circuit. The active mission, including randomized fault metadata, is retained in session storage so Studio navigation and reloads do not change which faults are being verified; loading another project explicitly ends the repair session. Saved projects use IndexedDB, with a local-storage fallback where available. Preferences, profile, and learning progress use namespaced local-storage keys.

Project import/export and instrument CSV/SVG downloads are browser-local features. Clearing site data or using a different browser/profile does not carry this workbench’s saved data across devices.

## Project layout

```text
src/
  components/       Editor, instruments, repair station, dialogs, and shared UI
  data/             Projects, lessons, missions, and catalog regression tests
  pages/            Workshop, studio, library, academy, repair, instruments, and progress
  sim/              Circuit utilities, MNA/AC/transient solver, experiments, measurements, and repair logic
  state/            Lab state, routing, persistence, and shared context
  styles.css        Application theme, layout, canvas, and instrument styling
```

## Verification

Last verified on **2026-12-30** on branch `arena/a6221a08-electronicv1`:

- `npm test -- --reporter=dot`: **15 test files, 183 tests passed**.
- `npm run typecheck`: **passed**.
- Production `npm run build`: **passed**.
- Five serial sandbox Playwright workflows: **32 checks passed with no browser console errors or uncaught exceptions**. These cover the general 20-check workflow, 4 intermittent/responsive checks, 4 advanced Academy checks, 2 dual-fault mission checks, and 2 keyboard-editor checks.
- The ignored `.arena/*.mjs` workflows use the sandbox’s temporary Playwright/Chromium installation and are not application runtime dependencies. Run them serially with `LD_LIBRARY_PATH=/tmp/al2023/lib` in this sandbox; the library path supplies the Chromium NSS libraries.

### Numerical experiment references

The regressions in `src/sim/experiments.test.ts` run every lesson experiment and check the solver result against its documented target. Representative measured values are:

| Experiment | Simulated result | Documented reference |
| --- | ---: | ---: |
| LED branch current | 0.00869569565128081 A | approximately 0.0087 A |
| Loaded divider midpoint | 5 V | 5 V |
| Inverting amplifier magnitude | 9.998900120985692 V/V | approximately 10 V/V |
| RC cutoff from a 100-point sweep | 159.06707768935743 Hz | 159.155 Hz analytical; regression allows 0.2 Hz interpolation error |
| High-pass phase at cutoff | 45.000000028647946° | approximately 45° |
| Timer output period | 0.001 s | 0.001 s |
| RC time constant inferred from transient samples | 0.0009999916673293777 s | 0.001 s |
| Buffer propagation delay | 0.00020000000000007002 s | 0.0002 s programmed behavioral delay |
| Divider tolerance corners | approximately 4.75–5.25 V | independent ±5% resistor corners |

These are solver outputs, not manually entered expected readings. Idealized educational models and vendor-specific behavior remain explicitly distinguished.

## Resume from this checkout

The active development branch is `arena/a6221a08-electronicv1`. From `/home/user/electronicv1`:

```bash
git status --short
npm install
npm test -- --reporter=dot
npm run typecheck
npm run build
npm run dev
```

Open `http://localhost:5173`, then continue with the remaining roadmap items. Preserve the existing editor, instruments, missions, and lessons; add focused regressions before changing solver behavior. The opening bench restores automatically in a fresh browser, while an existing browser restores its last saved current circuit. The current milestone is committed work on this branch; use `git log -1 --oneline` to identify the latest checkpoint.

For the sandbox browser workflow, with the development server listening on port 5173:

```bash
LD_LIBRARY_PATH=/tmp/al2023/lib node .arena/browser-smoke.mjs
LD_LIBRARY_PATH=/tmp/al2023/lib node .arena/intermittent-smoke.mjs
LD_LIBRARY_PATH=/tmp/al2023/lib node .arena/academy-advanced-smoke.mjs
LD_LIBRARY_PATH=/tmp/al2023/lib node .arena/repair-dual-smoke.mjs
LD_LIBRARY_PATH=/tmp/al2023/lib node .arena/editor-keyboard-smoke.mjs
```

## Modeling limits

This is an educational simulator, not a certification-grade SPICE engine. Semiconductor, op-amp, motor, logic, timer, and thermal behavior uses purpose-built models. In particular:

- Nonlinear devices use simplified junction, forward-active, square-law, and piecewise models; vendor parasitics, charge storage, reverse junction behavior, and exact manufacturer parameters are not represented.
- Op-amps include offset, input bias, rail headroom, and saturation, but not bandwidth, slew rate, output-current limits, or large-signal distortion.
- AC analysis linearizes the solved DC operating point. Bode magnitude/phase results do not predict large-signal distortion, thermal drift, or switching behavior. Cutoff interpolation is used only when adjacent samples bracket −3 dB; otherwise the readout is explicitly a nearest-point hint.
- LCR measurements use a copied circuit with independent source branches removed and a 1 V AC test source. Equivalent L/C values are single-frequency educational estimates, not a full impedance-analyzer or parasitic model.
- Logic gates retain instantaneous ideal combinational behavior in DC and small-signal AC. Their optional `delay` parameter is a sampled, zero-order-held transient approximation quantized by the transient timestep; the default is zero. It is not a vendor propagation-delay model and does not include setup/hold, metastability, or analog rise-time effects.
- Switches with `period = 0` are manual. A positive period is sampled as a piecewise-constant contact state during transient analysis; DC and small-signal AC retain the manual `closed` state. Contact bounce, parasitic capacitance, and vendor switching characteristics are not modeled. Coarse timesteps that cannot resolve a contact produce an explicit warning. Intermittent repair verification samples four cycles at 500 samples per cycle and computes true RMS including DC content.
- The thermal camera is a steady-state educational power estimate (25 °C ambient + 18 °C/W × calculated power), not a physical thermal transient or infrared measurement.
- Tolerance corners and meter uncertainty are transparent educational estimates, not manufacturer specifications or a complete metrological uncertainty budget.
- The local tutor and diagnosis rubric are deterministic training aids, not remote AI or an authoritative fault diagnosis.

Always treat results as learning aids rather than hardware design or safety validation.
