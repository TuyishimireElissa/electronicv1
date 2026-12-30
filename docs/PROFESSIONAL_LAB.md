# Professional virtual laboratory

## What is playable now

The **Virtual lab** navigation item opens a separate, offline professional workbench. The original **Workshop** remains the default route, and the existing Circuit Studio, Free bench, instruments, lessons, missions, saved projects, backups, and career game remain available.

The first verified playable slice contains:

- **830-point and 400-point breadboards** with individually addressable holes and solver-connected internal nets.
- A parts bin, two-terminal placement workflow, orientation swapping, zoom, keyboard hole navigation, probe placement, and local board import/export.
- A DT-830B-style educational meter with DC voltage, resistance, continuity, diode, and current modes. Readings come from the existing MNA solver and copied-circuit measurement functions.
- A working series LED/button example and a guided **dark LED** repair mission. The mission requires evidence, replacement, and fresh verification; it cannot pass with the open LED fault present.
- An **Arduino Uno R3 behavioral firmware workbench** with a restricted parser/interpreter, code editor, serial monitor, GPIO, analog input, PWM, delays/millis, serial output, input interrupts, and behavioral Wire/SPI traces.
- Environmental controls for temperature, humidity, distance, pressure, light, load, and motion. DHT11-style and HC-SR04-style firmware examples produce controller-generated serial readings.
- A searchable catalogue with **109 entries**, status labels, functions, parameters, compatibility, exercises, limitations, and model references.
- A 12-pathway professional coverage map and an explicit repair-mission coverage checklist. Planned items are not represented as completed.

See [the complete coverage checklist](PROFESSIONAL_LAB_COVERAGE.md) and [the development roadmap](DEVELOPMENT_ROADMAP.md).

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

Supported board parts in the first slice are resistors, LEDs, buttons, DC sources, jumpers, capacitors, diodes, Zener diodes, LDRs, motors, speakers, and lamps. LED pin 1 is the anode and pin 2 is the cathode. DC source pin `+` is positive and pin `-` is negative. **Swap orientation** reverses the two terminals and therefore changes the solved behavior.

The meter can place probes on any hole. If a hole is empty but belongs to a connected net, a representative terminal on that net is used. An unconnected net produces an explicit warning instead of a made-up reading.

### LED repair evidence

The guided mission loads a known-good 5 V source, closed button, and an open LED fault. Its evidence workflow uses:

1. Powered-circuit source current and LED forward behavior from a fresh DC solve.
2. An isolated 5 V / 1 kΩ forward-bias test of the LED, avoiding alternate board paths and avoiding an ideal current source into an open junction.
3. Replacement with the LED orientation preserved.
4. A fresh verification requiring no open LED parameter, a closed button, and actual source current above the mission threshold.

A failed verification leaves the mission uncompleted. Replacement and verification are separate actions. The panel awards 150 XP only after a passing fresh solve.

## Firmware model and limits

`src/lab/firmware.ts` is a small deterministic interpreter for a documented C-like Arduino subset. It does **not** use `eval`, does not execute arbitrary JavaScript, and does not claim AVR, ARM, ESP32, or compiled-firmware emulation.

Supported behavior includes:

- `setup()` and `loop()`, global/local variables, arithmetic, `if`/`else`, `for`, `while`, and user functions.
- `pinMode`, `digitalWrite`, `digitalRead`, `analogRead`, and `analogWrite` (0–255 educational PWM).
- `delay`, `millis`, `map`, `constrain`, `min`, `max`, `abs`, `sqrt`, and `pow`.
- `Serial.begin`, `Serial.print`, `Serial.println`, and `Serial.flush`.
- `attachInterrupt`, `detachInterrupt`, and `digitalPinToInterrupt`, with rising/falling/change input transitions.
- Behavioral `Wire` and `SPI` method traces. These are event traces, not physical bus arbitration, device registers, or external-service data.
- `tone`/`noTone` event traces; no physical audio is guaranteed.

The Uno map is explicitly behavioral: D0–D13, A0–A5, 5 V behavioral supply, and PWM on D3, D5, D6, D9, D10, and D11. Exact board revisions and electrical characteristics must be checked against vendor documentation before hardware use.

Environmental analog channels are educational mappings:

