# Master technology register

Living record of every technology evaluated for Electronics Master Lab. Updated in cycle 2 (branch `arena/a6221a08-electronicv1`, base 1.12.0 with the 1.13.0 in-progress commit and a realism audit).

## How to read this register

**Verification column.** Each entry says how its facts were checked:

- **V-reg**: version and licence read from the npm registry (`npm view`) in this cycle.
- **V-gh**: licence read from the GitHub licence API or from the LICENSE / COPYING file in this cycle.
- **V-web**: a web search result or fetched page in this cycle. Quoted as a secondary or primary source, as stated.
- **V-run**: behaviour tested in this cycle, in a proof of concept or in the application.
- **NV**: not verified in this cycle. The entry comes from earlier notes or general knowledge and must be checked before use.

**Decision classes** (required by the programme brief):

- **ADOPT NOW**: meaningfully integrated into the application and covered by tests.
- **PROTOTYPE AND VALIDATE**: a proof of concept or a dev-only check is planned or has run; not in the product.
- **FUTURE INTEGRATION**: a candidate for a later stage, with a stated trigger.
- **EVALUATED BUT REJECTED**: examined; rejected for the reasons given.
- **NOT RELEVANT**: outside the product's scope for now.

**Licence labels** are the SPDX identifier where one was read. "Multi-licence" means the project states more than one licence, and each part must be checked before any distribution.

**Scope note.** The brief lists more than 100 categories. This register covers all of them. Where a candidate was not examined in depth, its entry says so (NV) and gives no performance or compatibility claim.

---

## 1. Application architecture (category A)

| Technology | Version or status | Licence | Verification | Decision |
| --- | --- | --- | --- | --- |
| React | 19.3.1 installed (`^19.1.0` range) | MIT | V-run (installed `node_modules`) | **ADOPT NOW** (existing) |
| React DOM | 19.3.1 installed | MIT | V-run | **ADOPT NOW** (existing) |
| TypeScript | 5.8.3 installed (`~5.8.3`) | Apache-2.0 | V-run | **ADOPT NOW** (existing) |
| Vite | 6.4.6 installed (`^6.3.5`) | MIT | V-run | **ADOPT NOW** (existing). Single-file release depends on its output shape. |
| Web Workers | Browser API | n/a | NV | **FUTURE INTEGRATION**: move the solver off the UI thread only when a measured frame-time problem appears. No frame-time or solver-time measurement was taken in this cycle; the current boards are small (about ten elements). |
| WebAssembly | Browser API | n/a | NV | **FUTURE INTEGRATION**: the only planned consumer is an optional reference engine (see §4). |
| Service workers / PWA | Browser API | n/a | NV | **FUTURE INTEGRATION**. The current release is a file that works offline without any service worker. A service worker can add caching but adds update and scope rules. |
| Desktop packaging (Electron, Tauri) | Not evaluated in detail | varies | NV | **EVALUATED BUT REJECTED** for now. The Windows portable folder already runs in the default browser with no install. A desktop wrapper would add a second runtime to maintain. |
| State machines, event systems | Pattern | n/a | n/a | Current code uses small stores (`useSyncExternalStore`). **ADOPT NOW** (pattern, existing). No library. |

## 2. 3D graphics engines and rendering (category B)

