# Professional laboratory request coverage checklist

This checklist is generated from `src/lab/catalogue.ts`; the catalogue test enforces the entry count, unique IDs, status totals, and verification metadata. Status legend: **F** = functional existing solver/instrument workflow; **B** = explicit behavioral/educational interaction; **P** = planned catalogue/reference only. A planned entry is never represented as an interactive completion.

Audited total: **111 entries — 8 functional, 42 behavioral, 61 planned**. Generic solver support is not promoted to a manufacturer-specific model. Each non-planned row names concrete unit/browser evidence; planned rows are catalogue-only.

## Implemented workflows

- Connected 830- and 400-point breadboards with hole nets, placement, probes, solver translation, and separate persistence.
- Restricted C-like firmware interpreter with eight declared board profiles, GPIO/PWM/analog aliases, ADC saturation, serial output, and input interrupts; it does not execute compiled AVR/ESP32 firmware.
- Arduino Uno rework mission with PH1/115-in-1 selection, isolation and safety interlocks, microscope evidence, solver-backed meter readings, desoldering, tweezers placement, solder feed/temperature checks, and fresh verification.
- Eight educational logic-analyzer channels with thresholded transient signals and CSV export; no validated 24 MHz hardware sample rate is claimed.
- Component drills for selected peripherals, solver-backed DC motor/driver behavior, MB102/buck/boost equations, generic PC compatibility/POST, and RJ45 continuity/wire-map repair.
- Existing multimeter, oscilloscope, function generator, bench supply, LCR meter, frequency counter, thermal estimate, component tester, and Bode plot remain available. Current limiting uses a bounded solver search; physical isolation is not claimed.

## Item-by-item audit

### Tool cabinet (15)

| Entry | Status | Actual coverage and limitation | Verification |
| --- | --- | --- | --- |
| 31-in-1 screwdriver set | B | Select the 31-in-1 set and exercise bit matching; the mission rejects it for the PH1 enclosure screw. Limitation: Simplified selection and mission rejection only; screw removal/refitting is not a complete 31-in-1 workflow and no torque, stripping, or real-fastener model is claimed. | src/lab/rework.test.ts and tests/browser/rework.spec.ts (tool state, interlocks, and solver workflow) |
| 115-in-1 precision screwdriver set | B | Handle small precision fasteners in device repair training. Limitation: No physical torque, wear, or fastener manufacturing model. | src/lab/rework.test.ts and tests/browser/rework.spec.ts (tool state, interlocks, and solver workflow) |
| Electronics clamp and helping hands | B | Toggle a virtual helping-hands clamp required by the rework safety interlock. Limitation: No mechanical stability, grip, or physics simulation. | src/lab/rework.test.ts and tests/browser/rework.spec.ts (tool state, interlocks, and solver workflow) |
| DT-830B-style digital multimeter | F | Measure solver-backed DC voltage/current, resistance, continuity, and diode behavior in the rework mission and existing instrument bench. Limitation: Ideal probes and educational uncertainty; not a manufacturer-specific meter model or calibrated AC meter. | src/lab/rework.test.ts and tests/browser/rework.spec.ts (solver readings and OL evidence) |
| 8-channel logic analyzer (24 MHz hardware label unvalidated) | B | Capture thresholded digital transitions from available transient-circuit signals and export them as CSV. Limitation: Educational display and CSV only. The original 24 MHz hardware label is not a validated sample-rate, bandwidth, or manufacturer claim; no controller-specific capture is claimed. | tests/browser/instruments.spec.ts (eight-channel initialization and thresholded CSV contents) |
| ESD-15 precision tweezers | B | Select tweezers and place a known-good replacement J2 link after the mission joint is desoldered. Limitation: No general component picker, grip force, or component-damage model. | src/lab/rework.test.ts and tests/browser/rework.spec.ts (tool state, interlocks, and solver workflow) |
| Electric soldering iron | B | Reflow the replacement J2 joint after placement and the mission safety checks; existing repair missions also support joint reflow. Limitation: No heat transfer, solder alloy, or general component-installation physics. | src/lab/rework.test.ts and tests/browser/rework.spec.ts (tool state, interlocks, and solver workflow) |
| 0.8 mm solder wire | B | Provide the required solder-feed selection for the virtual J2 joint-reflow workflow. Limitation: No solder mass, alloy, or wetting physics. | src/lab/rework.test.ts and tests/browser/rework.spec.ts (tool state, interlocks, and solver workflow) |
| Desoldering pump | B | Remove the mission J2 link after diagnosis and the safety interlocks; place a separate replacement with tweezers. Limitation: Connection removal is discrete; no molten-solder fluid dynamics or general joint restoration. | src/lab/rework.test.ts and tests/browser/rework.spec.ts (tool state, interlocks, and solver workflow) |
| KADA 878D++ rework station | P | Exact station variant and hot-air/temperature workflow are not implemented; the generic soldering-iron mission is tracked separately. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| 8586 hot-air and soldering station | P | Exact hot-air station variant and airflow/temperature workflow are not implemented; no station-specific behavior is claimed. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| ESD mat and wrist strap | B | Enable a visible ESD-safe workstate and soldering interlock. Limitation: A training interlock only; it does not certify physical ESD protection. | src/lab/rework.test.ts and tests/browser/rework.spec.ts (tool state, interlocks, and solver workflow) |
| Heat-resistant work mat | B | Toggle the virtual heat-mat checklist item required before mission desoldering and soldering. Limitation: No tool-placement, heat-transfer, or heat-resistance certification model. | src/lab/rework.test.ts and tests/browser/rework.spec.ts (tool state, interlocks, and solver workflow) |
| Fume extractor | B | Toggle the virtual extraction checklist item required before mission desoldering and soldering. Limitation: No fan, airflow, fume, or air-quality measurement model. | src/lab/rework.test.ts and tests/browser/rework.spec.ts (tool state, interlocks, and solver workflow) |
| Inspection microscope | B | Select the microscope tool and inspect the mission J2 joint and LED orientation. Limitation: No zoom control, optical magnification, or manufacturer inspection model. | src/lab/rework.test.ts and tests/browser/rework.spec.ts (tool state, interlocks, and solver workflow) |

