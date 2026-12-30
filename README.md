# Electronics Master Lab

A local-first electronics learning workbench built with React, TypeScript, and Vite. It combines a modified-nodal-analysis circuit solver with a schematic editor, virtual instruments, guided lessons, eight learning pathways, and measurement-driven repair missions. No account, API key, microphone, camera, or network simulation service is required.

## Run locally

Use Node.js 20 or a newer current LTS release.

```bash
npm ci
npm run dev
```

Open **http://localhost:5173**. Vite binds to `0.0.0.0`, so the same development server also works in a forwarded-development environment.

Other useful commands:

```bash
npm run typecheck  # TypeScript project check
npm test           # Vitest unit and numerical suite (browser specs excluded)
npm run build      # Typecheck and production bundle in dist/
npm run preview    # Serve the production build on 0.0.0.0
```

## Windows and local release

The application is a static browser build, not a native Windows executable. On Windows with Node 20 installed, use the same commands in PowerShell or Command Prompt:

```powershell
npm ci
npm run typecheck
npm test -- --reporter=dot
npm run build
npm run preview
```

`dist/` can then be served by any static web server. The GitHub Actions workflow includes a `windows-latest` verification job for the locked install, typecheck, unit tests, production build, Chromium installation, and serial browser workflows. That remote job is configured but has not been executed in this checkout; do not treat it as a remote release certification.

Browser storage is local to the browser profile. It does not synchronize between Windows devices, browsers, or profiles. Export important projects before clearing site data.

## Reproducible browser tests and CI

The tracked suite uses the standard `@playwright/test` dependency and configuration in `playwright.config.ts`. It runs one worker, starts Vite on port 5173, retains failure traces, and does not depend on ignored `.arena` scripts or a sandbox-specific Chromium package.

For a normal local installation:

```bash
npx playwright install chromium
npm run test:browser
# Optional interactive runner:
npm run test:browser:ui
```

`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` is an optional override for a preinstalled local Chromium binary; it is not needed by CI. The Ubuntu workflow installs Chromium and system libraries with `npx playwright install --with-deps chromium`. The Windows workflow uses `npx playwright install chromium`.

Vitest explicitly excludes `tests/browser/**`, so `npm test` never tries to execute Playwright specs. Run browser workflows separately and serially; parallel Chromium workflows can exhaust sandbox resources.

## Completed work

- [x] DC operating-point solving with MNA, diagnostics, component currents, and invalid-input rejection.
- [x] Transient simulation with ground/node/source signal capture, digital edge history, consistent dynamic initial states, AC analysis, and AC-coupled measurements.
- [x] Optional sampled logic propagation delay for combinational gates, with zero-delay DC/AC and default transient behavior preserved.
- [x] Analytical RC charge/discharge, RL transient, low-pass/high-pass AC, op-amp, loaded logic/relay switching, NPN, timer, and catalog transient/AC reference tests.
- [x] Numerical R/L/C impedance, normalized phase, waveform RMS/frequency, cursor interpolation, and Bode cutoff interpolation references.
- [x] Documented semiconductor and temperature models: simplified junction/BJT temperature scaling, BJT Early effect, MOSFET channel-length modulation, thermistor beta equation, and linear sensor calibration. See [the modeling reference](docs/MODELING.md).
- [x] Optional single-pole op-amp small-signal AC bandwidth, checked against an independent closed-loop transfer function. Transient slew rate and output-current limits remain unimplemented.
- [x] Numerical error reports for Academy experiments: absolute error, relative/percentage error where meaningful, and tolerance status.
- [x] Component tolerance ranges, divider-corner estimates, and explicitly educational meter uncertainty (expanded uncertainty, k=2).
- [x] Schematic editor with component placement, terminal wiring, selection, value editing, undo/redo, keyboard controls, and a breadboard preview.
- [x] Ten instrument views: multimeter, oscilloscope with triggering/cursors, function generator, bench power, logic analyzer, LCR meter, frequency counter, thermal estimate, component tester, and complex-AC Bode plots.
- [x] Frequency-counter gate acquisition using a fresh transient run and interpolated rising crossings.
- [x] Numerical waveform CSV formatting and browser-verified oscilloscope CSV/SVG and Bode CSV downloads.
- [x] Periodic intermittent-switch transient modeling with phase/duty controls, true-RMS repair verification, replacement cleanup, and legacy-board compatibility.
- [x] Repair diagnosis with faulty-board and fresh known-good probe comparisons, non-revealing hints, a deterministic hypothesis rubric, joint reflow, component removal/replacement, and independent verification.
- [x] Seventeen repair missions with hidden faults, diagnostic test points, joint reflow, component removal/replacement, independent verification, multiple independent multi-fault boards, randomized fault variants, and intermittent-contact missions.
- [x] Academy containing 36 lessons with demonstrations and solver-backed experiments for biasing, amplifiers, frequency response, digital timing/delay, tolerance, uncertainty, temperature, and systematic diagnosis.
- [x] Eight complete learning pathways covering every lesson exactly once: DC/measurement, passives/transients, diodes/semiconductors, analog/amplifiers, signals/filters, digital/timing, sensors/temperature, and repair/diagnosis. Pathway progress and next-lesson actions are saved with lesson progress.
- [x] A 28-project local library plus the opening bench, with structural checks and finite transient/AC sweeps for every dynamic catalog project.
- [x] A dismissible first-run welcome guide, replayable from Settings, responsive graphite/contrast themes, reduced-motion support, visible focus states, keyboard-operable instrument tabs, and a mobile navigation menu.
- [x] Local persistence for the current circuit, saved projects, settings, profile, XP, achievements, lessons, mission diagnosis/verification status, and the active randomized mission.
- [x] Tracked Playwright configuration/specs and GitHub Actions workflows for Ubuntu and Windows verification.

