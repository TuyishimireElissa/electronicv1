# Architecture decision records

Each record states one decision, the context, the alternatives rejected and the evidence. Status values: **Accepted** (in effect), **Accepted, partly evidenced** (decision taken, a measurement is still pending), **Proposed**, **Superseded**.

| No. | Title | Status |
| --- | --- | --- |
| 0001 | 3D rendering uses three.js directly, without React Three Fiber | Accepted |
| 0002 | 3D assets are embedded or generated, never loaded by file URL | Accepted (evidence: browser test over `file://`) |
| 0003 | No physics engine yet; mechanical interaction uses constraints and snap points | Accepted |
| 0004 | The TypeScript circuit solver is retained; external engines are reference tools | Accepted, partly evidenced (reference engine not yet run) |
| 0005 | WebGL 2 is the rendering baseline; WebGPU is optional | Accepted |
| 0006 | Mains and high-voltage training is virtual only | Accepted |
| 0007 | The bench supply owns the board's source when cabled; missions lock it; persistence is session-only | Accepted (bench supply partial) |
| 0008 | Laboratory environment: procedural geometry, sRGB and ACES, procedural room environment, projected-point camera framing | Accepted (environment partial) |

Proof-of-concept measurements are in `docs/architecture/proofs/three-bundle-poc/README.md`.
