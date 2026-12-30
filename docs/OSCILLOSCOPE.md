# Oscilloscope training bench

The Instruments → Oscilloscope panel is a dual-channel virtual oscilloscope driven by the same transient solver as the rest of the lab.

## Acquisition

- Each time/div setting records **three screens** (30 divisions) of solver samples at **1200 points**, so 10 ms/div is not limited by the lab's shared 5 ms run. Sample spacing is one fortieth of a division.
- The scope acquires its own record for the circuit on the bench. Changing time/div or editing the circuit re-acquires after one frame, and the badge shows **ACQUIRING** while the solver runs.
- **Pause** freezes the current record. Timebase changes while paused re-window the frozen samples.

## Channels

- Two independent channels (CH1 and CH2), each with: signal, enable, coupling (DC, AC, or GND), probe attenuation (×1, ×10, ×100), volts/div, and vertical position in divisions.
- **Probe attenuation** changes only the vertical range. Readings stay in actual volts. Probe loading is not modelled.
- **AC coupling** removes the mean of the record. It is an ideal high-pass with no RC time constant.
- **GND** draws the channel at zero.
- The badge shows **OVERRANGE** when any enabled sample leaves the screen.

## Trigger

- Edge trigger (rising or falling) on any solved signal. The trigger may use a channel's AC-coupled waveform.
- A valid crossing places the window two divisions before the edge. The latest crossing whose full window fits in the record is used.
- With **no crossing**, the status reads "No crossing in acquisition window". **AUTO** free-runs on the latest window. **NORMAL** blanks the display and shows NO TRIGGER.

## Measurements and cursors

- Measured on the displayed window of the chosen channel: frequency, period, duty cycle (mid-level crossings), amplitude (half of peak-to-peak), peak-to-peak, Vmax, Vmin, mean, RMS, and complete cycles in the window.
- Unmeasurable quantities show "—". They are never invented, for example a single-cycle frequency or a flat-signal duty cycle.
- Time cursors A and B, and voltage cursors 1 and 2. Each is adjustable by pointer drag, by arrow keys on the focused handle (Shift for larger steps), or by the range inputs. The readouts give Δt, 1/Δt, ΔV, and the interpolated cursor voltages.

## Troubleshooting exercises

The **Troubleshoot** tab has four guided exercises. Each builds its own small circuit. Loading it changes the scope's acquisition only; the learner's workbench circuit is not modified.

| Exercise | Skill | Reference readings |
| --- | --- | --- |
| Rectifier output: ripple and peak | Ripple frequency, peak, diode drop | Frequency at OUT, Vmax at OUT, choice |
| Pulse train: duty cycle and frequency | Duty, frequency | Duty at V1+, frequency at V1+ |
| Signal on a DC offset: AC coupling | DC level, coupling | Mean with DC; Vmax with AC |
| Trigger a stable display | Trigger level within the swing, triggered frequency | Signal swing; frequency |

Answers are graded against the solver's own readings for the exercise circuit, using the same measurement functions as the bench. Each grade quotes the reading. Tolerances allow for finite sampling. They are not calibrated instrument specifications.

Progress (correct questions and attempts per exercise) is saved in this browser under `eml:scope-exercises-v1`. It is not part of the full-lab backup, matching the microscope progress store.

## Limitations

- Ideal probes and an ideal input. No bandwidth limit, noise, offset error, probe loading, or calibrated accuracy is modelled.
- Sampling is finite (1200 points per record). At long timebases the sample spacing can alias fast edges; the sampling guide reports it.
- Edge trigger only. No pulse-width, serial, or single-shot trigger.
- Duty and frequency use mid-level crossings. Noisy signals with multiple crossings per edge give approximate values.
- A paused record is not re-solved when the timebase changes.
- Readings are simulated. No claim is made about physical oscilloscopes, probes, or calibration.