| Technology | Version (verified) | Licence (verified) | Verification | Decision | Reason |
| --- | --- | --- | --- | --- | --- |
| **three.js** | **0.188.0** (exact pin) | **MIT** | V-reg, V-gh | **ADOPT NOW** | Used by the 3D PCB bench preview (`src/pcb3d/`). Zero runtime dependencies. Offline bundle cost measured (see `docs/architecture/proofs/three-bundle-poc/README.md`). |
| three.js `OrbitControls` | part of three 0.188.0 | MIT | V-reg | **ADOPT NOW** | Drag to rotate in the bench. |
| `@types/three` | 0.188.0 (exact pin) | MIT (V-reg) | V-reg | **ADOPT NOW** (dev only) | Type declarations. Brings transitive dev packages (`fflate`, `meshoptimizer`, `@dimforge/rapier3d-compat`, `@tweenjs/tween.js`, `@types/webxr`, `@types/stats.js`). None of them reaches the bundle; recorded in §10 of the asset register. |
| React Three Fiber | 9.8.2 | MIT | V-reg, V-gh | **EVALUATED BUT REJECTED** (for now) | Peer range `react >=19 <19.4` (installed React 19.3.1 satisfies it, but the range is narrow). In the proof of concept the R3F build measured **321 kB gzip** against **201 kB gzip** for React plus three used directly (about 120 kB more). The bench needs a small imperative wrapper, not a reconciler. Revisit when the scene has many declarative objects. |
| `@react-three/drei` | 10.7.9 | MIT | V-reg | **EVALUATED BUT REJECTED** | Depends on R3F. Not needed. |
| Babylon.js | 9.40.0 (`@babylonjs/core`) | Apache-2.0 (`license.md` read, `BabylonJS/Babylon.js`) | V-reg, V-gh (text read) | **EVALUATED BUT REJECTED** | A second complete engine next to three would duplicate scene, loader and material systems. Not measured in a proof of concept. Reconsider only if three cannot meet a required feature (for example a required PBR material path). |
| PlayCanvas engine | 2.25.0 | MIT | V-reg, V-gh | **EVALUATED BUT REJECTED** | Strong editor workflow, but the project would have to adopt its editor-centred asset pipeline. Not measured. |
| Godot (web export) | MIT (V-gh) | MIT | V-gh | **EVALUATED BUT REJECTED** | The web export is a separate large WebAssembly runtime. It does not fit a single offline HTML file without a large asset set. Not measured. |
| Unity WebGL, Unreal Engine | Not checked | proprietary / source-available | NV | **EVALUATED BUT REJECTED** | Runtime and licence terms do not fit an open, redistributable offline web app. Not verified in detail. |
| WebGL 2 | Browser API | n/a | V-run (headless Chromium, SwiftShader) | **ADOPT NOW** (through three) | The baseline renderer. Verified to create a context and draw in headless Chromium. |
| WebGPU | Browser API | n/a | V-web (gpuweb wiki, web.dev, MDN summaries) | **FUTURE INTEGRATION** (optional) | Support is partial: Chrome and Edge from 113 on Windows, Firefox from 141 on Windows, Safari 26 on Apple systems. Not baseline. The app must keep the WebGL 2 path and detect the adapter, not only `navigator.gpu`. |
| GLSL / WGSL shaders | Language | n/a | NV | **FUTURE INTEGRATION** | Needed only for custom effects. None is required now. |
| PBR, HDR/HDRI environment maps, tone mapping | three.js features | MIT | NV | **FUTURE INTEGRATION** | Needs licensed HDRI files (see asset register). The bench uses plain lights. |
| Shadows, ambient occlusion, SSR, post-processing | three.js add-ons | MIT | NV | **FUTURE INTEGRATION** | Each has a GPU cost. Add behind a graphics setting with a measured budget. |
| Instancing, frustum culling, LOD | three.js features | MIT | NV | **FUTURE INTEGRATION** | Only needed when a room has many repeated parts. |
| Occlusion culling | Technique | n/a | NV | **NOT RELEVANT** now | Scenes are small. |
| Spatial audio | Web Audio API | n/a | NV | **FUTURE INTEGRATION** (optional, user-controlled) | See §12. |
| `three-mesh-bvh` | 0.10.1 | MIT | V-reg | **FUTURE INTEGRATION** | Accelerates ray tests against complex meshes. Not needed while picks use simple proxies. |
| `@google/model-viewer` | 4.4.0 | Apache-2.0 | V-reg | **EVALUATED BUT REJECTED** | Its peer range requires `three ^0.183.0`, which conflicts with the pinned 0.188.0. |

## 3. 3D modelling and asset production (category C)