## Remaining roadmap

- [ ] Add vendor data and regression references before treating semiconductor or logic timing results as design-grade.
- [ ] Review dependency advisories and perform a broader visual/accessibility audit before public deployment. No forced audit fix has been applied.
- [ ] Expand deployment and physical-hardware validation; this checkout remains a local educational workbench.
- [ ] Execute the configured remote Ubuntu and Windows CI jobs and record their results.

### Not currently implemented

- Cloud synchronization, accounts, collaborative editing, or a multi-user backend.
- Vendor-exact SPICE models for every semiconductor or integrated circuit.
- Physical thermal transient simulation; the thermal camera is explicitly an educational power-based estimate.
- Remote AI tutoring; the tutor is local and rule-based.
- A native Windows installer or a physical-hardware release.

## Using the workbench

- **Circuit studio:** drag parts from the parts bin, select one terminal and then another to draw a wire, and select a component to edit its parameters. Keyboard users can place parts with Enter, move a focused component with arrow keys (Shift for fine movement), activate terminals with Enter/Space, and press Escape to cancel a pending wire or probe. A switch with `period = 0` is manual; a positive period in seconds enables transient contact switching with duty cycle and phase controls. Use **Run** to solve. Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z provide undo and redo.
- **Instruments:** place multimeter/LCR probes with the A/B controls. Select signals in the oscilloscope, counter, and logic analyzer. The oscilloscope supports edge/level triggering and interpolated cursors; the Bode instrument runs a logarithmic complex-AC sweep and exports response CSV. Signal names beginning with `pin:` identify component terminals; `node:` entries identify nets. Readings come from the solver or from copied-circuit test measurements, not predefined display values.
- **Repair missions:** start with A/B measurements, compare them with fresh known-good reference readings, optionally open the non-revealing diagnostic hint, score a written diagnosis, reveal practice faults only if needed, then open the soldering station. Reflow missing joints or remove and install replacements. **New randomized fault** rebuilds the board from its healthy reference and declared fault pool. Verification runs a fresh simulation against the healthy reference and reports remaining faults; multi-fault missions pass only after every injected fault is cleared. Intermittent missions use true-RMS transient probe evidence and verification over four contact cycles.
- **Academy and pathways:** choose one of eight pathway cards to open its next incomplete lesson. Load a demonstration, choose **Run experiment**, and inspect the solver-backed value, numerical error report, analysis details, and model note. Enter a reading to check it against that fresh simulation; the documented calculation target is shown separately and is never presented as a simulated measurement. Completion, assessment scores, and pathway progress are saved locally.
- **Settings:** preferences and learner data remain in this browser. **Show welcome guide** replays onboarding. **Reset local data** permanently removes saved local projects and progress; export important circuits first.

## Persistence and data

The current circuit is written immediately to `localStorage` so a quick reload does not restore an older circuit. The active mission, including randomized fault metadata, is retained in session storage so Studio navigation and reloads do not change which faults are being verified; loading another project explicitly ends the repair session. Saved projects use IndexedDB, with a local-storage fallback where available. Preferences, profile, lesson progress, diagnosis scores, verification status, and assessments use namespaced local-storage keys.

Project import/export and instrument CSV/SVG downloads are browser-local features. Clearing site data or using a different browser/profile does not carry this workbench’s saved data across devices.

## Project layout

