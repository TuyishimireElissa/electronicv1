# PCB fault missions: architecture (roadmap 2.0, step c, 1.11.0)

This describes the PCB fault mission system added in 1.11.0. A mission gives the learner a faulty board, a hidden fault, and the existing simulated instruments. The learner inspects, measures, names the fault, repairs it in the board model, and verifies that the board works again. Every result comes from the existing board solver. The fault is simulated. Nothing here is hardware-validated, and no soldering or thermal physics is modelled.

## What a learner does

1. **A. Receive.** The assignment gives identification, description, reported problem, symptoms, operating conditions, tools, safety, objectives, design data and the expected outcome. It does not name the fault, the kind of failure, or the element. The learner ticks a safety checklist and accepts the assignment.
2. **B. Inspect.** Selecting a part, pad, track, via or test point in the element list or on the board counts as inspection. Six inspection areas are tracked. A visual check is stated not to show whether copper conducts.
3. **C. Measure and identify (diagnose).** The learner records readings with the existing board meter, then names a kind of failure and an element. The supply is switched off on J1 before any resistance, continuity or diode reading.
4. **E. Repair.** The learner names a repair method and the element. A correct repair removes the fault from the board model. A wrong one changes nothing and says so.
5. **F. Verify.** The learner reconnects the supply and repeats the measurements. The mission completes only when every verification check matches its expected value. The completion report then shows the score, the evidence for each category, and the explanation.

## Layers

| Layer | File | Role |
|---|---|---|
| Mission data | `src/pcb/missions.ts` | `MissionDef` records. `LED_OPEN_TRACK_MISSION` is the only mission in 1.11.0. Pure functions: run state machine, verification, scoring, and the mission board builder. |
| Run store | `src/pcb/missionStore.ts` | Persistence under `eml:pcb-missions-v1`, a recovery slot under `eml:pcb-missions-recovery-v1`, and the public actions the UI calls. Each action returns `{ ok, message }`. |
| Board integration | `src/pcb/store.ts`, `src/pcb/compile.ts`, `src/pcb/measure.ts` | The supply flag, the isolated solver cache, and the isolation rule for passive meter modes. |
| Panel | `src/lab/PcbMissionPanel.tsx` | Idle view (mission list, learning mode) and active view (stepper, stages A–F, notices, completion report). |
| Workspace | `src/lab/PcbWorkspace.tsx` | Mounts the panel above the board. Hides reveal paths during a mission. Adds "Record this reading". |
| Backup | `src/state/backup.ts` | Optional `pcbMission` section in the full-lab backup (see below). |

The mission never builds a second solver or a second board model. The mission board is the same `PcbBoard` type, built from the mission's sample board with the fault applied through `injectFault`. Repairs use `resolveFault`. Readings use `readPcb`, and the solver receives the same `Circuit` as on the bench.

## Mission data model

A `MissionDef` holds:

- `assignment`: the text the learner receives, which contains no fault information.
- `safetyChecklist`: items the learner must tick before accepting.
- `fault`: the hidden fault as data (`open-track`, track `T3`, gap 0.4 mm). It is used only to build the mission board.
- `correct`: the answer (`open-track`, element `T3`). It is checked only in `submitDiagnosisRun` and `applyRepairRun`.
- `inspectionAreas`: six areas, each a list of element ids.
- `checks`: the measurements. Each has a phase (`diagnostic` or `verification`), a meter mode, two probes, an expected value or state, and a flag marking whether it is a symptom.
- `readingBudget`: 12 readings, used for the efficiency score.
- `hints`: scripted text per stage.
- `explanation`: the cause, the diagnostic path, and the final behaviour. Shown only after completion.

The expected values are analytical, not measured from a fixture:

- Healthy LED node: `5 − 330 × (3/345)` = 2.1304 V. The mission uses 2.13 V with a tolerance of 0.02 V.
- Healthy series current: `(5 − 2) / (330 + 15)` = 3/345 A = 8.6957 mA. Tolerance 0.2 mA.
- R1 resistance: 330 Ω, tolerance 5 Ω.
- Faulty board, supply on: LED node 5 V, anode 0 V on an isolated net, series current 0.
- Faulty board, supply off: TP2 to anode continuity is open.

The correction of an earlier arithmetic error is recorded here: an intermediate target of 4.66 mA was wrong. The correct value is 8.70 mA.

## Stages and state machine

Stages run in order: `receive`, `inspect`, `diagnose`, `repair`, `verify`, `complete`. The run is a plain object. Each transition is a pure function in `missions.ts`:

- `acknowledgeRun` needs every safety box ticked. Supply changes are refused before acceptance.
- `noteInspectionRun` records an inspected element. The first measurement moves the run from `inspect` to `diagnose`.
- `recordReadingRun` refuses readings that the meter refuses (passive modes on a powered board). A refused reading is counted, not recorded. Each accepted reading is tagged with its phase and whether it matched its check.
- `submitDiagnosisRun` accepts the diagnosis only when kind and element both match the answer. Each attempt is recorded, including wrong ones.
- `applyRepairRun` applies the repair only when kind and element both match. Otherwise the board is unchanged, and the failed attempt is recorded.
- `completeIfVerified` completes the run only when every verification check matches its latest reading.

Every action is idempotent with respect to the stage. Calling it out of order returns `ok: false` with a reason, and the state is not changed.

## Learning modes

| Mode | Hints | Explanation | Other |
|---|---|---|---|
| Beginner | Unlimited, scripted per stage | After completion | Explains each meter mode and the isolation rule in the panel |
| Independent practice | None (the button is hidden) | After completion | Assignment and equipment only |
| Assessment | One for the whole mission | After verification only | No tool explanations |

The learning mode is set when a mission starts. It is kept with the run and restored on reload.

## Scoring

`scoreRun` produces eight categories. Their weights sum to 100.

| Category | Weight | Rule |
|---|---|---|
| Safety and preparation | 10 | Checklist points, plus points for inspecting before the first reading. The refusal count is reported in the note |
| Inspection quality | 15 | Share of the six inspection areas examined |
| Instrument selection | 15 | Share of meter attempts that produced a valid reading |
| Measurement accuracy | 15 | Share of diagnostic checks that matched the expected value |
| Diagnosis accuracy | 15 | Full only when the diagnosis is correct and at least two symptom readings support it; 10 points if the support is weaker |
| Repair correctness | 15 | Full on the first successful repair; reduced by 3 per failed attempt, with a minimum of 5 |
| Final verification | 10 | Share of verification checks matched |
| Efficient tool use | 5 | Reduced by 0.5 for each reading above the budget of 12 |

A correct diagnosis without supporting readings does not earn full marks. A guess earns 10 points in that category. A careful attempt scores 100. A repair that succeeds only after failed attempts still scores, but less.

The score is a rubric over the simulated evidence. It is not a measure of real-world skill.

## Power isolation

Resistance, continuity and diode readings require the supply to be disconnected. In a mission:

- `readPcb` is called with `enforceIsolation: true` and `supplyConnected` taken from the run.
- While the supply is connected, a passive reading is refused with `ISOLATION_WARNING`. The refusal is counted.
- When the supply is disconnected, `compileBoard` is called with `supplyConnected: false`. The `dc-source` is not emitted, so the solver has no source. A solver-level disabled source would still count as 0 V, so the source is removed rather than disabled.

The bench meter keeps its previous behaviour. Isolation applies only during a mission.

Current is read through one part with the probes on its two pads, as on the bench.

## Persistence and recovery

- The mission store is saved under `eml:pcb-missions-v1` on every action. `sanitizePcbMissionStore` drops malformed runs and unknown fault ids. It does not repair them.
- On reload, `hydratePcbMission` rebuilds the mission board from the run. The fault is not stored as a board: it comes from the mission data, so a saved run cannot carry a different fault.
- Starting a mission sets the bench board aside inside the run (`bench`). Leaving the mission restores it exactly. A mission that is left and resumed keeps its progress.
- A restore that replaces mission progress first writes the previous store to `eml:pcb-missions-recovery-v1`. The slot holds one snapshot: the store that the latest replacing restore replaced. Earlier snapshots are not kept.

## Full-lab backup

`src/state/backup.ts` adds an optional `pcbMission` field to `labProgress`:

- Export writes the mission store (active id, runs, histories, the bench boards kept aside).
- Import sanitises the section with the same loader the app uses. A damaged section restores as empty mission progress and does not block the rest of the backup.
- A backup without the section (any version 1 backup from an earlier release) leaves local mission progress unchanged.
- A restore that carries mission progress replaces the local store only after the recovery snapshot is written.

The free bench board is not in the backup. Only the bench board kept aside by an active mission is.

## Reveal paths suppressed during a mission

The fault must not be revealed by the interface. Unit test `the assignment never names the fault` checks the receipt text. During a mission the workspace hides or disables:

- The "Fault marks" checkbox and the fault overlay on the board.
- The "Faults on this board" panel with its Active and No-effect badges, and its "Remove fault" and "Fit correct part" buttons.
- The fault list in the trace panel.
- "Restore design (remove all faults)".
- "Add a practice fault" and the bridge controls.
- The sample-board loader.

The element inspector does not print fault text, and the mission assignment does not name the fault. A test checks that the assignment text does not contain the fault kind or the element.

