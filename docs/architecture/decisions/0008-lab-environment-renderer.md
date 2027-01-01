# ADR 0008: Laboratory environment, renderer and camera

Status: Accepted for the current slice (environment partial: visual shell and workstation complete as a model; not validated on hardware). Date: cycle 2.

## Context

The 3D PCB bench was a bare grey plane with a board, a meter and a supply. The brief asks for an engineering laboratory
that reads as a real room: a floor, walls, ceiling and lighting, a workstation with an ESD mat and grounding point, and
storage and background equipment, with the instruments remaining the working focus. It must run on ordinary Windows
graphics hardware, work offline from the packaged app, keep the existing three.js 0.188 path, and frame the scene from
real bounds on desktop and phone.

## Decision

1. **Procedural geometry, no model files.** Every room and workstation object is built in code from boxes, cylinders,
   tubes and a few lathe-like primitives (`src/pcb3d/lab/`). There are no GLB, OBJ or texture files. This keeps the
   package offline (ADR 0002), removes the licence question for third-party models, and keeps the dimensions in one
   place (`layout.ts`). The cost is a simpler look than photographed assets; the brief accepts that.
2. **Procedural textures.** Floor, wall, ceiling, laminate, mat and sign textures are drawn on canvases with a fixed seed
   (`materials.ts`). They are deterministic and not copied from any product.
3. **Renderer.** WebGL 2 only; WebGPU is not used (ADR 0005). sRGB output; ACES Filmic tone mapping at exposure 1; soft
   PCF shadows from one directional key light. The display canvas keeps `toneMapped: false`, so the supply and meter
   displays are not compressed.
4. **Environment light.** three's `RoomEnvironment` (MIT, part of the three package) is built in code and filtered once
   with PMREM. It supplies reflections and ambient light for the PBR materials. No environment image is loaded.
5. **Lights.** A hemisphere fill, one shadow-casting key light, two ceiling point lights under the panels, and a spot from
   the task lamp. The intensities are visual choices tuned on screenshots, not photometric values. Only one light casts
   shadows, to keep the cost low on phones.
6. **Camera framing from projected points.** A preset is a target, a view direction and the points that must stay on
   screen. The nearest distance at which every point projects inside a margin of the normalised device range is found by
   bisection with the real projection (`lab/camera.ts`). Presets: workbench, wide lab, PCB close-up, meter focus, supply
   focus. Resize re-frames the current preset. A user orbit, pan or zoom releases the preset so a resize keeps the
   student's view.
7. **Navigation.** OrbitControls for orbit, pan, pinch and wheel zoom, with the instrument drag gated by the existing
   window-capture handler (the controls are disabled while an instrument is held). Buttons and keys (`0`, `W`, `P`, `M`,
   `S`, arrows, `+`, `−`) move the camera. The canvas stops the key events it uses, so the app's window shortcuts do not
   also fire (M would otherwise open the multimeter page).
8. **Instrument selection focuses the instrument once.** A click (not a drag) on an instrument's case focuses the meter or
   the supply if the camera is not already there. Clicks on controls (dial, probes, leads, knobs, output switch) never
   move the camera.
9. **Decorative objects are never pick targets.** Picking still uses the explicit pick lists in `PcbBench3D.tsx`. Lab
   objects are not in those lists.

## Alternatives rejected

- **React Three Fiber or drei:** rejected by ADR 0001; no new abstraction is needed for this scene.
- **Physically based IBL from a downloaded HDR:** rejected for offline use and licence reasons; the procedural room
  environment is adequate for the look target.
- **Screen-space ambient occlusion or post-processing passes:** not added. They cost GPU time on integrated graphics and
  the slice did not measure a need for them on the target hardware. Contact darkening comes from shadow casting on the
  instrument bodies and the bench top.
- **Fitting to the whole room:** rejected. The room is backdrop; the workbench must fill the view.
- **A fixed camera offset (the previous approach):** rejected. It did not account for the canvas aspect or for the lamp,
  and it could only back away.

## Consequences

- The laboratory is part of the existing bench, not a separate demo, and shares its picking, solver and state.
- Dimensions in `layout.ts` are design placeholders, not manufacturer or measured values. They are recorded as such in
  `docs/LAB_ENVIRONMENT.md`.
- The workbench view is an overview. At that scale the 6 mm meter dial is small (about 0.7 px per mm on a 600 px canvas),
  so dial turns are made from the meter focus view. Tests follow the same workflow.
- Performance has been measured only in headless Chromium with SwiftShader software WebGL (see the measured table in `docs/LAB_ENVIRONMENT.md`). That is not a hardware result.
