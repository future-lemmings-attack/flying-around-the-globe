// The terrain tiles of 8K and 16K as numbers: their layout and sizes. It has no DOM, no
// WebGL and no Three.js, so the package check can use it under Node. See docs/terrain.md.

/** The levels that have terrain tiles. */
export type TileLevel = "8k" | "16k";

/** Tiles around the globe, column 0 at 180° W, and from north to south, row 0 in the north. */
export const TILE_COLUMNS = 16;
export const TILE_ROWS = 8;
/** Height cells along one side of a tile. */
export const TILE_CELLS: Record<TileLevel, number> = { "8k": 128, "16k": 256 };
/** Normal map pixels along one side of a tile, without the gutter. */
export const TILE_PIXELS: Record<TileLevel, number> = {
  "8k": 512,
  "16k": 1024,
};
/** Pixels of the neighbours around every side of a normal tile, against seams. */
export const TILE_GUTTER = 4;

/** Tiles within this angle of the looked-at place are wanted, in radians. */
export const TILE_LOAD_ANGLE = (22 * Math.PI) / 180;
/** A tile is released only beyond this angle, so that it does not come and go. */
export const TILE_KEEP_ANGLE = (30 * Math.PI) / 180;
/** Most tiles that are kept at a time; it bounds the graphics memory. */
export const MAX_TILES = 16;
/** The camera looks ahead of the aircraft, so the tiles are chosen around that place. */
const LOOK_AHEAD = (5 * Math.PI) / 180;
/** Width of the blended border of a tile, as a share of its side. */
export const TILE_BAND = 1 / 8;

/** A direction from the middle of the globe, north at +Y. A Vector3 fits. */
export interface Direction {
  x: number;
  y: number;
  z: number;
}

/** A tile by its place in the layout. */
export interface TilePlace {
  row: number;
  column: number;
}

/** Returns the longitude of a direction from 180° W, as a share of the way around. */
const around = ({ x, z }: Direction) => Math.atan2(-z, x) / (2 * Math.PI) + 0.5;

/** Returns the latitude of a direction in radians; the length does not count. */
const latitude = ({ x, y, z }: Direction) => Math.atan2(y, Math.hypot(x, z));

/** Returns the number of a tile, counted row by row from the north-west. */
export const tileKey = ({ row, column }: TilePlace) =>
  row * TILE_COLUMNS + column;

/** Returns the number of the tile that a direction goes through. It allocates nothing. */
export function tileKeyAt(direction: Direction): number {
  const row = Math.floor((0.5 - latitude(direction) / Math.PI) * TILE_ROWS);
  const column = Math.floor(around(direction) * TILE_COLUMNS);
  return (
    Math.min(Math.max(row, 0), TILE_ROWS - 1) * TILE_COLUMNS +
    (column % TILE_COLUMNS)
  );
}

/** Tells which tile a direction goes through. */
export function tileAt(direction: Direction): TilePlace {
  const key = tileKeyAt(direction);
  return { row: Math.floor(key / TILE_COLUMNS), column: key % TILE_COLUMNS };
}

/**
 * Tells the angle between a place and the nearest point of a tile, 0 inside it.
 * Input: latitude and longitude share of the place, and the tile. Returns radians.
 */
function angleToTile(
  lat: number,
  u: number,
  { row, column }: TilePlace,
): number {
  const north = (0.5 - row / TILE_ROWS) * Math.PI;
  const south = north - Math.PI / TILE_ROWS;
  const clamp = (value: number) => Math.min(Math.max(value, south), north);
  /** The angle to a point at a latitude, some longitude away. */
  const angle = (other: number, lon: number) =>
    Math.acos(
      Math.min(
        Math.sin(lat) * Math.sin(other) +
          Math.cos(lat) * Math.cos(other) * Math.cos(lon),
        1,
      ),
    );
  // The longitude from the western edge, and whether the place is between the two.
  const west = (u * TILE_COLUMNS - column + TILE_COLUMNS) % TILE_COLUMNS;
  if (west <= 1) return Math.abs(lat - clamp(lat));
  return Math.min(
    ...[west, west - 1].map((columns) => {
      const lon = (columns / TILE_COLUMNS) * 2 * Math.PI;
      // The nearest point of a meridian is not at the same latitude.
      const nearest = Math.atan2(Math.sin(lat), Math.cos(lat) * Math.cos(lon));
      return Math.min(
        angle(clamp(nearest), lon),
        angle(south, lon),
        angle(north, lon),
      );
    }),
  );
}

