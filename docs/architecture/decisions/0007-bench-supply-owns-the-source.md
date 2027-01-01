# ADR 0007: The bench supply owns the board's source; missions lock it; persistence is session-only

Status: Accepted for the current slice (bench supply `partial`, not validated). Date: cycle 2.

## Context

The PCB workspace had one source: the board's own 5 V header (J1), switched on or off. The bench supply adds a learner-
operated source with voltage and current-limit settings, output on or off, and two cables. Three questions needed a
decision:

1. When both the bench and J1 could power the board, which one is the source?
2. Missions store a J1 switch state in the saved run. Can the bench change it?
3. Which state is saved, and what happens on reload or restore?

Design constraints from the project brief: a bench instrument must not measure a state different from the displayed one;
an isolated board must respect isolation; missions must not be made easier by bypassing measurement safety; bench
settings must not silently change mission progress; and the saved-project and backup formats must keep working.

## Decision

1. **The bench owns the source when a cable is plugged in.** The compiled circuit includes the bench source and one series
   lead per terminal. The J1 header source is left out while a bench cable is plugged. The J1 switch keeps its own setting
   and takes effect again when both bench cables are unplugged. The J1 button shows the switch setting, is disabled while
   the bench owns the source, and says why.
2. **Mission lock.** During a mission the bench is not available. The mission uses its own J1 switch, and that state is
   stored in the run. The bench is reset when a mission starts and when a run is restored. The bench never writes the mission
   supply state.
3. **Isolation and cable rules.** A cable may attach only to a J1 pad or a test-point pad. The − cable must sit on the GND
   net. Both cables on one net are refused (a short without a load). A cable on any other pad is refused. Reversed polarity is
   solved and reported as `reversed`, and it is never shown as normal operation. There is no floating-output model, so a
   − cable off the ground net does not attach.
4. **Current-limit model.** Constant current uses the solver's existing current-limit mode: the source voltage is reduced
   until the delivered current equals the limit, using 16 bisection steps over 0–10 V. Constant voltage is the normal mode.
   The panel reports CC from the solver's `limited` flag (current at or above 99% of the limit), not from the link status.
   This is a voltage-reduction model, not a regulator model. It has no trip, no thermal model and no overload shutdown.
5. **Persistence is session-only.** Bench settings and cable connections are held in memory. A reload starts with the output
   off and the cables unplugged. The full-lab backup does not include the bench board state. Mission progress is saved as
   before. A saved output state is not restored, because that would bring back a live source without the learner's action.

## Consequences

- The energised state (the solver's `supplyConnected`) and the J1 switch setting are different values. Readouts use the
  energised state. The J1 button uses the switch.
- Bench cables do not change a mission's saved supply state, so mission progress and replay are unchanged.
- The bench has no galvanic isolation model. The isolation rules above are only the checks the model performs. Do not
  describe this as an isolated supply.
- Backup and restore do not carry bench placement. A restore resets the bench, which is a limitation for now.
- Tests: `src/pcb/benchSupply.test.ts` (settings, cable rules, link states), `src/pcb3d/supply.test.ts` (placement and
  geometry), and `tests/browser/pcb-supply3d.spec.ts` (16 browser tests, including the full workshop walk and the J1 switch test).

## Alternatives considered

- **Bench and J1 both source the board (summed or ORed).** Rejected: two sources with no defined sharing model would give
  readings that no real bench shows, and the solver has no such model.
- **The bench changes the mission's supply state.** Rejected: it would change mission progress through a control the mission
  does not own.
- **Save the bench output in localStorage.** Rejected for this slice: a reload would restore a live output without a learner
  action. It may be revisited with an explicit "restore output off" rule and a test.
