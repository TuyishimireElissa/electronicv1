# Professional virtual laboratory

## What is playable now

The **Virtual lab** navigation item opens a separate, offline professional workbench. The original **Workshop** remains the default route. Circuit Studio, Free bench, instruments, lessons, missions, saved projects, backups, and the career game remain available.

The Virtual lab has seven tabs:

- **Breadboard workbench:** 830- and 400-point boards with individually addressable holes, internal nets, parts placement, orientation swapping, zoom, keyboard hole navigation, probes, and local import/export.
- **Arduino rework:** a solver-backed open-J2 mission with tool selection, safety interlocks, inspection, measurement, desoldering, replacement, soldering, and fresh verification.
- **Hot-air & microscope:** two guided KADA 878D and 8586 thermal/rework missions with safe handling, tool-specific controls, visual thermal feedback, microscope inspection, scoring, and persistent local progress. Its **Survey board under microscope** button opens the standalone inspection bench on the same board.
- **Inspection microscope:** a standalone, reusable inspection bench with pan, zoom, focus, and light-mode controls, three guided learning boards plus one board for each of the 16 repair missions, evidence capture, labelled findings, scoring, and persistent local progress. See the section below.
- **Firmware & sensors:** a restricted C-like interpreter, serial monitor, environmental controls, exercises, and eight declared board profiles.
- **Component drills:** selected peripheral readouts, a solver-backed DC motor/driver, MB102/buck/boost equations, generic PC compatibility, RJ45 continuity repair, and a two-unit network cable tester.
- **Catalogue & academy:** the audited 111-entry catalogue, verification references, twelve professional pathway notes, and repair-mission coverage.

The Virtual lab has seven tabs in this order: Breadboard workbench, Arduino rework, Hot-air & microscope, Inspection microscope, Firmware & sensors, Component drills, and Catalogue & academy.

The catalogue contains **8 functional, 46 behavioral, and 57 planned entries**. Functional means an existing solver/instrument workflow is available; behavioral means an explicitly simplified interactive model is available; planned means catalogue/reference information only. Planned entries are not interactive completions. See [the item-by-item checklist](PROFESSIONAL_LAB_COVERAGE.md).

## Breadboard electrical model

### Hole geometry

For an 830-point board:

- 63 terminal rows × 10 holes = 630 terminal holes.
- Four power rails × 50 holes = 200 rail holes.
- Total = **830 holes**.

For a 400-point board:

- 30 terminal rows × 10 holes = 300 terminal holes.
- Four power rails × 25 holes = 100 rail holes.
- Total = **400 holes**.

Each terminal row has two independent five-hole nets, one on each side of the centre channel. Holes `column 0–4` share a net; holes `column 5–9` share a different net. The centre channel is not a connection. Top and bottom rails are split into distinct left/right halves in the rendered geometry so holes cannot overlap or intercept one another's pointer events.

The four rails are **continuous educational rails**. This is a deliberate simplification, not a claim about a particular manufacturer's split-rail layout. The UI and tests expose the net identity of every hole.

### Solver translation

`src/lab/breadboard.ts` translates placements into the existing `Circuit`, `CircuitComponent`, and `Wire` structures. Holes on the same internal net become solver net connections. The original solver, project schema, and repair engine are reused rather than replaced by a decorative LED calculation.

Supported board parts are resistors, LEDs, buttons, DC sources, jumpers, capacitors, diodes, Zener diodes, LDRs, motors, speakers, and lamps. LED pin 1 is the anode and pin 2 is the cathode. DC source pin `+` is positive and pin `-` is negative. **Swap orientation** reverses the two terminals and therefore changes the solved behavior.

The meter can place probes on any hole. If a hole is empty but belongs to a connected net, a representative terminal on that net is used. An unconnected net produces an explicit warning instead of a made-up reading. The breadboard meter supports the implemented DC voltage, current, resistance, continuity, and diode modes; the separate main instrument bench also provides its existing AC measurement workflow.

### LED repair evidence

The guided breadboard mission loads a known-good 5 V source, closed button, and an open LED fault. Its evidence workflow uses:

1. Powered-circuit source current and LED forward behavior from a fresh DC solve.
2. An isolated 5 V / 1 kΩ forward-bias test of the LED, avoiding alternate board paths and avoiding an ideal current source into an open junction.
3. Replacement with the LED orientation preserved.
4. A fresh verification requiring no open LED parameter, a closed button, and actual source current above the mission threshold.

A failed verification leaves the mission uncompleted. Replacement and verification are separate actions. The panel awards 150 XP only after a passing fresh solve.

## Arduino rework mission

The **Arduino rework** tab is independent of the ordinary breadboard save. It loads a 5 V Uno-like supply, a healthy LED, a behavioral sensor gate, and an open J2 link. The mission requires the following actual state transitions:

1. Select the screwdriver, choose the **115-in-1 precision set and PH1 bit**, and remove the enclosure screws. The 31-in-1 set and a flat/non-PH1 bit are rejected.
2. Isolate the 5 V supply. Desoldering and soldering also require the ESD mat, wrist strap, heat mat, fume-extractor checklist item, and helping-hands clamp. These are training interlocks, not physical safety certification.
3. Select the microscope and inspect J2. Select both probes and take continuity/resistance evidence; an open joint is shown as OL rather than an infinite numeric resistance.
4. Record the evidence-supported **Open J2 connection** diagnosis.
5. Select the desoldering pump to remove J2, then select tweezers and click the two J2 pads to place a known-good replacement.
6. Enable **0.8 mm solder wire**, use the educational **300–360 °C** range, select the soldering iron, and solder J2. Missing solder or an out-of-range temperature is rejected without changing the circuit.
7. Read the behavioral DHT11-style temperature/humidity inputs and enable the controller gate. Restore power and choose **Verify repair**.

Completion requires diagnosis, replacement, a soldered joint, sensor evidence, fresh solver current, and low J2 continuity resistance. Export/import uses a versioned mission JSON file. **Open in schematic studio** copies the translated circuit into a new schematic project; existing saved projects are not overwritten.

The mission does not simulate heat transfer, solder alloy/wetting, fumes, ESD physics, optical microscopy, AVR execution, or calibrated DHT11/HC-SR04 measurements.

## KADA 878D and 8586 thermal rework

The **Hot-air & microscope** tab reuses the mouse-indicator cold-joint and failed-LED repair circuits. These missions add station behavior; they do not create new fault data or replace the existing verifier.

- **KADA 878D / mouse indicator:** select the powered diagnostic, isolate power, complete ESD/heat/fume/clamp interlocks, open the board, inspect the target with zoom and focus, diagnose **Cold joint**, apply hot-air pulses, desolder, replace, reflow, cool, restore power, and verify.
- **8586 / failed LED lamp:** use the same inspection and safety sequence, then remove and replace the component, use the iron with enabled **0.8 mm solder wire**, cool, restore power, and verify a fresh solve.

Hot air defaults to **260 °C and 80% airflow**; the educational envelope is 150–400 °C. Iron defaults to **320 °C** with a declared 250–400 °C envelope and optional solder feed. Nozzle distance is 5–25 mm. Different station coefficients produce different heating/cooling responses; higher airflow and closer standoff increase coupling in the model. Cooling is time-based and does not require an arbitrary number of clicks.

The deterministic model integrates exposure into joint, air, and iron temperatures. Heat above the declared threshold sets a damage state and prevents verification; unsafe tools, missing evidence, incorrect diagnosis, open joints, missing solder, wrong orientation, and unsafe power are rejected without completing the mission. A separate fresh solver verification must pass before the mission can be marked verified. Scores reward diagnosis, thermal safety, replacement, and verification.

The SVG scene shows the source, resistor, LED, target pads, heat glow, airflow, station, and microscope. Numerical readouts and the evidence/score panels expose the same state. Export/import is a versioned JSON mission file; **Open in schematic studio** copies the mission circuit to a new schematic project without overwriting saved projects.

These are educational first-order thermal models, **not manufacturer specifications or physical rework qualification**. They do not simulate calibrated convection, solder alloy/wetting, optical physics, fumes, ESD damage, or physical component damage. Real soldering, ESD, batteries, mains, and power supplies require qualified supervision and suitable equipment.

## Inspection microscope

