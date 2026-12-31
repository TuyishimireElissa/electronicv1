# ADR 0002: 3D assets are embedded or generated, never loaded by file URL

Status: Accepted. Evidence: measured in headless Chromium over `file://` (cycle 2).

## Context

The Windows portable release is a single `index.html` that the user opens by double-click. The packager (`scripts/package-windows.mjs`) inlines the JavaScript and CSS and rejects any external asset URL. The page therefore runs from `file://`.

## Observed behaviour

In the proof of concept (`docs/architecture/proofs/three-bundle-poc/`), a page opened over `file://`:

- loaded a GLB through three's `GLTFLoader` from a relative URL: **failed** with `Failed to fetch` and the console message `Fetch API cannot load file:///…/triangle.glb. URL scheme "file" is not supported.`
- parsed the same GLB bytes embedded in the page as base64: **succeeded**, with no network request.

## Decision

1. Every 3D asset is either **generated in code** (the PCB bench uses boxes, cylinders and planes from the board model) or **embedded in the build** as data the page parses without a request.
2. Relative `.glb`, `.gltf`, texture or HDRI URLs are not used in the product until a release-packaging change inlines them and a browser test loads them over `file://`.
3. The release packager is not changed in this cycle. Its existing rule (no external asset URL) stays in force.

## Consequences

- Embedding binary models grows the single HTML file. The current offline release grew from 1.32 MB to 1.89 MB after three.js was added. Models must be compressed (Draco, meshopt, KTX2 as in the asset register) before they are embedded.
- Dynamic `import()` chunks are not used: the same `file://` restriction applies to module chunks. The bundle is one file.

## Alternatives rejected

- Keep GLB files beside `index.html` and load them by relative URL. Measured to fail over `file://`.
- Run a local server from the launcher. Breaks the "no server" promise of the release.
- Change the release to a folder served by a local web server. Would require a server process on Windows and a new trust surface.

## Open item

A future change may let the packager inline binary assets as data URLs. It must be tested as a browser test over `file://`, not assumed.