### Breadboards and wiring (5)

| Entry | Status | Actual coverage and limitation | Verification |
| --- | --- | --- | --- |
| 830-point breadboard | B | Build circuits with real internal row and rail connections. Limitation: Simplified continuous rails and terminal geometry; not a manufacturing drawing. | src/lab/breadboard.test.ts and tests/browser/professional-lab.spec.ts (hole nets, placement, and measurements) |
| 400-point breadboard | B | Build smaller circuits with actual internal connections. Limitation: Simplified continuous rails and terminal geometry. | src/lab/breadboard.test.ts and tests/browser/professional-lab.spec.ts (hole nets, placement, and measurements) |
| MB102-style 3.3 V / 5 V breadboard power module | B | Explore input headroom and a simplified regulated-output exercise. Limitation: Generic MB102-style behavioral transfer only; not a validated MB102, regulator IC, thermal, or physical breadboard-power model. | src/lab/models.test.ts and tests/browser/component-drills.spec.ts (MB102 headroom and load-current equation) |
| Male-to-male jumper wires | P | Virtual Male-to-male jumper wires catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Male-to-female jumper wires | P | Virtual Male-to-female jumper wires catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |

### Components (17)

| Entry | Status | Actual coverage and limitation | Verification |
| --- | --- | --- | --- |
| DC connectors and sockets | P | Jumper and DC power connectors for breadboard and development-board circuits. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| General Arduino component kit | P | Starter components for Arduino learning projects. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| SN74LS00N NAND IC | P | Quad two-input NAND logic for digital circuit experiments. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| CD4049 logic IC | P | Inverting buffer IC for digital experiments. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| 2N2222A transistor | P | Small-signal NPN transistor for switching exercises. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| 2N3904 transistor | P | Small-signal NPN transistor for switching exercises. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| TIP122 Darlington transistor | P | Darlington transistor for educational motor-driver circuits. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| IRF3710 MOSFET | P | Power MOSFET for educational switching circuits. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| 7809 regulator | P | Educational 9 V regulator circuit. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| L7805 regulator | P | Educational 5 V regulator circuit. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| 5.1 V Zener diode | P | 5.1 V Zener diode for regulator and protection exercises. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| 100 µF 16 V electrolytic capacitor | P | Electrolytic capacitor with polarity and voltage-rating guidance. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| 5528 LDR | P | Light-dependent resistor for light-sensor circuits. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| 5 V active buzzer | P | 5 V buzzer for audible indication. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Push buttons | P | Momentary switch for controller and breadboard inputs. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Magnet wire | P | Insulated wire for coil and motor exercises. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Heat-shrink tubing | P | Insulation and strain relief for cable-repair exercises. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |

### Embedded boards and firmware (16)

| Entry | Status | Actual coverage and limitation | Verification |
| --- | --- | --- | --- |
| Arduino Uno R3 | B | Arduino Uno R3 virtual development-board training. ATmega328P behavioral pin map. Limitation: Behavioral D0–D13/A0–A5 subset only; no AVR binary emulation, validated ATmega328P electrical model, or full analog-as-digital header map. Arduino UNO R3 documentation and A000066 full pinout: https://docs.arduino.cc/hardware/uno-rev3/ and https://docs.arduino.cc/resources/pinouts/A000066-full-pinout.pdf; ATmega328P datasheet DS40002061. | src/lab/boards.test.ts and src/lab/firmware.test.ts (all declared profiles, aliases, ADC limits, and rejected pins) |
| Arduino Nano | B | Arduino Nano virtual development-board training. Compact Arduino-compatible behavioral pin map. Limitation: Behavioral D0–D19/A0–A7 map only; no Nano variant identification, AVR binary emulation, or validated electrical model. Exact board revision must be confirmed. Arduino classic Nano documentation and A000005 full pinout: https://docs.arduino.cc/hardware/nano/ and https://docs.arduino.cc/resources/pinouts/A000005-full-pinout.pdf. | src/lab/boards.test.ts and src/lab/firmware.test.ts (all declared profiles, aliases, ADC limits, and rejected pins) |
| Arduino Mega 2560 | B | Arduino Mega 2560 virtual development-board training. Expanded GPIO behavioral pin map. Limitation: Behavioral D0–D53/A0–A15 map and interpreter only; no AVR binary emulation, timer-peripheral fidelity, or hardware validation. Arduino Mega 2560 Rev3 documentation and A000067 full pinout: https://docs.arduino.cc/hardware/mega-2560/ and https://docs.arduino.cc/resources/pinouts/A000067-full-pinout.pdf. | src/lab/boards.test.ts and src/lab/firmware.test.ts (all declared profiles, aliases, ADC limits, and rejected pins) |
| Arduino Leonardo | B | Arduino Leonardo virtual development-board training. USB/native-pin behavioral map. Limitation: Behavioral D0–D13/D18–D23 and A0–A11 map; no native USB, ATmega32U4, or vendor peripheral emulation. A6–A11 share physical digital pins and are not independent headers. Arduino Leonardo documentation and A000057 full pinout: https://docs.arduino.cc/hardware/leonardo/ and https://docs.arduino.cc/resources/pinouts/A000057-full-pinout.pdf. | src/lab/boards.test.ts and src/lab/firmware.test.ts (all declared profiles, aliases, ADC limits, and rejected pins) |
| Arduino Micro | B | Arduino Micro virtual development-board training. Compact USB/native-pin behavioral map. Limitation: Behavioral D0–D13/D18–D23 and A0–A11 map; no native USB or ATmega32U4 emulation. Exact board revision must be confirmed; shared analog/digital pins are not independent headers. Arduino Micro documentation and A000053 full pinout: https://docs.arduino.cc/hardware/micro/ and https://docs.arduino.cc/resources/pinouts/A000053-full-pinout.pdf. | src/lab/boards.test.ts and src/lab/firmware.test.ts (all declared profiles, aliases, ADC limits, and rejected pins) |
| Arduino starter kit | P | Arduino starter kit virtual development-board training. Board plus generic starter components. Limitation: Catalogue placeholder; no firmware execution or board-specific peripheral simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| 30-experiment Arduino training kit | P | 30-experiment Arduino training kit virtual development-board training. Exercise catalogue; no 30 prebuilt firmware models claimed. Limitation: Catalogue placeholder; no firmware execution or board-specific peripheral simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Arduino TinyML training kit | P | Arduino TinyML training kit virtual development-board training. Exercise catalogue; no TinyML runtime claimed. Limitation: Catalogue placeholder; no firmware execution or board-specific peripheral simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| ESP32 development board | B | ESP32 development board virtual development-board training. Generic 3.3 V ESP32 behavioral map. Limitation: No ESP32 binary, Wi-Fi/Bluetooth, ADC calibration, or peripheral emulation. A0–A7 are behavioral ADC aliases, not claimed physical GPIO/header numbers; use the official DevKitC header map for hardware. Espressif ESP32-DevKitC user guide: https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32/esp32-devkitc/user_guide.html; ESP32-WROOM-32E datasheet: https://www.espressif.com/sites/default/files/documentation/esp32-wroom-32e_esp32-wroom-32ue_datasheet_en.pdf. | src/lab/boards.test.ts and src/lab/firmware.test.ts (all declared profiles, aliases, ADC limits, and rejected pins) |
| WeMos D1 ESP8266 | B | WeMos D1 ESP8266 virtual development-board training. Generic ESP8266 behavioral map. Limitation: Behavioral D0–D8/TX/RX labels and raw-GPIO aliases only; D0 has no interrupt/PWM in this subset and A0 is the sole analog input. No ESP8266 binary, Wi-Fi, boot/strap, or calibrated ADC model; shared environmental aliases are not independent sensors. WEMOS D1 mini documentation: https://github.com/wemos/docs/blob/master/docs/en/d1/d1_mini_pro.rst; Espressif ESP8266EX datasheet: https://www.espressif.com/sites/default/files/documentation/0a-esp8266ex_datasheet_en.pdf. Exact board revision must be confirmed. | src/lab/boards.test.ts and src/lab/firmware.test.ts (all declared profiles, aliases, ADC limits, and rejected pins) |
| ESP8266 NodeMCU V3 | B | ESP8266 NodeMCU V3 virtual development-board training. Generic NodeMCU behavioral map. Limitation: Behavioral D0–D8/TX/RX labels and raw-GPIO aliases only; D0 has no interrupt/PWM in this subset and A0 is the sole analog input. No ESP8266 binary, Wi-Fi, boot/strap, or calibrated ADC model; environmental aliases are not independent physical channels. NodeMCU v3 common silkscreen reference: https://www.hardwarebook.info/NodeMCU_v3 (not a manufacturer datasheet); Espressif ESP8266EX datasheet: https://www.espressif.com/sites/default/files/documentation/0a-esp8266ex_datasheet_en.pdf. Exact board revision and schematic must be confirmed. | src/lab/boards.test.ts and src/lab/firmware.test.ts (all declared profiles, aliases, ADC limits, and rejected pins) |
| CP2102 USB-to-TTL module | P | CP2102 USB-to-TTL module virtual development-board training. UART bridge behavioural model. Limitation: Catalogue placeholder; no firmware execution or board-specific peripheral simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| ATmega328P-PU | P | ATmega328P-PU virtual development-board training. Standalone microcontroller behavioural model. Limitation: Catalogue placeholder; no firmware execution or board-specific peripheral simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Arduino Ethernet shield | P | Arduino Ethernet shield virtual development-board training. Network peripheral catalogue model. Limitation: Catalogue placeholder; no firmware execution or board-specific peripheral simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Arduino USB host shield | P | Arduino USB host shield virtual development-board training. USB peripheral catalogue model. Limitation: Catalogue placeholder; no firmware execution or board-specific peripheral simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| MCP2515 CAN module | P | MCP2515 CAN module virtual development-board training. CAN peripheral catalogue model. Limitation: Catalogue placeholder; no firmware execution or board-specific peripheral simulation is claimed. | Catalogue audit only; no interactive completion claimed. |