The **Inspection microscope** tab is a standalone bench for a board survey. It is a simplified, vector-drawn optical model with an explicit set of controls:

- **Pan** (arrow keys or the site buttons) and **zoom** are bounded; zoom changes the field of view, not a calibrated magnification.
- **Focus** sets a sharp window. Defects outside the window are blurred, and a blur level is reported in the scene.
- **Light mode** (ring, coaxial, and raking/low-angle) decides which defects can be resolved. A cold joint shows its granular texture only under raking light; a ring light alone does not resolve it.
- **Evidence capture** saves a frame with the site, zoom, focus, and light state. Findings are labelled per site, and wrong labels cost points.

Exercises are three learning boards (Sensor header joint survey, Fine-pitch/tombstone/polarity check, and Trace crack/scorched-body check) and a board for each repair mission. Mission boards show up to eight sites drawn from the mission's fault targets, parts, and joints; the mission's existing verifier is unchanged, and electrical-only faults are flagged for measurement. Completion awards 100 minus 4 per wrong label and 5 per hint, and 150 XP on completion. Progress is saved under `eml:microscope-v1`.

The **Hot-air & microscope** tab's **Survey board under microscope** button opens this bench on the same repair board. Its survey is shared through the `mission:<id>` key, so the thermal panel reports the saved count, for example `Bench survey 1/7 saved`.

Limitations: no optical physics, no calibrated or optical magnification, no manufacturer inspection model, and no physical defect detection. Electrical-only faults (open components, wrong values, and similar) are not confirmable under the microscope. Its findings are training evidence, not a repair qualification.

## Network cable tester

The **Network cable tester** (Component drills) reuses the RJ45 continuity model from the repair drill for eight T568B-style wires. Each scenario has a known ground truth:

- **Cable A:** one open wire (wire 3).
- **Cable B:** wires 3 and 4 are crossed at the far end. Continuity alone reads both as connected; only the far-end pin map reveals the miswire.
- **Cable C:** wire 6 is uncrimped (not gripped) and wire 8 is open. The continuity result alone cannot separate them, so you must inspect the crimp of wire 6.
- **Cable D:** a known-good control.

Run the continuity and wire-map test, classify each wire as pass, open, uncrimped, or miswired, and submit the report. The report is verified against ground truth; a wrong submission costs 10 points and is explained. Completion scores 100 minus 10 per wrong submission and is saved under `eml:cable-tester-v1`.

Limitations: no cable length, crosstalk, PoE, link speed, TIA/IEC conformance, or certified tester behavior. The model does not certify a physical cable, connector, or network link.

## Firmware model and board profiles

`src/lab/firmware.ts` is a small deterministic interpreter for a documented C-like Arduino subset. It does **not** use `eval`, does not execute arbitrary JavaScript, and does not claim AVR, ARM, ESP32, or compiled-firmware emulation.

Supported behavior includes:

- `setup()` and `loop()`, global/local variables, arithmetic, `if`/`else`, `for`, `while`, and user functions.
- `pinMode`, `digitalWrite`, `digitalRead`, `analogRead`, and `analogWrite` (0–255 educational PWM).
- `delay`, `millis`, `map`, `constrain`, `min`, `max`, `abs`, `sqrt`, and `pow`.
- `Serial.begin`, `Serial.print`, `Serial.println`, and `Serial.flush`.
- `attachInterrupt`, `detachInterrupt`, and `digitalPinToInterrupt`, with rising/falling/change input transitions.
- Behavioral `Wire` and `SPI` method traces. These are event traces, not physical bus arbitration, device registers, or external-service data.
- `tone`/`noTone` event traces; no physical audio is guaranteed.

The selector exposes these declared behavioral profiles. Pin counts describe the simulator map, not a validated manufacturer pinout for every revision.