| Technology | Licence | Verification | Decision | Reason |
| --- | --- | --- | --- | --- |
| glTF 2.0 / GLB | Khronos spec | NV (spec not re-read) | **FUTURE INTEGRATION** | The loader is in three. **Loading a `.glb` by relative URL fails from `file://`** (V-run, see ADR 0002). Models must be embedded in the build or generated in code. |
| Blender | GPL (`blender/blender` `COPYING` read through the GitHub API, 2026-12-30: the file points to `doc/license/GPL-license.txt`; the root `LICENSE` returns 404) | V-gh (COPYING read) | **FUTURE INTEGRATION** as an authoring tool only | Use to author equipment models offline. Do not bundle Blender code. Confirm the licence at blender.org before any use of its output in a distribution. |
| FreeCAD | LGPL-2.1 | V-gh | **FUTURE INTEGRATION** (tool only) | Parametric CAD for dimensioned equipment bodies. Use as an external tool. |
| OpenSCAD | GPL family, with a CGAL exception (COPYING read in part) | V-gh (partial) | **FUTURE INTEGRATION** (tool only) | Scripted geometry from dimensions. Good for simple repeatable parts. |
| KiCad 3D models (`.wrl`, STEP) | Libraries CC-BY-SA 4.0 (KiCad licence page, fetched in cycle 1) | V-web (earlier cycle) | **FUTURE INTEGRATION**, with licence check per model | Attribution and share-alike rules apply. Do not copy files into the repository without a per-file licence record. |
| STEP / IGES | ISO / exchange formats | NV | **FUTURE INTEGRATION** (import through an external converter) | Needs a converter; not evaluated. |
| STL, OBJ | Formats | NV | **FUTURE INTEGRATION** | Loaders exist in three. Not used. |
| Draco | Apache-2.0 | V-gh | **FUTURE INTEGRATION** | Mesh compression. Adds a decoder. Apply when a model set exists. |
| meshoptimizer (`meshoptimizer` npm, library) | MIT | V-reg, V-gh | **FUTURE INTEGRATION** | Mesh and texture compression tool; the npm package is also a transitive dev dependency of `@types/three`. |
| KTX2 / Basis Universal | Basis Universal Apache-2.0 (V-gh); KTX-Software `LICENSE.md` read: Apache-2.0 for its own files, many other licences in `LICENSES/*.txt` (not read), one non-open-source Ericsson file (`external/etcdec`) that can be excluded at build | V-gh (partial; `LICENSES/` not read) | **FUTURE INTEGRATION** | Texture compression for GPU memory savings. Only once textures exist. |
| HDRI environments (Poly Haven etc.) | Licence per asset | NV | **FUTURE INTEGRATION** | Each asset needs a recorded licence. None is bundled. |
| Procedural modelling | Technique | n/a | **ADOPT NOW** (in code) | The bench builds boxes, cylinders and planes from the board model. |

## 4. Circuit and component simulation (category E)

| Technology | Licence (verified) | Verification | Decision | Reason |
| --- | --- | --- | --- | --- |
| **Existing TypeScript solver** (`src/sim/`, `src/pcb/`) | project code | V-run (tests) | **ADOPT NOW** (retained) | Tested against analytic values. Retained because a replacement needs proof of necessity, and none is shown. See ADR 0004. |
| **ngspice** | "Modified BSD" per its COPYING file (V-gh) | V-gh | **PROTOTYPE AND VALIDATE** (dev-only reference) | Reference engine for checking solver outputs on the same netlists. Not in the bundle. Must not be linked into the app without a licence review of the whole combined work. |
| `eecircuit-engine` | MIT (npm, V-reg); README says it builds ngspice with a build script | V-reg, V-web | **PROTOTYPE AND VALIDATE** (dev-only reference) | A ready WebAssembly build of ngspice would allow in-browser reference checks. Not run in this cycle. Check the ngspice version and build flags before use. |
| Xyce | GPL-3.0 (V-gh) | V-gh | **EVALUATED BUT REJECTED** for the product | Copyleft. Possible as an external tool only. Not used. |
| Qucs-S | GPL-2.0 (V-gh) | V-gh | **EVALUATED BUT REJECTED** for the product | Copyleft. Possible as an external tool only. |
| CircuitJS1 | GPL-2.0 (V-gh) | V-gh | **EVALUATED BUT REJECTED** for code reuse | Concepts only; no code reused. |
| LTspice | Proprietary licence (excerpt, cycle 1) | V-web (earlier) | **EVALUATED BUT REJECTED** | Licence excludes redistribution and combination with excluded open-source licences. External tool only. |
| Analog and digital mixed-signal engines | Varies | NV | **FUTURE INTEGRATION** | Needed for digital logic beyond the current gates. The current solver covers the library parts listed in the architecture document. |
| Transient, AC analysis | Solver features | V-run (existing transient companion for capacitors) | **FUTURE INTEGRATION** (AC) | Only DC operating point and the transient companion model exist. |

