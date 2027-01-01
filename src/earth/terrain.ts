// The shape of the globe: raises the mountains out of the sphere and tells the height of
// the drawn surface. The grid and the rules of the seam are described in docs/terrain.md.
import { SphereGeometry, Vector3, type BufferGeometry } from "three";
import { RADIUS, TERRAIN_HEIGHT, TERRAIN_SMOOTHING } from "../scale.ts";

/** Cells of a height grid from west to east and from north to south. */
export interface TerrainGrid {
  around: number;
  down: number;
}
/** The grid of terrain.bin, with which every flight starts. */
export const BASE_GRID: TerrainGrid = { around: 512, down: 256 };
/** The denser grid of terrain-1024x512.bin, used only at 4K. */
export const DETAIL_GRID: TerrainGrid = { around: 1024, down: 512 };

/**
 * Number of samples of a grid, which is also the number of vertices of its mesh. A row has
 * one more than cells, because the first and the last sample are both the date line.
 */
export const sampleCount = ({ around, down }: TerrainGrid) =>
  (around + 1) * (down + 1);
/** Number of places whose height smoothSurface() averages. */
const SMOOTHING_POINTS = 64;
/** Scene units of one step of a 16-bit sample. */
const UNITS_PER_STEP = TERRAIN_HEIGHT / 65_535;

/**
 * Tells how far the drawn surface is from the middle of the globe.
 * Input: a unit vector, which is only read.
 * Returns the distance in scene units. It allocates nothing, so it can run in every frame.
 */
export type SurfaceRadius = (direction: Vector3) => number;

/**
 * Creates the smooth globe with one vertex for every terrain sample.
 * Input: the grid of the samples; without it, that of terrain.bin.
 * Returns a sphere with the radius RADIUS, north at +Y.
 */
export function createGlobeGeometry(grid = BASE_GRID): SphereGeometry {
  return new SphereGeometry(RADIUS, grid.around, grid.down);
}

/**
 * Gives the same normal to the vertices that are at the same place. Three.js calculates
 * the normals from the triangles of each vertex alone, so without this the light would
 * break at the date line and at the poles.
 * Input: the geometry and the indices of the vertices.
 */
function shareNormal(geometry: BufferGeometry, vertices: number[]) {
  const normals = geometry.getAttribute("normal");
  const sum = new Vector3();
  const normal = new Vector3();
  for (const i of vertices) sum.add(normal.fromBufferAttribute(normals, i));
  sum.normalize();
  for (const i of vertices) normals.setXYZ(i, sum.x, sum.y, sum.z);
}

/**
 * Raises the terrain and calculates the normals again.
 * Input: a new geometry of createGlobeGeometry(), which is changed, and the samples of
 * a height file, row by row from north to south, and from west to east in a row; the grid
 * of both; and whether the normals are calculated. The detail mesh of 4K skips them,
 * because its light comes from the normal map and they would lengthen the change.
 * Returns the function that tells the radius of the surface; it keeps the geometry and the
 * samples. Throws if the number of the samples is wrong.
 */