### Sensors, displays, motors, and external modules (20)

| Entry | Status | Actual coverage and limitation | Verification |
| --- | --- | --- | --- |
| HC-SR04 ultrasonic sensor | B | HC-SR04 ultrasonic sensor: Distance based on a virtual environmental distance control. Limitation: Behavioral environmental model, not a calibrated sensor or RF/ultrasonic physics model. No vendor protocol or external service is claimed. | src/lab/firmware.test.ts (environmental distance input and serial readout) |
| HC-SR501 PIR motion sensor | B | HC-SR501 PIR motion sensor: Motion state based on a virtual occupancy control. Limitation: Explicit educational model only. No calibrated sensor, RF/ultrasonic physics, vendor protocol, external service, physical card, or manufacturer-specific motor/driver fidelity is claimed. | src/lab/models.test.ts and tests/browser/component-drills.spec.ts (peripheral state and numerical readouts) |
| Digital barometric pressure sensor | P | Digital barometric pressure sensor: Catalogue reference only; no interactive pressure input or sensor transfer function. Limitation: Catalogue placeholder; no interactive sensor, display, motor, or peripheral simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| DHT11 temperature and humidity sensor | B | DHT11 temperature and humidity sensor: Temperature and humidity based on environmental controls. Limitation: Behavioral environmental model, not a calibrated sensor or RF/ultrasonic physics model. No vendor protocol or external service is claimed. | src/lab/firmware.test.ts (temperature/humidity input and serial readout) |
| DS3231 RTC | B | DS3231 RTC: Virtual real-time clock peripheral. Limitation: Explicit educational model only. No calibrated sensor, RF/ultrasonic physics, vendor protocol, external service, physical card, or manufacturer-specific motor/driver fidelity is claimed. | src/lab/models.test.ts and tests/browser/component-drills.spec.ts (peripheral state and numerical readouts) |
| 16×2 I2C LCD | B | 16×2 I2C LCD: Controller-generated text display. Limitation: Explicit educational model only. No calibrated sensor, RF/ultrasonic physics, vendor protocol, external service, physical card, or manufacturer-specific motor/driver fidelity is claimed. | src/lab/models.test.ts and tests/browser/component-drills.spec.ts (peripheral state and numerical readouts) |
| 1.3-inch OLED display | B | 1.3-inch OLED display: Controller-generated graphics/text display. Limitation: Explicit educational model only. No calibrated sensor, RF/ultrasonic physics, vendor protocol, external service, physical card, or manufacturer-specific motor/driver fidelity is claimed. | src/lab/models.test.ts and tests/browser/component-drills.spec.ts (peripheral state and numerical readouts) |
| TM1637 four-digit display | B | TM1637 four-digit display: Controller-generated numeric display. Limitation: Explicit educational model only. No calibrated sensor, RF/ultrasonic physics, vendor protocol, external service, physical card, or manufacturer-specific motor/driver fidelity is claimed. | src/lab/models.test.ts and tests/browser/component-drills.spec.ts (peripheral state and numerical readouts) |
| 4×5 matrix keypad | B | 4×5 matrix keypad: Virtual keypad input matrix. Limitation: Explicit educational model only. No calibrated sensor, RF/ultrasonic physics, vendor protocol, external service, physical card, or manufacturer-specific motor/driver fidelity is claimed. | src/lab/models.test.ts and tests/browser/component-drills.spec.ts (peripheral state and numerical readouts) |
| 13.56 MHz RFID reader | B | 13.56 MHz RFID reader: Simulated tag identification without RF hardware. Limitation: Explicit educational model only. No calibrated sensor, RF/ultrasonic physics, vendor protocol, external service, physical card, or manufacturer-specific motor/driver fidelity is claimed. | src/lab/models.test.ts and tests/browser/component-drills.spec.ts (peripheral state and numerical readouts) |
| SIM800L GSM module | B | SIM800L GSM module: Simulated cellular data; no external service. Limitation: Explicit educational model only. No calibrated sensor, RF/ultrasonic physics, vendor protocol, external service, physical card, or manufacturer-specific motor/driver fidelity is claimed. | src/lab/models.test.ts and tests/browser/component-drills.spec.ts (peripheral state and numerical readouts) |
| Micro SD module | B | Micro SD module: Simulated file storage. Limitation: Explicit educational model only. No calibrated sensor, RF/ultrasonic physics, vendor protocol, external service, physical card, or manufacturer-specific motor/driver fidelity is claimed. | src/lab/models.test.ts and tests/browser/component-drills.spec.ts (peripheral state and numerical readouts) |
| 1 kg load cell with HX711 | B | 1 kg load cell with HX711: Weight based on a virtual load control. Limitation: Explicit educational model only. No calibrated sensor, RF/ultrasonic physics, vendor protocol, external service, physical card, or manufacturer-specific motor/driver fidelity is claimed. | src/lab/models.test.ts and tests/browser/component-drills.spec.ts (peripheral state and numerical readouts) |
| Generic motor driver (L298N variant unvalidated) | B | Generic motor driver (L298N variant unvalidated): Generic enable/PWM control for a solver-backed DC motor; exact L298N behavior is planned. Limitation: Explicit educational model only. No calibrated sensor, RF/ultrasonic physics, vendor protocol, external service, physical card, or manufacturer-specific motor/driver fidelity is claimed. | src/lab/models.test.ts and tests/browser/component-drills.spec.ts (peripheral state and numerical readouts) |
| 3 V DC motor | B | 3 V DC motor: Virtual motor speed/load response. Limitation: Explicit educational model only. No calibrated sensor, RF/ultrasonic physics, vendor protocol, external service, physical card, or manufacturer-specific motor/driver fidelity is claimed. | src/lab/models.test.ts and tests/browser/component-drills.spec.ts (peripheral state and numerical readouts) |
| MG995 servo | P | MG995 servo: Virtual servo angle control. Limitation: Catalogue placeholder; no interactive sensor, display, motor, or peripheral simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| 24 V DC motor | B | 24 V DC motor: Virtual high-voltage motor exercise; simulation only. Limitation: Explicit educational model only. No calibrated sensor, RF/ultrasonic physics, vendor protocol, external service, physical card, or manufacturer-specific motor/driver fidelity is claimed. | src/lab/models.test.ts and tests/browser/component-drills.spec.ts (peripheral state and numerical readouts) |
| 4WD robot chassis | P | 4WD robot chassis: Virtual four-wheel robot model. Limitation: Catalogue placeholder; no interactive sensor, display, motor, or peripheral simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| 2WD robot chassis | P | 2WD robot chassis: Virtual two-wheel robot model. Limitation: Catalogue placeholder; no interactive sensor, display, motor, or peripheral simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| 37-in-1 sensor kit | P | 37-in-1 sensor kit: Catalogue grouping; individual models remain separately tracked. Limitation: Catalogue placeholder; no interactive sensor, display, motor, or peripheral simulation is claimed. | Catalogue audit only; no interactive completion claimed. |