/**
 * Chooses the tiles around the aircraft.
 * Input: its position and heading as perpendicular unit vectors, and the angle around the
 * looked-at place within which a tile counts.
 * Returns at most MAX_TILES tiles, the nearest first.
 */
export function selectTiles(
  position: Direction,
  heading: Direction,
  angle: number,
): TilePlace[] {
  const [cos, sin] = [Math.cos(LOOK_AHEAD), Math.sin(LOOK_AHEAD)];
  const centre = {
    x: position.x * cos + heading.x * sin,
    y: position.y * cos + heading.y * sin,
    z: position.z * cos + heading.z * sin,
  };
  const lat = latitude(centre);
  const u = around(centre);
  const found: (TilePlace & { distance: number; middle: number })[] = [];
  for (let row = 0; row < TILE_ROWS; row++)
    for (let column = 0; column < TILE_COLUMNS; column++) {
      const distance = angleToTile(lat, u, { row, column });
      if (distance > angle) continue;
      // Breaks the ties of the tiles that touch the place, and of those at a pole.
      const middleLat = (0.5 - (row + 0.5) / TILE_ROWS) * Math.PI;
      const lon = (u - (column + 0.5) / TILE_COLUMNS) * 2 * Math.PI;
      const middle = -(
        Math.sin(lat) * Math.sin(middleLat) +
        Math.cos(lat) * Math.cos(middleLat) * Math.cos(lon)
      );
      found.push({ row, column, distance, middle });
    }
  return found
    .sort((a, b) => a.distance - b.distance || a.middle - b.middle)
    .slice(0, MAX_TILES)
    .map(({ row, column }) => ({ row, column }));
}

/** The blends along the borders of a tile, each shared with the tiles across. */
export interface BorderBlends {
  /** North, south, west and east. */
  edges: [number, number, number, number];
  /** North-west, north-east, south-west and south-east. */
  corners: [number, number, number, number];
}

/**
 * Calculates the blends of the borders of a tile, so that both sides of a border have the
 * same height. An edge has the smaller blend of its two tiles, a corner the smallest of
 * four. All tiles of a polar row meet at the pole, so it has the smallest blend of them.
 * Input: the tile, and the blend of any tile, 0 for a missing one.
 */
export function neighbourBlends(
  row: number,
  column: number,
  blendAt: (row: number, column: number) => number,
): BorderBlends {
  const west = (column + TILE_COLUMNS - 1) % TILE_COLUMNS;
  const east = (column + 1) % TILE_COLUMNS;
  const pole = () =>
    Math.min(
      ...Array.from({ length: TILE_COLUMNS }, (_, i) => blendAt(row, i)),
    );
  /** The smallest blend of the tiles of this row and another one, in the columns. */
  const shared = (other: number, ...columns: number[]) =>
    other < 0 || other >= TILE_ROWS
      ? pole()
      : Math.min(
          ...columns.flatMap((c) => [blendAt(row, c), blendAt(other, c)]),
        );
  return {
    edges: [
      shared(row - 1, column),
      shared(row + 1, column),
      shared(row, west, column),
      shared(row, column, east),
    ],
    corners: [
      shared(row - 1, west, column),
      shared(row - 1, column, east),
      shared(row + 1, west, column),
      shared(row + 1, column, east),
    ],
  };
}

/** The usual smooth step from 0 at 0 to 1 at 1. */
const smooth = (value: number) => {
  const t = Math.min(Math.max(value, 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * Tells how much of the tile's own height a point of it has; the rest is the High ground.
 * The vertex shader of the tiles has the same rule.
 * Input: the place in the tile from the western and northern edge, 0 to 1; the blend of
 * the tile; and those of neighbourBlends().
 */
export function vertexWeight(
  u: number,
  v: number,
  blend: number,
  { edges, corners }: BorderBlends,
): number {
  const su = smooth(Math.min(u, 1 - u) / TILE_BAND);
  const sv = smooth(Math.min(v, 1 - v) / TILE_BAND);
  const edgeU = edges[u < 0.5 ? 2 : 3];
  const edgeV = edges[v < 0.5 ? 0 : 1];
  const corner = corners[(v < 0.5 ? 0 : 2) + (u < 0.5 ? 0 : 1)];
  const mix = (a: number, b: number, t: number) => a * (1 - t) + b * t;
  return mix(mix(corner, edgeV, su), mix(edgeU, blend, su), sv);
}
