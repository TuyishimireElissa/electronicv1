# Engineering architecture

Status: current state and target layers, cycle 2 (branch `arena/a6221a08-electronicv1`). The layers below describe what exists in the repository and what is planned. Anything marked **planned** is not implemented.

## Current stack (verified)

| Area | Choice | Evidence |
| --- | --- | --- |
| UI | React 19.3.1, TypeScript 5.8.3 | `npm run typecheck` exit 0 |
| Build | Vite 6.4.6, `base: './'`, one JavaScript file in the production build | `npm run build` exit 0 |
| Offline release | Single `index.html` with inlined JavaScript and CSS | `npm run release:windows` exit 0; offline browser spec passes |
| Solver | Custom modified nodal solver in TypeScript | `src/sim/`, `src/pcb/`; analytic unit tests |
| 3D | three.js 0.188.0 (MIT), used by the PCB 3D bench preview | `src/pcb3d/`; browser and unit tests |
| Persistence | localStorage with versioned keys and a full-lab backup | `src/state/backup.ts`; backup browser spec |
| Tests | Vitest 3.2.7 (unit), Playwright 1.66.1 (browser) | 63 files / 725 tests; 91 of 91 browser tests (run on the 3D multimeter tree, 1544de2 plus docs) |

## Layers

### Layer 1: Physical environment (planned, partial)

- **Exists:** the ESD bench and tool cabinet are 2D SVG scenes (`src/lab/`, `src/components/game/WorkshopScene.tsx`). The workshop has no room, lighting or physical placement.
- **Planned:** a room with a bench, a board holder, instrument positions and storage. Room art is lower priority than interaction (realism brief, priority list).

### Layer 2: 3D assets (partial)

- **Exists:** procedural geometry for one board type set. `src/pcb3d/scene.ts` turns the PCB model into positioned pads, tracks, vias and simplified component boxes. Element ids are the model ids.
- **Not used:** any model file. Per ADR 0002, models must be embedded or generated.
- **Planned:** equipment bodies (multimeter, supply) built from dimensioned primitives; compressed models after ADR 0002 is satisfied.

### Layer 3: Interaction and physical behaviour (partial)

- **Exists:** pointer pick on pads, vias and tracks in the 3D bench, which sets the active meter probe. A keyboard pick list gives the same targets. Probe leads are drawn where the store says they touch.
- **Not yet:** grabbing, moving or rotating physical objects; cables with endpoints; opening covers; instrument selector knobs as 3D controls.
- **Constraint:** no physics engine (ADR 0003).

### Layer 4: Engineering models (exists)

- PCB model (`src/pcb/model.ts`): components, pads (`componentId:padNumber`), tracks, vias, zones, faults.
- Circuit model (`src/sim/`): two-terminal parts, sources, BJT, MOSFET, logic gates.
- Compile step (`src/pcb/compile.ts`) maps the board to a solver circuit. The 3D bench does not compile its own circuit.

### Layer 5: Simulation engines (exists, one engine)

- Custom solver (ADR 0004). DC operating point; capacitor transient companion with ESR.
- External reference engine: **planned** as a dev-only check (ngspice / eecircuit-engine candidates). Not run.
- Embedded, computer, solar, industrial engines: **not started**.

### Layer 6: Instrumentation (partial)

- **Exists:** board multimeter (`src/pcb/measure.ts`, `readPcb`, `readContinuity`) with DC volts, resistance, continuity, diode and DC current. Refusals when the board is energised or a capacitor is charged.
- **Exists (earlier cycle):** breadboard and studio instruments.
- **Partial:** multimeter body, dial, terminals and leads are 3D objects in the bench (`src/pcb3d/`); the dial shows the real mode set and the leads run to pad anchors. Not done: turning the knob by hand, dragging probes.
- **Planned:** bench supply with voltage and current limit; oscilloscope and others on the PCB board.

### Layer 7: Learning and missions (exists)

- PCB repair missions (`src/pcb/missions.ts`), scoring weights, hints by learning mode, recorded readings (`src/pcb/missionStore.ts`).
- Learning content: the user's existing engineering book is the source. The simulator may hold optional lightweight book references (chapter or topic, linked equipment, practical activity). Curriculum authoring, textbook creation, quizzes, AI tutoring, independent grading and new educational CMS are **OUT OF SCOPE**.

### Layer 8: Persistence (exists)

- Versioned localStorage keys for the PCB workspace, missions, recovery slot and diagnostic cases.
- Full-lab backup includes optional mission progress; older backups restore unchanged (tests).
- Probes and supply/charge state are session-only and are not saved (documented).

### Layer 9: Quality and governance (exists, partial)

- Tests: typecheck, unit, browser, release build, offline release check.
- Licences: `docs/ASSET_AND_LICENCE_REGISTER.md`.
- Decisions: `docs/architecture/decisions/`.
- Not yet: performance budget on Windows hardware, accessibility audit with a screen reader, dependency scanning in CI.

## The single source of truth rule

Every visual, instrument and mission read goes through the same path:

`PCB model (board) → compile → solver circuit → measure (readPcb) → instrument UI`

The 3D bench reads the board model for geometry, the store for probe ids, and shows no reading of its own. A test checks that a component move changes the 3D pad positions by the model's amount (`src/pcb3d/scene.test.ts`).

## What is not in this architecture

- No second solver for the 3D view.
- No physics engine.
- No cloud service, account or network call during simulation.
- No AI-generated readings.