```text
src/
  components/       Editor, instruments, repair station, onboarding, dialogs, and shared UI
  data/             Projects, lessons, eight pathways, missions, and catalog tests
  pages/            Workshop, studio, library, academy, repair, instruments, and progress
  sim/              Circuit utilities, MNA/AC/transient solver, models, experiments, and repair logic
  state/            Lab state, routing, persistence, and shared context
docs/MODELING.md    Equations, numerical references, sources, and modeling boundaries
tests/browser/      Tracked serial Playwright workflows
.github/workflows/  Ubuntu and Windows verification
src/styles.css      Application theme, responsive layout, canvas, and instrument styling
```

## Verification

Last verified locally on **2026-12-30** on branch `arena/a6221a08-electronicv1`:

- `npm test -- --reporter=dot`: **20 test files, 202 tests passed**.
- `npm run typecheck`: **passed**.
- `npm run build`: **passed** (Vite production bundle).
- `npm run test:browser`: **17 serial Playwright tests passed**. Coverage includes editor/instruments, Academy and pathways, onboarding, persistence, repair, and responsive navigation. No browser console errors or uncaught exceptions were reported by the specs.
- The GitHub Actions Ubuntu and Windows jobs are tracked, but **remote CI has not been run** from this checkout.

For the sandbox-only local Chromium binary used during development, the command was:

```bash
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/tmp/chromium LD_LIBRARY_PATH=/tmp/al2023/lib npm run test:browser
```

That override is not part of the tracked test dependency or CI setup. Standard local and CI runs use Playwright’s own browser installation.

### Numerical experiment references

The regressions in `src/sim/experiments.test.ts`, `src/sim/devices.test.ts`, `src/sim/thermal.test.ts`, and `src/sim/opamp-bandwidth.test.ts` run the experiments and compare solver results with documented equations or targets. Representative values are:

| Experiment | Simulated or checked result | Documented reference |
| --- | ---: | ---: |
| LED branch current | 0.00869569565128081 A | approximately 0.0087 A |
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

Open `http://localhost:5173`. Preserve the existing editor, instruments, missions, and lessons; add focused regressions before changing solver behavior. The opening bench restores automatically in a fresh browser, while an existing browser restores its last saved current circuit. Use `git log -1 --oneline` to identify the latest checkpoint.

## Modeling limits

This is an educational simulator, not a certification-grade SPICE engine. The complete equations, source references, and numerical validation contract are in [docs/MODELING.md](docs/MODELING.md). In particular:

- Nonlinear devices use simplified junction, forward-active, square-law, and piecewise models; vendor parasitics, charge storage, reverse junction behavior, and exact manufacturer parameters are not represented.
- BJT beta is fixed with temperature. The simplified saturation-current law and thermal voltage are educational approximations, not a vendor transistor model.
- Op-amps include offset, input bias, rail headroom, saturation, and an optional single-pole small-signal AC bandwidth. The pole does **not** add transient bandwidth or slew-rate behavior; output-current limits and large-signal distortion are not modeled.
- AC analysis linearizes the solved DC operating point. Bode magnitude/phase results do not predict large-signal distortion, thermal drift, or switching behavior. Cutoff interpolation is used only when adjacent samples bracket −3 dB; otherwise the readout is explicitly a nearest-point hint.
- LCR measurements use a copied circuit with independent source branches removed and a 1 V AC test source. Equivalent L/C values are single-frequency educational estimates, not a full impedance-analyzer or parasitic model.
- Logic gates retain instantaneous ideal combinational behavior in DC and small-signal AC. Their optional `delay` parameter is a sampled, zero-order-held transient approximation quantized by the transient timestep; the default is zero. It is not a vendor propagation-delay model and does not include setup/hold, metastability, or analog rise-time effects.
- Switches with `period = 0` are manual. A positive period is sampled as a piecewise-constant contact state during transient analysis; DC and small-signal AC retain the manual `closed` state. Contact bounce, parasitic capacitance, and vendor switching characteristics are not modeled. Coarse timesteps that cannot resolve a contact produce an explicit warning. Intermittent repair verification samples four cycles at 500 samples per cycle and computes true RMS including DC content.
- The thermal camera is a steady-state educational power estimate (25 °C ambient + 18 °C/W × calculated power), not a physical thermal transient or infrared measurement.
- Tolerance corners and meter uncertainty are transparent educational estimates, not manufacturer specifications or a complete metrological uncertainty budget.
- The local tutor and diagnosis rubric are deterministic training aids, not remote AI or an authoritative fault diagnosis.

Always treat results as learning aids rather than hardware design or safety validation.
