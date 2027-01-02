// The meshes of the terrain tiles of 8K and 16K, the surface query inside them, and the
// hiding of the High globe below them. See docs/terrain.md.
import {
  BufferAttribute,
  BufferGeometry,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  type Texture,
} from "three";
import { RADIUS } from "../scale.ts";
import {
  cellOf,
  sampleRadius,
  triangleHeight,
  type ReadVertex,
  type SurfaceRadius,
  type TerrainGrid,
} from "./terrain.ts";
import {
  TILE_BAND,
  TILE_CELLS,
  TILE_COLUMNS,
  TILE_GUTTER,
  TILE_PIXELS,
  TILE_ROWS,
  vertexWeight,
  type BorderBlends,
  type TileLevel,
} from "./tiles.ts";

/** The mesh of one tile with what the surface query needs. */
export interface TerrainTile {
  level: TileLevel;
  row: number;
  column: number;
  geometry: BufferGeometry;
  /** 0 draws the High ground, 1 the heights of the tile. */
  blend: number;
  /** The blends of the borders, see neighbourBlends(). */
  borders: BorderBlends;
  /** Used by tileRadius(); made once, so that a call allocates nothing. */
  read: ReadVertex;
}

/** The whole globe as a grid of the tile's cells. */
const gridOf = (level: TileLevel): TerrainGrid => ({
  around: TILE_COLUMNS * TILE_CELLS[level],
  down: TILE_ROWS * TILE_CELLS[level],
});

/**
 * Builds the indices of the cells of a rectangle, cut as SphereGeometry cuts them.
 * Input: the indices to extend, the number of cells, the first vertex and the width of a
 * row of vertices; and the place of the rectangle in the whole grid, for the poles, where
 * one half of a cell is a line and left out.
 */
function addCells(
  indices: number[],
  cells: { across: number; down: number },
  first: number,
  columns: number,
  firstRow: number,
  rows: number,
) {
  for (let j = 0; j < cells.down; j++)
    for (let i = 0; i < cells.across; i++) {
      const northWest = first + j * columns + i;
      const southWest = northWest + columns;
      if (firstRow + j > 0)
        indices.push(northWest + 1, northWest, southWest + 1);
      if (firstRow + j < rows - 1)
        indices.push(northWest, southWest, southWest + 1);
    }
}

/**
 * Creates the mesh of a tile. Its vertices lie where those of the globe would, so the maps
 * of the globe fit on it. The height of each vertex is chosen by the shader.
 * Input: the level, row and column, the samples of the height tile, and the High ground.
 * Returns the tile with blend 0.
 */
export function createTile(
  level: TileLevel,
  row: number,
  column: number,
  samples: Uint16Array,
  high: SurfaceRadius,
): TerrainTile {
  const cells = TILE_CELLS[level];
  const side = cells + 1;
  if (samples.length !== side * side)
    throw new Error(
      `Expected ${side * side} tile samples, received ${samples.length}.`,
    );
  const directions = new Float32Array(side * side * 3);
  const positions = new Float32Array(side * side * 3);
  const uvs = new Float32Array(side * side * 2);
  const local = new Float32Array(side * side * 2);
  const radii = new Float32Array(side * side * 2);
  const direction = new Vector3();
  for (let j = 0; j < side; j++)
    for (let i = 0; i < side; i++) {
      const k = j * side + i;
      // The same places as the vertices of SphereGeometry.
      const u = (column + i / cells) / TILE_COLUMNS;
      const v = (row + j / cells) / TILE_ROWS;
      const [phi, theta] = [u * 2 * Math.PI, v * Math.PI];
      direction.set(
        -Math.cos(phi) * Math.sin(theta),
        Math.cos(theta),
        Math.sin(phi) * Math.sin(theta),
      );
      direction.toArray(directions, k * 3);
      radii[k * 2] = high(direction);
      radii[k * 2 + 1] = sampleRadius(samples[k]);
      direction.multiplyScalar(radii[k * 2]).toArray(positions, k * 3);
      uvs.set([u, 1 - v], k * 2);
      local.set([i / cells, j / cells], k * 2);
    }

  const indices: number[] = [];
  addCells(
    indices,
    { across: cells, down: cells },
    0,
    side,
    row * cells,
    TILE_ROWS * cells,
  );
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setAttribute("local", new BufferAttribute(local, 2));
  geometry.setAttribute("radii", new BufferAttribute(radii, 2));
  geometry.setIndex(indices);
  // The shader moves the vertices by less than the height of the highest mountain.
  geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius += sampleRadius(65_535) - RADIUS;

  const tile: TerrainTile = {
    ...{ level, row, column, geometry },
    blend: 0,
    borders: { edges: [0, 0, 0, 0], corners: [0, 0, 0, 0] },
    read: (globalRow, globalColumn, target) => {
      // A direction on a border may fall a hair outside; the border is the same there.
      const j = Math.min(Math.max(globalRow - row * cells, 0), cells);
      const i = Math.min(Math.max(globalColumn - column * cells, 0), cells);
      const k = j * side + i;
      const weight = vertexWeight(
        i / cells,
        j / cells,
        tile.blend,
        tile.borders,
      );
      const radius = radii[k * 2] + (radii[k * 2 + 1] - radii[k * 2]) * weight;
      target.fromArray(directions, k * 3).multiplyScalar(radius);
      return radius - RADIUS;
    },
  };
  return tile;
}