| Profile | Declared digital pins | Analog aliases | PWM pins | ADC |
| --- | --- | --- | --- | ---: |
| Arduino Uno R3 | D0–D13 | A0–A5 | D3, D5, D6, D9, D10, D11 | 10 bit |
| Arduino Nano | D0–D19 | A0–A7 | D3, D5, D6, D9, D10, D11 | 10 bit |
| Arduino Mega 2560 | D0–D53 | A0–A15 | D2–D13, D44–D46 | 10 bit |
| Arduino Leonardo | D0–D13, D18–D23 | A0–A11 | D3, D5, D6, D9, D10, D11, D13 | 10 bit |
| Arduino Micro | D0–D13, D18–D23 | A0–A11 | D3, D5, D6, D9, D10, D11, D13 | 10 bit |
| ESP32 development board | Declared 20-pin subset | A0–A7 behavioral aliases | Declared 10-pin subset | 12 bit |
| WeMos D1 ESP8266 | D0–D8, TX, RX | A0 only | D1–D8 | 10 bit |
| ESP8266 NodeMCU V3 | D0–D8, TX, RX | A0 only | D1–D8 | 10 bit |

`src/lab/boards.test.ts` checks every profile's declared GPIO/PWM/analog support, ADC saturation, unsupported pins, and references. `src/lab/firmware.test.ts` also checks board-specific maps and ESP8266 raw-GPIO aliases. The ESP32 A0–A7 labels are behavioral ADC aliases, not claimed physical header numbers. Leonardo/Micro A6–A11 share physical digital pins and are not independent headers. WeMos/NodeMCU A0 is shared by the environmental aliases and is not a set of independent physical ADCs.

Environmental analog channels for the standard profiles are educational mappings:

| Control | Firmware channel | Mapping |
| --- | --- | --- |
| Distance 0–100 cm | A0 | clamped distance / 100 × ADC maximum |
| Temperature 0–125 °C | A1 | clamped temperature / 125 × ADC maximum |
| Humidity 0–100% | A2 | humidity / 100 × ADC maximum |
| Light 0–1000 lux | A3 | light / 1000 × ADC maximum |
| Load 0–1 kg | A4 | load / 1 × ADC maximum |
| Motion | A5 and the profile motion pin | high when motion is enabled |

The DHT11-style and HC-SR04-style examples convert these counts back to engineering units in firmware and print the result to the serial monitor. Pressure remains a planned catalogue model; there is no active pressure input or sensor transfer function. On the ESP8266 profiles, only the distance A0 channel and digital motion input are exposed; temperature, humidity, light, load, and pressure are not independent simulated channels in that UI.

The firmware exercise checks inspect actual snapshot state: elapsed simulated time, serial text, pin/PWM state, changed environmental input, or interrupt count. They do not award completion for merely opening an example.

## Component drills

The **Component drills** tab contains six workflows:

- **Sensor & display peripherals:** HC-SR501 motion state, DS3231-style RTC seconds, two-line I²C LCD text, four-line OLED text, TM1637-style numeric text, 4×5 keypad position, offline RFID tag readout, offline SIM800L session state, a local Micro-SD filename list, and a 0–1 kg load-cell/HX711-style voltage mapping.
- **DC motor & driver:** supply voltage, series resistance, back-EMF, driver enable, and PWM produce a shared-solver current/power result. It does not model torque, speed, commutation, induction, thermal limits, or an exact L298N.
- **Power converters:** MB102-style output/headroom, generic buck, and generic boost equations with load and efficiency controls. They do not model switching ripple, regulation loops, thermal behavior, or manufacturer efficiency curves.
- **PC compatibility bench:** generic motherboard/CPU/RAM/cooler/case/PSU/GPU/storage selections produce visible compatibility checks and a simulated POST gate. It does not execute a BIOS or assemble physical hardware; individual PC catalogue parts remain planned.
- **RJ45 continuity repair:** eight T568B-style destinations, open faults, crimp state, solver-backed continuity readings, and repair actions. It does not certify a physical cable, connector, or network link.
- **Network cable tester:** see the section below.

The drill controls are local React state; they are not a hardware peripheral or a persistent filesystem.

## Measurement bench and current limiting

The existing ten instrument views remain available: multimeter, oscilloscope, function generator, bench power, logic analyzer, LCR meter, frequency counter, thermal camera, component tester, and Bode plot.

The logic analyzer initializes eight educational channel selectors, thresholds available transient signals, and exports CSV. Its finite sample set is **not** a validated 24 MHz hardware sample-rate or bandwidth model, and it does not provide controller-specific capture.

