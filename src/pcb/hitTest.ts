import type { CopperLayer, PcbBoard, Point } from './model';
import { FOOTPRINTS } from './footprints';
import { distance, distancePointSegment, padCenter, padRadius, pointInPolygon, rotateOffset } from './geometry';

/**
 * Hit-testing for the PCB board view. Given a point in board millimetres and the copper layers
 * currently shown, it returns the board element under the point. Element ids match the model:
 * a pad is `componentId:padNumber`, and tracks, vias, zones and components use their own ids.
 * Pads win over vias, vias over tracks, tracks over zones, and zones over component bodies. Within
 * one class the nearest element wins.
 */
export type HitKind = 'pad' | 'via' | 'track' | 'zone' | 'component';

export interface HitResult {
  element: string;
  kind: HitKind;
  distanceMm: number;
}

const PRIORITY: Record<HitKind, number> = { pad: 0, via: 1, track: 2, zone: 3, component: 4 };
/** Extra reach beyond the copper edge, so thin tracks are easy to click (mm). */
export const PICK_TOLERANCE_MM = 0.3;

export function hitTest(board: PcbBoard, point: Point, visibleLayers: CopperLayer[]): HitResult | null {
  const candidates: HitResult[] = [];
  const visible = (layers: CopperLayer[]) => layers.some((layer) => visibleLayers.includes(layer));

  for (const component of board.components) {
    const footprint = FOOTPRINTS[component.footprint];
    for (const pad of footprint.pads) {
      if (!visible(pad.layers)) continue;
      const centre = padCenter(component, pad);
      const edge = distance(point, centre) - padRadius(pad);
      if (edge <= PICK_TOLERANCE_MM) candidates.push({ element: `${component.id}:${pad.number}`, kind: 'pad', distanceMm: Math.max(0, edge) });
    }
  }

  for (const via of board.vias) {
    const edge = distance(point, via) - via.diameter / 2;
    if (edge <= PICK_TOLERANCE_MM) candidates.push({ element: via.id, kind: 'via', distanceMm: Math.max(0, edge) });
  }

  for (const track of board.tracks) {
    if (!visible([track.layer])) continue;
    const edge = distancePointSegment(point, track.from, track.to) - track.width / 2;
    if (edge <= PICK_TOLERANCE_MM) candidates.push({ element: track.id, kind: 'track', distanceMm: Math.max(0, edge) });
  }

  for (const zone of board.zones) {
    if (!visible([zone.layer])) continue;
    if (pointInPolygon(point, zone.points)) candidates.push({ element: zone.id, kind: 'zone', distanceMm: 0 });
  }

  for (const component of board.components) {
    const footprint = FOOTPRINTS[component.footprint];
    const half = footprint.body;
    const corners: Point[] = half.shape === 'circle'
      ? Array.from({ length: 16 }, (_, index) => {
        const angle = (index / 16) * Math.PI * 2;
        return { x: Math.cos(angle) * half.width / 2, y: Math.sin(angle) * half.width / 2 };
      })
      : [
        { x: -half.width / 2, y: -half.height / 2 },
        { x: half.width / 2, y: -half.height / 2 },
        { x: half.width / 2, y: half.height / 2 },
        { x: -half.width / 2, y: half.height / 2 },
      ];
    const polygon = corners.map((corner) => {
      const rotated = rotateOffset(corner, component.rotation);
      return { x: component.x + rotated.x, y: component.y + rotated.y };
    });
    if (pointInPolygon(point, polygon)) candidates.push({ element: component.id, kind: 'component', distanceMm: 0 });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind] || a.distanceMm - b.distanceMm || a.element.localeCompare(b.element));
  return candidates[0];
}

/** A representative point for an element, used to place probe markers and fault marks. */
export function elementPoint(board: PcbBoard, element: string): Point | undefined {
  const index = element.lastIndexOf(':');
  if (index >= 0) {
    const componentId = element.slice(0, index);
    const padNumber = element.slice(index + 1);
    const component = board.components.find((candidate) => candidate.id === componentId);
    if (component) {
      const pad = FOOTPRINTS[component.footprint].pads.find((candidate) => candidate.number === padNumber);
      if (pad) return padCenter(component, pad);
    }
  }
  const via = board.vias.find((candidate) => candidate.id === element);
  if (via) return { x: via.x, y: via.y };
  const track = board.tracks.find((candidate) => candidate.id === element);
  if (track) return { x: (track.from.x + track.to.x) / 2, y: (track.from.y + track.to.y) / 2 };
  const zone = board.zones.find((candidate) => candidate.id === element);
  if (zone) {
    const x = zone.points.reduce((sum, point) => sum + point.x, 0) / zone.points.length;
    const y = zone.points.reduce((sum, point) => sum + point.y, 0) / zone.points.length;
    return { x, y };
  }
  const component = board.components.find((candidate) => candidate.id === element);
  if (component) return { x: component.x, y: component.y };
  return undefined;
}

/** Maps a pointer position to board millimetres for an SVG with preserveAspectRatio "xMidYMid meet". */
export function clientToBoard(
  rect: { left: number; top: number; width: number; height: number },
  view: { x: number; y: number; w: number; h: number },
  clientX: number,
  clientY: number,
): Point {
  const scale = Math.min(rect.width / view.w, rect.height / view.h);
  const offsetX = (rect.width - view.w * scale) / 2;
  const offsetY = (rect.height - view.h * scale) / 2;
  return {
    x: view.x + (clientX - rect.left - offsetX) / scale,
    y: view.y + (clientY - rect.top - offsetY) / scale,
  };
}