/** Reused by every query, so a query allocates nothing. */
const cell = { row: 0, column: 0 };

/**
 * Tells how far the drawn surface of a tile is from the middle of the globe.
 * Input: the tile and a direction that goes through it. Returns scene units.
 */
export function tileRadius(tile: TerrainTile, direction: Vector3): number {
  const grid = gridOf(tile.level);
  const cells = TILE_CELLS[tile.level];
  cellOf(direction, grid, cell);
  const row = Math.min(
    Math.max(cell.row, tile.row * cells),
    (tile.row + 1) * cells - 1,
  );
  // Across the date line the cell may be counted from the other side.
  let column = cell.column - tile.column * cells;
  if (column < -grid.around / 2) column += grid.around;
  if (column > grid.around / 2) column -= grid.around;
  column = tile.column * cells + Math.min(Math.max(column, 0), cells - 1);
  return RADIUS + triangleHeight(direction, grid, row, column, tile.read);
}

/** The part of the index of the globe that belongs to one tile. */
export interface TileRange {
  start: number;
  count: number;
}

/**
 * Reorders the triangles of the High globe tile by tile, so that the ones below a terrain
 * tile can be left out.
 * Input: the geometry of the globe, whose index is replaced, and its grid.
 * Returns the range of every tile, row by row.
 */
export function groupByTile(
  geometry: BufferGeometry,
  { around, down }: TerrainGrid,
): TileRange[] {
  const across = around / TILE_COLUMNS;
  const deep = down / TILE_ROWS;
  const indices: number[] = [];
  const ranges: TileRange[] = [];
  for (let row = 0; row < TILE_ROWS; row++)
    for (let column = 0; column < TILE_COLUMNS; column++) {
      const start = indices.length;
      addCells(
        indices,
        { across, down: deep },
        row * deep * (around + 1) + column * across,
        around + 1,
        row * deep,
        down,
      );
      ranges.push({ start, count: indices.length - start });
    }
  geometry.setIndex(indices);
  return ranges;
}

/**
 * Draws the globe without the covered tiles. Three.js uses groups only with a list of
 * materials, so the material of the globe is a list while something is hidden.
 * Input: the globe, the ranges of groupByTile() and the numbers of the hidden tiles
 * (row * TILE_COLUMNS + column).
 */
export function showTiles(
  globe: Mesh,
  ranges: readonly TileRange[],
  hidden: ReadonlySet<number>,
) {
  const material = Array.isArray(globe.material)
    ? globe.material[0]
    : globe.material;
  const { geometry } = globe;
  geometry.clearGroups();
  if (hidden.size === 0) {
    globe.material = material;
    return;
  }
  /** Start of the run of visible tiles that is not added yet. */
  let start: number | undefined;
  ranges.forEach((range, i) => {
    if (!hidden.has(i)) start ??= range.start;
    else if (start !== undefined) {
      geometry.addGroup(start, range.start - start, 0);
      start = undefined;
    }
  });
  const last = ranges[ranges.length - 1];
  if (start !== undefined)
    geometry.addGroup(start, last.start + last.count - start, 0);
  globe.material = [material];
}

/**
 * Creates the material of a tile. It shares the uniforms of the globe, so the maps, the
 * Sun, the water and the lights change on both together, and it adds the tile's own.
 * Input: the material of the globe, the normal map of the tile and its level.
 * Returns the material. It does not own the map.
 */
export function createTileMaterial(
  base: ShaderMaterial,
  normals: Texture,
  level: TileLevel,
): ShaderMaterial {
  const pixels = TILE_PIXELS[level];
  const size = pixels + 2 * TILE_GUTTER;
  return new ShaderMaterial({
    vertexShader: base.vertexShader,
    fragmentShader: base.fragmentShader,
    defines: { ...base.defines, TERRAIN_TILE: "", TILE_BAND: TILE_BAND },
    uniforms: {
      ...base.uniforms,
      tileNormalMap: { value: normals },
      tileNormalPlace: {
        value: new Vector2(pixels / size, TILE_GUTTER / size),
      },
      tileBlend: { value: 0 },
      tileEdges: { value: new Vector4() },
      tileCorners: { value: new Vector4() },
    },
  });
}
