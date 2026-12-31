# PCB architecture and visual-to-electrical mapping (roadmap 2.0, step b)

This describes the PCB model added in 1.10.0 and used by the fault missions added in 1.11.0 (see `docs/PCB_MISSION_ARCHITECTURE.md`). The board is a physical model. The solver receives an electrical model compiled from it. The board is not a separate application: it sits in Virtual lab as the "PCB board" tab, and its readings come from the same solver as the studio and breadboard.

All simulated results are labelled as simulated. None is hardware-validated.

## Layers

1. **Physical model** (`src/pcb/model.ts`, `footprints.ts`, `samples.ts`). A board is a rectangular outline in millimetres with components (footprint, rotation, designed value, optional part), tracks (layer, width, two points), vias (drill, diameter), zones (layer, net name, polygon), silkscreen text, and faults. `isValidPcbBoard` checks structure. `SAMPLE_BOARDS` holds two sample cards.
2. **Copper connectivity** (`src/pcb/connectivity.ts`). Builds copper items (pads on their layers, tracks, vias, zones), joins items that overlap on a shared layer, and produces nets with union-find. A pad belongs to a net through `padNet["componentId:padNumber"]`. Other elements map through `elementNets`. `netOfElement` is the one lookup used by every consumer.
3. **Fault layer** (`src/pcb/faults.ts`, `repair.ts`). Nine fault kinds, each stored as data that names real board elements. `faultStructureError` checks that the references exist and the values are sensible. `sanitizeFaults` drops saved faults with missing fields.
4. **Compiler** (`src/pcb/compile.ts`). Turns the board into the existing `Circuit` the solver already accepts. Each net gets a probe connector with both pins on that net (1 Ω, carries no current). Each part gets its solver pins from its footprint. A GND net becomes the solver ground. Active faults become resistors or change part parameters. Inactive faults report a reason.
5. **Solver**. Unchanged. `solvePcbBoard` (in `src/pcb/store.ts`) runs `simulateCircuit` for a DC operating point and caches the result per board object. A solver failure is returned as an error, and readings show "—" with that reason.
6. **Measurement** (`src/pcb/measure.ts`, `trace.ts`, `inspect.ts`). Readings reuse the studio measurement functions on the probe nets. Current is read from the solver's terminal currents of one part, with the probes on that part's two pads. A board meter never inserts a shunt across a live branch, because that would change the circuit it measures.
7. **Store** (`src/pcb/store.ts`). One shared board under `eml:pcb-workspace-v1`, saved on every change. Probe choices are session state.
8. **Presentation** (`src/lab/PcbWorkspace.tsx`, `PcbBoardView.tsx`, `pcb.css`). SVG board with zoom, pan, layer and overlay toggles, click-to-select through `hitTest.ts`, an inspector, probes, a board meter, a trace panel, a fault list, an add-fault control, and an instrument status list.

## Visual-to-electrical mapping

| Physical element (what the learner sees) | Electrical representation (what the solver receives) | Test |
|---|---|---|
| Pad, with its footprint pin | A solver pin of the part, on the pad's net | `connectivity.test.ts` (pads, layers) |
| Track on a layer, width and length | Copper: joins pads and vias it overlaps on that layer. No resistance (see roadmap) | `connectivity.test.ts` |
| Via | Joins F.Cu and B.Cu only at its position. Damaged via: removed from the connection | `connectivity.test.ts`, `solver.test.ts` |
| Zone (poured copper) | Joins the copper it touches on its own layer, including through-hole pads | `connectivity.test.ts` |
| Test point | A copper-only pad, with no solver pin. Its net is measurable | `connectivity.test.ts` |
| Open track (gap in the drawing) | The track is split: two nets | `solver.test.ts` |
| Cracked track (crack mark) | The two halves are joined by a resistor of the stated value | `solver.test.ts` |
| Solder bridge (dashed red line) | A low-ohm resistor between the two elements' nets | `solver.test.ts` |
| Copper short | A 1 Ω resistor between the two elements' nets | `solver.test.ts` |
| Missing part (dashed outline) | The part is not sent to the solver. Its pads have no pin | `solver.test.ts` |
| Wrong value (amber mark) | The part's parameter is replaced by the stated value | `solver.test.ts` |
| Damaged part | Resistor short: 0.05 Ω. Open (resistor, LED, diode): open flag | `solver.test.ts` |
| Lifted pad (cross on pad) | The pad has no copper, so the part's pin is off the net | `solver.test.ts` |
| Probe A / probe B markers | Two probe connectors on the chosen nets | `solver.test.ts` |
| Trace (green dashed path) | Copper path, or the fault links that join two nets | `solver.test.ts` |

## Fault lifecycle

A fault is added with `injectFault` (structure and duplicate checks). It is shown on the board and in the list, and its status (active, or "no effect" with a reason) comes from the compiler. It is removed with `resolveFault`. Removing a fault restores the solver circuit exactly, because the design is never edited to represent a fault. `solver.test.ts` checks this for every fault kind by comparing compiled circuits and readings.

## Instruments

| Instrument | Status on the PCB board |
|---|---|
| Multimeter | Reads this board: DC volts, resistance, continuity, diode, DC current through one part |
| Oscilloscope | Not supported: DC operating point only |
| LCR meter | Not supported: no AC analysis |
| Thermal camera | Not supported: no thermal model |
| Bench power supply | Not supported: the board's own 5 V source part is used; the bench supply is not wired in |
| Function generator, logic, frequency counter | Not supported: no AC source or digital timing |

The status list is in `PCB_INSTRUMENTS` (`src/pcb/inspect.ts`) and is shown on the page.

## Known limits

- Tracks are ideal in the solver. Track resistance is shown as an estimate only.
- Diode-mode readings include every path connected to the probes, as in the studio meter.
- Footprints are educational dimensions, not IPC land patterns.
- The board is saved in the browser. The free bench board is not in the full-lab backup. Mission progress is included, and so is the bench board that a mission sets aside (see `docs/PCB_MISSION_ARCHITECTURE.md`).
- The drawing is schematic-style and is not Gerber output.
- Physical hardware has not been used to check any reading.
