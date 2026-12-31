/**
 * The workshop tool cabinet: one entry per tool shown on the ESD bench scene.
 * `available` tools open a working view that already exists. `planned` tools are shown for orientation
 * and have no target, so the scene cannot offer a control that does nothing.
 */
export type CabinetLabTab = 'bench' | 'pcb' | 'rework' | 'thermal' | 'microscope' | 'firmware' | 'drills' | 'catalogue';
export type CabinetTarget = { kind: 'lab-tab'; tab: CabinetLabTab } | { kind: 'instrument'; tab: string } | { kind: 'none' };
export type CabinetGroup = 'measure' | 'build' | 'inspect' | 'rework' | 'storage';

export interface CabinetTool {
  id: string;
  name: string;
  group: CabinetGroup;
  status: 'available' | 'planned';
  /** Part of the priority equipment list in the 2.0 brief. */
  priority: boolean;
  target: CabinetTarget;
  summary: string;
  limitation: string;
}

export const CABINET_GROUPS: Record<CabinetGroup, string> = {
  measure: 'Measure',
  build: 'Build and probe',
  inspect: 'Inspect',
  rework: 'Rework',
  storage: 'Storage and safety',
};

const REWORK_LIMIT = 'Joint and fault state is a scripted repair model, not a thermal or mechanical solve.';

export const CABINET_TOOLS: CabinetTool[] = [
  { id: 'breadboard-830', name: '830-point breadboard', group: 'build', status: 'available', priority: true, target: { kind: 'lab-tab', tab: 'bench' }, summary: 'Build circuits on an 830-point board. Holes share real row and rail nets.', limitation: 'DC only on the board. Contact resistance is not modelled.' },
  { id: 'dt830b', name: 'DT-830B-style multimeter', group: 'measure', status: 'available', priority: true, target: { kind: 'instrument', tab: 'multimeter' }, summary: 'DC and AC voltage, current, resistance, continuity and diode tests.', limitation: 'AC voltage is studio-only. Uncertainty is an educational estimate, not a calibration.' },
  { id: 'dc-supply', name: 'Current-limited DC supply', group: 'measure', status: 'available', priority: true, target: { kind: 'instrument', tab: 'power' }, summary: 'A DC source with a current limit that changes the solved circuit.', limitation: 'Constant-current limit only. No regulation or thermal model.' },
  { id: 'oscilloscope', name: 'Oscilloscope', group: 'measure', status: 'available', priority: true, target: { kind: 'instrument', tab: 'oscilloscope' }, summary: 'Transient traces, cursors and measurements read from the simulated waveform.', limitation: 'Not calibrated. No probe loading or bandwidth model.' },
  { id: 'function-generator', name: 'Function generator', group: 'measure', status: 'available', priority: true, target: { kind: 'instrument', tab: 'generator' }, summary: 'Sets the waveform of an AC or pulse source in the studio netlist.', limitation: 'Studio schematic only.' },
  { id: 'logic-analyzer', name: '8-channel logic analyzer', group: 'measure', status: 'available', priority: true, target: { kind: 'instrument', tab: 'logic' }, summary: 'Thresholded logic traces and CSV export from transient results.', limitation: 'No multi-channel timing display yet. The 24 MHz figure is unvalidated.' },
  { id: 'lcr', name: 'LCR meter', group: 'measure', status: 'available', priority: false, target: { kind: 'instrument', tab: 'lcr' }, summary: 'AC impedance between two pins or two board holes.', limitation: 'Single test frequency. Passive parts only.' },
  { id: 'component-tester', name: 'Component tester', group: 'measure', status: 'available', priority: false, target: { kind: 'instrument', tab: 'tester' }, summary: 'Tests one selected studio component.', limitation: 'Studio components only.' },
  { id: 'screwdriver', name: 'Precision screwdriver set', group: 'rework', status: 'available', priority: true, target: { kind: 'lab-tab', tab: 'rework' }, summary: 'Choose the set that matches the screw before opening a cover.', limitation: 'Used inside the Arduino rework mission only. Not a general 3D tool model.' },
  { id: 'tweezers', name: 'ESD-15 precision tweezers', group: 'rework', status: 'available', priority: true, target: { kind: 'lab-tab', tab: 'rework' }, summary: 'Place a compatible replacement part into a cleared joint.', limitation: 'Places parts in the rework mission only. No free 3D handling.' },
  { id: 'microscope', name: 'Inspection microscope', group: 'inspect', status: 'available', priority: true, target: { kind: 'lab-tab', tab: 'microscope' }, summary: 'Inspect joints and markings.', limitation: 'Not calibrated magnification. Evidence is scripted per fault.' },
  { id: 'iron', name: '8586-style soldering station', group: 'rework', status: 'available', priority: true, target: { kind: 'lab-tab', tab: 'thermal' }, summary: 'Heat a joint to a setpoint and feed solder.', limitation: REWORK_LIMIT },
  { id: 'desoldering-pump', name: 'Desoldering pump', group: 'rework', status: 'available', priority: true, target: { kind: 'lab-tab', tab: 'rework' }, summary: 'Remove solder from a joint so a part can be lifted out.', limitation: REWORK_LIMIT },
  { id: 'hot-air', name: 'KADA 878D-style hot-air station', group: 'rework', status: 'available', priority: true, target: { kind: 'lab-tab', tab: 'thermal' }, summary: 'Hot-air rework with a temperature setpoint and airflow.', limitation: REWORK_LIMIT },
  { id: 'catalogue', name: 'Component storage (catalogue)', group: 'storage', status: 'available', priority: false, target: { kind: 'lab-tab', tab: 'catalogue' }, summary: 'Browse components, their status and their limits.', limitation: 'Not every catalogue entry is functional. Each entry shows its own status.' },
  { id: 'esd-strap', name: 'ESD mat and wrist strap', group: 'storage', status: 'planned', priority: true, target: { kind: 'none' }, summary: 'Static-safe handling checks for static-sensitive parts.', limitation: 'Not built. The mat shows guidance only; no strap state is modelled.' },
  { id: 'pcb-inspection', name: 'PCB inspection view', group: 'inspect', status: 'available', priority: false, target: { kind: 'lab-tab', tab: 'pcb' }, summary: 'Board-level inspection with real tracks, pads and vias, and the PCB fault missions.', limitation: 'A simulated board solver, not hardware. Probes touch model elements only. No calibrated magnification, and no solder or heat physics.' },
  { id: 'helping-hands', name: 'Helping hands and flux', group: 'rework', status: 'planned', priority: false, target: { kind: 'none' }, summary: 'Hold a board steady while soldering, with flux.', limitation: 'Not built.' },
  { id: 'bga-rework', name: 'BGA rework', group: 'rework', status: 'planned', priority: false, target: { kind: 'none' }, summary: 'Reflow ball-grid packages.', limitation: 'Not built. Needs a package and thermal model first.' },
];

export function cabinetTool(id: string): CabinetTool | undefined {
  return CABINET_TOOLS.find((tool) => tool.id === id);
}
