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
