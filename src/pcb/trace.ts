import type { PcbCompiled } from './compile';
import { netOfElement } from './connectivity';

/**
 * Traces the connection between two board elements. Inside one net the trace follows copper
 * (tracks, vias, zones, pads) item by item. Between nets it follows active fault links (cracked
 * tracks, bridges), and says so, because such a path is not clean copper. It never passes through
 * a component: a part connects its own pins, not its pads to other pads.
 */
export interface TraceResult {
  connected: boolean;
  /** Board element ids along the copper path, from A to B. Empty when connected through faults or not at all. */
  copperPath: string[];
  /** Fault links crossed between nets, when the connection needs them. */
  throughFaults: string[];
  message: string;
}

export function traceConnection(compiled: PcbCompiled, fromElement: string, toElement: string): TraceResult {
  const { model, nets } = compiled.connectivity;
  const fromNet = netOfElement(compiled.connectivity, fromElement);
  const toNet = netOfElement(compiled.connectivity, toElement);
  if (!fromNet) return { connected: false, copperPath: [], throughFaults: [], message: 'Point A has no copper: the pad is lifted or the part is missing.' };
  if (!toNet) return { connected: false, copperPath: [], throughFaults: [], message: 'Point B has no copper: the pad is lifted or the part is missing.' };

  if (fromNet === toNet) {
    const starts = model.items.flatMap((item, index) => (item.element === fromElement ? [index] : []));
    const goals = new Set(model.items.flatMap((item, index) => (item.element === toElement ? [index] : [])));
    const adjacency = new Map<number, number[]>();
    for (const [a, b] of model.edges) {
      adjacency.set(a, [...(adjacency.get(a) ?? []), b]);
      adjacency.set(b, [...(adjacency.get(b) ?? []), a]);
    }
    const previous = new Map<number, number>();
    const queue = [...starts];
    const seen = new Set(starts);
    let found: number | undefined = starts.find((index) => goals.has(index));
    while (found === undefined && queue.length) {
      const current = queue.shift()!;
      for (const next of adjacency.get(current) ?? []) {
        if (seen.has(next)) continue;
        seen.add(next);
        previous.set(next, current);
        if (goals.has(next)) { found = next; break; }
        queue.push(next);
      }
    }
    if (found !== undefined) {
      const chain: number[] = [found];
      while (!starts.includes(chain[0]) && previous.has(chain[0])) chain.unshift(previous.get(chain[0])!);
      const path: string[] = [];
      for (const index of chain) {
        const element = model.items[index].element;
        if (!path.includes(element)) path.push(element);
      }
      return { connected: true, copperPath: path, throughFaults: [], message: `Connected by copper through ${path.length} element${path.length === 1 ? '' : 's'}.` };
    }
    return { connected: true, copperPath: [], throughFaults: [], message: 'Connected by copper.' };
  }

  // Different nets: look for a route across active fault links only.
  const netName = (id: string) => nets.find((net) => net.id === id)?.name ?? id;
  const links = compiled.links;
  const previous = new Map<string, { net: string; link: string }>();
  const queue = [fromNet];
  const seen = new Set([fromNet]);
  while (queue.length) {
    const current = queue.shift()!;
    if (current === toNet) break;
    for (const link of links) {
      const next = link.a === current ? link.b : link.b === current ? link.a : undefined;
      if (!next || seen.has(next)) continue;
      seen.add(next);
      previous.set(next, { net: current, link: link.faultId });
      queue.push(next);
    }
  }
  if (seen.has(toNet)) {
    const used: string[] = [];
    let node = toNet;
    while (node !== fromNet) {
      const step = previous.get(node)!;
      used.unshift(step.link);
      node = step.net;
    }
    const labels = used.map((id) => links.find((link) => link.faultId === id)?.label ?? id);
    return { connected: true, copperPath: [], throughFaults: used, message: `Not clean copper: connected only through ${labels.join(', ')}.` };
  }
  return { connected: false, copperPath: [], throughFaults: [], message: `Not connected: ${netName(fromNet)} and ${netName(toNet)} are separate nets.` };
}
