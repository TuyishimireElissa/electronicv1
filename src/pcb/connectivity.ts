import { faultStructureError, type PcbFault } from './faults';
import {
  distance, distancePointSegment, distanceSegmentSegment, padCenter, padRadius, pointAt, pointInPolygon, sampleSegment,
} from './geometry';
import { FOOTPRINTS } from './footprints';
import type { CopperLayer, PcbBoard, Point } from './model';

/**
 * Copper connectivity of a board. Copper items are pads (per pad, not per component), track segments,
 * vias and zones. Two items are connected when their copper overlaps on a shared layer. Faults on
 * copper change the item list: an open track or a cracked track is split in two, a damaged via is
 * split into a top half and a bottom half, and a lifted pad is removed. The rule that halves of the
 * same element never connect directly is what makes the splits open circuits.
 *
 * Rules (documented in docs/PCB_MODEL.md):
 * - A through-hole pad has copper on both layers; an SMD pad on its own layer.
 * - A track connects only to items on its layer. A via joins F.Cu and B.Cu at its centre.
 * - A zone connects to every item on its layer whose centre (pad, via) or any sampled point (track) lies inside its outline.
 *   Zones do not connect to other zones directly. Two zones join through a via or pad they both reach.
 */
export interface CopperItem {
  id: string;
  /** Board element that owns the copper: a pad (`component:pad`), track id, via id or zone id. */
  element: string;
  kind: 'pad' | 'track' | 'via' | 'zone';
  layers: CopperLayer[];
  center?: Point;
  radius?: number;
  a?: Point;
  b?: Point;
  width?: number;
  polygon?: Point[];
}

export interface CopperModel {
  items: CopperItem[];
  /** Pairs of item indices that are directly connected. */
  edges: [number, number][];
  /** Why a copper fault has no effect, keyed by fault id. Active copper faults are absent. */
  inactive: Record<string, string>;
}

const padElement = (componentId: string, padNumber: string) => `${componentId}:${padNumber}`;
export { padElement };

function sharedLayer(a: CopperItem, b: CopperItem): boolean {
  return a.layers.some((layer) => b.layers.includes(layer));
}

function zoneContains(zone: CopperItem, item: CopperItem): boolean {
  const polygon = zone.polygon ?? [];
  if (item.kind === 'track' && item.a && item.b) return sampleSegment(item.a, item.b).some((point) => pointInPolygon(point, polygon));
  if (item.center) return pointInPolygon(item.center, polygon);
  return false;
}

function connects(a: CopperItem, b: CopperItem): boolean {
  if (a.element === b.element) return false;
  if (a.kind === 'zone' && b.kind === 'zone') return false;
  if (a.kind === 'zone' || b.kind === 'zone') {
    const zone = a.kind === 'zone' ? a : b;
    const other = a.kind === 'zone' ? b : a;
    if (!other.layers.includes(zone.layers[0])) return false;
    return zoneContains(zone, other);
  }
  if (!sharedLayer(a, b)) return false;
  const pointLike = (item: CopperItem) => item.kind === 'pad' || item.kind === 'via';
  if (pointLike(a) && pointLike(b)) return distance(a.center!, b.center!) <= a.radius! + b.radius!;
  if (pointLike(a) && b.kind === 'track') return distancePointSegment(a.center!, b.a!, b.b!) <= a.radius! + b.width! / 2;
  if (pointLike(b) && a.kind === 'track') return distancePointSegment(b.center!, a.a!, a.b!) <= b.radius! + a.width! / 2;
  if (a.kind === 'track' && b.kind === 'track') return distanceSegmentSegment(a.a!, a.b!, b.a!, b.b!) <= (a.width! + b.width!) / 2;
  return false;
}

