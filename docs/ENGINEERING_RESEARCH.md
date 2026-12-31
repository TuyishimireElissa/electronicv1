# Engineering workshop research record (roadmap 2.0 expansion, 1.12.0)

This record states what was researched for this stage, which sources were checked, what each source supports, and what was **not** researched. Access date for every source below: **2026-12-30**. Only public behaviour and concepts are used. No third-party code, data files, images or diagrams were copied into the project.

## Scope of this cycle

This cycle delivers one complete stage: **the PCB fault-mission measurement and scenario layer on the existing LED card**. It does not deliver the full multi-domain workshop. The domains A–H in the expansion brief were not all researched in this cycle. The status per domain is below. Nothing in a domain marked "not researched" is claimed as implemented.

| Domain | Status in 1.12.0 | Evidence in this repository |
|---|---|---|
| A. Electronics fundamentals (Ohm's law, series and parallel, diode forward drop) | Used. Analytic checks only | `src/pcb/scenarios.test.ts`, `src/pcb/missions.test.ts` |
| B. Workshop equipment (multimeter practice, probes, ESD) | Partly researched: meter guidance (continuity, diode) and the ESD scope note | Sources F1–F3 below |
| C. PCB design and repair | Researched in earlier steps (see `docs/PCB_RESEARCH.md`). Extended here with five fault scenarios | `docs/PCB_RESEARCH.md`, `docs/PCB_MISSION_ARCHITECTURE.md` |
| D. Embedded and microcontroller systems | **Not researched in this cycle.** No embedded content added | — |
| E. Computer hardware | **Not researched in this cycle.** No content added | — |
| F. DC, solar, AC and household electricity | **Not researched in this cycle.** No content added. No household or Rwanda electrical requirement is stated anywhere in this stage | — |
| G. Industrial control | **Not researched in this cycle.** No content added | — |
| H. Advanced fields | **Not researched in this cycle.** No content added | — |

## Sources and what each supports

Access date 2026-12-30 for all entries.

| ID | Title and publisher | URL | Access | Claim it supports | Licence or use decision |
|---|---|---|---|---|---|
| F1 | "How to test for continuity", Fluke (manufacturer guidance, fetched in 1.11.0) | https://www.fluke.com/en-us/learn/blog/digital-multimeters/how-to-test-for-continuity | 2026-12-30 (fetched earlier in this session) | Continuity and resistance need a de-energised circuit. A part should be isolated from parallel branches to measure it. The beep threshold depends on the range. | Cited for mission text. No content copied |
| F2 | "How to Test Diodes with a Digital Multimeter", Fluke (search excerpt; page not fetched in full) | https://www.fluke.com/en-us/learn/blog/digital-multimeters/how-to-test-diodes | 2026-12-30 (search result) | A bad or open diode reads OL in both directions. A good silicon diode shows about 0.5 to 0.8 V forward. Power and capacitors must be off and discharged before a diode test. An in-circuit diode test can give a false reading. | Cited for the OL meaning and the caveats. The 2 V LED model is labelled as a model, not as a silicon diode. No content copied |
| F3 | ANSI/ESD S20.20-2021, scope and programme structure (excerpts from ansi.org and a vendor webstore; the standard text was not opened) | https://www.ansi.org (standard page) | 2026-12-30 (search excerpts) | Scope covers parts susceptible to at least 100 V HBM and 200 V CDM. The programme covers training, grounding and packaging. | Cited for scope only. **No certification or compliance claim is made.** The wrist-strap resistance limit quoted by a vendor was not verified against the standard and is not used |
| F4 | Multimeter guidance from the web (secondary blogs, not primary) | — | 2026-12-30 | Discharge capacitors before resistance tests. A beep does not prove a rail is free of shorts. Probe continuous nets section by section. | Not relied on as primary. Not cited as fact in the app |
| F5 | KiCad licence page (fetched in 1.10.0) | https://www.kicad.org/about/licenses/ | 2026-12-30 (earlier fetch) | Programme GPLv3+; libraries CC-BY-SA 4.0 | Design reference only. No code or library data bundled |
| F6 | Fritzing parts licence (fetched in 1.10.0) | https://github.com/fritzing/fritzing-parts | 2026-12-30 (earlier fetch) | Graphics and documentation CC-BY-SA 3.0 | Design reference only |
| F7 | three.js licence (fetched in 1.10.0) | https://github.com/mrdoob/three.js/blob/dev/LICENSE | 2026-12-30 (earlier fetch) | MIT | Not adopted: the PCB view is plain SVG |
| F8 | LTspice licence (search excerpt, 2019 text) | https://ltspice.analog.com/software/License.pdf | 2026-12-30 (search excerpt) | Excludes redistribution and combination with GPL, LGPL or MPL | External tool only. Never bundled or linked |

## Decisions taken from this research

1. **Continuity follows the simulated resistance on the unpowered board.** Two probes on one copper net read 0 Ω. Otherwise the resistance between the two nets is measured with the supply removed. This follows F1: continuity needs a de-energised circuit. A powered-board continuity reading would measure a disabled source as a short, which is not a continuity test, so the solver is always compiled without its supply for this reading.
2. **Beep threshold: 30 Ω, a labelled model assumption.** F1 says the threshold depends on the meter and range. The app states the value and that it is simulated. It is not a specification of any meter.
3. **Diode test: no forward conduction at the 1 mA test current reads OL.** F2 says an open diode reads OL. The mapping is a model rule and is labelled as such.
4. **Expected values come from the design formulas, and the solver is checked against them.** The formulas and the checks are in `src/pcb/scenarios.test.ts`.
5. **No new dependency was added.** No solver or graphics library was added for this stage. The existing solver is unchanged.

## Not researched and not claimed

- No household or mains-voltage content, and no real-world electrical instruction, was added. Any future household module will be virtual only. Any future real-world instruction must stress qualified supervision, isolation, protection and local requirements. Rwanda electrical and safety requirements have **not** been researched in this cycle, and no legal or standards claim is made about them.
- No simulation accuracy claim for any instrument. Readings are simulated against the board model.
- No physical Windows execution, no hardware validation, no calibrated instrument, no physical repair qualification.

## 1.13.0 status (in progress)

No new research source was fetched in this step. Domains D (embedded), E (computer hardware), F (DC, batteries, solar, AC,
household, UPS and drives), G (industrial and PLC) and H (advanced) remain at their 1.12.0 status. None of them is
implemented. The Rwanda electrical and safety requirements are not researched in this document yet. Any future entry must
record title, publisher, URL, access date and the supported claim, and must separate verified facts, proposals and
assumptions.

The transistor board added in 1.13.0 uses the library's NPN model. Its source is the project's own model documentation
(`src/sim/library.ts`), not an external datasheet, so it is recorded as an internal source.

## Cycle 2: technology programme research (access date 2026-12-30)

Facts are labelled **Verified** (read from a registry, a licence file, an official listing or a tested run), **Secondary** (a search excerpt or third-party page, not checked against the primary), **Proposal** (a design choice) or **Assumption** (a value taken for the model, not from a source).

### Verified facts

| Fact | Source and access | Status |
| --- | --- | --- |
| three.js 0.188.0 is MIT | npm registry (`npm view three`) and GitHub licence API `mrdoob/three.js`, 2026-12-30 | Verified |
| React Three Fiber 9.8.2 is MIT, peer `react >=19 <19.4` | npm registry and GitHub licence API `pmndrs/react-three-fiber`, 2026-12-30 | Verified |
| Babylon.js 9.40.0 is Apache-2.0 | npm registry and GitHub licence API `BabylonJS/Babylon.js` (`license.md`), 2026-12-30 | Verified (text read) |
| Rapier 0.21.0 is Apache-2.0 | npm registry `@dimforge/rapier3d-compat` and GitHub `dimforge/rapier.js`, 2026-12-30 | Verified |
| ngspice licence is "Modified BSD" (per-file exceptions apply) | ngspice COPYING, GitHub `ngspice/ngspice`, 2026-12-30 | Verified |
| Renode is MIT | Renode LICENSE, GitHub `renode/renode`, 2026-12-30 | Verified |
| QEMU emulator is GPL-2.0; firmware files separately licensed | QEMU LICENSE, GitHub `qemu/qemu`, 2026-12-30 | Verified |
| OpenPLC v3 is GPL-3.0 | GitHub licence API `thiagoralves/OpenPLC_v3`, 2026-12-30 | Verified |
| pvlib-python and NREL SAM are BSD-3-Clause | GitHub licence API, 2026-12-30 | Verified |
| Renode, Emscripten, Zephyr, FreeRTOS, PlatformIO, Draco, meshoptimizer, Dexie, Webots, Gazebo, ROS 2 `rclcpp` licences | GitHub licence API or LICENSE file, 2026-12-30 | Verified (see master register) |
| WebGPU shipped: Chrome and Edge 113 (Windows), Firefox 141 (Windows), Safari 26 (Apple) | gpuweb wiki "Implementation Status" (Oct 2026 revision in result); web.dev "WebGPU is now supported in major browsers", 25 Nov 2025 | Secondary for the exact versions; the gpuweb wiki is the primary tracker |
| A `file://` page cannot fetch a relative GLB in the tested Chromium | Proof of concept, `docs/architecture/proofs/three-bundle-poc/` | Verified (one browser build) |

### Rwanda electrical and safety requirements

| Item | Source and access | Status |
| --- | --- | --- |
| RS 565-1:2011, Electrical wiring of premises, Part 1: Low-voltage installations | Rwanda Standards Board compulsory standards booklet: `https://www.rsb.gov.rw/fileadmin/user_upload/footer_files/Compulsory-mandatory_stds_booklet.pdf` (search excerpt, 2026-12-30) | Secondary (official listing, excerpt) |
| The RSB web store lists "RS 116-1: 2011 Electrical wiring of premises, Part 1" with a matching description | RSB store `https://portal.rsb.gov.rw/webstore_view.php?i=NDY0MzhGQmtOd1ozQTNw` (search excerpt, 2026-12-30) | **Conflict** on the number (RS 565-1 vs RS 116-1), re-checked 2026-12-30: an RSB newsletter copy also names RS 565:2011. **Unresolved.** Needs written confirmation from RSB (not reachable from this sandbox). Do not cite either number as current. |
| RS 474-1:2011, power installations above 1 kV, common rules | Copy of RURA regulation text (Scribd, 2026-12-30) | Secondary |
| RURA Regulation 002/EL/ENERGY/RURA/2012, Electrical Installations Regulations (permit classes; installations must comply with the RS standards named) | Scribd copy `https://www.scribd.com/document/497631103/Electrical-Installations-Regulations` (2026-12-30) | Secondary; primary RURA copy not located |
| Compulsory IEC items listed in the RSB booklet (IEC 60364 series, IEC 60269-1 fuses, IEC 61643-11 surge devices, IEC 60227 cables, IEC 60884 plugs) | RSB booklet excerpt (2026-12-30) | Secondary (listing only; standards not read) |

Not used: a commercial engineering blog (Certitude Engineering, `cert-eng.com`) claims altitude derating for Kigali, a 20–25 % transformer margin attributed to REG, and AFSEC coordination. These are not supported by a primary source in this cycle and are **not** used in any product text.

### Proposals

- Virtual-only treatment of mains, household AC and high-energy DC (ADR 0006). The product will not give live-work instructions.
- Each learning page that cites a Rwandan requirement will show the source, the number as found, and the conflict note where one exists.

### Assumptions

- Kigali altitude and climate effects on equipment are not modelled. No source has been checked for them in this cycle.
- Board sizes, track widths and component body sizes in the 3D bench are educational proportions, not catalogue dimensions.

### Domains D–H (status)

Domains D (embedded), E (computer hardware), F (DC, batteries, solar, AC, household, UPS, drives), G (industrial and PLC) and H (advanced) were **not researched in depth** in cycle 2. The master register records a candidate list and marks unverified items NV. No domain in D–H is claimed as implemented.
