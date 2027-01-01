# Bench DC power supply on the PCB: status and model

Status: **modelled, not Functional.** The electrical model and the solver integration are implemented and tested. The learner cannot yet operate the supply: there is no 3D supply, no front-panel control and no cable interaction. The capability is `pcb-bench-supply` in `docs/CAPABILITY_INVENTORY.md`.

This document is the single description of what the supply model does, what it leaves out, and what is still to do. It does not claim calibration, hardware validation or manufacturer conformance.

## What is implemented and tested

| Part | Where | Tests |
| --- | --- | --- |
| Settings, clamps, defaults | `src/pcb/benchSupply.ts` (`BENCH_SUPPLY_MODEL`, `clampVolts`, `clampLimit`) | `src/pcb/benchSupply.test.ts` |
| Which terminals can take a cable | `isSupplyTerminal`: a J1 pad or a test-point pad only | same |
| Link rules: output off, reversed, same net, no ground, one cable, unsupported pad | `benchLink`, `benchPolarity` | same |
| Compiled circuit: the bench source plus one series lead per terminal, and the J1 source left out while a cable is plugged in | `src/pcb/compile.ts` (`CompileOptions.bench`) | same (solver tests) |
| Solver operating point: voltage, current, constant-current limit, short, output off, reversed polarity | `solvePcbBoard`, `benchReadout` in `src/pcb/store.ts`; solver in `src/sim/solver.ts` | same |
| Store: settings, cable connect and disconnect, reset, energised state, discharge refused while energised | `setPcbBench`, `setPcbBenchTerminal`, `resetPcbBench`, `getPcbPowerState` | same |

The expected values in the tests are derived analytically from the divider card (two 1 kΩ resistors from VCC to GND, OUT between them) and the model's lead resistance. They are not copied from solver output. Tolerances that come from solver resolution are stated in the test comments.

Key analytic values (divider card, 10 V setting, 1 A limit):

- Loop resistance: 2000 Ω + 2 × 0.05 Ω leads = 2000.1 Ω.
- Constant-voltage current: 10 / 2000.1 = 4.99975 mA. OUT = 4.99975 V.
- Constant-current limit 2 mA: delivered current 2 mA, output 4.0002 V (solver resolution about 0.15 mV).
- Copper short of 0.05 Ω across J1 at a 1 A limit: current 1 A, terminal voltage 0.15 V.
- Reversed polarity: OUT = −10 × 1000 / 2000.1 V, status `reversed`.

## Model and its limits

- **Teaching model, not a manufacturer specification.** The 0–30 V and 0–3 A range, 10 mV and 10 mA steps, the 0.1 A default limit and the 0.05 Ω lead resistance are design values. They are not measured from a real cable or a datasheet. Research of real benches (Part 2 of the request) has not been done.
- **Constant voltage and constant current** use the solver's existing current-limit mode. The solver lowers the source voltage until the delivered current equals the limit, with 16 bisection steps over 0–10 V. Current is therefore accurate to about the bisection resolution. This is a voltage-reduction model, not a separate regulator.
- **Output off** leaves the bench source and its leads out of the circuit. The output reads 0 V and the board is not energised from the bench.
- **Reversed polarity** is solved and shown as `reversed`. The model has no reverse-polarity protection. A reversed supply is never reported as normal.
- **A − cable not on the GND net is refused.** The solver has no floating-supply model, so the output is not attached.
- **Both cables on the same net is refused**, because it would be a direct short across the supply without a load.
- **A cable plugged into a non-supply pad is refused** when it is stored.
- **The board's own J1 switch has no effect while a bench cable is plugged in.** The bench owns the supply, so the board never has two sources.
- **Protection, overload shutdown and thermal behaviour are not modelled.** A short is current-limited only. No fuse, no stored-energy model beyond the board's existing storage flag.

## Power state and discharge

- The board is energised when the bench output is on and attached, or when J1 is on and no bench cable is plugged in.
- The existing charge rule applies on every change of the energised state. Discharge is refused while the board is energised.
- Bench settings and cable connections are session-only. They are not saved, so a reload starts with the output off and the cables unplugged. This is the safe start state. It is the decision for Part 9 so far. Saving an active output would restore a live state without the learner's action.

## What is not done

- **3D supply and cables (Parts 2–3):** no model, no picking, no cable visual.
- **Front-panel controls and keyboard (Part 8):** no controls. Nothing in the UI sets the bench yet.
- **Multimeter series current input (Part 5):** the existing DC current mode reads the terminal current of one part when both probes are on its two pads. It does not insert a meter in series, and it has no mA or high-current socket. Two probes on different nets are still refused. Series measurement needs a new socket, a series insertion path that does not change the board, and a 3D input.
- **Synchronisation with the meter (Part 6):** the meter reads the same solved board, but no bench-driven reading has been tested through the UI.
- **Protection and safety states (Part 7):** not modelled beyond the current limit.
- **Persistence (Part 9):** not saved. The backup system is unchanged.
- **Browser tests and screenshots (Part 10):** none for the supply yet.

## Regression

At the bench-supply engine commit, the full suite is: typecheck exit 0; vitest 66 files, 783 tests; build exit 0; Playwright 111 of 111 (existing PCB missions, transistor and multimeter flows unchanged).