## 5. PCB design and EDA (category F)

| Technology | Licence (verified) | Verification | Decision | Reason |
| --- | --- | --- | --- | --- |
| Custom PCB model and footprints | project code | V-run (tests) | **ADOPT NOW** | Covers the LED, divider and transistor boards. |
| KiCad (file formats as reference) | GPL-3.0 program; libraries CC-BY-SA 4.0 (V-gh, cycle 1) | V-gh | **FUTURE INTEGRATION** (import of user files only) | Do not bundle KiCad libraries. An importer would be separate work and must cite the file format used. |
| Fritzing parts | CC-BY-SA 3.0 (cycle 1) | V-web (earlier) | **FUTURE INTEGRATION** (reference) | Do not bundle parts. |
| Gerber (Ucamco) | Format specification (downloads page) | V-web (earlier) | **FUTURE INTEGRATION** (export) | Not implemented. The app claims no manufacturing compatibility. |
| IPC-2581, ODB++ | Standards (copyrighted) | NV | **NOT RELEVANT** now | Manufacturing exchange; no current need. |
| Design-rule and electrical-rule checks | Technique | NV | **FUTURE INTEGRATION** | Begin with the solver's own short and open checks, which exist. |
| Autorouting | Technique | NV | **NOT RELEVANT** now | The lab supplies fixed boards; students repair them. |

## 6. Virtual instruments (category G)

| Instrument | Status in the app | Decision |
| --- | --- | --- |
| Digital multimeter (DC V, resistance, continuity, diode, DC current) | Board readings from the solver, with power-state refusals (`src/pcb/measure.ts`) | **ADOPT NOW** (partial: 3D meter with dial positions and leads to pads; no hand-turned knob or dragged probes) |
| Bench power supply | Board supply connect and disconnect; no voltage or current limit control yet | **FUTURE INTEGRATION** |
| Oscilloscope, LCR, thermal camera, logic analyser, frequency counter | Existing studio instruments; not supported on the PCB board | **FUTURE INTEGRATION** (board integration) |
| Electronic load, clamps, component testers, insulation testers, power analysers | Not implemented | **FUTURE INTEGRATION**. Insulation testing and mains measurement are virtual only (see ADR 0006). |

Operating principles of these instruments (ranges, loading, accuracy, calibration) were not re-researched in this cycle (NV). Use the sources in `docs/ENGINEERING_RESEARCH.md` and record any new claim with its source.

## 7. Embedded systems and firmware (category H)

| Technology | Licence (verified) | Verification | Decision | Reason |
| --- | --- | --- | --- | --- |
| Renode | MIT (LICENSE text, V-gh) | V-gh | **FUTURE INTEGRATION** | Multi-node microcontroller simulation. It is a .NET-based tool, so it would run as a companion, not in the browser. Not run. |
| QEMU | GPL-2.0 for the emulator; firmware files carry separate licences (LICENSE text, V-gh) | V-gh | **FUTURE INTEGRATION** (external tool only) | Whole-system emulation. Must not be bundled. Not run. |
| OpenOCD | GPL-2.0-or-later (COPYING, V-gh) | V-gh | **FUTURE INTEGRATION** (external tool) | Debug access to real hardware, a later optional extension. |
| PlatformIO core | Apache-2.0 (V-gh) | V-gh | **FUTURE INTEGRATION** | Build system for firmware examples. Not used now. |
| Zephyr RTOS | Apache-2.0 (V-gh) | V-gh | **FUTURE INTEGRATION** | Target RTOS for firmware lessons. |
| FreeRTOS Kernel | MIT (V-gh) | V-gh | **FUTURE INTEGRATION** | Common RTOS for lessons. |
| Emscripten | MIT or UIUC (V-gh) | V-gh | **FUTURE INTEGRATION** | Compiles C to WebAssembly if a firmware path is built. |
| GCC, Clang/LLVM, Arduino CLI, GDB, CMSIS, RTOS scheduling | Varies | NV | **FUTURE INTEGRATION** (tools) | Needed only for real firmware. |
| AVR and ESP32 emulation | — | NV | **NOT RELEVANT** now | The application does not emulate microcontrollers. The brief forbids fake firmware. |

