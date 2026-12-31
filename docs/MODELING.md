# Electronics Master Lab modeling reference

Last reviewed: 2026-12-30. This document describes the educational models in
`src/sim/`; it is not a manufacturer datasheet or a certification-grade SPICE
reference.

The professional breadboard, isolated LED forward test, Arduino and thermal rework missions, behavioral firmware/profile models, and component drills are documented separately in [PROFESSIONAL_LAB.md](PROFESSIONAL_LAB.md). Their educational mappings and limitations are not manufacturer-specific sensor, AVR, ESP32, thermal-station, or calibrated-instrument models.

## Numerical validation contract

The tests in `src/sim/` compare solver output with independent equations or
declared experimental targets. `numericalError` in `src/sim/validation.ts`
reports absolute error, relative error when the target is nonzero, percentage
error, and whether the declared absolute tolerance was met. Academy displays
that report next to a freshly simulated reading. A documented target is never
used as a substitute for the solver result. The practical final assessment
runs the same experiments again at submission: an answer is compared with the
actual simulated value, while `passed` separately checks that the simulation
agrees with its documented reference. Unsupported or invalid experiments are
reported and are not scored. The timed divider challenge likewise derives its
target from a fresh divider simulation.

Run the focused checks with:

```bash
npm test -- --reporter=dot src/sim/devices.test.ts src/sim/thermal.test.ts src/sim/opamp-bandwidth.test.ts src/sim/opamp-slew.test.ts src/sim/intermittent.test.ts src/sim/experiments.test.ts
```

The full unit suite and production build are also run by CI. Browser workflows
are separate from Vitest and run serially through Playwright.

## Operational amplifier

### DC and transient boundary

The existing educational op-amp solves a high-gain differential stage with
input offset, input bias current, supply-rail headroom, and output saturation:

```text
Vout = clamp(A0 × (V+ − V− + Voffset), V− + headroom, V+ − headroom)
```

The DC operating point and small-signal AC response are deliberately unchanged
by the optional AC pole. Transient analysis can additionally limit the output
change from the preceding solved sample:

```text
desired = clamp(A0 × (V+ − V− + Voffset), V− + headroom, V+ − headroom)
Vout(t) = previousVout + clamp(desired − previousVout, −SR·Δt, +SR·Δt)
```

`SR` is the op-amp `slewRate` parameter in V/s; its default is zero, meaning
ideal/no slew limiting. The limit is applied only in transient mode, after the
rail clamp, and the previous output is carried between solved timesteps. The
regression in `src/sim/opamp-slew.test.ts` checks a `10 V/s` ramp against
`ΔV = SR·Δt` and verifies that DC and the default ideal model are unchanged.
There is still no large-signal distortion model, op-amp output-current limit,
or vendor compensation network. The separate ideal DC-source current-limiting
model is described below; it does not add an op-amp output-stage limit.

### Small-signal AC pole

When `bandwidth = 0` (the default), the AC model remains frequency-flat. When
`bandwidth = fc > 0`, the unsaturated small-signal open-loop response is:

```text
A(f) = A0 / (1 + j f/fc)
```

The complex MNA stamp multiplies the output equation by `1 + j f/fc`, so it
remains linear at each requested frequency. For a non-inverting amplifier with
feedback fraction `β = R1/(R1 + R2)`, the independent regression uses:

```text
H(f) = A(f) / (1 + β A(f))
```

`src/sim/opamp-bandwidth.test.ts` checks magnitude and phase at 1 kHz, 100 kHz,
and 1 MHz for `A0 = 100000`, `fc = 10 Hz`, and `β = 0.1`. It requires relative
magnitude error below `1e-6` and phase error below `0.001°`. A second test
checks that zero bandwidth preserves the old flat response and that changing
the AC pole does not change transient output samples when the independent
transient slew-rate setting is unchanged.

AC analysis linearizes around the solved DC operating point. A saturated
op-amp has no small-signal output response in this model until its input
crosses back out of saturation. These results do not predict large-signal
bandwidth, thermal drift, or switching behavior. The separately declared
transient slew-rate limit is a behavioral approximation, not a vendor
large-signal compensation model.

