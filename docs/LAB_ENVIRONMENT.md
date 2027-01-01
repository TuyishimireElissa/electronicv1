# Laboratory environment: object register, camera and limits

This document records every object in the 3D laboratory, how it is classified, and what the camera and navigation do.
It reflects the code in `src/pcb3d/lab/` and `src/pcb3d/PcbBench3D.tsx` as of this change. Scene units are board
millimetres (the scene scales them by 0.1, so one scene unit is 10 mm).

## Classification rules

- **Functional**: the object's interaction works, and a test covers it. For an instrument, the function is limited to the
  modes and models the measurement engine really supports. Functional never means "calibrated" or "hardware validated".
- **Modelled**: the object has the right size, place and material, and it takes part in no interaction beyond being seen
  (for example, it blocks the camera or casts a shadow). It does not perform its real-world function.
- **Visual-only**: decoration. It has a physical place in the room and is drawn for realism. It has no interaction and no
  effect on any measurement.
- **Planned**: named in the brief or the research, not built.

A decorative object must never look functional. Where an object is a sensible prop (a drawer, a tool, a lamp), it is
classed visual-only until its action exists in code and a test covers that action.

## Instruments and workpiece (functional within their model)

| Object (scene name) | Class | What works, and the limit |
| --- | --- | --- |
| Multimeter body, dial, pointer, detent ticks (handles `body`, `dial`) | Functional (supported modes) | Dragging moves it on the bench (it slides around the board and the supply). The dial turns through its detents, and a click steps to the next function. The display reads the measurement engine's result. It is not calibrated and is not a physical instrument model. |
| Multimeter leads and probe tips (`tip-a`, `tip-b`, `plug-a`, `plug-b`) | Functional (connection identity), cable approximation | The probe tips touch pads and read those pads. The plugs select VΩ or COM. The lead tube is a visual approximation: it has no electrical or mechanical cable physics. |
| Bench supply body, panel, display, knobs, output switch, terminals (handles `sup-body`, `sup-volts`, `sup-limit`, `sup-out`, `sup-display`; ends `sup-plus`, `sup-minus`) | Functional within its documented model | The knobs set V and I, the output switch turns output on and off, the display shows SET and OUT values, and the cables connect to J1 and test points. The solver runs the source (constant voltage, or current limit by voltage reduction). Not calibrated, not validated on hardware, and not a manufacturer model. |
| Supply cables (ends `sup-plus`, `sup-minus`) | Functional (connection identity), cable approximation | Ends attach to pads; connection state drives the solver. Visual tube only. |
| PCB board, copper tracks, vias, pads, components (board group; pads are pick targets) | Functional (selection, probing, solver) | Pads are pick targets. Test points and J1 are used by probes and the supply. Components are simplified boxes; their electrical values come from the model, not their shape. |

## Workstation (modelled or visual-only)

| Object (scene name) | Class | Notes |
| --- | --- | --- |
| Bench top (`bench-top`) | Modelled | Laminate top, dark edge faces, 1200 × 600 mm design placeholder. Not a manufacturer bench. |
| Legs and levellers (`leg`, `leveller`) | Modelled | Steel square legs on rubber levellers. Stand the top at the design height. |
| Stretchers (`stretcher`) | Visual-only | Structural look. |
| Drawer pedestal, drawer fronts and pulls (`pedestal`, `drawer-front-0..2`, `drawer-pull-0..2`) | Visual-only | The drawers do not open. Not a storage function. |
| ESD mat (`esd-mat`) | Modelled | Dark dissipative-look mat that the instruments stand on. It does not dissipate charge and is not an ESD-compliant product. |
| Ground point plate and post, wrist-strap cord and coil (`ground-plate`, `ground-post`, `wrist-strap-cord`, `wrist-strap-coil`) | Visual-only | Shows where a strap would connect. No grounding or resistance is simulated. |
| Task lamp base, arm, head and lens (`lamp-base`, `lamp-arm`, `lamp-head`, `lamp-lens`) | Visual-only | The lamp lights the bench with a spotlight for realism. It has no switch. |
| Tool board and four tools (`tool-board-panel`, `tool-shaft-0..3`, `tool-handle-0..3`) | Visual-only | Tools are shown, not modelled and not selectable. Displaying tools does not make them functional. |
| Component tray and parts (`component-tray`, `tray-part-0..2`) | Visual-only | Coloured strips stand for parts. No part is picked or counted. |
| Soldering stand (`stand-base`, `stand-post`, `stand-holder`) | Visual-only | No iron is modelled. Soldering is not simulated. |

