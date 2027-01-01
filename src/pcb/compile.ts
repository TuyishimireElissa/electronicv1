import { getComponentDefinition } from '../sim/library';
import type { Circuit, CircuitComponent, ComponentParams, Probe, Wire } from '../sim/types';
import { BRIDGE_OHMS, FAULT_KIND_INFO, elementRefLabel, faultStructureError, type ElementRef, type PcbFault } from './faults';
import { buildConnectivity, netOfElement, type Connectivity, type NetInfo } from './connectivity';
import { benchLink, BENCH_SUPPLY_MODEL, type BenchLinkResult, type BenchSupplyState } from './benchSupply';
import { FOOTPRINTS } from './footprints';
import type { PcbBoard } from './model';

/**
 * Turns a board, with its faults, into the solver's `Circuit`. This is the only place where the
 * physical board becomes electrical behaviour, so every measurement goes through it.
 *
 * - Each part becomes a solver component whose pins are the pads it is soldered to (per the footprint).
 * - Each copper net becomes wires between its pins. Each net also gets a probe node (`probe-N…`) with
 *   both pins on that net. A probe node carries no current, so it reads the net's voltage. It lets
 *   the existing solver measurements read any copper, including tracks and vias.
 * - A net named GND gets the solver's ground reference.
 * - Solder bridges, copper shorts and cracked tracks become low-resistance or series resistors between nets.
 */
export interface FaultStatus {
  faultId: string;
  kind: PcbFault['kind'];
  label: string;
  /** True when the fault changes the electrical model. */
  active: boolean;
  /** Why the fault has no effect, when `active` is false. */
  reason?: string;
}

/** An active fault that joins two nets through a resistance. Trace follows these links between nets. */
export interface FaultLink {
  faultId: string;
  a: string;
  b: string;
  ohms: number;
  label: string;
}

export const BENCH_SOURCE_ID = 'bench-supply';

export interface PcbCompiled {
  /** Whether the board is energised (by the bench supply, or by the J1 header). A passive reading is taken only when false. */
  supplyConnected: boolean;
  /** The bench supply's link decision, or null when no bench supply was given to the compiler. */
  bench: BenchLinkResult | null;
  circuit: Circuit;
  connectivity: Connectivity;
  faults: FaultStatus[];
  links: FaultLink[];
  diagnostics: string[];
}

export const PROBE_PREFIX = 'probe-';

export function probeComponentId(netId: string): string {
  return `${PROBE_PREFIX}${netId}`;
}

/** The solver probe for a net. Both probe pins sit on the net, so the reading is the net voltage. */
export function netProbe(netId: string): Probe {
  return { componentId: probeComponentId(netId), pin: '1' };
}

export function netByName(connectivity: Connectivity, name: string): NetInfo | undefined {
  return connectivity.nets.find((net) => net.name === name);
}

function refNet(connectivity: Connectivity, ref: ElementRef): { net?: string; reason?: string } {
  if (ref.kind === 'pad') {
    const net = connectivity.padNet[`${ref.componentId}:${ref.padNumber}`];
    return net ? { net } : { reason: `${elementRefLabel(ref)} has no copper (lifted or missing).` };
  }
  const id = ref.kind === 'track' ? ref.trackId : ref.kind === 'via' ? ref.viaId : ref.zoneId;
  const nets = connectivity.elementNets[id] ?? [];
  return nets.length ? { net: nets[0] } : { reason: `${elementRefLabel(ref)} has no copper.` };
}

export interface CompileOptions {
  /**
   * Whether the external supply (any `dc-source` part, such as the J1 header) is connected. A disconnected supply is
   * left out of the solver circuit entirely: a disabled source would still hold its net at 0 V, which is not the same
   * as an unpowered board. Defaults to connected, so the bench behaves as before.
   */
  supplyConnected?: boolean;
  /**
   * The bench power supply: its settings and the PCB terminals its cables are plugged into. When any cable is plugged
   * in, the bench owns the board's supply: the J1 header's own source is then left out, so the board never has two
   * sources. The bench feeds the board only when it is attached (see `benchLink`).
   */
  bench?: BenchSupplyState | null;
}

