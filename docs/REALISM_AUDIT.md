# Realism audit: the workshop as it is now

Status: audit only. Recorded on branch `arena/a6221a08-electronicv1` against the running dev server on port 5174.
No physical-interaction system, 3D scene or new instrument has been built for this audit. The evidence below comes from
a scripted walk of the navigation and tabs at 1440 × 900 and 390 × 844, and from screenshots of the Workshop, the Virtual
lab breadboard and the PCB board tab. Screens not listed under "inspected" were not examined in this step.

## Method

- A script opened every top-level navigation item at both sizes and counted `<canvas>`, `<svg>` and buttons on each screen.
- Screenshots were taken of the Workshop, the Virtual lab breadboard and the PCB board tab at both sizes.
- The overflow value is the difference between the document's scroll width and its client width.

## What the walk measured

| Screen | Canvas (WebGL) | SVG elements (desktop) | Horizontal overflow, desktop / mobile |
| --- | --- | --- | --- |
| Workshop | 0 | 56 | 0 / 0 px |
| Virtual lab | 0 | 45 | 154 / 0 px |
| Circuit studio | 0 | 77 | 0 px |
| Instruments | 0 | 27 | 0 px |
| Repair missions | 0 | 72 | 0 px |
| Academy | 0 | 59 | 0 px |
| Library | 0 | 128 | 0 px |
| Progress, Settings | 0 | 23 | 0 px |

Console and page errors: none recorded during the walk.

**The application contains no WebGL canvas and no 3D library.** `package.json` lists React, React DOM and the build and test
tooling only. Every "scene" is a flat SVG or CSS drawing.

## Classification of what exists

Using the categories from the brief:

1. **Static image.** The Workshop device view is an SVG teardown of a computer mouse with a lamp and a shadow. It is an
   illustration with no 3D depth and no physical handling. The stage buttons (Receive, Inspect, Open case, PCB, Diagnose,
   Repair, Test) move the job forward but do not move the device.
2. **Clickable visual control.** The Workshop tool buttons (Inspect, Probe A, Probe B, Screwdriver, Soldering iron,
   Multimeter, Storage drawer), the breadboard meter buttons (DC V, Ω, Continuity, Diode, mA/A, Place probe A, Place probe B)
   and the PCB "Function" and "Choose an element" selectors all select a mode or an element. None of them is a physical
   object that the learner holds.
3. **Interactive object with limited behaviour.** The breadboard lets the learner place parts and jumper wires by clicking
   holes. The jumper is a connection between two holes, not a cable with two ends that can be lifted and moved.
4. **Functional and connected to the simulation.** These readings come from the solver and are tested:
   - PCB board readings: DC volts, resistance, continuity, diode and DC current, through `readPcb` and the board solver.
   - PCB mission checks and the refusal of passive readings while the board is energised (shared power state, version 1.13.0
     in progress).
   - The transistor switch card, with analytic expected values in its test file.
   - Breadboard measurements, through the circuit solver (`measurements.ts`).
5. **Realistically simulated equipment.** None. The meters are behavioural models with labelled simplifications. No
   instrument is a 3D object with controls, leads and a display that match a real unit.

## Gap to a convincing engineering laboratory

**Physical appearance.** No real equipment is drawn. The meter is a row of text buttons styled as a DT-830B-like panel. The
PCB is shown as a two-dimensional drawing, and the first screen of the PCB tab is dominated by text panels: the learning mode
choice, mission cards and assignment text. The board itself is further down the page.

**Physical handling.** An object cannot be picked up, moved, rotated or put back in storage. The Workshop device stays in
place through every stage. Probes are selections, not leads with two ends, so there is nothing to connect or disconnect
physically. A probe tip cannot be shown touching a test point.

**Instrument behaviour.** The meter readings are real solver results, but the meter has no physical selector that the learner
turns, no terminals that the learner plugs leads into, and no visible wrong-terminal feedback. The bench power supply is
not a separate object with voltage and current controls and an output terminal. The power-state rule is in the code; the
supply is still switched by a button.

**Workplace.** The laboratory is a web page. There is no room, bench, shelving, storage drawers, lighting or work-surface
layout. Navigation is by top-level tabs, not by moving between places.

**Mobile.** The tab strip scrolls horizontally. The top navigation sits behind a menu button. The layout does not overflow,
but the PCB board view is far below the mission cards, so a phone user sees text before any board.

**Known layout defect.** The Virtual lab overflows the desktop viewport by 154 px. This was recorded in an earlier cycle and
has not been fixed.

## What this audit does not cover

Not inspected in this step: the ESD cabinet and its drawers, the bench power supply panel, the hot-air and microscope
scenes, the soldering station, the Academy and Library content, and the sound output. Any claim about them must wait for
a separate audit.

Not done in this step: external research on real instrument construction, operating procedures and component appearance.
No manufacturer manual or photograph was consulted for this document. Any later statement about how a real meter, supply or
station looks or behaves must cite a source and an access date.

## Technology status

- No 3D library is installed. `package.json` does not list three.js or React Three Fiber.
- three.js is listed in the project's research notes with an MIT licence. That licence was checked against the upstream
  `LICENSE` file in an earlier cycle. It has not been checked for the version to be installed.
- No technology decision has been implemented. The decision depends on a bundle-size and offline-packaging check that
  has not been run.

## Recommended next step

The first vertical slice should be the PCB fault workflow at a bench, because it already has a tested electrical model
(the board solver, the power-state rule and the mission engine). The slice needs four physical objects with explicit states:
a board that can be placed and rotated, a meter with a selector and two leads, a probe tip that is either held or attached to
a test point, and a bench supply whose output is either connected to J1 or disconnected. Each state must map to an existing
model input. Until that is built, the application remains a 2D lab with a well-tested electrical core.