## Room (visual-only)

| Object (scene name) | Class | Notes |
| --- | --- | --- |
| Floor (`floor`), walls (`wall-back`, `wall-left`, `wall-right`), ceiling (`ceiling`) | Visual-only | ESD-style vinyl floor tiles, painted walls, acoustic ceiling tiles. Procedural textures. |
| Wainscot (`dado-back`, `dado-left`), skirting (`skirting-back`, `skirting-left`) | Visual-only | |
| Ceiling light panels (`ceiling-light`) | Visual-only | Each panel drives a point light (see Lighting). The panel itself has no switch. |
| ESD caution sign (`esd-sign`) | Visual-only | Original text, "ESD PROTECTED / WORK AREA". Not a copy of a standard symbol set. |
| Storage drawer base and fronts (`storage-drawer-base`, `drawer-front-0..2` on the cabinet) | Visual-only | Drawers do not open. |
| Storage rack, posts, shelves and fifteen bins (`rack-post`, `shelf-0..2`, `bin-<row>-<bin>`) | Visual-only | Bins hold no parts. |
| Background scope and supply shapes on the cabinet (`background-scope`, `background-psu`) | Visual-only | Plain shapes with no display and no controls. They are deliberately not instruments. |
| Cable tray and three bundles (`cable-tray`, `cable-bundle-0..2`) | Visual-only | Overhead cable management look. No cables in the tray are simulated. |

## Navigation (functional UI, not a scene object)

| Control | Class | Behaviour |
| --- | --- | --- |
| Workbench view, Wide lab, PCB close-up, Focus meter, Focus supply | Functional | Animated transitions to the preset; tested for distance change and for the focused object being on screen. |
| Zoom in, Zoom out (buttons, `+`, `−`) | Functional | Dolly towards or away from the target; leaves the preset. |
| Keys `0` or Home (workbench), `W` (wide), `P` (PCB), `M` (meter), `S` (supply), arrow keys (pan) | Functional | Active when the 3D canvas has focus. The canvas stops these keys, so window shortcuts such as `M` (multimeter page) do not also fire. |
| Pinch zoom and one-finger orbit on a touch screen | Functional in code; not covered by a browser test | OrbitControls default touch mapping (one finger orbits, two fingers pan and zoom). Instrument drags take precedence: a pointer that starts on an instrument handle moves it, not the camera. No browser test sends touch events, and no physical phone has been tested. |
| Click an instrument's case | Functional | Frames that instrument once. A click on a control never moves the camera. |

## Planned (not built)

- Magnifier lamp, inspection microscope, iron and its stand with a working iron, hand-tool organiser, PCB holder as a
  physical object, openable drawers, and shelves that hold parts. None of these is in the scene as a working object.
- Contact shadows under the instruments from a dedicated blob texture; only shadow casting from the bodies is built.
- Ambient occlusion: not built (see ADR 0008).

## Camera framing

The camera is fitted to projected scene points, not to a fixed offset. `src/pcb3d/lab/camera.ts` solves the nearest
distance at which every point of a preset projects inside a margin of the normalised device range, using the same
projection the canvas draws with. A canvas is drawn at its real size, and the fit is recomputed on resize.

Three bounds are kept separate:

- **Laboratory environment**: the room (floor, walls, ceiling). It is backdrop and is not fitted in any workbench view.
- **Workbench bounds**: the bench top. The wide lab view frames its four corners and the cabinet.
- **Functional interaction area**: the ESD mat and everything on it (instruments, board, lamp head, tool board, tray,
  stand, cable ends). The workbench preset frames these points with a 0.9 margin.

On a phone (portrait) the bench top's outer edges can run past the canvas. No instrument, board, cable end or lamp is
cut off. The wide view shows the full top.

The instrument focus presets frame the instrument's case and its cable ends (meter: 0.85 margin; supply: 0.85). The PCB
close-up frames the board at a steeper view (0.9).

## Test evidence

Browser tests in `tests/browser/lab-screens.spec.ts` check, at 1440 × 900, 1280 × 800, 768 × 1024 and 390 × 844:

- the canvas size equals its host;
- every essential point projects inside the canvas with a 2% border;
- the wide view moves the camera to the wide preset;
- the meter and supply focus frame their handles inside the canvas;
- reset returns to the same framing as the start;
- keyboard presets and the resize re-frame work; and
- an instrument drags after the camera has moved.

Screenshots are written to `test-results/lab/` (git-ignored). Reviewed by eye so far: `bench-1440`, `wide-1440`, `focus-supply-1440` and the earlier `diag-390`. Not yet reviewed: `bench-1280`, `bench-768`, `bench-390`, `wide-1280`, `wide-768`, `wide-390`, `focus-meter-1440`, `focus-pcb-1440`.

## Test hooks

The canvas carries read-only test hooks, in the same way as the existing `eml3dHandles` and `eml3dDialScreen`:
`eml3dCamera` reports the active preset, whether a transition is running, the canvas size, the camera distance and the
on-screen bounds of the essential points. The hooks do not change the scene and are used only by the browser tests.

## Known limits

- Software tests run in headless Chromium with SwiftShader. They show behaviour, not GPU performance.
- The meter dial is 6 mm in radius. At the workbench overview it is small, so dial turns are made from the meter focus
  view. Tests follow that workflow.
- The room dimensions are design placeholders, not measured or standard values. No research document exists yet (`docs/LAB_ENVIRONMENT_RESEARCH.md` is not written); do not cite one.
- The lighting and colour values are tuned by eye on screenshots. They are not photometric or colorimetric measurements.
- No object other than the instruments changes the electrical model.

## Performance (measured, software renderer only)

Measured in headless Chromium on the sandbox with ANGLE SwiftShader (a CPU software WebGL 2 implementation). These are
not GPU or hardware results, and they must not be read as performance on a laptop, a desktop graphics card or a phone.

| Measure | Value | Notes |
| --- | --- | --- |
| Time from opening the 3D bench to the canvas being ready | 4.07 s | One run, 1440 × 900 viewport, page work included. |
| Canvas size at 1440 × 900 | 984 × 558 device px (CSS 984 × 460 at the old height) | Height now clamps to 300–600 px. |
| Frame rate, wide view, 3 s sample | 0.6 fps | One run. Render is on demand; an idle scene draws nothing. The figure is a software-renderer cost for a moving camera. |
| Main JavaScript chunk | 1,799.03 kB (gzip 506.04 kB) | Was 1,766.77 kB (gzip 496.59 kB) at `19576ca`. The growth (about 32 kB) is not yet attributed to a module. |
| Stylesheet | 191.42 kB (gzip 32.00 kB) | |
| Release ZIP (1.12.0 Windows) | 538,732 bytes | `unzip -t`: no errors. |

Not measured in this change: GPU frame time, CPU time per frame on a real machine, texture memory on a GPU, draw-call and
triangle counts, mobile frame time, and offline start-up on Windows with a physical GPU. These remain open.

Offline behaviour: the lab uses no network resource. Textures are drawn in code and models are built in code, so the
packaged app works without a network connection (the Windows package is built and its ZIP tested; the package was not
launched on a physical Windows machine in this change).
