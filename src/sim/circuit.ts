import { getComponentDefinition } from './library';
import type { Circuit, CircuitComponent, Diagnostic, OperatingPoint, PinRef, Wire } from './types';

export const pinKey = (ref: PinRef): string => `${ref.componentId}:${ref.pin}`;

export function cloneCircuit(circuit: Circuit): Circuit {
  return JSON.parse(JSON.stringify(circuit)) as Circuit;
}

export function createEmptyCircuit(name = 'Untitled circuit'): Circuit {
  return { id: `circuit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name, components: [], wires: [] };
}

export function parseEngineering(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value == null) return Number.NaN;
  const text = String(value).trim().replace(/,/g, '');
  if (!text) return Number.NaN;
  const timeMatch = text.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*(ms|us|µs|μs|ns|s)$/i);
  if (timeMatch) {
    const number = Number(timeMatch[1]);
    const multipliers: Record<string, number> = { s: 1, ms: 1e-3, us: 1e-6, 'µs': 1e-6, 'μs': 1e-6, ns: 1e-9 };
    return number * multipliers[timeMatch[2].toLowerCase()];
  }
  const match = text.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([a-zA-ZΩµμ%]*)$/);
  if (!match) return Number.NaN;
  const number = Number(match[1]);
  const suffix = match[2];
  if (!suffix) return number;
  const multipliers: Record<string, number> = {
    T: 1e12, G: 1e9, M: 1e6, k: 1e3, K: 1e3,
    m: 1e-3, u: 1e-6, µ: 1e-6, μ: 1e-6, n: 1e-9, p: 1e-12,
    '%': 0.01,
  };
  // Units are annotations, not multipliers. Keep the familiar engineering
  // prefixes while accepting values such as 4.7kΩ and 10uF.
  const prefix = suffix.replace(/(Ω|ohm|ohms|V|A|F|H|Hz|W)$/i, '');
  if (!prefix) return number;
  if (!(prefix in multipliers)) return Number.NaN;
  return number * multipliers[prefix];
}

export function formatEngineering(value: number, unit = '', digits = 3): string {
  if (!Number.isFinite(value)) return value === Number.POSITIVE_INFINITY ? '∞' : value === Number.NEGATIVE_INFINITY ? '−∞' : '—';
  if (value === 0) return `0 ${unit}`.trim();
  const absolute = Math.abs(value);
  const prefixes: [number, string][] = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']];
  const selected = prefixes.find(([scale]) => absolute >= scale) ?? prefixes[prefixes.length - 1];
  const scaled = value / selected[0];
  const precision = Math.abs(scaled) >= 100 ? 0 : Math.abs(scaled) >= 10 ? 1 : digits;
  return `${scaled.toFixed(precision).replace(/\.0+$|(\.\d*?)0+$/, '$1')} ${selected[1]}${unit}`.trim();
}

/** Snap canvas coordinates without changing fine movement when snapping is off. */
export function snapCoordinate(value: number, enabled: boolean, grid = 10): number {
  if (!enabled || !Number.isFinite(value) || !Number.isFinite(grid) || grid <= 0) return value;
  return Math.round(value / grid) * grid;
}

export function rotatePoint(x: number, y: number, rotation: number): { x: number; y: number } {
  const angle = (rotation * Math.PI) / 180;
  return { x: x * Math.cos(angle) - y * Math.sin(angle), y: x * Math.sin(angle) + y * Math.cos(angle) };
}

export function getPinPosition(component: CircuitComponent, pinName: string): { x: number; y: number } {
  const definition = getComponentDefinition(component.type);
  const pin = definition.pins.find((candidate) => candidate.name === pinName);
  if (!pin) throw new Error(`Component ${component.refdes} has no pin ${pinName}`);
  const rotated = rotatePoint(pin.x, pin.y, component.rotation);
  return { x: component.x + rotated.x, y: component.y + rotated.y };
}

export function getComponentBounds(component: CircuitComponent): { width: number; height: number } {
  const definition = getComponentDefinition(component.type);
  const xs = definition.pins.map((pin) => pin.x);
  const ys = definition.pins.map((pin) => pin.y);
  const rotatedCorners = [
    rotatePoint(Math.min(...xs) - 18, Math.min(...ys) - 18, component.rotation),
    rotatePoint(Math.max(...xs) + 18, Math.max(...ys) + 18, component.rotation),
  ];
  return { width: Math.abs(rotatedCorners[1].x - rotatedCorners[0].x), height: Math.abs(rotatedCorners[1].y - rotatedCorners[0].y) };
}

interface UnionFind {
  find(key: string): string;
  union(a: string, b: string): void;
}

function makeUnionFind(): UnionFind {
  const parent = new Map<string, string>();
  const ensure = (key: string) => { if (!parent.has(key)) parent.set(key, key); };
  const find = (key: string): string => {
    ensure(key);
    const value = parent.get(key)!;
    if (value === key) return key;
    const root = find(value);
    parent.set(key, root);
    return root;
  };
  const union = (a: string, b: string) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA === rootB) return;
    // Keep the reference net rooted at the synthetic key "0". Without this
    // rule a later wire union can accidentally make a non-ground pin the root.
    if (rootA === '0') parent.set(rootB, '0');
    else if (rootB === '0') parent.set(rootA, '0');
    else parent.set(rootB, rootA);
  };
  return { find, union };
}

export interface Netlist {
  pinNets: Record<string, string>;
  netNames: Record<string, string>;
  nodes: string[];
  diagnostics: Diagnostic[];
  groundPins: string[];
}

/** Build electrical nets from component terminals and wires. */
export function buildNetlist(circuit: Circuit): Netlist {
  const uf = makeUnionFind();
  const diagnostics: Diagnostic[] = [];
  const knownPins = new Set<string>();
  const groundPins: string[] = [];

  for (const component of circuit.components) {
    const definition = getComponentDefinition(component.type);
    for (const pin of definition.pins) {
      const key = pinKey({ componentId: component.id, pin: pin.name });
      knownPins.add(key);
      uf.find(key);
      if (pin.name === 'GND') {
        groundPins.push(key);
        uf.union(key, '0');
      }
    }
  }

  for (const wire of circuit.wires) {
    const from = pinKey(wire.from);
    const to = pinKey(wire.to);
    if (!knownPins.has(from) || !knownPins.has(to)) {
      diagnostics.push({ severity: 'warning', message: `Wire ${wire.id} refers to a missing terminal.` });
      continue;
    }
    uf.union(from, to);
  }

  // A circuit without an explicit ground is still useful in the editor. Use
  // the first source return terminal as a reference and tell the user.
  if (groundPins.length === 0) {
    const source = circuit.components.find((component) => ['dc-source', 'ac-source', 'pulse-source', 'current-source', 'usb'].includes(component.type));
    const fallback = source ? `${source.id}:-` : circuit.components[0] ? `${circuit.components[0].id}:${getComponentDefinition(circuit.components[0].type).pins.at(-1)?.name ?? '1'}` : '0';
    uf.union(fallback, '0');
    groundPins.push(fallback);
    if (circuit.components.length > 0) diagnostics.push({ severity: 'info', message: `No ground symbol found; ${fallback} is used as 0 V.` });
  }

  const roots = new Set<string>();
  for (const key of knownPins) roots.add(uf.find(key));
  roots.add('0');
  const sortedRoots = [...roots].filter((root) => root !== '0').sort();
  const netNames: Record<string, string> = { '0': '0' };
  sortedRoots.forEach((root, index) => { netNames[root] = `N${index + 1}`; });
  const pinNets: Record<string, string> = {};
  for (const key of knownPins) pinNets[key] = uf.find(key);
  // Include the synthetic ground root even if it was not a known pin key.
  pinNets['0'] = '0';
  const nodes = sortedRoots;
  const pinCounts = new Map<string, number>();
  for (const key of knownPins) {
    const root = uf.find(key);
    pinCounts.set(root, (pinCounts.get(root) ?? 0) + 1);
  }
  const drivenNets = new Set<string>();
  for (const component of circuit.components) {
    if (!['dc-source', 'ac-source', 'pulse-source', 'current-source', 'usb', 'opamp', 'timer-555', 'temperature-sensor'].includes(component.type) && !component.type.startsWith('logic') && component.type !== 'd-flipflop') continue;
    for (const pin of getComponentDefinition(component.type).pins) {
      const root = uf.find(pinKey({ componentId: component.id, pin: pin.name }));
      if (['+', 'OUT', 'Y', 'Q', 'Qbar', 'VBUS'].includes(pin.name)) drivenNets.add(root);
    }
  }
  for (const root of sortedRoots) {
    if ((pinCounts.get(root) ?? 0) === 1 && !drivenNets.has(root)) {
      diagnostics.push({ severity: 'warning', message: `Floating node ${netNames[root]}; a 1 TΩ numerical leakage path to ground is used.` });
    }
  }
  return { pinNets, netNames, nodes, diagnostics, groundPins };
}

export function getNetForPin(netlist: Netlist, ref: PinRef): string | undefined {
  return netlist.pinNets[pinKey(ref)];
}

export function validateCircuit(circuit: Circuit): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  if (!circuit || typeof circuit !== 'object' || !Array.isArray(circuit.components) || !Array.isArray(circuit.wires)) {
    return [{ severity: 'error', message: 'A circuit needs component and wire arrays.' }];
  }
  const ids = new Set<string>();
  const wireIds = new Set<string>();
  for (const component of circuit.components) {
    if (!component || typeof component !== 'object') {
      diagnostics.push({ severity: 'error', message: 'Every circuit entry must be a component object.' });
      continue;
    }
    const id = typeof component.id === 'string' && component.id ? component.id : '';
    if (!id) diagnostics.push({ severity: 'error', message: 'Every component needs a unique id.' });
    else {
      if (ids.has(id)) diagnostics.push({ severity: 'error', message: `Duplicate component id ${id}.`, componentId: id });
      ids.add(id);
    }
    const refdes = typeof component.refdes === 'string' ? component.refdes : '';
    if (!refdes.trim()) diagnostics.push({ severity: 'error', message: 'Every component needs a reference designator.', componentId: id || undefined });
    if (!Number.isFinite(component.x) || !Number.isFinite(component.y)) diagnostics.push({ severity: 'error', message: `${refdes || id || 'Component'} has an invalid canvas position.`, componentId: id || undefined });
    if (![0, 90, 180, 270].includes(component.rotation)) diagnostics.push({ severity: 'error', message: `${refdes || id || 'Component'} has an invalid rotation.`, componentId: id || undefined });
    let definition: ReturnType<typeof getComponentDefinition>;
    try { definition = getComponentDefinition(component.type); }
    catch (error) {
      diagnostics.push({ severity: 'error', message: error instanceof Error ? error.message : 'Unknown component.', componentId: id || undefined });
      continue;
    }
    if (!component.params || typeof component.params !== 'object' || Array.isArray(component.params)) {
      diagnostics.push({ severity: 'error', message: `${refdes || id} needs a parameter object.`, componentId: id || undefined });
      continue;
    }
    for (const [key, value] of Object.entries(component.params)) {
      const parameter = definition.parameters.find((candidate) => candidate.key === key);
      if (!parameter) continue; // Internal fault flags and model state may be additional parameters.
      if (parameter.kind === 'number') {
        const numeric = typeof value === 'boolean' || value == null ? Number.NaN : parseEngineering(value);
        if (!Number.isFinite(numeric)) diagnostics.push({ severity: 'error', message: `${refdes || id} ${key} must be a finite number or engineering value.`, componentId: id || undefined });
        else if ((parameter.min !== undefined && numeric < parameter.min) || (parameter.max !== undefined && numeric > parameter.max)) {
          diagnostics.push({ severity: 'error', message: `${refdes || id} ${key} is outside the supported range${parameter.min !== undefined && parameter.max !== undefined ? ` ${parameter.min} to ${parameter.max}` : ''}.`, componentId: id || undefined });
        }
      } else if (parameter.kind === 'boolean' && typeof value !== 'boolean') {
        diagnostics.push({ severity: 'error', message: `${refdes || id} ${key} must be true or false.`, componentId: id || undefined });
      } else if (parameter.kind === 'select' && !parameter.options?.some((option) => String(option.value) === String(value))) {
        diagnostics.push({ severity: 'error', message: `${refdes || id} ${key} has an unsupported option.`, componentId: id || undefined });
      }
    }
  }
  for (const wire of circuit.wires) {
    if (!wire || typeof wire !== 'object' || !wire.from || !wire.to || typeof wire.from.componentId !== 'string' || typeof wire.to.componentId !== 'string' || typeof wire.from.pin !== 'string' || typeof wire.to.pin !== 'string') {
      diagnostics.push({ severity: 'error', message: 'Every wire needs two valid terminal references.' });
      continue;
    }
    if (!wire.id) diagnostics.push({ severity: 'error', message: 'Every wire needs an id.' });
    else {
      if (wireIds.has(wire.id)) diagnostics.push({ severity: 'error', message: `Duplicate wire id ${wire.id}.` });
      wireIds.add(wire.id);
    }
    const component = circuit.components.find((candidate) => candidate?.id === wire.from.componentId);
    const other = circuit.components.find((candidate) => candidate?.id === wire.to.componentId);
    if (!component || !other) diagnostics.push({ severity: 'error', message: `Wire ${wire.id} has a missing component.` });
    else {
      try {
        getPinPosition(component, wire.from.pin);
        getPinPosition(other, wire.to.pin);
      } catch {
        diagnostics.push({ severity: 'error', message: `Wire ${wire.id} has an invalid terminal.` });
      }
    }
  }
  if (circuit.components.length === 0) diagnostics.push({ severity: 'info', message: 'Place components to begin a circuit.' });
  validateReusableMetadata(circuit, diagnostics);
  return diagnostics;
}

function metadataObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

/** Validate optional reusable-circuit metadata without requiring it in old files. */
function validateReusableMetadata(circuit: Circuit, diagnostics: Diagnostic[]): void {
  const definitionIds = new Set<string>();
  if (circuit.subcircuits !== undefined) {
    if (!Array.isArray(circuit.subcircuits)) {
      diagnostics.push({ severity: 'error', message: 'Subcircuits must be an array.' });
    } else {
      circuit.subcircuits.forEach((value, index) => {
        const definition = metadataObject(value);
        if (!definition) {
          diagnostics.push({ severity: 'error', message: `Subcircuit ${index + 1} must be an object.` });
          return;
        }
        const id = typeof definition.id === 'string' && definition.id ? definition.id : '';
        const name = typeof definition.name === 'string' && definition.name.trim() ? definition.name : '';
        if (!id) diagnostics.push({ severity: 'error', message: `Subcircuit ${index + 1} needs a unique id.` });
        else if (definitionIds.has(id)) diagnostics.push({ severity: 'error', message: `Duplicate subcircuit id ${id}.` });
        else definitionIds.add(id);
        if (!name) diagnostics.push({ severity: 'error', message: `Subcircuit ${id || index + 1} needs a name.` });
        if (!Array.isArray(definition.components) || !Array.isArray(definition.wires)) {
          diagnostics.push({ severity: 'error', message: `Subcircuit ${id || index + 1} needs component and wire arrays.` });
          return;
        }
        const flat = { id: id || `subcircuit-${index + 1}`, name: name || `Subcircuit ${index + 1}`, components: definition.components, wires: definition.wires } as Circuit;
        for (const diagnostic of validateCircuit(flat).filter((candidate) => candidate.severity === 'error')) {
          diagnostics.push({ severity: 'error', message: `Subcircuit ${id || index + 1}: ${diagnostic.message}` });
        }
      });
    }
  }

  if (circuit.groups === undefined) return;
  if (!Array.isArray(circuit.groups)) {
    diagnostics.push({ severity: 'error', message: 'Circuit groups must be an array.' });
    return;
  }
  const groupIds = new Set<string>();
  const componentIds = new Set(circuit.components.map((component) => component?.id).filter((id): id is string => typeof id === 'string'));
  circuit.groups.forEach((value, index) => {
    const group = metadataObject(value);
    if (!group) {
      diagnostics.push({ severity: 'error', message: `Circuit group ${index + 1} must be an object.` });
      return;
    }
    const id = typeof group.id === 'string' && group.id ? group.id : '';
    if (!id) diagnostics.push({ severity: 'error', message: `Circuit group ${index + 1} needs a unique id.` });
    else if (groupIds.has(id)) diagnostics.push({ severity: 'error', message: `Duplicate circuit group id ${id}.` });
    else groupIds.add(id);
    if (typeof group.name !== 'string' || !group.name.trim()) diagnostics.push({ severity: 'error', message: `Circuit group ${id || index + 1} needs a name.` });
    if (typeof group.subcircuitId !== 'string' || !definitionIds.has(group.subcircuitId)) {
      diagnostics.push({ severity: 'error', message: `Circuit group ${id || index + 1} refers to a missing subcircuit.` });
    }
    if (group.instanceId !== undefined && (typeof group.instanceId !== 'string' || !group.instanceId)) {
      diagnostics.push({ severity: 'error', message: `Circuit group ${id || index + 1} has an invalid instance id.` });
    }
    if (!Array.isArray(group.componentIds) || group.componentIds.some((componentId) => typeof componentId !== 'string' || !componentId)) {
      diagnostics.push({ severity: 'error', message: `Circuit group ${id || index + 1} needs a component id array.` });
      return;
    }
    for (const componentId of group.componentIds) {
      if (!componentIds.has(componentId)) diagnostics.push({ severity: 'error', message: `Circuit group ${id || index + 1} refers to missing component ${componentId}.` });
    }
  });
}

export function componentVoltage(point: OperatingPoint | undefined, circuit: Circuit, component: CircuitComponent, pinA = '1', pinB = '2'): number {
  if (!point) return Number.NaN;
  const netlist = buildNetlist(circuit);
  const a = getNetForPin(netlist, { componentId: component.id, pin: pinA });
  const b = getNetForPin(netlist, { componentId: component.id, pin: pinB });
  if (!a || !b) return Number.NaN;
  const voltageA = a === '0' ? 0 : point.nodes.find((node) => node.id === a)?.voltage ?? Number.NaN;
  const voltageB = b === '0' ? 0 : point.nodes.find((node) => node.id === b)?.voltage ?? Number.NaN;
  return voltageA - voltageB;
}

export function makeWire(id: string, from: PinRef, to: PinRef): Wire {
  return { id, from, to };
}

export function circuitFingerprint(circuit: Circuit): string {
  const components = [...circuit.components].sort((a, b) => a.id.localeCompare(b.id)).map((component) => `${component.id}:${component.type}:${JSON.stringify(component.params)}`).join('|');
  const wires = [...circuit.wires].sort((a, b) => a.id.localeCompare(b.id)).map((wire) => `${wire.id}:${pinKey(wire.from)}:${pinKey(wire.to)}`).join('|');
  return `${components}||${wires}`;
}
