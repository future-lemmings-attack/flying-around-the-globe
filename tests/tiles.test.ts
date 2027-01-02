// The layout of the terrain tiles: which ones are wanted around the aircraft, and how a
// tile blends into its neighbours. See docs/terrain.md.
import assert from "node:assert/strict";
import { test } from "vitest";
import {
  neighbourBlends,
  selectTiles,
  tileAt,
  TILE_LOAD_ANGLE,
  vertexWeight,
} from "../src/earth/tiles.ts";

const DEG = Math.PI / 180;

/** The unit vector of a place, as latLonToVector() of flight.ts gives it. */
const place = (lat: number, lon: number) => ({
  x: Math.cos(lat * DEG) * Math.cos(lon * DEG),
  y: Math.sin(lat * DEG),
  z: -Math.cos(lat * DEG) * Math.sin(lon * DEG),
});
/** The heading to the north at a place. */
const north = (lat: number, lon: number) => place(lat + 90, lon);
const names = (tiles: { row: number; column: number }[]) =>
  tiles.map(({ row, column }) => `${row}-${column}`);
const select = (lat: number, lon: number) =>
  names(selectTiles(place(lat, lon), north(lat, lon), TILE_LOAD_ANGLE));

test("G-24: the tile of a place", () => {
  assert.deepEqual(tileAt(place(80, -170)), { row: 0, column: 0 });
  assert.deepEqual(tileAt(place(47, 19)), { row: 1, column: 8 });
  assert.deepEqual(tileAt(place(-80, 170)), { row: 7, column: 15 });
});

test("G-24: the wanted tiles surround the aircraft, the nearest first", () => {
  const tiles = select(0, 10);
  // 5 degrees ahead, so north of the equator.
  assert.equal(tiles[0], "3-8");
  for (const name of ["3-7", "3-9", "4-8", "2-8"])
    assert.ok(tiles.includes(name), `${name} in ${tiles}`);
  assert.ok(!tiles.includes("3-11"));
  assert.ok(tiles.length <= 16);
});

test("G-24: the date line and the poles need no special case", () => {
  const dateLine = select(10, 179);
  assert.ok(dateLine.includes("3-15") && dateLine.includes("3-0"));
  const pole = selectTiles(place(88, 0), north(88, 0), TILE_LOAD_ANGLE);
  assert.equal(pole.length, 16, "the limit");
  assert.ok(pole.every(({ row }) => row <= 1));
  assert.equal(new Set(names(pole)).size, 16);
});

test("G-24: neighbouring tiles give a shared point the same weight", () => {
  // A fixed mix of missing, half and full tiles.
  const blendAt = (row: number, column: number) =>
    [0, 1, 0.4, 1, 0.7, 1][(row * 7 + column * 3) % 6];
  /** The weight of a point of a tile. */
  const weight = (row: number, column: number, u: number, v: number) =>
    vertexWeight(
      u,
      v,
      blendAt(row, column),
      neighbourBlends(row, column, blendAt),
    );
  const close = (a: number, b: number, what: string) =>
    assert.ok(Math.abs(a - b) < 1e-12, `${what}: ${a} and ${b}`);
  const points = [0, 0.01, 0.06, 0.125, 0.5, 0.9, 0.97, 1];
  for (let row = 0; row < 8; row++)
    for (let column = 0; column < 16; column++)
      for (const t of points) {
        // A tile that is not there is drawn by the High terrain, whose weight is 0.
        const east = (column + 1) % 16;
        const own = weight(row, column, 1, t);
        if (blendAt(row, column) === 0) close(own, 0, "missing tile");
        close(own, weight(row, east, 0, t), `east of ${row}-${column}`);
        if (row < 7)
          close(
            weight(row, column, t, 1),
            weight(row + 1, column, t, 0),
            `south of ${row}-${column}`,
          );
      }
});

test("G-24: a pole has one weight, from all the tiles around it", () => {
  const blendAt = (row: number, column: number) => (column === 5 ? 0.25 : 1);
  for (let column = 0; column < 16; column++)
    for (const u of [0, 0.03, 0.5, 1]) {
      const north = neighbourBlends(0, column, blendAt);
      const south = neighbourBlends(7, column, blendAt);
      const blend = blendAt(0, column);
      assert.equal(vertexWeight(u, 0, blend, north), 0.25);
      assert.equal(vertexWeight(u, 1, blend, south), 0.25);
    }
});
