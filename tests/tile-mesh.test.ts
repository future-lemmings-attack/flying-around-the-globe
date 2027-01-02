// The meshes of the terrain tiles: they join the High globe and each other without a gap,
// and the surface query agrees with what is drawn. See docs/terrain.md.
import assert from "node:assert/strict";
import { ShaderMaterial, Texture, Vector3 } from "three";
import { test } from "vitest";
import { RADIUS, TERRAIN_HEIGHT } from "../src/scale.ts";
import { createSwappableSurface } from "../src/earth/surface.ts";
import {
  createGlobeGeometry,
  DETAIL_GRID,
  raiseTerrain,
  sampleCount,
} from "../src/earth/terrain.ts";
import {
  createTile,
  createTileMaterial,
  groupByTile,
  showTiles,
  tileRadius,
  type TerrainTile,
} from "../src/earth/tileMesh.ts";
import { neighbourBlends, TILE_CELLS } from "../src/earth/tiles.ts";
import { Mesh } from "three";

/** A repeatable rough height between 0 and 65535. */
const noise = (a: number, b: number) =>
  (Math.abs(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453) % 65_535) | 0;

const highSamples = new Uint16Array(sampleCount(DETAIL_GRID));
for (let i = 0; i < highSamples.length; i++) highSamples[i] = noise(i, 1);
const highGeometry = createGlobeGeometry(DETAIL_GRID);
const high = raiseTerrain(highGeometry, highSamples, DETAIL_GRID, {
  normals: false,
});

const side = TILE_CELLS["8k"] + 1;
/** A tile whose samples depend on the place alone, so neighbours share their edges. */
function tile(row: number, column: number): TerrainTile {
  const samples = new Uint16Array(side * side);
  const cells = TILE_CELLS["8k"];
  for (let j = 0; j < side; j++)
    for (let i = 0; i < side; i++) {
      const y = row * cells + j;
      const pole = y === 0 || y === 8 * cells;
      samples[j * side + i] = noise(
        pole ? 0 : (column * cells + i) % (16 * cells),
        y,
      );
    }
  return createTile("8k", row, column, samples, high);
}

/** Gives every tile the blends of its borders. */
function settle(tiles: TerrainTile[]) {
  const at = (row: number, column: number) =>
    tiles.find((t) => t.row === row && t.column === column)?.blend ?? 0;
  for (const t of tiles) t.borders = neighbourBlends(t.row, t.column, at);
}

/** The direction of a place in a tile, from its western and northern edge. */
function direction(t: TerrainTile, u: number, v: number) {
  const phi = ((t.column + u) / 16) * 2 * Math.PI;
  const theta = ((t.row + v) / 8) * Math.PI;
  return new Vector3(
    -Math.cos(phi) * Math.sin(theta),
    Math.cos(theta),
    Math.sin(phi) * Math.sin(theta),
  );
}

/**
 * A place on the northern edge of a tile as it is drawn: the straight line between two
 * vertices, not the circle of latitude.
 */
function northEdge(t: TerrainTile, u: number) {
  const cells = TILE_CELLS[t.level];
  const i = Math.min(Math.floor(u * cells), cells - 1);
  return direction(t, i / cells, 0)
    .lerp(direction(t, (i + 1) / cells, 0), u * cells - i)
    .normalize();
}

const PLACES = [0.013, 0.2, 0.4981, 0.77, 0.9912];

test("G-24: without blend a tile lies on the High ground", () => {
  const t = tile(2, 5);
  settle([t]);
  for (const u of PLACES)
    for (const v of PLACES) {
      const d = direction(t, u, v);
      assert.ok(Math.abs(tileRadius(t, d) - high(d)) < 0.0005, `${u} ${v}`);
    }
});

test("G-24: a full tile has the heights of its file", () => {
  const around = [1, 2, 3].flatMap((row) =>
    [4, 5, 6].map((column) => tile(row, column)),
  );
  around.forEach((t) => (t.blend = 1));
  settle(around);
  const t = around[4];
  const cells = TILE_CELLS["8k"];
  for (const [i, j] of [
    [0, 0],
    [17, 99],
    [cells, cells],
  ]) {
    const expected =
      RADIUS +
      (noise(t.column * cells + i, t.row * cells + j) * TERRAIN_HEIGHT) /
        65_535;
    const d = direction(t, i / cells, j / cells);
    assert.ok(Math.abs(tileRadius(t, d) - expected) < 1e-5, `${i} ${j}`);
  }
});

test("G-24: no gap between two tiles, at the date line or at a pole", () => {
  const all = [0, 1].flatMap((row) =>
    [15, 0, 1].map((column) => tile(row, column)),
  );
  all.forEach((t, i) => (t.blend = [1, 0.3, 0.8][i % 3]));
  settle(all);
  const [northWest, north, , southWest, south] = all;
  for (const t of PLACES) {
    // Tile 15 ends where tile 0 begins: the date line.
    const d = direction(north, 0, t);
    assert.ok(Math.abs(tileRadius(north, d) - tileRadius(northWest, d)) < 1e-6);
    const e = northEdge(south, t);
    assert.ok(Math.abs(tileRadius(south, e) - tileRadius(north, e)) < 1e-6);
    const pole = new Vector3(0, 1, 0);
    assert.ok(
      Math.abs(tileRadius(northWest, pole) - tileRadius(north, pole)) < 1e-6,
    );
  }
  assert.ok(southWest);
});

test("G-24: the globe hides exactly the covered tiles", () => {
  const geometry = createGlobeGeometry(DETAIL_GRID);
  const triangles = geometry.index!.count / 3;
  const ranges = groupByTile(geometry, DETAIL_GRID);
  assert.equal(ranges.length, 128);
  assert.equal(geometry.index!.count / 3, triangles);
  const material = new ShaderMaterial();
  const globe = new Mesh(geometry, material);
  showTiles(globe, ranges, new Set([0, 17, 18]));
  const drawn = geometry.groups.reduce((sum, group) => sum + group.count, 0);
  assert.equal(
    drawn,
    geometry.index!.count -
      ranges[0].count -
      ranges[17].count -
      ranges[18].count,
  );
  assert.ok(Array.isArray(globe.material));
  showTiles(globe, ranges, new Set());
  assert.equal(globe.material, material);
  assert.equal(geometry.groups.length, 0);
});

test("G-24: a tile shares the uniforms of the globe", () => {
  const base = new ShaderMaterial({ uniforms: { landMap: { value: null } } });
  const normals = new Texture();
  const material = createTileMaterial(base, normals, "8k");
  assert.equal(material.uniforms.landMap, base.uniforms.landMap);
  assert.equal(material.uniforms.tileNormalMap.value, normals);
  assert.ok("TERRAIN_TILE" in material.defines!);
});

test("G-24: tiles change the ground but not the flight height", () => {
  const surface = createSwappableSurface(() => RADIUS);
  const d = new Vector3(1, 0, 0);
  const before = surface.flightRadius(d);
  surface.overlay((direction, ground) => ground(direction) + 0.1);
  assert.equal(surface.surfaceRadius(d), RADIUS + 0.1);
  assert.equal(surface.ground(d), RADIUS);
  assert.equal(surface.flightRadius(d), before);
  surface.overlay(undefined);
  assert.equal(surface.surfaceRadius(d), RADIUS);
});
