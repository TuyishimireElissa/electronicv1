# Electronics Master Lab modeling reference

Last reviewed: 2026-12-30. This document describes the educational models in
`src/sim/`; it is not a manufacturer datasheet or a certification-grade SPICE
reference.

The professional breadboard, isolated LED forward test, and behavioral firmware models are documented separately in [PROFESSIONAL_LAB.md](PROFESSIONAL_LAB.md). Their educational mappings and limitations are not manufacturer-specific sensor, AVR, ESP32, or calibrated-instrument models.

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
There is still no large-signal distortion model, output-current limit, or
vendor compensation network.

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

## Explicitly unsupported claims

- Vendor-exact semiconductor or integrated-circuit behavior.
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
