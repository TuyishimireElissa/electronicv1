# ADR 0001: 3D rendering uses three.js directly, without React Three Fiber

Status: Accepted (for the PCB 3D bench preview). Date: cycle 2, 2026-12-31.

## Context

The application is a React 19 and Vite app with a single offline release file. It needs a WebGL 2 scene for physical equipment and a PCB bench. The scene must stay in step with the simulator state through a small store, not through a second state system.

## Decision

Use **three.js 0.188.0** (MIT) directly. A thin component (`src/pcb3d/PcbBench3D.tsx`) owns the renderer, creates objects from a pure description (`src/pcb3d/scene.ts`), and disposes them on unmount. The version is pinned exactly in `package.json`.

## Alternatives rejected

- **React Three Fiber 9.8.2 (MIT) with drei 10.7.9 (MIT).** Declarative and widely used. Rejected for now for three reasons:
  1. Peer range is `react >=19 <19.4`. The installed React is 19.3.1, which fits, but the range narrows the React upgrade path.
  2. Measured: a React plus three-only build is about **201 kB gzip** of JavaScript; the same scene with R3F is about **321 kB gzip** (`docs/architecture/proofs/three-bundle-poc/README.md`). The gap is about 120 kB.
  3. The bench's state is driven by store subscriptions and probe ids. A reconciler adds indirection without a current benefit.
- **Babylon.js 9.40.0 (Apache-2.0).** A second full engine. Not measured; rejected to avoid two engines.
- **PlayCanvas 2.25.0 (MIT).** Requires its editor-centred asset flow. Not measured.
- **Godot, Unity, Unreal.** Runtimes do not fit a single offline HTML file with open redistribution. Not built.

## Consequences

- The bench owns its lifecycle: creation, resize (ResizeObserver), render on demand, disposal. A test confirms the component falls back when WebGL 2 is missing.
- Rendering is on demand (camera change, probe change, resize), which keeps the cost low on ordinary laptops. A continuous loop is not used.
- Future declarative needs can still be met with a small wrapper; this decision does not forbid R3F later if its measured cost is justified.

## Evidence

- Measured bundle sizes (proof of concept, `three-bundle-poc/`).
- Browser test `tests/browser/pcb-bench3d.spec.ts` (4 tests, headless Chromium with SwiftShader).
- Unit test `src/pcb3d/PcbBench3D.test.tsx` (fallback path).