Reference for the single-pole/gain-bandwidth formulation:
[Georgia Tech ECE 3050 op-amp notes](https://leachlegacy.ece.gatech.edu/ece3050/notes/OpAmps/opampbw.pdf).

## Diodes, LEDs, and BJTs

### Simplified junction temperature law

Both the junction diode/LED model and the forward-active BJT base model use an
educational saturation-current temperature factor:

```text
Is(T) = Is(25 °C) × (T/298.15)^3
        × exp[(Eg/k) × (1/298.15 − 1/T)]
```

`T` is in kelvin, `k = 8.617333262e-5 eV/K`, and the default silicon bandgap
`Eg` is 1.12 eV (LED default 1.8 eV). The factor is exactly 1 at 25 °C. The
exponential argument is clamped to `[-60, 60]` as a numerical overflow guard;
extreme operating regions are therefore not design-grade predictions.

The thermal-voltage reference is the model's 25 mV at 25 °C, scaled by
`T/298.15` and the emission coefficient. This is an educational approximation,
not a claim that the reference is the exact physical `kT/q` value at every
temperature.

For a forward-active NPN with fixed `VBE`, the regression in
`src/sim/devices.test.ts` independently evaluates:

```text
IB = Is(T) × (exp(VBE / Vthermal) − 1)
```

at 25 °C and 85 °C and requires the solved base current to agree within 0.1%.
The BJT collector model additionally includes the declared beta, saturation
knee, and Early-effect factor. Beta is held constant with temperature; reverse
junction behavior, charge storage, and vendor parasitics are not modeled.

Analog Devices AN160 is useful background for the physical principle that
BJT `VBE` or `ΔVBE` varies with temperature and that current ratio and beta
vary between devices. It is a reference for the teaching concept, not a
validation of this simplified transistor against a particular manufacturer:
[Analog Devices AN160](https://www.analog.com/media/en/technical-documentation/application-notes/an160f.pdf).

### Diode/LED/Zener boundary

The diode and LED models use a soft-knee exponential region followed by a
piecewise dynamic-resistance region. The Zener adds an idealized reverse
breakdown voltage and dynamic resistance. These are not optical, reverse
recovery, or exact manufacturer models.

## Thermistors and linear temperature sensors

The NTC thermistor uses the beta equation with kelvin temperatures:

```text
R(T) = R25 × exp[β × (1/T − 1/298.15)]
```

The `thermistor-divider` project uses a 5 V supply, a fixed 10 kΩ resistor, and
a 10 kΩ/β=3950 thermistor. At 85 °C the independent equation gives approximately
`1086.670769 Ω` and a midpoint of `0.490079841 V`; the solver regression checks
that value to seven decimal places. The Academy experiment uses the same
circuit and declares a 0.01 V absolute tolerance.

The linear temperature sensor uses:

```text
Vout = offset + scale × temperature
```

The calibration experiment uses `scale = 0.05 V/°C`, `offset = 0`, and
`temperature = 85 °C`, giving `4.25 V`. Supply pins are high impedance and the
idealized sensor does not enforce a physical supply clamp.

## Repair and measurement evidence

Repair verification runs fresh simulations of both the known-good reference
and the learner's circuit. It checks declared fault removal as well as the
measurement target; a matching number alone does not clear an active fault.
Intermittent missions use true-RMS transient evidence over complete contact
cycles. The diagnosis rubric scores selected faults, finite probe evidence,
and a written hypothesis; it is a deterministic training aid, not an
authoritative physical diagnosis.

Instrument readings are simulation-sourced. Current and resistance/diode
modes create test connections only in copied circuits. AC-coupled meter RMS,
transient waveform metrics, LCR equivalent values, and Bode responses retain
their stated numerical and modeling limitations. The oscilloscope's optional
sampling band is a conservative finite-timestep interpolation guide based on
adjacent sample slopes and intervals; it is not a calibrated uncertainty,
statistical confidence interval, or solver-error bound. Trigger status explicitly
reports when no crossing is found in the acquisition window.

## Professional, firmware, and peripheral models

The professional models reuse the same solver where a circuit reading is
claimed. They do not become vendor-specific models merely because a catalogue
label names a part.

### Board and ADC model

`src/lab/boards.ts` declares eight behavioral profiles: Uno, Nano, Mega 2560,
Leonardo, Micro, ESP32 development board, WeMos D1, and NodeMCU V3. GPIO, PWM,
analog aliases, interrupt pins, and raw ESP8266 GPIO aliases are normalized by
the firmware interpreter. ADC input overrides are clamped to
`0 … 2^adcBits − 1`; unsupported pins produce an error instead of silently
using the Uno map. The exact board revision and physical header map must still
be confirmed. ESP32 A0–A7 are behavioral aliases, Leonardo/Micro shared
analog/digital pins are not independent headers, and WeMos/NodeMCU A0 is one
shared analog input.

Environmental firmware channels use clamped linear mappings to the declared
ADC maximum. For example, distance uses `distanceCm / 100`, temperature uses
`temperatureC / 125` after clamping, and humidity uses `humidityPct / 100`.
The firmware examples convert those counts back to educational engineering
units. They are not calibrated HC-SR04, DHT11, pressure, light, or load-cell
measurements. Pressure is planned catalogue information with no active input.
Wire/SPI and tone calls are event traces only.

### Rework and measurement evidence

The Arduino mission translates its breadboard placements into the existing MNA
circuit. J2 continuity and source current come from a fresh solve; an open
circuit is presented as OL when resistance exceeds the documented open
threshold. Completion also requires the declared tool, diagnosis, replacement,
solder, sensor, and safety states. The Arduino mission does not model physical solder
flow, heat transfer, ESD, optical inspection, or AVR execution.

### Thermal rework model

The KADA 878D and 8586 missions reuse their mission netlists and the existing
repair verifier. Station controls update deterministic first-order thermal
state rather than executing a fluid/solder physics simulation. Temperature,
airflow, nozzle standoff, exposure duration, cooling, tool selection, safety
interlocks, inspection evidence, orientation, replacement, and damage are
separate validated state. The browser suite exercises both complete player
workflows and reload persistence; the model suite also checks station control
ranges and cooling. The SVG thermal scene is visualization, not a physical
measurement source. Solder alloy/wetting, calibrated convection, fumes, ESD
physics, optical inspection, and hardware repair qualification remain outside
the model.

### Component drill equations

The drills explicitly use educational equations where no circuit solve is
needed:

- load-cell/HX711-style output: `V = 5 × loadKg` for `0 ≤ loadKg ≤ 1`;
- DC motor: a series resistance/back-EMF model solved by the shared DC solver,
  with driver enable and PWM-scaled output voltage (`voltage × pwm / 255`);
  no torque or mechanical dynamics;
- MB102-style output: requested 3.3/5 V output when input headroom is sufficient,
  with an educational 0.7 V dropout and load current `Vout / loadResistance`;
- buck: `Vout = duty × Vin`, `Iout = Vout / Rload`, and
  `Iin = Vout × Iout / (Vin × efficiency)`;
- boost: `Vout = min(24, Vin × efficiency / (1 − duty))` for the declared
  duty range, with the same efficiency-based input-current balance; no
  switching ripple or regulation loop;
- RTC, keypad position, display text, SD filenames, RFID/SIM800L readouts, PC
  compatibility, and RJ45 wire state are deterministic local training models.
  RFID and cellular results are offline labels, not RF or external-service data.

The logic analyzer thresholds available transient signals at a user-selected
voltage and exports the resulting bits as CSV. Eight selectors are educational
UI channels, not a validated 24 MHz hardware acquisition rate.

### DC-source current limiting

A DC source with `currentLimit > 0` is solved initially at its requested voltage.
If its absolute branch current exceeds the limit, the solver searches between
zero volts and the requested voltage for a safe source voltage. Sixteen
bisection iterations are used for each limiting source, followed by a fresh
DC/netlist solve; the limited netlist is also used for transient and AC
analysis. The regression uses a 5 V source, 330 Ω resistor, and LED with a
1 mA limit and checks both the current and a non-collapsed output voltage.

This is an idealized educational source constraint, not a physical current
regulator, certified isolation, or mains-safety model. Multiple-source and
non-monotonic circuits can require additional design validation; a warning is
reported when limiting engages.

## Explicitly unsupported claims

- Vendor-exact semiconductor, integrated-circuit, board-pinout, or peripheral
  behavior.
- Op-amp transient bandwidth or output-current limiting, large-signal
  distortion from the AC pole, or vendor compensation. The optional slew-rate
  limit is explicitly behavioral and is not a vendor large-signal model.
- Temperature-dependent beta, MOSFET mobility/temperature behavior, body
  diodes, or physical thermal transients.
- A native Windows executable, cloud synchronization, or physical-hardware
  validation. The local Windows path is the portable static browser package
  documented in the README, not a native installer.

Always treat results as learning aids rather than hardware design or safety
validation.

## Transistor and MOSFET switching stage (component drill)

The **Transistor & MOSFET switch** drill builds this netlist on each change: a supply `VCC` feeding a load resistor `RL` into the collector (or drain), the device emitter (or source) at ground, a drive source `VIN` through a momentary push button `S1` and a base or gate resistor `RB`, and a 10 kΩ pull-down `RPD` from the base or gate to ground. All readings come from the shared DC solver (`simulateCircuit` with `analysis: 'dc'`) on that netlist. The equations below describe the model the solver applies; they are the basis of the drill's hints and tests.

- **Base current (BJT).** The drive resistor carries `I_drive = (V_RB1 − V_B) / RB`. The pull-down carries `V_B / RPD`, so the base receives `I_B = I_drive − V_B / RPD`.
- **Gate current (MOSFET).** The insulated gate draws no current in this model, so `I_G = 0`. The gate divider sets `V_G = V_IN · RPD / (RB + RPD)` when the drive is on.
- **Active region (BJT).** `I_C = β · I_B · (1 + V_CE / V_A)` with β = 150 (2N2222A-style preset) or 100 (2N3904-style preset) and Early voltage `V_A` = 100 V. The solver's base law is the junction diode exponential with `V_T` ≈ 25 mV.
- **Saturation (BJT).** When `V_CE` falls to the saturation knee (0.2 V preset) the collector current is limited by `(V_CC − V_CE) / R_L`, and the readout reports saturated when `V_CE ≤ 0.25 V`.
- **Cutoff.** The BJT is off when `I_B < 1 µA`. The MOSFET is off when `V_GS < V_th` (2 V preset).
- **MOSFET square law.** Below overdrive, `I_D = k · (V_ov · V_DS − V_DS² / 2)` (ohmic). Above it, `I_D = ½ · k · V_ov² · (1 + λ · V_DS)` (constant-current), with `k` = 20 mA/V² and `λ` = 0.01 V⁻¹ in the preset.
- **Limits.** These are generic educational presets. The drill does not model datasheet curves, switching speed, RDS(on), gate charge, body diodes, temperature, package thermal resistance, or ratings. The push button is an ideal closed or open switch with 0.05 Ω closed resistance; it has no bounce.

The advanced challenge uses the BJT base current only. Its pass condition is saturation with `I_B ≤ 1 mA`, and its best passing value is saved under `eml:switch-drill-v1`.

## Instrument bench source (1.6.0)

The Multimeter and Oscilloscope measure one of two circuits, selected in the instrument dock or on the Breadboard workbench:

- **Studio schematic**: the circuit in `LabContext.circuit`, solved once in `LabContext` (default).
- **Breadboard board**: `breadboardToCircuit` applied to the board in `src/lab/breadboardStore.ts`, solved in DC by `simulateCircuit`.

Both paths use the same solver and the same measurement functions. A breadboard divider (1 kΩ over 1 kΩ across 5 V) reads 2.5 V at its midpoint, which a unit test checks. Editing controls never act on the bench circuit. Probes are cleared when the source changes. Instruments outside the bench (Sources, Bode, LCR, counter, logic, thermal camera, component tester) state in the UI that they measure the studio schematic.

## Breadboard probes on the dock Multimeter (1.7.0)

When the breadboard source is selected, the dock Multimeter reads the two probe holes placed on the workbench. `readBoardProbes` in `src/lab/benchProbes.ts` maps the dock modes to the board model: DC voltage to `dcv`, DC current to `current`, resistance to `resistance`, continuity to `continuity`, and diode to `diode`. AC voltage is refused with a warning.

Resistance on the board de-energises the sources as shorts. For the 1 kΩ / 1 kΩ divider, the resistance across R1 is therefore R1 ∥ R2 = 500 Ω, which a unit test checks. DC current on the board has no dedicated test yet.



## Which instruments follow the bench (1.8.0)

`src/lab/instrumentBench.ts` classifies each dock instrument. `bench` instruments read the bench circuit and solution: Multimeter, Oscilloscope, Bench power, LCR meter, and Thermal camera. `studio` instruments stay on the studio schematic: Function generator, Logic analyzer, Frequency counter, Component tester, and Bode plot. The reason for each is shown in the dock.

On the breadboard bench the board has only DC parts. Therefore AC, transient, timed, and digital readings are not offered on the board. The LCR meter measures a board impedance only for passive parts at the test frequency, and a resistor check is verified analytically in `src/lab/benchProbes.test.ts`.