/** Builds copper items for the board with its copper faults applied. Structurally invalid faults are reported as inactive. */
export function buildCopper(board: PcbBoard, faults: PcbFault[] = board.faults): CopperModel {
  const inactive: Record<string, string> = {};
  const liftedPads = new Set<string>();
  const openOrCracked = new Map<string, PcbFault>();
  const damagedVias = new Set<string>();
  const items: CopperItem[] = [];

  for (const fault of faults) {
    const structural = faultStructureError(board, fault);
    if (structural) { inactive[fault.id] = structural; continue; }
    if (fault.kind === 'lifted-pad') {
      const element = padElement(fault.componentId, fault.padNumber);
      if (liftedPads.has(element)) inactive[fault.id] = 'This pad is already lifted.';
      else liftedPads.add(element);
    } else if (fault.kind === 'open-track' || fault.kind === 'resistive-track') {
      if (openOrCracked.has(fault.trackId)) inactive[fault.id] = 'Another fault already breaks this track.';
      else openOrCracked.set(fault.trackId, fault);
    } else if (fault.kind === 'damaged-via') {
      if (damagedVias.has(fault.viaId)) inactive[fault.id] = 'This via is already damaged.';
      else damagedVias.add(fault.viaId);
    }
  }

  for (const component of board.components) {
    const footprint = FOOTPRINTS[component.footprint];
    for (const pad of footprint.pads) {
      const element = padElement(component.id, pad.number);
      if (liftedPads.has(element)) continue;
      items.push({ id: `pad:${element}`, element, kind: 'pad', layers: [...pad.layers], center: padCenter(component, pad), radius: padRadius(pad) });
    }
  }

  for (const track of board.tracks) {
    const fault = openOrCracked.get(track.id);
    const layers = [track.layer];
    const length = distance(track.from, track.to);
    if (fault?.kind === 'open-track') {
      const half = fault.gapMm / 2 / length;
      const headEnd = pointAt(track.from, track.to, 0.5 - half);
      const tailStart = pointAt(track.from, track.to, 0.5 + half);
      items.push({ id: `track:${track.id}:head`, element: track.id, kind: 'track', layers, a: track.from, b: headEnd, width: track.width });
      items.push({ id: `track:${track.id}:tail`, element: track.id, kind: 'track', layers, a: tailStart, b: track.to, width: track.width });
    } else if (fault?.kind === 'resistive-track') {
      const middle = pointAt(track.from, track.to, 0.5);
      items.push({ id: `track:${track.id}:head`, element: track.id, kind: 'track', layers, a: track.from, b: middle, width: track.width });
      items.push({ id: `track:${track.id}:tail`, element: track.id, kind: 'track', layers, a: middle, b: track.to, width: track.width });
    } else {
      items.push({ id: `track:${track.id}`, element: track.id, kind: 'track', layers, a: track.from, b: track.to, width: track.width });
    }
  }

  for (const via of board.vias) {
    const radius = via.diameter / 2;
    if (damagedVias.has(via.id)) {
      items.push({ id: `via:${via.id}:F`, element: via.id, kind: 'via', layers: ['F.Cu'], center: { x: via.x, y: via.y }, radius });
      items.push({ id: `via:${via.id}:B`, element: via.id, kind: 'via', layers: ['B.Cu'], center: { x: via.x, y: via.y }, radius });
    } else {
      items.push({ id: `via:${via.id}`, element: via.id, kind: 'via', layers: ['F.Cu', 'B.Cu'], center: { x: via.x, y: via.y }, radius });
    }
  }

  for (const zone of board.zones) {
    items.push({ id: `zone:${zone.id}`, element: zone.id, kind: 'zone', layers: [zone.layer], polygon: zone.points });
  }

  const edges: [number, number][] = [];
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      if (connects(items[i], items[j])) edges.push([i, j]);
    }
  }
  return { items, edges, inactive };
}

export interface NetInfo {
  /** Net id used by the compiled circuit, for example "N3". */
  id: string;
  /** Name from a zone or test point, or the generated id when nothing names it. */
  name: string;
  /** Item indices (into `CopperModel.items`) that belong to this net. */
  itemIndices: number[];
  /** Pad elements (`component:pad`) on this net. */
  pads: string[];
  /** Board elements (tracks, vias, zones, test points) touching this net. */
  elements: string[];
  /** True when more than one name reaches this net, which means copper joins two named nets. */
  shorted: boolean;
}

