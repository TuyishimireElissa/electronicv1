# Bench DC power supply on the PCB: status, model and limits

Status: **partial, not Functional.** The learner can operate the bench supply in the 3D workshop and on the 2D panel, and its
output drives the board solver. It is not validated, not calibrated, and it has no session persistence yet. The capability is
`pcb-bench-supply` in `docs/CAPABILITY_INVENTORY.md`. The design basis and manufacturer sources are in
`docs/BENCH_SUPPLY_RESEARCH.md`; the ownership and mission rules are in `docs/architecture/decisions/0007-bench-supply-owns-the-source.md`.

This document is the single description of what the supply model does, what it leaves out, and what is still to do. It does
not claim calibration, hardware validation, or manufacturer conformance. Voltage and current ranges, steps and defaults are
teaching-model choices, not manufacturer specifications.

## What is implemented and tested

| Part | Where | Tests |
| --- | --- | --- |
| Settings, clamps, defaults | `src/pcb/benchSupply.ts` (`BENCH_SUPPLY_MODEL`, `clampVolts`, `clampLimit`) | `src/pcb/benchSupply.test.ts` |
| Which terminals can take a cable | `isSupplyTerminal`: a J1 pad or a test-point pad only | same |
| Link rules: output off, reversed, same net, no ground, one cable, unsupported pad | `benchLink`, `benchPolarity` | same |
| Compiled circuit: the bench source plus one series lead per terminal; the J1 source left out while a cable is plugged in | `src/pcb/compile.ts` (`CompileOptions.bench`) | solver tests in `src/pcb` |
| Solver operating point: voltage, current, constant-current limit, short, output off, reversed polarity | `solvePcbBoard`, `benchReadout` in `src/pcb/store.ts`; solver in `src/sim/solver.ts` | same |
| Store: settings, cable connect and disconnect, reset, energised state, J1 switch, discharge refused while energised | `setPcbBench`, `setPcbBenchTerminal`, `resetPcbBench`, `getPcbPowerState`, `usePcbSupplySwitch` | same |
| 3D body, knobs, output switch, cables, terminals; placement, rest pose and keep-out; camera fit | `src/pcb3d/supply.ts`, `supplyMesh.ts`, `PcbBench3D.tsx` | `src/pcb3d/supply.test.ts`, `PcbBench3D.test.tsx` |
| 2D and keyboard/touch panel (same store values as 3D) | `src/pcb3d/BenchSupplyPanel.tsx`, `src/lab/PcbWorkspace.tsx` | `tests/browser/pcb-supply3d.spec.ts` |
| Browser behaviour: CV, CC, reversed, test-point terminal, J1 switch, phone 390 px, full workshop walk | same | `tests/browser/pcb-supply3d.spec.ts` (16 tests) |
| Screenshots at 1440 px and 390 px (written to `test-results/`, not committed) | same | `tests/browser/pcb-supply-screens.spec.ts` (2 tests) |

The expected values in the tests are derived analytically from the divider card and the LED card, and from the model's lead
resistance. They are not copied from solver output. Solver tolerances are stated in the test comments.

Key analytic values:

- Divider card (two 1 kΩ resistors from VCC to GND, OUT between them): loop 2000 Ω + 2 × 0.05 Ω = 2000.1 Ω. At 10 V constant
  voltage, I = 10 / 2000.1 = 4.99975 mA and OUT = 4.99975 × 1000 V. Constant current at 2 mA: OUT ≈ 4.0002 V. A 1 A limit into a
  0.05 Ω copper short across J1: terminal 0.15 V. Reversed polarity: OUT = −10 × 1000 / 2000.1 V.
- LED card (R1 330 Ω, LED knee 2 V with 15 Ω, leads 0.05 Ω each, branch 345.1 Ω with the leads): constant voltage at V_set gives
  I = (V_set − 2) / 345.1 A; at 5.80 V, I = 11.011 mA. Constant current at 10 mA, with V_set 10 V: the LED node reads
  2 + 15 × 0.010 = 2.150 V and OUT V = 5.451 V.