export function raiseTerrain(
  geometry: BufferGeometry,
  samples: Uint16Array,
  grid = BASE_GRID,
  { normals = true } = {},
): SurfaceRadius {
  const { around: cellsAround, down: cellsDown } = grid;
  const columns = cellsAround + 1;
  const count = sampleCount(grid);
  /** Width of a cell as an angle around the axis of the Earth, in radians. */
  const cellAngle = (2 * Math.PI) / cellsAround;
  if (samples.length !== count)
    throw new Error(
      `Expected ${count} terrain samples, received ${samples.length}.`,
    );

  /**
   * Returns the height of a vertex above the sphere. The last column repeats the first
   * one, and a pole has only one height, so the mesh is closed with any data.
   */
  const heightAt = (row: number, column: number) => {
    const pole = row === 0 || row === cellsDown;
    const place = pole ? 0 : column % cellsAround;
    return samples[row * columns + place] * UNITS_PER_STEP;
  };

  const positions = geometry.getAttribute("position");
  for (let i = 0; i < count; i++) {
    const height = heightAt(Math.floor(i / columns), i % columns);
    const scale = 1 + height / RADIUS;
    positions.setXYZ(
      i,
      positions.getX(i) * scale,
      positions.getY(i) * scale,
      positions.getZ(i) * scale,
    );
  }
  if (normals) {
    geometry.computeVertexNormals();
    for (let row = 1; row < cellsDown; row++)
      shareNormal(geometry, [row * columns, row * columns + cellsAround]);
    for (const row of [0, cellsDown])
      shareNormal(
        geometry,
        Array.from({ length: columns }, (_, column) => row * columns + column),
      );
  }

  // Reused by every call, so a call allocates nothing.
  const northWest = new Vector3();
  const southEast = new Vector3();
  /** The third corner: north-east or south-west. */
  const corner = new Vector3();
  const cross = new Vector3();

  return (direction) => {
    const { x, y, z } = direction;
    const around = (Math.atan2(-z, x) / (2 * Math.PI) + 0.5) * cellsAround;
    const column = Math.min(Math.floor(around), cellsAround - 1);
    // The northern and southern edges of a cell are straight lines, not circles of
    // latitude, so in the middle of a cell they are nearer to the pole. The row is
    // therefore calculated at the side of the cell where the same edge arrives.
    const fromMiddle = (around - column - 0.5) * cellAngle;
    const fromPole = Math.atan2(
      Math.hypot(x, z) * Math.cos(fromMiddle),
      y * Math.cos(cellAngle / 2),
    );
    const row = Math.min(
      Math.floor((fromPole / Math.PI) * cellsDown),
      cellsDown - 1,
    );

    const first = row * columns + column;
    northWest.fromBufferAttribute(positions, first);
    southEast.fromBufferAttribute(positions, first + columns + 1);
    // SphereGeometry cuts a cell from the north-west to the south-east. At the poles only
    // the half that does not shrink to a line exists.
    const isEast =
      row === cellsDown - 1 ||
      (row > 0 && cross.crossVectors(northWest, southEast).dot(direction) > 0);
    corner.fromBufferAttribute(positions, first + (isEast ? 1 : columns));

    // The share of each corner at the point where the direction crosses the triangle.
    const cornerShare = cross.crossVectors(northWest, southEast).dot(direction);
    const northWestShare = cross.crossVectors(southEast, corner).dot(direction);
    const southEastShare = cross.crossVectors(corner, northWest).dot(direction);
    const cornerHeight = isEast
      ? heightAt(row, column + 1)
      : heightAt(row + 1, column);
    return (
      RADIUS +
      (northWestShare * heightAt(row, column) +
        southEastShare * heightAt(row + 1, column + 1) +
        cornerShare * cornerHeight) /
        (northWestShare + southEastShare + cornerShare)
    );
  };
}

/**
 * Smooths the terrain for the flight, so that the plane does not shake above every rock and
 * starts to climb before it reaches a mountain. The result depends only on the place, not on
 * the time or on the way of the plane.
 * Input: the surface, as raiseTerrain() returns it.
 * Returns a function that tells the weighted average radius of the ground within
 * TERRAIN_SMOOTHING. It allocates nothing and only reads the direction.
 */
export function smoothSurface(surfaceRadius: SurfaceRadius): SurfaceRadius {
  // Evenly spread directions in space (a Fibonacci sphere). They do not belong to north, so
  // the average has no jump at the poles or at the date line.
  const turn = Math.PI * (3 - Math.sqrt(5));
  const offsets = Array.from({ length: SMOOTHING_POINTS }, (_, i) => {
    const y = 1 - (2 * i + 1) / SMOOTHING_POINTS;
    const side = Math.sqrt(1 - y * y);
    return new Vector3(Math.cos(turn * i) * side, y, Math.sin(turn * i) * side);
  });
  const place = new Vector3();

  return (direction) => {
    let sum = 0;
    let weights = 0;
    for (const offset of offsets) {
      // The offsets along the surface reach the edge of the circle. Their weight is 0, the
      // weight of those that point up or down, so to the middle, is 1.
      const weight = offset.dot(direction) ** 2;
      place
        .copy(direction)
        .addScaledVector(offset, TERRAIN_SMOOTHING / RADIUS)
        .normalize();
      sum += weight * (surfaceRadius(place) - RADIUS);
      weights += weight;
    }
    return RADIUS + sum / weights;
  };
}
