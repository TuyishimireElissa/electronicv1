# Professional laboratory request coverage checklist

Status legend: **F** = functional existing solver/instrument workflow; **B** = explicit behavioral/educational interaction; **P** = planned catalogue/reference only. “Existing” in a note means the original project already provided the workflow. No **P** item is marked complete.

## Tool cabinet

| Requested item | Status | Interactive coverage and honest limitation |
| --- | --- | --- |
| 31-in-1 screwdriver set | B | Virtual bit/screw matching; no torque or fastener wear model. |
| 115-in-1 precision screwdriver set | B | Precision bit selection and enclosure opening; no physical torque model. |
| Clamp / helping hands | B | Virtual board clamping state only. |
| DT-830B-style multimeter | F | Existing solver-backed meter plus breadboard probe modes; educational, not a calibrated manufacturer model. |
| 24 MHz 8-channel USB logic analyzer | B | Existing logic transitions/CSV; current display is four educational channels, not a validated 24 MHz eight-channel instrument. |
| ESD-15 tweezers | B | Virtual pick/place and LED replacement; no grip/damage physics. |
| Soldering iron | B | Existing joint reflow/replacement workflow; no heat-transfer or fume physics. |
| 0.8 mm solder | B | Solder-feed selection for the virtual joint workflow; no alloy/mass model. |
| Desoldering pump | B | Discrete joint removal/restoration; no molten-solder fluid dynamics. |
| KADA 878D++ rework station | B | Generic temperature/joint controls; not a validated KADA thermal model. |
| 8586 rework/soldering station | B | Generic hot-air/soldering controls; no airflow or convection model. |
| ESD mat and wrist strap | B | Visible safety interlock only; not physical ESD certification. |
| Heat-resistant mat | B | Virtual protected work surface; no heat-resistance certification. |
| Fume extractor | B | Simulated fan/fume indicator; not measured air quality. |
| Inspection microscope | B | Magnifies the actual simplified vector representation; not an optical inspection model. |

## Breadboards and wiring

| Requested item | Status | Interactive coverage and honest limitation |
| --- | --- | --- |
| 830-point breadboard | B | Exactly 830 holes, real row/rail net identities, solver translation, placement, probes, and tests. Rails are documented continuous educational rails. |
| 400-point breadboard | B | Exactly 400 holes with the same net model and solver translation. |
| MB102 3.3 V / 5 V power module | P | Catalogue reference only; exact variant and regulator behavior are not implemented. |
| Male-to-male jumper wires | P | Generic board jumper interaction exists, but this exact catalogue variant is not separately claimed. |
| Male-to-female jumper wires | P | Catalogue reference only; connector-specific geometry is not implemented. |

## Components

All entries below have catalogue guidance, but their full component-specific interactive models are **P** unless the existing solver already supports the generic type. Generic breadboard parts are not represented as validated manufacturer parts.

| Requested item | Status | Model / limitation |
| --- | --- | --- |
| Jumper and DC connectors | P | Generic two-terminal board jumper works; exact connector variants and pinouts remain planned. |
| Arduino component kit | P | Kit grouping only; individual supported parts are tracked separately. |
| SN74LS00N | P | Existing generic NAND solver type is available in Circuit Studio; exact IC pinout/package exercise is planned. |
| CD4049 | P | Catalogue reference; exact IC behavior/pinout exercise is planned. |
| 2N2222A | P | Existing generic NPN model; exact manufacturer parameters are not claimed. |
| 2N3904 | P | Existing generic NPN model; exact manufacturer parameters are not claimed. |
| TIP122 | P | Catalogue reference for Darlington motor exercises; no validated TIP122 model. |
| IRF3710 | P | Catalogue reference for power switching; no validated IRF3710 model. |
| 7809 | P | Existing generic regulator/zener circuits can support experiments; exact 7809 exercise is planned. |
| L7805 | P | Existing generic regulator/zener circuits can support experiments; exact L7805 exercise is planned. |
| 5.1 V Zener | B | Existing solver Zener model with educational 5.1 V default and limitations. |
| 100 µF / 16 V capacitor | P | Existing generic capacitor solver; exact electrolytic variant/ratings exercise is planned. |
| 5528 LDR | B | Generic breadboard thermistor/LDR behavioral model; not a calibrated 5528 curve. |
| 5 V buzzer | P | Existing generic speaker/load model; exact active buzzer exercise is planned. |
| Push buttons | B | Breadboard momentary switch and firmware input examples. |
| Magnet wire | P | Catalogue reference only. |
| Heat-shrink | P | Catalogue reference only. |

## Embedded boards and firmware

