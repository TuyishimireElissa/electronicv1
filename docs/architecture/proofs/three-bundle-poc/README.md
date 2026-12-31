# Proof of concept: three.js against React Three Fiber, and GLB over file://

Cycle 2 proof of concept. It was built in a scratch directory and copied here so the numbers can be reproduced. It is **not** part of the product build (the repository `tsconfig` covers `src` only, and this folder is outside it).

## What was tested

| Variant | Contents | Source |
| --- | --- | --- |
| `three` | three.js 0.188.0 only, no React, `GLTFLoader` used | `src/main-three.ts` |
| `react3` | React 19.3.1 plus three.js used directly (the proposed architecture) | `src/main-react3.tsx` |
| `r3f` | React 19.3.1 plus React Three Fiber 9.8.2 plus three.js | `src/main-r3f.tsx` |

Tooling: Vite 6.4.6, `@vitejs/plugin-react` 4.7.0, TypeScript 5.8.3 (matching the app). The release-style inliner in `inline-and-test.mjs` mirrors `scripts/package-windows.mjs` (JavaScript inlined into the page, then opened over `file://`).

## Results (measured in this sandbox)

Bundle sizes are the production JavaScript of each variant alone, minified:

| Variant | Raw | gzip (Vite report) | Notes |
| --- | --- | --- | --- |
| `three` (three only, no React) | 635.74 kB | 160.86 kB | lower bound for three |
| `react3` (React + three, imperative) | 757.33 kB | 200.9 kB (gzip -9) | **chosen approach** |
| `r3f` (React + R3F + three) | 1,171.30 kB | 323.62 kB | about 120 kB gzip more than `react3` |

Application context (cycle 2 build, after adding three.js): main JavaScript 1,702.84 kB raw, 476.59 kB gzip. Before adding three.js (baseline `73e7262`): 1,137.33 kB raw, 334.40 kB gzip. The difference is the three.js cost in the product, about 142 kB gzip.

Browser checks (headless Chromium, SwiftShader software WebGL, run over `file://`):

| Check | Result |
| --- | --- |
| WebGL 2 context available | yes (`three` variant) |
| three renders a lit cube | yes; screenshot of `react3` after adding an ambient light shows the cube (the first screenshot was black because the only light was directional and did not reach the visible face) |
| GLB loaded by relative URL over `file://` | **failed**: `Failed to fetch`; console `URL scheme "file" is not supported` |
| GLB embedded as base64 and parsed | **succeeded** with no network request |
| Page errors in `r3f` and `react3` | 0 |

## What these results do not show

- They do not measure frame rate, memory or GPU use on any Windows machine. SwiftShader is a software rasteriser.
- They do not test Firefox, Safari or any mobile browser.
- The `file://` behaviour was observed in one Chromium build (the sandbox binary). Other Chromium versions were not tested.

## Reproduce

From this folder (after `npm install` here with the pinned versions in `package.json`):

1. `node make-glb.mjs` writes `public/triangle.glb`.
2. `POC_ENTRY=three npx vite build`, then `node inline-and-test.mjs three`. Repeat for `react3` and `r3f` with their entry names.
3. `node check-canvas.mjs` and `node shot.mjs` take screenshots of `offline-*/index.html`.

Chromium is launched from `executablePath`; set it to your own browser build. The scripts use an absolute import path for Playwright (`/home/user/electronicv1/node_modules/playwright/index.mjs`); change it for your checkout.