The workspace shows "Practice tools paused" in place of the fault panel, with a note that the fault is not listed.

## Limitations

- One scenario: an open track on the LED card. Several simultaneous faults and further boards are planned. The inventory item `repair-mission-low-voltage-pcb` stays partial.
- Results are simulated against the board model. Nothing is hardware-validated, and no physical repair is claimed.
- Hints are scripted. There is no adaptive tutor.
- No time limit, no instructor reporting, and no multi-user records.
- The mission does not model soldering, reflow, or heat.
- Meter lead resistance and loading are not modelled (see `pcb-power-isolation` in the inventory).

## Tests

- `src/pcb/missions.test.ts`: mission data and analytical values, the fault in the model, expected symptoms, the diagnostic path, verification and repair, the scoring rubric, hints by learning mode, isolation, and persistence and sanitising.
- `src/state/backup.test.ts`: export, restore, an older backup without the section, a damaged section, and the recovery snapshot.
- `src/lab/toolCabinet.test.ts`: the cabinet's PCB inspection tool points at the PCB tab.
- `tests/browser/pcb-mission.spec.ts`: a full mission from receipt to verified repair, with a reload during the repair stage, a refused resistance reading, wrong and right diagnoses and repairs, the completion report, and the bench board returned on leaving. Also the independent-practice and assessment modes, and a narrow-window layout check.

## 1.12.0 update: five LED-card scenarios and simulated continuity

The mission engine is now used by five scenarios on the same LED card. Each scenario is one hidden fault from the fault engine, so the fault is applied to the same design by the same solver. The LED card design is not edited. The repaired board equals the design with the fault removed (tested for every scenario).

| Scenario (`MissionDef.id`) | Hidden fault (kind, element) | Symptom | Discriminating reading | Correct repair |
|---|---|---|---|---|
| `led-open-track` (1.11.0) | open track T3 between R1 and the LED anode | LED dark, anode at 0 V | Continuity TP2 to anode is open; anode reads 0 V | Bridge T3 |
| `led-copper-short` | copper short, TP2 pad 1 to GND pin J1:2, modelled as 1 Ω | LED dark, node near 0 V, R1 about 15 mA | Continuity TP2 to GND beeps at about 1 Ω | Cut the copper short |
| `led-wrong-value` | R1 fitted as 1 kΩ (designed 330 Ω) | LED dim, node about 2.04 V, R1 about 3 mA | R1 reads 1000 Ω with the supply off | Replace with the designed value |
| `led-failed-led` | D1 damaged, open | LED dark, anode at 5 V (not 0 V as in the open track) | Diode test across D1 reads OL | Replace the damaged part |
| `led-cracked-track` | return track T5 cracked, modelled as 60 Ω | LED weak, node about 2.56 V, LED cathode about 0.44 V above GND | Resistance D1 pad 2 to via V1 is 60 Ω, not open, and does not beep | Bridge the crack |

Analytical values (checked by `src/pcb/scenarios.test.ts` against the solver):

- Copper short: I = 5 V / (330 Ω + 1 Ω) = 15.106 mA. Node = 1 Ω × I = 0.0151 V.
- Wrong value: I = 3 V / (1000 Ω + 15 Ω) = 2.956 mA. Node = 2 V + 15 Ω × I = 2.044 V.
- Cracked track: I = 3 V / (330 Ω + 60 Ω + 15 Ω) = 7.407 mA. Node = 2 V + (15 + 60) Ω × I = 2.556 V. Cathode = 60 Ω × I = 0.444 V.
- Healthy LED card: I = 8.696 mA, node 2.130 V (unchanged from 1.11.0).

### Changes to the engine

1. **Continuity is a simulated measurement.** Probes on one copper net read 0 Ω. Otherwise the solver measures the resistance between the two nets on the **unpowered** board (`readContinuity` in `src/pcb/measure.ts`). A reading at or below `CONTINUITY_BEEP_OHMS` (30 Ω, a labelled model assumption) beeps. Above it, the meter reports the resistance and "no beep". An open circuit reads open. Before this change, continuity used copper connectivity only, so a 1 Ω short read as open. Behaviour change: on the divider card, TP1 to TP2 now reads 1000 Ω with no beep, not open. The existing solver test was updated to match.
2. **Open diode test reads OL.** When no forward conduction exists at the 1 mA test current, the reader reports OL, not a solver error. The studio meter is unchanged.
3. **Part faults accept any pad of the part.** `faultElementIds(fault, board)` returns the part's pads for a component fault. Diagnosis and repair accept either pad of a damaged LED or of R1. The diagnosis list in the panel offers pads, tracks and vias, so the old bare component id could never be selected.
4. **Diagnosis accepts any element the fault touches.** A copper short accepts either end. The wrong kind of failure is still refused.
5. **Each check gets its own reading.** Two checks can measure the same nets (in the failed-LED board the LED node and the anode share a net). Each reading is credited to the first matching check that has no reading yet in the phase. This fixed a scoring error found during testing (the anode reading was credited to the LED-node check, so a perfect run scored 97.9).
6. **Mission board factory.** `MissionDef.base` gives each scenario its design. `AreaId` is now a string, so each scenario has its own inspection areas.