| Requested item | Status | Interactive coverage and honest limitation |
| --- | --- | --- |
| Arduino Uno R3 | B | Restricted behavioral firmware interpreter, pin map, GPIO/analog/PWM/serial/interrupts; not AVR binary emulation. |
| Arduino Nano | P | Catalogue/pin-map reference only. |
| Arduino Mega 2560 | P | Catalogue/pin-map reference only. |
| Arduino Leonardo | P | Catalogue/pin-map reference only. |
| Arduino Micro | P | Catalogue/pin-map reference only. |
| Arduino starter kit | P | Kit reference only. |
| 30-experiment Arduino kit | P | Exercise catalogue only; no 30 prebuilt firmware models claimed. |
| Arduino TinyML kit | P | No TinyML runtime claimed. |
| ESP32 development board | P | Generic 3.3 V board reference; no ESP32 firmware/peripheral emulation claimed. |
| WeMos D1 | P | Generic ESP8266 reference only. |
| NodeMCU V3 | P | Generic NodeMCU reference only. |
| CP2102 module | P | UART bridge reference only. |
| ATmega328P-PU | P | Standalone microcontroller reference only. |
| Ethernet shield | P | Network peripheral reference only. |
| USB-host shield | P | USB peripheral reference only. |
| MCP2515 CAN | P | CAN peripheral reference only. |

The Uno code editor and serial monitor are real interactions. Other boards are not silently mapped to the Uno model.

## Sensors, displays, motors, and external modules

| Requested item | Status | Interactive coverage and honest limitation |
| --- | --- | --- |
| HC-SR04 | B | User-controlled distance channel and HC-SR04-style firmware serial example; no ultrasonic/RF physics or calibration. |
| HC-SR501 | P | Motion input exists for interrupt training, but a dedicated HC-SR501 module model is not claimed. |
| Barometric pressure sensor | P | Pressure control is present for future work; no sensor transfer function/display yet. |
| DHT11 | B | Temperature/humidity controls drive analog channels and controller-generated serial output; not calibrated DHT11 data. |
| DS3231 RTC | P | Catalogue peripheral reference only. |
| 16×2 I2C LCD | P | No interactive display yet. |
| 1.3-inch OLED | P | No interactive display yet. |
| TM1637 | P | No interactive display yet. |
| 4×5 keypad | P | Catalogue reference only. |
| 13.56 MHz RFID | P | No RF/tag simulation claimed. |
| SIM800L | P | No external cellular service; any future data must be explicitly simulated. |
| Micro SD | P | No file-system peripheral model yet. |
| 1 kg load cell / HX711 | P | Load control exists for a future analog channel; no HX711 model yet. |
| L298N | P | Existing generic motor load is not a validated L298N driver model. |
| 3 V DC motor | B | Generic resistive motor solver model; mechanical dynamics are not modeled. |
| MG995 servo | P | No servo dynamics/control model yet. |
| 24 V DC motor | P | Catalogue high-voltage training reference only; simulation is required for any future model. |
| 2WD chassis | P | Catalogue reference only. |
| 4WD chassis | P | Catalogue reference only. |
| 37-in-1 sensor kit | P | Kit grouping only; individual modules retain their own statuses. |

## Power electronics

| Requested item | Status | Interactive coverage and honest limitation |
| --- | --- | --- |
| 12 V / 2 A adapter | P | Catalogue reference only. |
| Buck converter | P | No converter efficiency/load/temperature model yet. |
| XL6009 boost converter | P | No converter efficiency/load/temperature model yet. |
| Eight-AA holder | P | Catalogue reference only. |
| TP4056 | P | Charging simplification and diagnostics are planned; no damaged-battery qualification. |
| Three-slot 18650 holder | P | Catalogue reference only. |
| Isolated current-limited bench supply | F | Existing educational DC source/current limit; not a certified physical isolation or mains-training qualification. |

## Computer repair and server hardware

| Requested item | Status | Interactive coverage and honest limitation |
| --- | --- | --- |
| Desktop motherboard | P | Assembly/compatibility exercise planned. |
| CPU | P | Compatibility exercise planned. |
| CPU cooler | P | Assembly exercise planned. |
| RAM | P | Compatibility exercise planned. |
| SSD | P | Storage installation exercise planned. |
| PSU training model | P | Low-voltage training reference only; no hazardous PSU work. |
| PC case | P | Assembly/disassembly exercise planned. |
| Motherboard mounting hardware | P | Mounting exercise planned. |
| Computer cables | P | Connector identification exercise planned. |
| Graphics card | P | Compatibility exercise planned. |
| Server hardware | P | Identification exercise planned. |
| Server racks | P | Rack-layout exercise planned. |
| Rack accessories | P | Installation exercise planned. |
| PC PSU tester | P | Simulated diagnostics planned; no physical PSU qualification. |
| PC diagnostic / boot-state tools | P | POST/boot-state feedback is not implemented. |

## Connectivity and cable construction

