import { FOOTPRINTS, type FootprintPad } from '../pcb/footprints';
import { footprintPad, padCenter } from '../pcb/geometry';
import type { CopperLayer, PcbBoard, PcbComponent, Point } from '../pcb/model';

/**
 * Pure description of a board for the 3D bench. It holds no three.js objects, so the same
 * geometry is tested without WebGL. Every element keeps the id the electrical model uses
 * (`componentId:padNumber` for pads, track and via ids as they are), so a 3D object, a probe
 * and a measurement all refer to one identity. Positions are board millimetres.
 */

export interface SceneComponent {
  id: string;
  refdes: string;
  footprint: string;
  x: number;
  y: number;
  rotation: number;
  /** Simplified body footprint in board millimetres (not a manufacturer outline). */
  body: { width: number; height: number };
}

export interface ScenePad {
  elementId: string;
  componentId: string;
  padNumber: string;
  x: number;
  y: number;
  shape: FootprintPad['shape'];
  width: number;
  height: number;
  drill: number | null;
  layers: CopperLayer[];
  isTestPoint: boolean;
}

export interface SceneTrack {
  elementId: string;
  layer: CopperLayer;
  from: Point;
  to: Point;
  width: number;
}

export interface SceneVia {
  elementId: string;
  x: number;
  y: number;
  diameter: number;
  drill: number;
}

export interface BoardScene {
  boardId: string;
  width: number;
  height: number;
  thicknessMm: number;
  components: SceneComponent[];
  pads: ScenePad[];
  tracks: SceneTrack[];
  vias: SceneVia[];
}

/** Simplified body sizes by footprint, in millimetres. They are educational proportions, not catalogue dimensions. */
const BODY_MM: Record<string, { width: number; height: number }> = {
  'axial-400': { width: 6.5, height: 2.5 },
  'smd-0805': { width: 2.0, height: 1.25 },
  'led-5mm': { width: 5.0, height: 5.0 },
  'header-2': { width: 5.08, height: 2.54 },
  'test-point': { width: 1.5, height: 1.5 },
  'to-92': { width: 4.5, height: 4.5 },
};

function sceneComponent(component: PcbComponent): SceneComponent {
  return {
    id: component.id,
    refdes: component.refdes,
    footprint: component.footprint,
    x: component.x,
    y: component.y,
    rotation: component.rotation,
    body: BODY_MM[component.footprint] ?? { width: 2, height: 2 },
  };
}

/** Builds the 3D description of a board from the model. Unknown footprints or missing pads are skipped, not invented. */
export function buildBoardScene(board: PcbBoard): BoardScene {
  const components = board.components.map(sceneComponent);
  const pads: ScenePad[] = [];
  for (const component of board.components) {
    const footprint = FOOTPRINTS[component.footprint];
    if (!footprint) continue;
    for (const pad of footprint.pads) {
      const center = padCenter(component, pad);
      pads.push({
        elementId: `${component.id}:${pad.number}`,
        componentId: component.id,
        padNumber: pad.number,
        x: center.x,
        y: center.y,
        shape: pad.shape,
        width: pad.width,
        height: pad.height,
        drill: pad.drill ?? null,
        layers: [...pad.layers],
        isTestPoint: component.footprint === 'test-point',
      });
    }
  }
  return {
    boardId: board.id,
    width: board.width,
    height: board.height,
    thicknessMm: board.thicknessMm,
    components,
    pads,
    tracks: board.tracks.map((track) => ({
      elementId: track.id,
      layer: track.layer,
      from: { x: track.from.x, y: track.from.y },
      to: { x: track.to.x, y: track.to.y },
      width: track.width,
    })),
    vias: board.vias.map((via) => ({
      elementId: via.id,
      x: via.x,
      y: via.y,
      diameter: via.diameter,
      drill: via.drill,
    })),
  };
}

/** Board position of one pad, or undefined when the element is not a pad of this board. */
export function padPosition(board: PcbBoard, elementId: string): Point | undefined {
  const [componentId, padNumber] = elementId.split(':');
  const component = board.components.find((item) => item.id === componentId);
  if (!component || padNumber === undefined) return undefined;
  const pad = footprintPad(component, padNumber);
  return pad ? padCenter(component, pad) : undefined;
}

/**
 * Where a probe lead touches an element: a pad centre, a via centre or a track midpoint.
 * Returns undefined for an element that is not on this board (for example a stale id).
 */
export function elementAnchor(scene: BoardScene, elementId: string | null): Point | undefined {
  if (!elementId) return undefined;
  const pad = scene.pads.find((item) => item.elementId === elementId);
  if (pad) return { x: pad.x, y: pad.y };
  const via = scene.vias.find((item) => item.elementId === elementId);
  if (via) return { x: via.x, y: via.y };
  const track = scene.tracks.find((item) => item.elementId === elementId);
  if (track) return { x: (track.from.x + track.to.x) / 2, y: (track.from.y + track.to.y) / 2 };
  return undefined;
}