The bench supply edits real DC-source parameters and runs the solver. Current limiting now uses a bounded voltage search rather than a proportional voltage jump, so a nonlinear LED load can remain near the requested current instead of collapsing below its knee. The regression checks both the numerical current and the browser readout. This is an idealized low-voltage source model; **physical isolation and mains safety are not implemented or certified**.

## Catalogue verification and references

Every catalogue entry has a `verification` field. Non-planned entries point to concrete unit/browser suites; planned entries explicitly say that only the catalogue audit was performed. `src/lab/catalogue.test.ts` enforces unique IDs, the 111-entry total, status totals, category grouping, references, and verification metadata. The generated checklist includes every entry so a status cannot silently drift into an unsupported claim.

External links in board profiles are documentation references, not proof of physical validation. Exact manufacturer variants, pinouts, dimensions, ratings, and datasheets must be confirmed before hardware use. No manufacturer image or exact variant is implied by the generic catalogue artwork.

## Persistence and compatibility

The professional workspaces use separate local-storage keys:

```text
eml:professional-breadboard-v1
eml:professional-firmware-v1
eml:professional-rework-v1
eml:professional-thermal-v1
```

The breadboard stores a version-1 board object with board size and placements. Firmware drafts, environmental controls, and the selected board profile use their own validated draft shape; invalid saved code falls back safely to the working example. The rework mission stores its versioned board and progress and can be exported/imported as JSON. Invalid rework saves are ignored rather than partially restored. The thermal workspace stores its selected station/mission and versioned progress; invalid thermal saves are ignored. Component-drill controls are intentionally local to the drill panel.

These keys are independent of existing project files and the full-lab backup format `electronics-master-lab-full-backup`, schema `1`. **Open in schematic studio** explicitly copies the translated circuit into the existing editor under a new circuit ID and clears the current saved-project reference. Existing saved projects are not overwritten; choosing **Save project** stores the handoff as a new project.

Browser storage is local to the browser profile and can depend on the browser and file location. Export a versioned full-lab backup before moving the package, clearing site data, or upgrading.

## ESD bench and tool cabinet (1.9.0)

The **ESD bench & cabinet** tab is a two-dimensional scene that lists the workshop tools. Selecting a tool shows its summary and limits. Available tools open their working view. Planned tools are shown but cannot be opened: ESD mat and wrist strap (guidance only), PCB inspection view, helping hands and flux, and BGA rework. The mat is guidance text, not an ESD model. The mission ESD interlock is unchanged. See `src/lab/toolCabinet.ts` and the roadmap section for 1.9.0.

## Physical skills still requiring real equipment

This application does not qualify or replace hands-on training for:

- mains voltage, live power supplies, physical isolation, or hazardous electrical work;
- damaged, swollen, or unknown-chemistry lithium batteries and charging safety;
- real soldering temperature control, fume extraction, ESD protection, and joint inspection;
- component-specific manufacturer limits, pinouts, dimensions, and datasheet verification;
- physical multimeter/oscilloscope calibration, probe safety, and measurement uncertainty;
- PC/PSU disassembly, server/rack work, cable crimping, and physical continuity testing;
- actual sensor, display, motor, network, RF, cellular, or external-service behavior.

Use qualified supervision and suitable physical equipment for those skills. Hazardous operations in the simulator are training simulations only.

## Verification

Run the focused checks with:

```bash
npm run typecheck
npx vitest run src/lab src/sim/solver.test.ts --reporter=dot
npx playwright test tests/browser/professional-lab.spec.ts tests/browser/rework.spec.ts tests/browser/thermal-rework.spec.ts tests/browser/component-drills.spec.ts tests/browser/instruments.spec.ts --workers=1
```

The final local run passed **34 unit-test files / 298 tests**, TypeScript, the production build (106 modules), and **41/41 tracked browser tests**, including both thermal missions and offline `file://` startup/save/restore. `unzip -t` also passed for the five-file Windows ZIP; its current path, size, and SHA-256 are recorded in [README.md](../README.md). Local Linux browser testing is not a claim of physical Windows execution, remote CI success, calibrated hardware validation, or physical repair qualification.