### Reading the verification

Verification needs a reading after the repair for every verification check. A verification check fails on the faulty board (tested), so it cannot pass by accident.

### Limits of this stage

- One board (the LED card). No simultaneous faults. No reversed polarity: the fault engine has no polarity fault, and this stage does not add one.
- Copper is ideal apart from the labelled resistances. The copper short and the cracked track are resistive models, not copper physics. No soldering physics.
- The 30 Ω beep threshold and the 1 mA diode test current are model assumptions. Real meters differ.
- The bench (outside a mission) keeps its earlier resistance reading with the supply connected. Continuity on the bench now uses the unpowered board, as in a mission.
- Scores are a rubric over simulated evidence. Failed attempts cost points, as designed. The browser test for the copper short completes with a score of 91/100 for this reason.
- Not validated on physical hardware. No physical repair qualification.

### Tests for 1.12.0

- `src/pcb/scenarios.test.ts` (55 tests): for each of the five scenarios, the fault is valid and active, the repaired board equals the design, every diagnostic check shows its symptom on the faulty board and differs on the repaired board, controls match, verification passes on the repaired board and fails on the faulty board, the assignment does not reveal the fault kind or track, a correct run scores 100, a wrong kind is refused, an element the fault does not touch is refused, persistence and sanitising keep each run; plus the solver readings (short beep, OL, 60 Ω crack, 1000 Ω R1) and the shared-net regression.
- `src/pcb/missions.test.ts` and `src/pcb/solver.test.ts`: updated for the new element rule and the continuity behaviour.
- `tests/browser/pcb-scenarios.spec.ts` (3 tests): five scenarios offered and no assignment names its fault; a full copper-short run (inspect, measure supply on and off, diagnose with a wrong kind refused, repair with a wrong method refused, verify, report); the failed LED diode test reads OL.
- The 1.11.0 open-track browser flow (`tests/browser/pcb-mission.spec.ts`) still passes unchanged.

## 1.13.0 update (in progress): shared power state and the second board

### Power state

`src/pcb/power.ts` is the single rule for the bench and the missions. Its states:

- **Energised**: the 5 V supply (J1) is connected. Passive modes (resistance, continuity, diode) are refused with a reason.
- **Isolated, stored charge**: the supply is disconnected, but the board has a capacitor that still holds charge. Passive modes are refused until the learner discharges it.
- **Isolated**: the supply is disconnected and there is no stored charge. Passive modes are allowed.

The store (`src/pcb/store.ts`) holds the supply and the charge in one place. Connecting the supply charges storage, and disconnecting
keeps the charge until the discharge action runs. The charge is not saved: a reload starts charged, which is the safe state
for an unknown charge. The supply is also not saved, so a reload starts energised.

`readPcb` checks that the requested state matches the compiled circuit (`PcbCompiled.supplyConnected`). A mismatch is refused,
never measured. Continuity uses the compiled circuit directly, because the rule guarantees that it is the isolated one.

### Second board: the transistor switch card

`createTransistorCard` (in `src/pcb/samples.ts`) has a 5 V supply, a 10 kΩ base resistor (R2), an NPN transistor (Q1, TO-92
style footprint with pads E, B and C), a 330 Ω series resistor (R1), a red LED (D1), three test points and a GND plane on the
bottom layer. The base drive sets the LED current through the transistor, so the board does not share the LED card's logic.

Analytic design values (library defaults: β = 100, saturation 0.2 V, I_S = 1e-14 A, V_T = 25 mV):

- Base-emitter voltage V_BE ≈ 0.6126 V; base current I_B ≈ 0.439 mA.
- LED current I ≈ 8.58 mA; collector saturation voltage V_CE ≈ 0.039 V; LED anode ≈ 2.17 V.

The hidden fault in `transistor-open-base` is an open track (T8) in the base drive. With it, the base drive reads 5 V, the base
pad floats to about 0 V, the LED current is zero, and the continuity from the base test point to the transistor base is open.

### Limits of this stage

- Only single-fault missions are built. Multi-fault is planned.
- The NPN is the library's forward-active model. It is a DC operating point, not a transient or thermal model.
