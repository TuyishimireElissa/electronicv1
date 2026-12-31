# ADR 0004: The TypeScript circuit solver is retained; external engines are reference tools

Status: Accepted, partly evidenced. The reference engine has not yet been run against the solver.

## Context

The application has its own modified nodal solver in `src/sim/` and `src/pcb/`. It is tested against analytic values (for example, diode and LED operating points, a divider, a copper-track resistance). The brief asks whether SPICE-class engines should replace it.

## Decision

1. **Keep the custom solver** as the simulation engine for the product. Do not replace it. A replacement needs a proven necessity, and none has been shown.
2. Use **ngspice** only as a **development-time reference** on the same netlists, to check solver results. ngspice's COPYING file states the "Modified BSD" licence (verified this cycle); its per-file exceptions must be checked before any binary is shipped.
3. `eecircuit-engine` (MIT, npm 2.2.0) is a candidate **WebAssembly build** of an ngspice-based engine. It is a prototype candidate: not run in this cycle, and not in the bundle.
4. Do not link any GPL engine (Xyce, Qucs-S, CircuitJS1 code) into the product.

## Alternatives rejected

- Replace the solver with an external engine: no measured gap; a large, unproven migration.
- Ship LTspice or another proprietary engine: its licence forbids redistribution (cycle 1 excerpt).
- Use a GPL engine inside the product: copyleft obligations on the whole work.

## Consequences

- Circuit values in tests come from analytic expressions, not from solver output. This is already the practice in the PCB tests and is kept.
- A reference comparison is a planned test (see the roadmap). Until it runs, no claim of agreement with ngspice is made.

## Evidence

- Licence: ngspice COPYING (V-gh, cycle 2); eecircuit-engine npm record (V-reg, cycle 2).
- Existing analytic tests: `src/pcb/solver.test.ts`, `src/pcb/transistorCard.test.ts`.