### Power electronics (7)

| Entry | Status | Actual coverage and limitation | Verification |
| --- | --- | --- | --- |
| 12 V 2 A DC adapter | P | Virtual 12 V 2 A DC adapter catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Generic buck converter | B | Explore an open-loop educational voltage-reduction transfer. Limitation: Generic equation only; not an XL6009, manufacturer converter, thermal model, or regulated power design. | src/lab/models.test.ts (headroom, load, duty, efficiency, and power-balance equations) |
| XL6009-style boost converter | B | Explore an explicitly simplified educational voltage-increase transfer. Limitation: Generic XL6009-style label only; no validated XL6009 regulation, inductor, ripple, thermal, or manufacturer model. | src/lab/models.test.ts (headroom, load, duty, efficiency, and power-balance equations) |
| Eight-AA battery holder | P | Virtual Eight-AA battery holder catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| TP4056 charging module | P | Virtual TP4056 charging module catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Three-slot 18650 battery holder | P | Virtual Three-slot 18650 battery holder catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Educational current-limited DC bench supply | F | Provide a current-limited educational DC source with an output-enable control. Limitation: Idealized source and current limit; not a certified isolated physical supply or mains-training qualification. | src/sim/solver.test.ts, src/components/instruments/Sources.tsx, and tests/browser/instruments.spec.ts (real source/current-limit state; no isolation claim) |