| Control | Firmware channel | Mapping |
| --- | --- | --- |
| Distance 0–100 cm | A0 | clamped distance / 100 × 1023 |
| Temperature 0–125 °C | A1 | clamped temperature / 125 × 1023 |
| Humidity 0–100% | A2 | humidity / 100 × 1023 |
| Light 0–1000 lux | A3 | light / 1000 × 1023 |
| Load 0–1 kg | A4 | load / 1 × 1023 |
| Motion | A5 and D2 | high when motion is enabled |

The DHT11-style and HC-SR04-style examples convert these counts back to engineering units in firmware and print the result to the serial monitor. These are not calibrated sensor measurements. Pressure is a control for future peripheral work, not a claimed barometric sensor model.

The firmware exercise checks inspect actual snapshot state: elapsed simulated time, serial text, pin/PWM state, changed environmental input, or interrupt count. They do not award completion for merely opening an example.

## Catalogue and academy status

- **Functional**: an existing solver/instrument workflow is available.
- **Behavioral**: an explicitly simplified interactive model is available.
- **Planned**: catalogue/reference information only; no interactive behavior is claimed.

The original Academy still contains its eight complete lesson pathways. The professional catalogue adds a 12-pathway coverage map so the requested subjects are visible without pretending that all 12 are complete. Existing lessons and progress records are unchanged.

The catalogue deliberately does not invent exact manufacturer specifications. Planned entries say to confirm the exact variant, pinout, dimensions, ratings, and datasheet. Generic or incomplete variants are labelled as such. External-service modules, when implemented later, must use explicitly simulated data and must not imply a live network connection.

## Persistence and compatibility

The professional board uses a separate local-storage key:

```text
eml:professional-breadboard-v1
```

It stores a version-1 board object with board size and placements. Firmware drafts and environmental controls use the separate key `eml:professional-firmware-v1`; invalid saved code falls back safely to the working example. Board export/import uses the same validated shape. These keys are independent of existing project files and the full-lab backup format `electronics-master-lab-full-backup`, schema `1`.

**Open in schematic studio** explicitly copies the translated circuit into the existing editor under a new circuit ID and clears the current saved-project reference. Existing saved projects are not overwritten; choosing **Save project** stores the handoff as a new project. Board changes therefore do not silently alter existing projects or backups.

## Physical skills still requiring real equipment

This application does not qualify or replace hands-on training for:

- mains voltage, live power supplies, or hazardous electrical work;
- damaged, swollen, or unknown chemistry lithium batteries and charging safety;
- real soldering temperature control, fume extraction, ESD protection, and joint inspection;
- component-specific manufacturer limits, pinouts, dimensions, and datasheet verification;
- physical multimeter/oscilloscope calibration, probe safety, and measurement uncertainty;
- PC/PSU disassembly, server/rack work, cable crimping, and physical continuity testing;
- actual sensor, display, motor, network, RF, cellular, or external-service behavior.

Use qualified supervision and suitable physical equipment for those skills. Hazardous operations in the simulator are training simulations only.

## Verification record

The focused checks executed during this implementation are:

- `npm run typecheck` — passed.
- `npx vitest run src/lab --reporter=dot` — **3 files, 17 tests passed**.
- `npx playwright test tests/browser/professional-lab.spec.ts --workers=1` — **4 tests passed** using the sandbox Chromium override.
- Browser inspection confirmed 830 rendered holes, a 5 V source measurement, failed-then-passed LED repair, non-destructive schematic handoff with IndexedDB verification, firmware serial output, environmental and distance exercise feedback, motion interrupt feedback, catalogue search, firmware draft restore, and a 390 px layout without horizontal document overflow.
- Final screenshots inspected locally: `.arena/final-professional-desktop.png`, `.arena/final-professional-repair.png`, `.arena/final-professional-firmware.png`, `.arena/final-professional-catalogue.png`, and `.arena/final-professional-mobile.png`. The mobile capture reported zero horizontal document overflow.

Final full verification also passed: **30 unit-test files / 243 tests**, **31/31 serial Playwright tests**, TypeScript, production build, Windows package generation, offline `file://` Virtual lab startup, and ZIP integrity. The final offline HTML is **809,486 bytes**; ZIP SHA-256 is `8c10232b0685bd920d4927be4fde32cf53816e956b224a9fae5c29ec96b85c2b`. Local Linux verification is not a claim of physical Windows execution, remote CI success, or real-hardware validation.
