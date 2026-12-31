# ADR 0005: WebGL 2 is the rendering baseline; WebGPU is optional

Status: Accepted. Date: cycle 2.

## Context

WebGPU is the newer GPU API, but its support is partial. In late 2026 the public sources describe: Chrome and Edge from version 113 on Windows; Firefox from 141 on Windows; Safari 26 on Apple systems; Linux and some Intel Macs limited or behind flags. The MDN page marks WebGPU as not Baseline. A page can see `navigator.gpu` and still receive no adapter.

## Decision

- The renderer is **three.js WebGLRenderer on WebGL 2**. The bench detects a WebGL 2 context on mount. Without it, the bench shows a message and the 2D board remains available with identical readings.
- WebGPU is **optional and not implemented**. When added, it must be detected by requesting an adapter, not by checking `navigator.gpu`, and must fall back to WebGL 2.

## Sources (verified this cycle through web search results; not fetched in full)

- gpuweb implementation status wiki (page dated October 2026 in the result).
- web.dev, "WebGPU is now supported in major browsers" (published 25 November 2025).
- Caniuse and MDN summaries as quoted by secondary articles. These disagree on some Linux and Windows-on-Arm details, so they are not used for any firm claim beyond the versions above.

## Evidence in the project

- Headless Chromium created a WebGL 2 context and drew a lit cube (proof of concept, SwiftShader software renderer). This is software rendering, not GPU performance.
- Browser test and unit test cover the no-WebGL path.

## Consequences

- Performance numbers on ordinary Windows hardware are **not** measured in this cycle. Any performance claim must wait for a Windows test with a recorded GPU, driver and browser version.
