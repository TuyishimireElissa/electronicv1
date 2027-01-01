# Bench DC power supply: research and design basis

Status: research note for the bench supply in the PCB workspace (capability `pcb-bench-supply`, status `partial`).
It records what the manufacturer documents say, what was read in full, what was not, and which design values are
teaching-model choices. It does not claim manufacturer conformance, calibration or hardware validation.

## Sources

| Source | URL | Read | Used for |
| --- | --- | --- | --- |
| RIGOL DP800 series User's Guide (Jun. 2016, publication UGH04109-1110, software 00.01.14) | https://www.rigol.com/dam/global/downloads/brochures/en/user-manual/dc-powers/DP800_UserGuide_EN.pdf | Read 2026-12-30: front matter, Safety, Overview, Chapter 1 Quick Start (appearance, front panel, output terminals, rear panel). The fetched text ended at the rear panel. Operation (Chapter 2), remote control and Chapter 5 Specifications were **not** in the fetched text and were not read. | Front-panel structure, output terminal description, the protection features that exist on the manufacturer's product, model table. |
| RIGOL DP800 datasheet copy (dated 2023-06-01 in the copy's file name) | https://mme-ae.com/wp-content/uploads/2023/06/Rigol-DP800-Datasheet.pdf | Earlier session, search excerpt only. Not re-read this session. | Body 239 × 157 × 418 mm; mass 9.75 kg (DP831A) and 10.5 kg (DP832A). Consistent with the User's Guide figures. |
| Siglent SPD3303X/-E Quick Start (secondary copies: manualzz, jameco, directindustry, manualslib) | not fetched this session | Earlier session, search excerpts only. | Independent CH1/CH2 ranges 0–32 V / 0–3.2 A; CV and CC indicators; common ground. Colours for CV and CC differ between copies, so neither is adopted. |

The two manufacturer sources agree on the body dimensions. No manufacturer graphic, key layout or label artwork is copied.
The earlier session recorded the access date as 2027-01-01. That date is after today's date (2026-12-30), so it is not
used here; the dates above are this session's reads.

## What the User's Guide states (verified this session)

- Front view 239 × 157 mm; side view 418 mm, with 429.5 mm in the side figure (Figures 1-1 and 1-2, "Unit: mm").
- A 3.5-inch TFT display. Per-channel channel-select keys and an output on/off key for each channel, and an "All On/Off"
  key. A Preset key, a numeric keyboard with V and mA unit keys, direction keys, a knob, OK, Back, and the function keys
  Display, Store, Utility, Timer and Help. A power switch key.
- Front panel OK held down locks the keys, except the output keys and the power switch. The lock password is 2012 when enabled.
- Output terminals: channel output (+ and −) and a ground terminal tied to the chassis and earth. Sense terminals
  compensate the voltage drop in the load leads. The guide notes that the front-panel terminals give higher output accuracy
  than the rear output interface, and that only one of the two can be used at a time.
- Protection features on the manufacturer's product: overvoltage and overcurrent protection that the user sets; a second
  over-temperature protection; fan control and fan-failure alarm; keyboard lock. The guide says the supply must not be used
  to drive an active load.
- Model table: DP832 3 channels 30 V/3 A, 30 V/3 A, 5 V/3 A; DP831 3 channels 8 V/5 A, 30 V/2 A, −30 V/2 A; DP821 2 channels
  60 V/1 A, 8 V/10 A; DP811 1 channel 20 V/10 A or 40 V/5 A.

A correction to the earlier notes: the DP831 row is 8 V/5 A, 30 V/2 A, −30 V/2 A, not the values recorded before.

## Design decisions and their basis

| Decision | Value in the model | Basis |
| --- | --- | --- |
| Voltage range | 0–30 V | Teaching-model choice. It matches the manufacturer's 30 V channel, but it is not a specification of the product. |
| Current range | 0–3 A | Teaching-model choice. It matches the manufacturer's 3 A channel, but it is not a specification. |
| Setting resolution | 0.01 V and 0.01 A (10 mV and 10 mA) | Teaching-model choice. The front-panel step sizes are in the User's Guide operation chapter, which was not read, so no manufacturer value is claimed. |
| Default voltage and limit | 5.00 V, 0.100 A | Safe low defaults chosen for the teaching circuit. |
| Lead resistance | 0.05 Ω per output lead | Modelling assumption. Not measured from any cable. |
| Current limit | Constant current is the solver's voltage-reduction bisection (16 steps over 0–10 V), not a regulator model | Existing solver mode. Accuracy is set by the bisection resolution (about 0.15 mV). |
| Physical body | 120 × 79 × 96 mm (W × H × D) | Front-face proportions follow the 239 : 157 reference. The depth is compressed to 96 mm to fit the bench, so the body is a stylised model, not a scale copy. |
| Panel layout | Display, volt and current knobs, output switch, CV, CC and output lamps, + and − posts | Teaching layout with the controls a learner needs. It is not a copy of the manufacturer's key layout; the manufacturer uses a keypad, which is not modelled. |

## What the research does not establish

- Calibration, accuracy, ripple, noise, load and line regulation. None is modelled or measured.
- The manufacturer's protection thresholds and trip behaviour. The model has no overvoltage or overcurrent trip; the current
  limit is the only limiting behaviour, and it is a voltage-reduction model.
- Sense terminals. The model has no sense input; the lead resistance is a fixed constant.
- Remote control, timers, recorder and the operation chapter's procedures.
- Which CV and CC indicator colours apply on real benches. The panel uses its own colours.

## Licence position

The manufacturer documents are used only for facts: dimensions, control categories, model ranges and protection features.
No manual text, figure, key label or product artwork is copied into the application. The 3D body and panel are generated in
code (`src/pcb3d/supplyMesh.ts`). The Siglent copies are secondary and are not relied on for any value.