## 8. Computer hardware and motherboard engineering (category I)

| Technology | Verification | Decision | Reason |
| --- | --- | --- | --- |
| QEMU (whole computer) | V-gh | **FUTURE INTEGRATION** (external) | Emulates CPU, memory and devices; does not model motherboard power or repair. |
| Bochs | NV | **NOT RELEVANT** now | Older emulator; no current use. |
| BIOS/UEFI, PCI/PCIe, USB device models | NV | **FUTURE INTEGRATION** (teaching diagrams) | Teaching content only; no emulation claimed. |
| Board-level motherboard electrical model | Not built | **FUTURE INTEGRATION** | Would reuse the PCB solver with a larger netlist. Needs a rail and load model first. |

## 9. Power electronics, batteries, solar, mains (categories J, K)

| Technology | Licence (verified) | Verification | Decision | Reason |
| --- | --- | --- | --- | --- |
| pvlib-python | BSD-3-Clause (V-gh) | V-gh | **FUTURE INTEGRATION** | Solar position, irradiance and PV models. Python; the browser needs precomputed tables or a WebAssembly path. |
| NREL System Advisor Model (SAM) | BSD-3-Clause (V-gh) | V-gh | **NOT RELEVANT** in-app | Large desktop simulator; use as a reference for PV and battery approach. |
| Battery equivalent circuits, MPPT, converters | Technique | NV | **FUTURE INTEGRATION** | Needs a dynamic solver step; the current solver is a DC operating point with a transient companion for capacitors. |
| Mains and high-voltage training | — | — | **Virtual only** | See ADR 0006 and the Rwanda section in `docs/ENGINEERING_RESEARCH.md`. |

## 10. Industrial automation (category L)

| Technology | Licence (verified) | Verification | Decision | Reason |
| --- | --- | --- | --- | --- |
| OpenPLC v3 | GPL-3.0 (V-gh) | V-gh | **FUTURE INTEGRATION** (reference only) | Copyleft. Use only as a design reference; do not copy code. |
| IEC 61131-3 | Standard (copyrighted) | NV | **FUTURE INTEGRATION** (cite only) | Language definitions for ladder, structured text and function block. Do not reproduce the standard. |
| Modbus, OPC UA, CANopen | Standards / specs | NV | **FUTURE INTEGRATION** | Teaching of protocols; no runtime yet. |
| Browser serial and HID access (Web Serial, WebUSB, WebHID, Web Bluetooth, MIDI) | Browser APIs | NV | **FUTURE INTEGRATION** (optional, not core) | Browser support is limited and must not become mandatory. Not verified this cycle. |

## 11. Robotics and mechanical (category M)

| Technology | Licence (verified) | Verification | Decision | Reason |
| --- | --- | --- | --- | --- |
| ROS 2 (`rclcpp`) | Apache-2.0 (V-gh, `ros2/rclcpp`) | V-gh | **NOT RELEVANT** now | A middleware for robots; far beyond the browser lab. Reference for later robotics lessons. |
| Gazebo (`gz-sim`) | Apache-2.0 (V-gh) | V-gh | **NOT RELEVANT** now | Robot simulation; desktop. |
| Webots | Apache-2.0 (V-gh) | V-gh | **NOT RELEVANT** now | Robot simulation; desktop. |
| Rapier (physics) | Apache-2.0 (V-reg `@dimforge/rapier3d-compat` 0.21.0, V-gh) | V-reg, V-gh | **FUTURE INTEGRATION** | Candidate for rigid-body mechanics (drawers, levers) only when a lesson needs contact dynamics. Adopting it now would be physics for appearance; see ADR 0003. |
| Jolt Physics (`jolt-physics` 1.1.2) | MIT (V-reg, V-gh) | V-reg, V-gh | **FUTURE INTEGRATION** (alternative to Rapier) | Evaluate only if Rapier fails a measured requirement. |
| cannon-es 0.20.0 | MIT (V-reg) | V-reg | **EVALUATED BUT REJECTED** | Overlaps with Rapier; no need for two physics engines. |
| Ammo.js 0.0.10 | zlib licence (full LICENSE text read, `kripken/ammo.js`, 2026-12-30) | V-gh (full text) | V-reg, V-gh | **EVALUATED BUT REJECTED** | Older Bullet port with a sparse package record. |
| Motion planning, kinematics, digital twins | Technique | NV | **NOT RELEVANT** now | Later robotics content. |