| Requested item | Status | Interactive coverage and honest limitation |
| --- | --- | --- |
| RJ45 crimping tool | P | Identification/assembly exercise planned. |
| Network cable tester | P | Continuity/wire-map exercise planned. |
| Punch-down tool | P | Termination exercise planned. |
| Ethernet training cables | P | Identification exercise planned. |
| RJ45 connectors | P | Cable-making exercise planned. |
| Managed switch | P | Port indicator exercise planned. |
| Router | P | Port/link exercise planned. |

## Measurement bench

| Requested item | Status | Interactive coverage and honest limitation |
| --- | --- | --- |
| Multimeter with probes/modes/warnings | F | Solver-backed voltage, current, resistance, continuity, and diode measurements. |
| Oscilloscope | F | Existing channels, triggering, scales, cursors, measurements, and finite-timestep sampling guide. |
| Logic analyzer transitions | F | Existing thresholded transient transitions and CSV; not the requested eight-channel/24 MHz variant. |
| Function generator | F | Existing idealized waveform source. |
| DC supply | F | Existing educational source/current limit. |
| Inspection microscope | B | Simplified vector magnification. |
| Component tester | F | Existing copied-circuit educational tests; not manufacturer validation. |

## Visual, career, and free-lab requirements

| Requested capability | Status | Coverage / boundary |
| --- | --- | --- |
| Workshop default | Existing | Original Workshop route remains the initial route. |
| Original 2.5D/3D workbench | Existing / partial | Existing simplified 2.5D scene; not claimed as a full 3D engineering renderer. |
| Copper traces and workbench materials | Existing / B | Existing scene and new copper-colored board leads/surfaces. |
| Picking, rotation, zoom | Existing / B | Existing scene rotation/zoom and repair picking; new board provides picking and zoom, not board rotation. |
| Tool movement and probes/wires | Existing / B | Existing repair tools and schematic wiring; new breadboard placement/probes/jumpers. |
| Solder inspection/replacement animation | Existing / partial | Existing repair station workflow; the new LED panel has state feedback but no dedicated new animation. |
| Optional sound | Existing | Existing locally synthesized workshop cues and firmware sound toggle. |
| Orders, upgrades, XP | Existing / B | Existing career orders/upgrades; new verified LED repair awards 150 XP once per mission run. |
| Free laboratory mode | Existing / B | Original Free bench and new offline Virtual lab are available. |

## Academy pathway coverage

The original Academy has eight complete lesson pathways. This professional map makes the requested 12 subjects explicit without changing legacy progress.

| Pathway | Status | Completion evidence |
| --- | --- | --- |
| Basic electronics | Existing | Existing lessons, demonstrations, experiments, measurements, and assessments. |
| Breadboard construction | B | Connected-hole board, solver measurements, LED evidence; exercises are browser-tested. |
| Multimeter operation | Existing / B | Existing Academy plus breadboard meter workflows. |
| Soldering/desoldering | B | Existing repair station plus guided LED replacement/verification. |
| Arduino programming | B | Behavioral firmware exercises checked against live state; not binary emulation. |
| ESP32/embedded | P | Catalogue/pin-map reference only. |
| Sensors/displays | B / P | DHT11-style and HC-SR04-style inputs work; displays and remaining modules are planned. |
| Motor control | P | Generic motor solver exists, but the requested interactive pathway is planned. |
| Power electronics | P | Existing bench source only; converters/chargers and pathway assessment are planned. |
| Computer repair | P | Catalogue reference only; PC assembly/POST exercises are planned. |
| Cable construction | P | Catalogue reference only. |
| Advanced diagnosis | Existing | Existing solver-backed repair missions and verification. |

## Repair mission coverage

| Requested fault family | Status | Evidence / workflow |
| --- | --- | --- |
| Mouse | Existing | Indicator LED and scroll-indicator missions with measurements and verification. |
| Speaker | Existing | No-sound and low-volume variants. |
| LED | Existing / B | Existing LED missions plus new breadboard open-LED mission. |
| Regulator | Existing | Low-voltage Zener regulation faults. |
| Keyboard | Existing | Backlight and logic faults. |
| Arduino sensor | P | Existing temperature-module mission is not relabelled as a complete Arduino sensor mission. |
| LCD | P | No LCD repair mission yet. |
| Motor | Existing | Winding and enable-switch faults. |
| Jumper | P | Board jumpers work, but a dedicated jumper-fault mission is planned. |
| Orientation | B / P | Pin orientation and swapping work; a dedicated orientation mission is planned. |
| PC startup | P | No POST/boot-state mission yet. |

## References and physical validation

The catalogue's model-reference field identifies existing solver/instrument implementations or says that an exact manufacturer datasheet/variant must be confirmed. It does not fabricate manufacturer specifications or citations. Real hardware validation, physical Windows execution, remote CI, and calibrated instrument verification remain separate from local browser tests.
