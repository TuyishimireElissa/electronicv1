/**
 * The laboratory's fixed dimensions and the geometry derived from the bench. Pure functions, no three.js, so the rules can
 * be tested without WebGL. Units are board millimetres (the same units as the rest of the PCB 3D scene).
 *
 * Sources for the dimensions are in docs/LAB_ENVIRONMENT.md. They are design values for a small electronics repair or
 * test bench, not measurements of any particular laboratory.
 */

export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const LAB_MM = {
  /** ESD mat thickness (a dissipative rubber mat is typically about 2 mm). */
  matThickness: 2,
  /** How far the mat extends past the area the instruments may occupy. */
  matMargin: 30,
  /** Work surface height above the floor (a common bench height is about 750 mm to 900 mm). */
  workSurfaceHeight: 750,
  /** Thickness of the bench top slab. */
  topThickness: 30,
  /**
   * Smallest bench top. The top is wider than the mat so that there is room beside the mat for the task lamp, the
   * soldering stand and the component tray (design placeholder, not a measured bench).
   */
  topMinWidth: 1200,
  topMinDepth: 600,
  /** Minimum margin between the mat and the top edge. */
  topEdgeMargin: 60,
  /** Room: the side walls sit this far from the bench centre; the back wall sits this far behind it. */
  roomHalfWidth: 2000,
  roomBackDistance: 1200,
  roomFrontDistance: 1600,
  /** Ceiling height above the floor. */
  ceilingHeight: 2700,
  /** Leg inset from the top corners, and the leg square section. */
  legInset: 50,
  legSize: 40,
  /** Floor tile size (ESD vinyl tiles are commonly 600 mm square). */
  floorTile: 600,
} as const;

export interface LabLayout {
  /** Top face of the ESD mat. Instruments and the board stand on this height. */
  matTopY: number;
  /** Underside of the mat, on the top face of the bench top. */
  tableTopY: number;
  /** Underside of the bench top; the legs run from here down to the floor. */
  tableBottomY: number;
  floorY: number;
  ceilingY: number;
  mat: Rect;
  table: Rect;
  room: Rect;
  backWallZ: number;
  sideWallX: { left: number; right: number };
  /** Centre of the bench in plan, used by the camera and the lights. */
  centre: { x: number; z: number };
}

function centred(outer: Rect, width: number, depth: number): Rect {
  const cx = (outer.minX + outer.maxX) / 2;
  const cz = (outer.minZ + outer.maxZ) / 2;
  return { minX: cx - width / 2, maxX: cx + width / 2, minZ: cz - depth / 2, maxZ: cz + depth / 2 };
}

/**
 * The laboratory layout for a bench. `bench` is the area the instruments may occupy (the board bounds, with margins) and
 * `surfaceY` is the height of the board's underside, where instruments rest.
 */
export function labLayout(bench: Rect, surfaceY: number): LabLayout {
  const matTopY = surfaceY;
  const tableTopY = matTopY - LAB_MM.matThickness;
  const tableBottomY = tableTopY - LAB_MM.topThickness;
  const floorY = tableTopY - LAB_MM.workSurfaceHeight;
  const mat = {
    minX: bench.minX - LAB_MM.matMargin,
    maxX: bench.maxX + LAB_MM.matMargin,
    minZ: bench.minZ - LAB_MM.matMargin,
    maxZ: bench.maxZ + LAB_MM.matMargin,
  };
  const matWidth = mat.maxX - mat.minX;
  const matDepth = mat.maxZ - mat.minZ;
  const table = centred(
    mat,
    Math.max(LAB_MM.topMinWidth, matWidth + 2 * LAB_MM.topEdgeMargin),
    Math.max(LAB_MM.topMinDepth, matDepth + 2 * LAB_MM.topEdgeMargin),
  );
  const centre = { x: (table.minX + table.maxX) / 2, z: (table.minZ + table.maxZ) / 2 };
  const room = {
    minX: centre.x - LAB_MM.roomHalfWidth,
    maxX: centre.x + LAB_MM.roomHalfWidth,
    minZ: centre.z - LAB_MM.roomBackDistance,
    maxZ: centre.z + LAB_MM.roomFrontDistance,
  };
  return {
    matTopY,
    tableTopY,
    tableBottomY,
    floorY,
    ceilingY: floorY + LAB_MM.ceilingHeight,
    mat,
    table,
    room,
    backWallZ: room.minZ,
    sideWallX: { left: room.minX, right: room.maxX },
    centre,
  };
}

/** Whether `inner` lies inside `outer` (inclusive). */
export function rectContains(outer: Rect, inner: Rect): boolean {
  return inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minZ >= outer.minZ && inner.maxZ <= outer.maxZ;
}

/**
 * Decorative bench objects, in plan. Each zone lies on the bench top outside the ESD mat, so a learner can never place an
 * instrument on top of a decorative object, and decorative objects never sit in the instrument zone.
 */
export interface DecorZone extends Rect {
  name: 'tool-board' | 'component-tray' | 'soldering-stand' | 'task-lamp' | 'ground-point';
}

export function decorZones(layout: LabLayout): DecorZone[] {
  const { table, mat } = layout;
  // Strips beside the mat: the left strip holds the lamp and the stand, the right strip holds the tray.
  const leftStripMaxX = mat.minX - 20;
  const rightStripMinX = mat.maxX + 20;
  return [
    // Tool board: a vertical panel along the back edge, behind the mat, across the full top width.
    { name: 'tool-board', minX: table.minX + 120, maxX: table.maxX - 120, minZ: table.minZ + 4, maxZ: table.minZ + 16 },
    // Component tray: back-right strip, clear of the mat.
    { name: 'component-tray', minX: rightStripMinX, maxX: rightStripMinX + 180, minZ: mat.minZ + 20, maxZ: mat.minZ + 150 },
    // Soldering stand: front-left strip, clear of the mat.
    { name: 'soldering-stand', minX: leftStripMaxX - 90, maxX: leftStripMaxX, minZ: mat.maxZ - 140, maxZ: mat.maxZ - 50 },
    // Task lamp: back-left strip, clear of the mat.
    { name: 'task-lamp', minX: table.minX + 50, maxX: table.minX + 190, minZ: mat.minZ + 40, maxZ: mat.minZ + 180 },
    // Ground point: the snap on the mat's front-left corner, in the mat margin outside the instrument area.
    { name: 'ground-point', minX: mat.minX + 6, maxX: mat.minX + 26, minZ: mat.maxZ - 26, maxZ: mat.maxZ - 6 },
  ];
}