## 12. Networking, communication, audio, accessibility (categories N, P)

| Technology | Verification | Decision | Reason |
| --- | --- | --- | --- |
| UART, SPI, I2C, CAN (teaching models) | NV | **FUTURE INTEGRATION** | Needs protocol-level models with a clock; not started. |
| TCP/IP, Wi-Fi, Bluetooth, RF | NV | **NOT RELEVANT** now | Outside the electrical model. |
| Web Audio API | NV | **FUTURE INTEGRATION** (optional, user-controlled) | Off by default; needs a mute control. |
| Keyboard navigation and accessible controls | V-run (browser tests use labels and keyboard-operable buttons) | **ADOPT NOW** (in the bench, the keyboard pick list) | Pointer is not required for picking. |
| Screen readers | NV | **FUTURE INTEGRATION** (audit) | Not audited. The bench has labelled buttons; no screen reader test was run. |

## 13. Thermal, mechanical and material (category O)

| Technology | Verification | Decision | Reason |
| --- | --- | --- | --- |
| Thermal resistance and component heating models | NV | **FUTURE INTEGRATION** (educational approximation) | Must be labelled as an approximation. The thermal camera in the app is not a physical model. |
| Soldering thermal approximations | NV | **NOT RELEVANT** as physics | The application does not claim soldering physics. Repair is a logical state change. |
| Structural and deformation simulation | NV | **NOT RELEVANT** now | Out of scope. |

## 14. Storage, persistence and offline delivery (category R)

| Technology | Licence (verified) | Verification | Decision | Reason |
| --- | --- | --- | --- | --- |
| Browser localStorage + versioned JSON + full-lab backup | project code | V-run (tests, browser backup spec) | **ADOPT NOW** (existing) | Works offline; preserves progress and backups. |
| IndexedDB | Browser API | NV | **FUTURE INTEGRATION** | For large assets once they exist. |
| Dexie.js 4.4.7 | Apache-2.0 (V-reg, V-gh) | V-reg, V-gh | **EVALUATED BUT REJECTED** (for now) | Would add a migration layer while the existing store meets the current data sizes. Revisit with large asset storage. |
| Single-file offline release | project code (`scripts/package-windows.mjs`) | V-run (release build and offline spec) | **ADOPT NOW** (existing) | Inlines JavaScript and CSS. Any external file URL fails, so all assets must be inside the build. See ADR 0002. |
| Cloud sync | — | — | **NOT RELEVANT** now | The brief requires offline operation. |

## 15. AI and learning (category S, scope-limited)

Scope correction: the user's existing engineering book is the learning-content source. This category covers only existing mission scoring and basic operational guidance, plus optional lightweight book references. Curriculum authoring, textbook creation, quizzes, AI tutoring, independent grading, AI-generated lessons, LMS or xAPI integration, and a new educational CMS are **OUT OF SCOPE**.

| Technology | Verification | Decision | Reason |
| --- | --- | --- | --- |
| Rule-based mission scoring and basic operational guidance | V-run (existing mission scoring tests) | **ADOPT NOW** (existing) | Deterministic and testable. Covers only the existing missions. |
| Optional book references (chapter or topic links from equipment) | NV | **PROTOTYPE AND VALIDATE** | Lightweight metadata only; no content copied from the book. |
| Knowledge graphs, adaptive learning, learning analytics | NV | **NOT RELEVANT** (out of scope) | Would be a learning platform; not part of the laboratory. |
| Local AI inference, LLM explanations, AI tutoring | NV | **NOT RELEVANT** (out of scope; for measurement and content) | AI must not produce readings or override the solver. |
| Learning standards interoperability (LTI, xAPI) | NV | **NOT RELEVANT** (out of scope) | Requires a course platform, which is not part of this project. |