- Walk (`pcb-supply3d.spec.ts`, "complete workshop walk"): with the LED node measured against J1:2, the meter reads
  2 + 15 × 3.8 / 345.1 = 2.1652 V at 5.80 V, 2 + 15 × 4.8 / 345.1 = 2.2086 V at 6.80 V, and 2.150 V in current limit.

## Model and its limits

- **Teaching model, not a manufacturer specification.** The 0–30 V and 0–3 A ranges, 10 mV and 10 mA steps, the 5.00 V
  default voltage, the 0.100 A default limit and the 0.05 Ω lead resistance are design values. They are not measured from any
  cable, and they are not taken from the manufacturer's product. See `docs/BENCH_SUPPLY_RESEARCH.md`.
- **Constant voltage and constant current** use the solver's current-limit mode. The solver lowers the source voltage until the
  delivered current equals the limit, with 16 bisection steps over 0–10 V. Current is accurate to about the bisection resolution.
  This is a voltage-reduction model, not a regulator model. CC is reported from the solver's `limited` flag (current at or above
  99% of the limit).
- **Output off** leaves the bench source and its leads out of the circuit. The output reads 0 V and the board is not energised
  from the bench.
- **Reversed polarity** is solved and shown as `reversed`. The supply has no reverse-polarity protection, and a reversed supply is
  never reported as normal.

## Limitations (record for users and reviewers)

- **Leads are not full cable physics.** A lead is one fixed 0.05 Ω series resistance. There is no inductance, capacitance,
  bend, mass or tension. The 3D cables are a visual approximation that follows the connection state, with no physical cable
  model.
- **The meter's current input is not a series ammeter.** DC current (`readCurrent`) is the terminal current of one two-pad part,
  with the probes on its two pads. The bench supply's output current is shown on its own panel (the solver's delivered current).
  Two probes on different nets are refused as a current measurement. Series measurement needs a new socket and a design decision
  that is still open (Part 5 of the brief).
- **Persistence.** Bench settings and cable connections are session-only. A reload starts with the output off and the cables
  unplugged. The full-lab backup does not include the bench board state. Mission progress is saved as before.
- **Missions.** The bench is locked during a mission. The mission uses its own J1 switch, stored in the run. Starting a mission,
  and restoring a run, reset the bench. Bench cables never change a mission's saved supply state.
- **Protections that exist.** Cable rules (no − off the ground net, no same-net cables, cables on J1 or test-point pads only),
  reversed-polarity reporting, the current limit, and the charge rule (discharge refused while energised).
- **Protections that do not exist.** No overvoltage or overcurrent trip, no fuse, no over-temperature protection, no thermal
  model, no fan, no output-capacitor or load-transient behaviour, no galvanic isolation, no floating output, no sense terminals.
  A short is current-limited only.
- **Simplified behaviour.** Steady DC operating point only. No time response, no ripple or noise, no load or line regulation,
  no stored-energy model beyond the board's existing storage flag. The panel's CV and CC indicators are a model state, not a
  measurement of a real regulator.
- **Not calibrated, not validated.** No claim of calibration, hardware validation, or manufacturer conformance. Software tests run in
  headless Chromium with SwiftShader WebGL 2. They are not GPU, device or hardware tests.

## Power state and discharge

- The board is energised when the bench output is on and attached, or when the J1 switch is on and no bench cable is plugged in.
  The J1 switch keeps its own setting while a bench cable is plugged in. Its button shows that setting and is disabled while the
  bench owns the source.
- The charge rule applies on every change of the energised state. Discharge is refused while the board is energised.
- Bench settings and cable connections are session-only (see Limitations).

## What is not done

- **Part 5, meter current input:** no series ammeter, no mA or high-current socket. Series measurement needs a design decision.
- **Part 9, persistence:** bench state is not saved. A reload starts safe. Saving the output state is deliberately not done.
- **Backup and restore placement:** a backup restore resets the bench. Whether placement should survive a restore is open.
- **Mission relation:** the bench is locked during a mission. A mission-specific supply workflow is not designed.
- **Manufacturer detail:** the front-panel key layout and the protection behaviour are not copied. The Chapter 2 operation
  procedures and Chapter 5 specifications of the User's Guide were not read.
- **Mobile:** the 390 px layout is tested for framing and the panel, but the 3D object is small at that width.
