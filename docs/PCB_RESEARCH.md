# PCB research record (roadmap 2.0, step b)

This record lists each source the PCB model was checked against: what it can do, whether it is compatible with this app, its licence, the reuse decision, and its limits. Sources marked **primary** were fetched and read in this work. Sources marked **search excerpt** were seen only as search results and were not opened in full. Sources marked **not reviewed** are named here so nothing is implied about them.

Decision rule: a source is a **design reference** when only ideas are taken from it. Nothing is copied from a source whose licence is not verified as compatible with this app's MIT-style use. Nothing is bundled from a source that needs a licence review first.

## Sources

| Source | Capability relevant here | Licence (verified) | Compatibility with this app | Reuse decision | Limits |
|---|---|---|---|---|---|
| KiCad ([licence page](https://www.kicad.org/about/licenses/), **primary**) | Board model vocabulary: layers, pads, vias, zones, footprints, silkscreen. Reference for what a real board file contains. | Program GPLv3 or later (with some MIT components). Documentation GPLv3+ or CC-BY 3.0+. Libraries CC-BY-SA 4.0. | Program code cannot be copied into an app with a different licence without a licence decision. Library data is CC-BY-SA with share-alike duties. | **Design reference only.** No KiCad code, no footprint or symbol data bundled. | Terminology and structure only. The app's footprints are its own educational dimensions. KiCad file import is not built. |
| Fritzing parts ([LICENSE.txt](https://github.com/fritzing/fritzing-parts/blob/master/LICENSE.txt), **primary**) | Breadboard and part-graphic conventions. | Graphics and documentation CC-BY-SA 3.0. The application source licence was not read in this work. | Part graphics are share-alike, so copying them would impose duties on the app's art. | **Design reference only.** No part files or graphics copied. | Breadboard-oriented. No copper model relevant to this step. |
| LTspice ([licence agreement](https://ltspice.analog.com/software/License.pdf), **search excerpt**) | SPICE-class DC and transient simulation; a common learner reference. | Proprietary freeware. The licence grants use for general circuit simulation but forbids modification, reverse engineering, and any distribution of the PC software. It also says Excluded (GPL-type) licences may not be combined with it. | Cannot be bundled or redistributed in the Windows release. Cannot be linked into the app. | **External tool only.** Not integrated. Not used as a solver. | Excerpt only. A third-party article claims redistribution is allowed; it conflicts with the licence text and was not relied on. |
| ngspice (developer notes, **search excerpt** from earlier work) | An open SPICE engine that could be an optional external engine. | Core under a BSD-style licence. Some components GPL, LGPL, MPL, or CC-BY-SA with per-file terms. | Per-file checks would be needed before any bundling. Browser delivery would need a WebAssembly build, not reviewed here. | **Optional external engine only.** The shipped solver stays the app's own. | Not built or measured here. The current solver is proven adequate for DC operating points, so no replacement is justified yet. |
| CircuitJS1 (`github.com/pfalstad/circuitjs1`, **search excerpt**) | Interaction style for live circuit editing. | GPL-2.0. | Incompatible for code reuse. | **Design reference only.** No code copied. | Ideal-component simulator. Does not converge with an ideal source shorted by a wire. |
| Wokwi (`docs.wokwi.com`, **search excerpt**) | Board-level teaching UX for microcontroller boards. | Hosted service. Source not reused. | Not applicable to offline use. | **UX reference only.** | No copper or PCB model. |
| tscircuit (`github.com/tscircuit/tscircuit`, **search excerpt**) | Separating the data model from rendering. | MIT. | Compatible licence, but a React/TSX framework with its own build path. | **Not adopted.** Read as a reference for separating model and drawing. | Gerber and KiCad export claims were not verified. |
| three.js ([LICENSE](https://github.com/mrdoob/three.js/blob/dev/LICENSE), **primary**) | 3D rendering and WebGL picking. | MIT. | Compatible, but the PCB view is 2D and does not need WebGL. | **Not adopted.** Adding a 3D framework for a 2D board would add weight without learning value. | Not used. |
| Babylon.js (`github.com/BabylonJS/Babylon.js`) | Alternative WebGL engine. | Apache-2.0 according to a search summary. The licence page failed to load in this work. | Not verified here. | **Not adopted**, and no licence claim is made beyond "unverified". | Not reviewed in full. |
| Rapier (`rapier.rs/docs`, **search excerpt**) | Rigid-body physics for mechanical interaction. | Apache-2.0. | Compatible, but out of scope for this step. | **Candidate** for later mechanical work only. | Not used. |
| Copper resistivity (Wikipedia, hyperphysics, **search excerpt**) | Material constant for a track resistance estimate: 1.68e-8 Ω·m at 20 °C. | Factual data. | Compatible. | **Used** as a labelled constant in `src/pcb/geometry.ts`. | A material estimate, not a manufacturer figure. Not yet in the solver (see the roadmap). |
| IPC-7351 and IPC-2221 (copyrighted standards) | Land-pattern and conductor-spacing practice. | Copyrighted. | Text and tables cannot be reproduced. | **Cited only.** Footprint dimensions are our own educational values, labelled "not IPC-derived". | No IPC conformance is claimed. |
| Ucamco Gerber Layer Format Specification (`ucamco.com/en/gerber/downloads`, **search excerpt**) | Possible future manufacturing export. | Published free download (search excerpt). | Not implemented. | **Future export target only.** | No Gerber output exists. No compatibility is claimed. |

## Hit-testing and geometry approaches

Not reviewed: external hit-testing or picking libraries. The board view uses plain SVG and the app's own geometry (point to segment distance, point in polygon, and a pointer-to-board mapping for letterboxed SVG). These are in `src/pcb/geometry.ts` and `src/pcb/hitTest.ts`, and they are tested in `src/pcb/geometry.test.ts` and `src/pcb/hitTest.test.ts`. They were chosen because they are short, testable, and avoid a graphics dependency.

## Interactive repair trainers

Not reviewed as a separate body of work. CircuitJS1 and Wokwi were read for interaction ideas only. No repair-trainer product or source was studied in depth in this step.

## Summary of what was reused

- Constants: copper resistivity (labelled material constant).
- Ideas: board vocabulary (KiCad), part-graphic conventions (Fritzing), interaction style (CircuitJS1, Wokwi).
- Code: none copied. Dependencies added: none.

## Step c (1.11.0): fault diagnosis and repair missions

Scope: the mission workflow, the meter's power-isolation rule, and the mission text. The sources below were used for engineering practice only. No text, image or data was copied.

| Source | How it was checked | What was taken | Decision |
|---|---|---|---|
| Fluke, *How to test for continuity* https://www.fluke.com/en-us/learn/blog/digital-multimeters/how-to-test-for-continuity | Fetched (primary, manufacturer guidance) | Continuity and resistance need a de-energised circuit; isolate the part from parallel branches; the beep threshold depends on the range | Used for the isolation rule and for the mission's safety text, written in our own words. Recorded as `flukeContinuity` in `src/lab/capabilityInventory.ts` |
| Search excerpts on PCB multimeter technique (pcbexp.com, venture-mfg.com, siborg.com, bestpcbs.com, pcbgogo.com) | Search excerpts only; pages not fetched; secondary sources | Discharge capacitors before resistance tests; a beep does not prove a rail is free of shorts; probe continuous nets section by section; parallel paths lower in-circuit resistance; continuity does not prove current capacity; OL can mean the manual range is too low; lead resistance is a few tenths of an ohm | Qualitative background only. No numbers from these pages are used in the model or the scoring. Not cited as sources in the code. The lead-resistance and wrist-strap values in them are unverified and are not used |
| ANSI/ESD S20.20-2021 (search excerpts from the standard's publisher and webstore) | Search excerpts only; no URL recorded | Scope (parts susceptible to at least 100 V HBM and 200 V CDM) and the programme structure: training, grounding, wrist straps and packaging | The mission's ESD steps follow the programme structure only. No certification or compliance claim. The wrist-strap resistance limit quoted by a supplier is unverified and is not used |

Engineering decisions recorded for step c:

- **Power isolation is enforced by the model, not by a message.** In a mission, the supply source is removed from the compiled circuit for passive meter modes. A disabled source would still count as 0 V, so removal is the only way to make the solver see an unpowered board.
- **Expected values are analytical.** The LED node (2.1304 V) and series current (3/345 A = 8.6957 mA) are derived from the designed component values, not copied from a fixture. An earlier target of 4.66 mA was an arithmetic error and was removed.
- **The score is a rubric over simulated evidence.** It is not a measure of real-world repair skill, and the explanation says so.
- **No soldering or thermal physics.** Repairs are model edits. No solder joint, heat, or flux behaviour is simulated, and no claim is made for them.