export function compileBoard(board: PcbBoard, options: CompileOptions = {}): PcbCompiled {
  const faults = board.faults;
  const connectivity = buildConnectivity(board, faults);
  const diagnostics = [...connectivity.diagnostics];
  const netNameOf = (elementId: string): string | undefined => {
    const id = netOfElement(connectivity, elementId);
    return connectivity.nets.find((net) => net.id === id)?.name;
  };
  const bench = options.bench ? benchLink(board, options.bench, netNameOf) : null;
  const benchCablesPlugged = Boolean(options.bench && (options.bench.terminals.plus || options.bench.terminals.minus));
  const headerSupplyActive = (options.supplyConnected ?? true) && !benchCablesPlugged;
  const benchAttached = Boolean(bench?.attached);
  const supplyConnected = benchAttached || headerSupplyActive;
  const statuses: FaultStatus[] = [];
  const statusFor = (fault: PcbFault, active: boolean, reason?: string) => {
    statuses.push({ faultId: fault.id, kind: fault.kind, label: FAULT_KIND_INFO[fault.kind].label, active, reason });
  };

  const missing = new Set<string>();
  const wrongValues = new Map<string, Record<string, number>>();
  const damaged = new Map<string, 'open' | 'short'>();
  const elementFaults: FaultLink[] = [];

  for (const fault of faults) {
    const structural = faultStructureError(board, fault);
    if (structural) { statusFor(fault, false, structural); continue; }
    switch (fault.kind) {
      case 'open-track': case 'damaged-via': case 'lifted-pad': {
        const reason = connectivity.model.inactive[fault.id];
        statusFor(fault, !reason, reason);
        break;
      }
      case 'resistive-track': {
        const reason = connectivity.model.inactive[fault.id];
        if (reason) { statusFor(fault, false, reason); break; }
        const nets = connectivity.elementNets[fault.trackId] ?? [];
        if (nets.length < 2) { statusFor(fault, false, 'Both halves of the track are on one net, so the crack has no electrical effect.'); break; }
        elementFaults.push({ faultId: fault.id, a: nets[0], b: nets[1], ohms: fault.ohms, label: `cracked track ${fault.trackId}` });
        statusFor(fault, true);
        break;
      }
      case 'solder-bridge': case 'copper-short': {
        const a = refNet(connectivity, fault.a);
        const b = refNet(connectivity, fault.b);
        if (!a.net || !b.net) { statusFor(fault, false, a.reason ?? b.reason); break; }
        if (a.net === b.net) { statusFor(fault, false, 'Both ends are already on the same net, so the bridge changes nothing.'); break; }
        elementFaults.push({ faultId: fault.id, a: a.net, b: b.net, ohms: fault.ohms, label: `${FAULT_KIND_INFO[fault.kind].label.toLowerCase()} ${elementRefLabel(fault.a)} ↔ ${elementRefLabel(fault.b)}` });
        statusFor(fault, true);
        break;
      }
      case 'missing-component':
        if (missing.has(fault.componentId)) statusFor(fault, false, 'This part is already missing.');
        else { missing.add(fault.componentId); statusFor(fault, true); }
        break;
      case 'wrong-value': {
        const overrides = wrongValues.get(fault.componentId) ?? {};
        if (overrides[fault.parameter] !== undefined) { statusFor(fault, false, 'Another wrong value already applies to this parameter.'); break; }
        if (missing.has(fault.componentId)) { statusFor(fault, false, 'The part is missing, so its value cannot be read.'); break; }
        wrongValues.set(fault.componentId, { ...overrides, [fault.parameter]: fault.value });
        statusFor(fault, true);
        break;
      }
      case 'damaged-component': {
        if (missing.has(fault.componentId)) { statusFor(fault, false, 'The part is missing.'); break; }
        if (damaged.has(fault.componentId)) { statusFor(fault, false, 'This part is already damaged.'); break; }
        damaged.set(fault.componentId, fault.mode);
        statusFor(fault, true);
        break;
      }
    }
  }

  const circuitComponents: CircuitComponent[] = [];
  const pinsByNet = new Map<string, { componentId: string; pin: string }[]>();
  const addPin = (net: string, componentId: string, pin: string) => {
    pinsByNet.set(net, [...(pinsByNet.get(net) ?? []), { componentId, pin }]);
  };

  for (const component of board.components) {
    if (!component.part || missing.has(component.id)) continue;
    if (!headerSupplyActive && component.part.type === 'dc-source') continue;
    const definition = getComponentDefinition(component.part.type);
    const params: ComponentParams = { ...component.part.params };
    for (const [key, value] of Object.entries(wrongValues.get(component.id) ?? {})) params[key] = value;
    const mode = damaged.get(component.id);
    if (mode === 'open') params.open = true;
    if (mode === 'short') { params.resistance = BRIDGE_OHMS; delete params.open; }
    circuitComponents.push({ id: component.id, refdes: component.refdes, type: component.part.type, x: 0, y: 0, rotation: 0, params });
    for (const pad of FOOTPRINTS[component.footprint].pads) {
      if (!pad.pin) continue;
      if (!definition.pins.some((candidate) => candidate.name === pad.pin)) {
        diagnostics.push(`${component.refdes}: pad ${pad.number} expects pin ${pad.pin}, which ${definition.name} does not have.`);
        continue;
      }
      const net = connectivity.padNet[`${component.id}:${pad.number}`];
      if (net) addPin(net, component.id, pad.pin);
    }
  }

  // Probe nodes: one per net. Both pins sit on the net, so the probe carries no current.
  for (const net of connectivity.nets) {
    const id = probeComponentId(net.id);
    circuitComponents.push({ id, refdes: `NET ${net.name}`, type: 'connector', x: 0, y: 0, rotation: 0, params: { resistance: 1 } });
    addPin(net.id, id, '1');
    addPin(net.id, id, '2');
  }

  const ground = connectivity.nets.find((net) => net.name === 'GND');
  if (ground) {
    circuitComponents.push({ id: 'ground-ref', refdes: 'GND', type: 'ground', x: 0, y: 0, rotation: 0, params: {} });
    addPin(ground.id, 'ground-ref', 'GND');
  } else {
    diagnostics.push('No net is named GND, so the solver uses an arbitrary reference node.');
  }

  for (const element of elementFaults) {
    const id = `fault-${element.faultId}`;
    circuitComponents.push({ id, refdes: element.label, type: 'resistor', x: 0, y: 0, rotation: 0, params: { resistance: element.ohms, tolerance: 0 } });
    addPin(element.a, id, '1');
    addPin(element.b, id, '2');
  }

  const wires: Wire[] = [];
  for (const [net, pins] of pinsByNet) {
    const [first, ...rest] = pins;
    rest.forEach((pin, index) => {
      wires.push({ id: `pcb-${net}-${index}`, from: first, to: pin });
    });
  }

  if (benchAttached && options.bench) {
    // The bench source, with one series lead per output terminal. Each lead lands on its net's probe node, which sits on
    // that net (the same node the meters use), so the bench and the meters see the same copper.
    const state = options.bench;
    const plusNetId = netOfElement(connectivity, state.terminals.plus!)!;
    const minusNetId = netOfElement(connectivity, state.terminals.minus!)!;
    circuitComponents.push({ id: BENCH_SOURCE_ID, refdes: 'BENCH PSU', type: 'dc-source', x: 0, y: 0, rotation: 0, params: { voltage: state.volts, enabled: true, currentLimit: state.limitAmps } });
    circuitComponents.push({ id: 'bench-lead-plus', refdes: 'PSU + lead', type: 'resistor', x: 0, y: 0, rotation: 0, params: { resistance: BENCH_SUPPLY_MODEL.leadOhms, tolerance: 0 } });
    circuitComponents.push({ id: 'bench-lead-minus', refdes: 'PSU − lead', type: 'resistor', x: 0, y: 0, rotation: 0, params: { resistance: BENCH_SUPPLY_MODEL.leadOhms, tolerance: 0 } });
    wires.push({ id: 'bench-wire-plus', from: { componentId: BENCH_SOURCE_ID, pin: '+' }, to: { componentId: 'bench-lead-plus', pin: '1' } });
    wires.push({ id: 'bench-wire-minus', from: { componentId: BENCH_SOURCE_ID, pin: '-' }, to: { componentId: 'bench-lead-minus', pin: '1' } });
    wires.push({ id: 'bench-net-plus', from: { componentId: 'bench-lead-plus', pin: '2' }, to: { componentId: probeComponentId(plusNetId), pin: '1' } });
    wires.push({ id: 'bench-net-minus', from: { componentId: 'bench-lead-minus', pin: '2' }, to: { componentId: probeComponentId(minusNetId), pin: '1' } });
  }

  const circuit: Circuit = {
    id: `pcb-${board.id}`,
    name: board.name,
    description: 'Solver circuit compiled from the PCB model. Faults are applied here, not drawn on the board.',
    components: circuitComponents,
    wires,
  };
  return { supplyConnected, bench, circuit, connectivity, faults: statuses, links: elementFaults, diagnostics };
}
