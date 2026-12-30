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
- [x] Transient simulation with ground/node/source signal capture, digital edge handling, AC analysis, and AC-coupled measurements.
- [x] Schematic editor with component placement, terminal wiring, selection, value editing, undo/redo, and a breadboard preview.
- [x] Nine instrument views: multimeter, oscilloscope, function generator, bench power, logic analyzer, LCR meter, frequency counter, thermal estimate, and component tester.
- [x] Frequency-counter gate acquisition using a fresh transient run and interpolated rising crossings.
- [x] Keyboard-operable instrument tabs with roving focus and ARIA tab relationships.
- [x] Local project library containing 27 reusable projects plus the opening bench.
- [x] Academy containing 32 lessons with demonstrations, experiments, measurement tasks, quizzes, assessments, and a timed challenge.
- [x] Fifteen repair missions with hidden faults, diagnostic test points, joint reflow, component removal/replacement, and independent verification.
- [x] Local persistence for the current circuit, saved projects, settings, profile, XP, achievements, lessons, and mission progress.
- [x] Responsive graphite/contrast themes, reduced-motion support, visible focus states, and local contextual tutoring.

### Next milestone: simulation accuracy and coverage

- [ ] Audit numerical behavior beyond “the operating point solves,” especially nonlinear, switching, and loaded digital circuits.
- [ ] Add transient and AC reference checks for more catalog projects rather than relying only on DC smoke tests.
- [ ] Expand browser coverage for AC/sweep controls and instrument export workflows.
- [ ] Review dependency advisories and perform a broader visual/accessibility audit before public deployment.

### Not currently implemented

- Cloud synchronization, accounts, collaborative editing, or a multi-user backend.
- Vendor-exact SPICE models for every semiconductor or integrated circuit.
- Physical thermal transient simulation; the thermal camera is explicitly an educational power-based estimate.
- Remote AI tutoring; the tutor is local and rule-based.

## Using the workbench

- **Circuit studio:** drag parts from the parts bin, select one terminal and then another to draw a wire, and select a component to edit its parameters. Use **Run** to solve. Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z provide undo and redo.
- **Instruments:** place multimeter/LCR probes with the A/B controls. Select signals in the oscilloscope, counter, and logic analyzer. Signal names beginning with `pin:` identify component terminals; `node:` entries identify nets.
- **Repair missions:** start with a measurement, reveal the practice fault only if needed, then open the soldering station. Reflow missing joints or remove and install a replacement. Verification runs a fresh simulation against the mission’s healthy reference.
- **Academy:** load a demonstration, perform the experiment, enter a measurement, and answer the quiz. Completion and assessment scores are saved locally.
- **Settings:** preferences and learner data remain in this browser. **Reset local data** permanently removes saved local projects and progress; export important circuits first.

## Persistence and data

The current circuit is written immediately to `localStorage` so a quick reload does not restore an older circuit. Saved projects use IndexedDB, with a local-storage fallback where available. Preferences, profile, and learning progress use namespaced local-storage keys.

Project import/export and instrument CSV/SVG downloads are browser-local features. Clearing site data or using a different browser/profile does not carry this workbench’s saved data across devices.

## Project layout

```text
src/
  components/       Editor, instruments, repair station, dialogs, and shared UI
  data/             Projects, lessons, missions, and catalog regression tests
  pages/            Workshop, studio, library, academy, repair, instruments, and progress
  sim/              Circuit utilities, MNA/AC/transient solver, measurements, and repair logic
  state/            Lab state, routing, persistence, and shared context
  styles.css        Application theme, layout, canvas, and instrument styling
```

## Verification

Last verified on **2026-12-30**:

- `npm test -- --reporter=verbose`: **6 test files, 75 tests passed**.
- Production `npm run build`: **passed**.
- Sandbox Playwright smoke workflow: **14 checks passed, no browser console errors or uncaught exceptions**. The ignored `.arena/browser-smoke.mjs` workflow uses the sandbox’s temporary Playwright/Chromium installation and is not an application runtime dependency.

## Resume from this checkout

The active development branch is `arena/a6221a08-electronicv1`. From `/home/user/electronicv1`:

```bash
git status --short
npm install
npm run dev
```

Open `http://localhost:5173`, then continue with the next roadmap item under **Simulation accuracy and coverage**. Preserve the existing editor, instruments, missions, and lessons; add focused regressions before changing solver behavior. The opening bench restores automatically in a fresh browser, while an existing browser restores its last saved current circuit.

## Modeling limits

This is an educational simulator, not a certification-grade SPICE engine. Semiconductor, op-amp, motor, logic, timer, and thermal behavior uses purpose-built models. Always treat results as learning aids rather than hardware design or safety validation.