export interface Connectivity {
  model: CopperModel;
  nets: NetInfo[];
  /** Net id for each copper item index. */
  itemNet: string[];
  /** Net id for each pad element. Lifted pads are absent. */
  padNet: Record<string, string>;
  /** Net ids for each board element (track, via, zone, test point). A split track has two. */
  elementNets: Record<string, string[]>;
  /** Human-readable diagnostics, for example two named nets joined by copper. */
  diagnostics: string[];
}

class UnionFind {
  private parent: number[];
  constructor(size: number) { this.parent = Array.from({ length: size }, (_, index) => index); }
  find(index: number): number {
    let root = index;
    while (this.parent[root] !== root) root = this.parent[root];
    let current = index;
    while (this.parent[current] !== root) { const next = this.parent[current]; this.parent[current] = root; current = next; }
    return root;
  }
  union(a: number, b: number): void { this.parent[this.find(a)] = this.find(b); }
}

/** Groups copper items into nets, names them from zones and test points, and reports shorts. */
export function buildConnectivity(board: PcbBoard, faults: PcbFault[] = board.faults): Connectivity {
  const model = buildCopper(board, faults);
  const union = new UnionFind(model.items.length);
  for (const [a, b] of model.edges) union.union(a, b);

  const testPointNames = new Map<string, string>();
  for (const component of board.components) {
    if (component.netName) testPointNames.set(component.id, component.netName);
  }

  const rootOrder: number[] = [];
  const rootIndex = new Map<number, number>();
  model.items.forEach((_, index) => {
    const root = union.find(index);
    if (!rootIndex.has(root)) { rootIndex.set(root, rootOrder.length); rootOrder.push(root); }
  });

  const groups = rootOrder.map(() => [] as number[]);
  const itemNet: string[] = [];
  model.items.forEach((_, index) => {
    const group = rootIndex.get(union.find(index))!;
    groups[group].push(index);
  });

  const nets: NetInfo[] = [];
  const diagnostics: string[] = [];
  groups.forEach((itemIndices, group) => {
    const id = `N${group + 1}`;
    const labels = new Set<string>();
    const pads = new Set<string>();
    const elements = new Set<string>();
    for (const index of itemIndices) {
      const item = model.items[index];
      itemNet[index] = id;
      if (item.kind === 'pad') {
        pads.add(item.element);
        const componentId = item.element.split(':')[0];
        const label = testPointNames.get(componentId);
        if (label) labels.add(label);
      } else {
        elements.add(item.element);
        if (item.kind === 'zone') {
          const zone = board.zones.find((candidate) => candidate.id === item.element);
          if (zone) labels.add(zone.netName);
        }
      }
    }
    // A test point pad is a named pad, so its element is listed among the net's elements too.
    for (const pad of pads) elements.add(pad.split(':')[0]);
    const names = [...labels].sort();
    const shorted = names.length > 1;
    if (shorted) diagnostics.push(`${names.map((name) => `"${name}"`).join(' and ')} are joined by copper.`);
    nets.push({
      id,
      name: names.length ? names.join('/') : id,
      itemIndices,
      pads: [...pads].sort(),
      elements: [...elements].sort(),
      shorted,
    });
  });

  const padNet: Record<string, string> = {};
  const elementNets: Record<string, string[]> = {};
  model.items.forEach((item, index) => {
    if (item.kind === 'pad') padNet[item.element] = itemNet[index];
    if (item.kind !== 'pad') {
      const list = elementNets[item.element] ?? [];
      if (!list.includes(itemNet[index])) list.push(itemNet[index]);
      elementNets[item.element] = list;
    }
  });
  for (const component of board.components) {
    if (!component.netName) continue;
    const pad = FOOTPRINTS[component.footprint].pads[0];
    const element = padElement(component.id, pad.number);
    if (padNet[element]) elementNets[component.id] = [padNet[element]];
  }
  return { model, nets, itemNet, padNet, elementNets, diagnostics };
}

/**
 * Net for a board element (a pad `componentId:padNumber`, or a track, via or zone id), or undefined
 * when it has no copper, for example a fully lifted pad.
 */
export function netOfElement(connectivity: Connectivity, element: string): string | undefined {
  return connectivity.padNet[element] ?? connectivity.elementNets[element]?.[0];
}