## 16. Testing, optimisation and quality (category T)

| Technology | Version (verified) | Licence | Verification | Decision |
| --- | --- | --- | --- | --- |
| Vitest | 3.2.7 installed (`^3.2.4`) | MIT | V-run | **ADOPT NOW** (existing). Full run on the 3D multimeter tree: 63 files, 725 tests. |
| Playwright | 1.66.1 installed (`^1.66.1`) | Apache-2.0 | V-run | **ADOPT NOW** (existing). Full run: 90 of 90 browser tests. |
| jsdom | 26.x (`^26.1.0`) | MIT | NV (not re-read) | **ADOPT NOW** (existing, unit tests). |
| Testing Library (React) | 16.x | MIT | NV | **ADOPT NOW** (existing). |
| Visual regression tests | Technique | — | NV | **FUTURE INTEGRATION** (once the 3D scene is stable). |
| Performance and GPU profiling | Browser tools | — | NV | **FUTURE INTEGRATION** (Windows hardware is required; not available here). |
| Dependency and security scanning | Tooling | — | NV | **FUTURE INTEGRATION** (add an audit step to CI). |

## 17. Licensing and governance (category U)

The register itself and `docs/ASSET_AND_LICENCE_REGISTER.md` are the governance record. Licence classes used in the decisions above: permissive (MIT, BSD, Apache-2.0, zlib, ISC-style); weak copyleft (LGPL, MPL); strong copyleft (GPL family, including CC-BY-SA for shared content). Strong copyleft tools are external-only: no code or library data is copied into the product.

---

## 18. Technologies not listed in the brief (part 3)

Candidates found while researching and checked for relevance:

| Technology | Why it matters | Verification | Decision |
| --- | --- | --- | --- |
| **three-mesh-bvh** (MIT) | Fast ray tests on complex meshes, useful for picking on a dense board | V-reg | FUTURE INTEGRATION |
| **@wokwi/elements** 1.9.2 (MIT) | Reusable SVG/web component artwork for LEDs, resistors and similar parts; a UX reference for part visuals | V-reg | FUTURE INTEGRATION (after a licence and artwork review) |
| **tscircuit** (MIT per earlier notes) | Code-first circuit description, a possible netlist format reference | NV this cycle | FUTURE INTEGRATION (reference) |
| **Dexie.js** (Apache-2.0) | Covered in §14 | V-reg | EVALUATED BUT REJECTED for now |
| **Godot** (MIT) | Covered in §2 | V-gh | EVALUATED BUT REJECTED for the web release |
| **Rapier** (Apache-2.0) | Covered in §11 | V-reg, V-gh | FUTURE INTEGRATION |

No further technology was adopted from this part.

## 19. Adoption summary (this cycle)

- **ADOPT NOW (new):** three.js 0.188.0 (MIT), `@types/three` 0.188.0 (dev), three `OrbitControls`. Used by the PCB 3D bench preview, with tests.
- **ADOPT NOW (existing, re-verified):** React 19.3.1, TypeScript 5.8.3, Vite 6.4.6, Vitest 3.2.7, Playwright 1.66.1, the custom solver, the single-file offline release.
- **PROTOTYPE AND VALIDATE (not in the product):** ngspice reference via a dev-only check; `eecircuit-engine` as a candidate WebAssembly build.
- **EVALUATED BUT REJECTED (with measurements or registry facts):** React Three Fiber (bundle cost), Babylon.js, PlayCanvas, Godot, cannon-es, Ammo.js, `@google/model-viewer` (peer conflict), Dexie.js (for now), Xyce, Qucs-S, CircuitJS1, LTspice.
- **Remaining work:** see `docs/INTEGRATION_ROADMAP.md`.
