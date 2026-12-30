# Repair career game

Electronics Master Lab opens on the **Repair game** Workshop by default. The original circuit editor and instrument dock remain available in **Free bench** mode, and every existing Academy, Library, Studio, instrument, project, backup, and offline route is still present.

## Order and repair loop

1. Choose one of the three featured orders: computer mouse, Bluetooth speaker, or low-voltage power board. The order board shows a fictional customer, symptom, and fictional credit reward.
2. Use **Intake**, **Exterior**, **Open case**, and **PCB** stages to inspect the simplified device and enclosure. The screwdriver tool opens the enclosure stage.
3. Select **Probe A** or **Probe B**, then activate a terminal in the SVG or the keyboard-accessible **Probe test points** list. The preview and repair bench use the existing circuit solver and measurement functions. A reading is shown only when the required probes and solver data exist; otherwise the UI says that a probe or solver result is missing.
4. The preview meter supports DC voltage, resistance, and continuity. These are real `measureVoltage` / `measureResistance` results, not decorative numbers.
5. **Accept order & start repair** opens the real mission in career mode. **Free practice** opens the same faulty circuit in practice mode. The Repair Missions page retains all 17 existing missions and the full multimeter, diagnosis rubric, randomized faults, and soldering station.
6. Remove/replace parts or reflow joints in the soldering station, then choose **Run repair verification** / **Test repaired circuit**. Verification always runs a fresh solver simulation and checks the declared fault state against the known-good reference.
7. A verified career repair records fictional credits and completed-order progress locally. A mission can be paid only once. Practice does not pay customer credits or duplicate career rewards. Existing XP and achievement behavior is preserved.

Career credits, completed orders, and purchased upgrades are optional fields on the existing profile. Older profiles and schema-1 backups remain valid; no backup schema migration is required.

## Workbench controls

- **Camera:** rotate left/right, zoom in/out, use the continuous **View zoom** slider, reset the camera, or toggle the work light. The PCB magnifier upgrade increases the available zoom range.
- **Tools:** Inspect, Probe A, Probe B, Screwdriver, Soldering iron, and Multimeter have visible pressed states and keyboard-operable buttons. Selecting the soldering iron opens the real soldering station in Repair Missions; on the order board it starts the selected career repair.
- **Storage drawer:** shows the local saved-project count and links to Library. Upgrade purchases and equipped workbench effects are stored in the local profile.
- **Schematic view:** opens the existing accessible vector schematic with the same live circuit and probe controls. The original Circuit Studio remains available for full editing.
- **Sound:** optional synthesized Web Audio cues are off by default and can be toggled in the scene or Settings. No audio file, network request, microphone, or camera is used.
- **Reduced motion:** CSS animations are disabled for the scene when the system requests reduced motion; the app's existing reduced-motion setting also remains available.

## Simplified physical model and visual limitations

The workbench is an original **2.5D SVG/CSS illustration**, not a 3D engine or a physical device simulator. Its wooden bench, ESD mat, enclosure, copper traces, components, joints, tools, lamp, and shadows are presentation geometry. Component positions and a subset of parts are arranged for legibility; they are not manufacturing-accurate layouts. The circuit object, fault specifications, wires, and solver results remain the source of truth for repair behavior.

Camera rotation/zoom/lighting changes only the view. Inspection stages change the illustrated enclosure and repair-stage state; they do not claim to model screws, thermal expansion, mechanical stress, or real disassembly. Fault overlays are shown only after practice revelation or a failed verification and use declared fault IDs. Removed parts and changed values are reflected by the live circuit and soldering station.

The simulation does not model mains voltage, physical electric shock, fire, burns, toxic solder fumes, or safe handling of real hardware. All devices are fictional low-voltage training circuits. Payments, customers, credits, and upgrades are game mechanics, not financial or vendor claims. Web Audio cues are optional and may be unavailable in a browser; the game does not depend on them.

The scene is designed for desktop and narrow screens, but it is not a certified accessibility or physical-hardware validation. The accessible schematic and ordinary browser controls remain the authoritative interaction path. Portable Windows packaging and offline browser tests are separate from physical Windows desktop certification.

## Verification performed in this checkout

The implementation includes unit coverage for career metadata/profile compatibility and serial Playwright coverage for the default scene, solver preview, schematic dialog, a complete mouse career repair, one-time payment, reload persistence, and practice without payment. Desktop and 390px screenshots were inspected during development. See the README verification section for the exact final test totals and any checks not executed.