### Computer repair and server hardware (16)

| Entry | Status | Actual coverage and limitation | Verification |
| --- | --- | --- | --- |
| Desktop motherboard | P | Virtual Desktop motherboard catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| CPU | P | Virtual CPU catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| CPU cooler | P | Virtual CPU cooler catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| RAM | P | Virtual RAM catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| SSD | P | Virtual SSD catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Power supply training model | P | Virtual Power supply training model catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| PC case | P | Virtual PC case catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| PC assembly compatibility bench | B | Select generic motherboard, CPU, memory, cooler, case, PSU, graphics, and storage options and receive compatibility feedback. Limitation: Compatibility rules are intentionally simplified. Individual component catalogue entries remain planned; no hardware boot, physical assembly, or PSU qualification is claimed. | src/lab/models.test.ts and tests/browser/component-drills.spec.ts (compatibility and simulated POST gate) |
| Motherboard mounting hardware | P | Virtual Motherboard mounting hardware catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Computer cables | P | Virtual Computer cables catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Graphics card | P | Virtual Graphics card catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Server hardware | P | Virtual Server hardware catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Server racks | P | Virtual Server racks catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Rack installation accessories | P | Virtual Rack installation accessories catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Computer PSU tester | P | Virtual Computer PSU tester catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| PC diagnostic instruments | P | Virtual PC diagnostic instruments catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |

### Connectivity and cable construction (8)

| Entry | Status | Actual coverage and limitation | Verification |
| --- | --- | --- | --- |
| RJ45 crimping tool | P | Virtual RJ45 crimping tool catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Network cable tester | P | Virtual Network cable tester catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Punch-down tool | P | Virtual Punch-down tool catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Ethernet training cables | P | Virtual Ethernet training cables catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| RJ45 continuity and wire-map repair drill | B | Inspect eight T568B-style wire destinations, open faults, and crimp state, then measure and repair the actual wire state. Limitation: Educational wire-map exercise only; no physical crimping, network link, or cable qualification. | src/lab/models.test.ts and tests/browser/component-drills.spec.ts (solver continuity and wire-state repair) |
| RJ45 connectors | P | Virtual RJ45 connectors catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Managed network switch hardware | P | Virtual Managed network switch hardware catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Router hardware | P | Virtual Router hardware catalogue module. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |

### Measurement bench (7)

| Entry | Status | Actual coverage and limitation | Verification |
| --- | --- | --- | --- |
| Digital multimeter | F | Place virtual probes and measure actual circuit behavior. Limitation: Idealized probes and educational uncertainty; not a calibrated instrument. | src/sim/measurements.test.ts and tests/browser/instruments.spec.ts |
| Oscilloscope | F | Inspect simulated waveforms with channels, triggering, scales, cursors, and measurements. Limitation: Idealized sampled signals; not a validated physical oscilloscope. | src/sim/scope.test.ts and tests/browser/instruments.spec.ts |
| Function generator | F | Generate simulated waveforms for circuit experiments. Limitation: Idealized signal source; not a calibrated arbitrary waveform generator. | src/sim/frequency.test.ts and tests/browser/instruments.spec.ts |
| Logic analyzer | F | Display thresholded digital transitions from transient solver data. Limitation: Educational analyzer only; the 24 MHz hardware sample-rate claim is withheld. | tests/browser/instruments.spec.ts (eight-channel initialization and thresholded CSV) |
| DC power supply | F | Set an educational DC source, output enable, and current limit. Limitation: Not a certified isolated physical bench supply. | tests/browser/instruments.spec.ts (bench supply controls and solver state) |
| Standalone inspection microscope instrument | P | No standalone microscope instrument panel is implemented; the Arduino rework mission microscope is tracked separately as behavioral. Limitation: Catalogue placeholder only; no interactive electrical or physical simulation is claimed. | Catalogue audit only; no interactive completion claimed. |
| Component tester | F | Run non-destructive educational component tests. Limitation: Plausible educational results are not manufacturer validation. | src/sim/measurements.test.ts and tests/browser/instruments.spec.ts |

