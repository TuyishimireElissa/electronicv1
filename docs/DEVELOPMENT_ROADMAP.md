# Development roadmap

## Current checkpoint

- Branch: `arena/a6221a08-electronicv1`
- Baseline before this expansion: `f5afde0` (`Add interactive repair career workshop`)
- Current work: professional virtual laboratory expansion, with the original workshop and Free bench preserved.

The first playable slice is deliberately limited to behavior that has been implemented and tested. The catalogue and roadmap are not a claim that all requested hardware is simulated.

## Completed in this slice

- [x] Add a separate Virtual lab route while retaining Workshop as the default.
- [x] Model exactly 830 and 400 breadboard holes, internal row nets, separate centre channels, and documented rail nets.
- [x] Translate breadboard placements into the existing solver and support solver-backed meter measurements.
- [x] Add parts placement, orientation swapping, zoom, keyboard hole navigation, probe placement, and versioned board import/export/local restore.
- [x] Add the guided dark-LED repair mission with evidence, replacement, failed verification while the fault remains, and passing verification after repair.
- [x] Add a restricted behavioral Arduino-like firmware interpreter, code editor, serial monitor, GPIO/analog/PWM/timers/interrupts, and Wire/SPI event traces.
- [x] Add environmental controls and working DHT11-style and HC-SR04-style serial examples.
- [x] Add the searchable 109-entry catalogue, 12-pathway coverage map, and repair-mission coverage checklist.
- [x] Add analytical and browser tests and inspect desktop/mobile screenshots.

## Next systematic slices

### 1. Complete the priority embedded/sensor loop

- Add controller-generated 16×2 I2C LCD, 1.3-inch OLED, and TM1637 displays with actual firmware-driven text/numbers.
- Add HC-SR501 motion behavior, DS3231 time, barometric pressure, keypad, RFID, Micro SD, and load-cell/HX711 models with explicit educational limits.
- Add board-specific pin maps and beginner exercises for Nano, Mega, Leonardo, Micro, ESP32, WeMos D1, and NodeMCU; do not reuse the Uno map as a hidden substitute.
- Add genuine emulation only where a validated emulator and test corpus are available. Otherwise retain clear behavioral labels.
- Add peripheral fault exercises and verify that external-service modules use simulated data only.

### 2. Power electronics and diagnostics

- Model the 12 V/2 A adapter, buck converter, XL6009 boost converter, battery holders, TP4056, and isolated current-limited supply with voltage/current/efficiency/load/temperature behavior.
- Add charging simplifications, fault injection, and diagnostics with analytical references.
- Keep mains and damaged-battery operations simulated and clearly excluded from qualification.

### 3. Computer repair and networking

- Add motherboard/CPU/cooler/RAM/SSD/PSU/case/cable/GPU assembly and disassembly with compatibility checks.
- Add boot-state/POST feedback and simulated PSU testing.
- Add server/rack identification and accessories.
- Add RJ45 crimping, punch-down, cable testing, wire mapping, switch/router port indicators, and fault exercises.

### 4. Complete the tool and measurement cabinet

- Implement meaningful interactions for the remaining screwdriver, clamp, rework, ESD, fume, microscope, and exact logic-analyzer variants.
- Add component-specific models only after datasheet references and analytical tests are available.
- Preserve the existing oscilloscope, generator, multimeter, logic analyzer, LCR, counter, thermal, tester, and Bode workflows.

### 5. Complete academy and mission coverage

- Turn each behavioral pathway into explanations, demonstrations, practical tasks, assessments, feedback, and persisted actual task completion.
- Add the missing Arduino sensor, LCD, jumper, orientation, and PC startup missions with variants and evidence-led workflows.
- Never pass a mission while any required fault remains.

## Verification and release discipline

Run the following from the repository root after each completed slice:

```bash
npm run typecheck
npm test -- --reporter=dot
npm run build
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/tmp/chromium LD_LIBRARY_PATH=/tmp/al2023/lib npm run test:browser -- --workers=1
npm run release:windows
unzip -t release/Electronics-Master-Lab-1.1.0-windows.zip
```

The Chromium override is sandbox-specific. Normal development and CI use the Playwright-installed browser. The `release:windows` command also runs the production build and package script. Inspect screenshots after visual changes and test the exact packaged HTML offline where supported.

Do not claim remote CI, physical Windows launcher execution, real-hardware validation, or manufacturer-specific accuracy without executing and recording those checks separately.

## Resume instructions

If a tool-call limit interrupts this work:

1. Stay on `arena/a6221a08-electronicv1`; do not create or switch branches and do not push unless explicitly requested.
2. Run `git status --short` and inspect `docs/PROFESSIONAL_LAB_COVERAGE.md` for unfinished items.
3. Preserve the existing Workshop, Free bench, solver, saved-project format, and schema-1 full-lab backup.
4. Resume with the next unchecked slice above. Keep planned catalogue entries labelled **P** until their interactive behavior and tests exist.
5. Re-run focused tests after edits, then the full unit/browser/build/package checks before committing completed work.
6. The new board storage key is `eml:professional-breadboard-v1`; existing project and backup formats must remain compatible.