## Academy pathway coverage

The original Academy retains its eight complete lesson pathways. The professional map below adds twelve subject areas; it does not change legacy progress or imply that every pathway is complete.

| Pathway | Status | Coverage note |
| --- | --- | --- |
| Basic electronics | Existing | Existing DC and measurement lessons can support this pathway. |
| Breadboard circuit construction | B | Connected 830/400-point hole models, solver measurements, placement, and browser-tested LED repair. |
| Multimeter operation | Existing | Existing solver-backed multimeter lessons. |
| Soldering and desoldering | B | Existing repair missions plus the Arduino J2 inspection, desoldering, replacement, solder, and verification workflow. |
| Arduino programming | B | Eight declared board profiles with behavioral firmware exercises; not compiled AVR/ESP32 binary emulation. |
| ESP32 and embedded electronics | B | ESP32 and ESP8266-style behavioral maps and pin validation; no binary, wireless, or vendor peripheral emulation. |
| Sensors and displays | B | Environmental inputs and selected peripheral readouts work; barometric, servo, chassis, and kit groupings remain planned. |
| Motor control | B | Generic solver-backed DC motor/driver drill; servo, chassis, and exact L298N behavior remain planned. |
| Power electronics | B | Educational converter equations and current-limited supply; no vendor, ripple, thermal, isolation, or mains qualification. |
| Computer assembly and repair | B | Generic compatibility/POST gate works; individual PC parts and physical assembly remain planned. |
| Cable construction | B | RJ45 wire-map and continuity drill works; physical crimping and network qualification remain planned. |
| Advanced circuit diagnosis | Existing | Existing repair missions and diagnosis tools. |

## Repair mission coverage

| Fault family | Status | Evidence / workflow |
| --- | --- | --- |
| Mouse | Existing | Indicator LED and scroll-indicator missions with measurements and verification. |
| Speaker | Existing | No-sound and low-volume variants. |
| LED | Existing / B | Existing LED missions plus breadboard open-LED and Arduino J2 repair workflows. |
| Regulator | Existing | Low-voltage Zener regulation faults. |
| Keyboard | Existing | Backlight and logic faults. |
| Arduino sensor | P | A dedicated complete Arduino sensor repair mission is not claimed; firmware and peripheral drills are separate. |
| LCD | P | No interactive 16×2 LCD repair mission yet. |
| Motor | Existing | Winding and enable-switch faults; the additional generic motor drill is behavioral. |
| Jumper | P | Breadboard jumpers work, but a dedicated jumper-fault mission is not claimed. |
| Orientation | B / P | Pin orientation and swapping work; a dedicated orientation mission is planned. |
| PC startup | B / P | Generic compatibility/POST gate works; no executed BIOS, full boot mission, or physical startup qualification. |

## References and physical validation

The catalogue model-reference field identifies existing solver/instrument implementations or asks for the exact manufacturer datasheet/variant. External links are references, not evidence of physical validation. Real hardware, calibrated instruments, physical Windows execution, remote CI, and certified electrical safety remain separate from local tests.

Use qualified supervision and suitable physical equipment for mains voltage, live power supplies, damaged batteries, soldering, ESD, PC/PSU disassembly, server/rack work, cable crimping, and actual sensor/RF/cellular/network behavior.
