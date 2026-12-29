// The strips of the rivers: their middle on the ground, their sides, and one mesh for all of
// them. The picture is checked by e2e/river-drawing.e2e.ts. See docs/rivers.md.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { MathUtils, Vector3, type BufferGeometry, type Vector2 } from "three";
import { createRiverMesh } from "../src/earth/riverMesh.ts";
import {
  createRiverLayer,
  parseRivers,
  projectRivers,
  type RiverLine,
} from "../src/earth/rivers.ts";
import { createGlobeGeometry, raiseTerrain } from "../src/earth/terrain.ts";
import { latLonToVector } from "../src/flight.ts";
import { RADIUS } from "../src/scale.ts";

const sample = parseRivers(
  JSON.parse(readFileSync("tests/fixtures/danube.geojson", "utf8")),
);
/** Uneven ground that is above the sea everywhere. */
const hills = raiseTerrain(
  createGlobeGeometry(),
  Uint16Array.from({ length: 513 * 257 }, (_, i) => 9000 + ((i * 7919) % 9000)),
);
/** Creates a line on the smooth globe. Input: latitudes and longitudes in degrees. */
const line = (places: [number, number][], width = 1): RiverLine => ({
  ...{ id: "1", name: null, width },
  points: new Float32Array(
    places.flatMap(([lat, lon]) =>
      latLonToVector(MathUtils.degToRad(lat), MathUtils.degToRad(lon))
        .multiplyScalar(RADIUS)
        .toArray(),
    ),
  ),
});
const read = (geometry: BufferGeometry, name: string, i: number) =>
  new Vector3().fromBufferAttribute(geometry.getAttribute(name), i);

test("AC1: the middle of the strip is on the ground and has no gap", () => {
  const lines = projectRivers(sample, hills);
  const { geometry } = createRiverMesh(lines);
  const index = geometry.getIndex()!;
  let vertex = 0;
  let corner = 0;
  for (const { points } of lines)
    for (let i = 0; i < points.length / 3; i++, vertex += 2) {
      const middle = new Vector3().fromArray(points, i * 3);
      // Both sides start from the same point of the ground.
      for (const side of [vertex, vertex + 1]) {
        const place = read(geometry, "position", side);
        assert.ok(place.distanceTo(middle) < 1e-6);
        const height = place.length() - hills(place.clone().normalize());
        assert.ok(Math.abs(height) < 1e-5, `${height} above the ground`);
      }
      if (i === 0) continue;
      // Two triangles use the same four corners, so neighbours are connected.
      const used = new Set<number>();
      for (let k = 0; k < 6; k++) used.add(index.getX(corner++));
      assert.deepEqual(
        [...used].sort((a, b) => a - b),
        [vertex - 2, vertex - 1, vertex, vertex + 1],
      );
    }
  assert.equal(corner, index.count);
  assert.equal(vertex, geometry.getAttribute("position").count);
});

test("AC1: the sides are level, and only the ends reach forwards", () => {
  // Along the equator to the east: the sides are the north and the south.
  const { geometry } = createRiverMesh([
    line([
      [0, 0],
      [0, 0.1],
      [0, 0.2],
    ]),
  ]);
  const middle = [2, 3].map((i) => read(geometry, "offset", i));
  for (const offset of middle) {
    assert.ok(Math.abs(Math.abs(offset.y) - 1) < 1e-5);
    assert.ok(Math.hypot(offset.x, offset.z) < 1e-3);
  }
  assert.ok(middle[0].y * middle[1].y < 0);
  // East is -Z here. The strip starts and ends half a width outside of the line.
  for (const [i, outwards] of [
    [0, 1],
    [1, 1],
    [4, -1],
    [5, -1],
  ])
    assert.ok(Math.abs(read(geometry, "offset", i).z - outwards) < 1e-2);
});

test("AC1: a sharp bend has no spike, and equal points are left out", () => {
  const bend = createRiverMesh([
    line([
      [0, 0],
      [0, 0.1],
      [0.001, 0],
    ]),
  ]).geometry;
  for (const i of [2, 3])
    assert.ok(read(bend, "offset", i).length() <= 2 + 1e-6);
  const repeated = createRiverMesh([
    line([
      [0, 0],
      [0, 0],
      [0, 0.1],
      [0, 0.1],
    ]),
    line([
      [5, 5],
      [5, 5],
    ]),
  ]).geometry;
  assert.equal(repeated.getAttribute("position").count, 4);
  assert.equal(repeated.getIndex()!.count, 6);
  for (const value of repeated.getAttribute("offset").array)
    assert.ok(Number.isFinite(value));
});

test("AC2, AC3: every river is in the same mesh with its own width", () => {
  const lines = [
    ...projectRivers(sample, hills),
    line(
      [
        [10, 10],
        [10, 10.1],
      ],
      2,
    ),
  ];
  const { geometry, material } = createRiverMesh(lines);
  assert.ok(!Array.isArray(material));
  const widths = geometry.getAttribute("width");
  let vertex = 0;
  for (const { width, points } of lines)
    for (let i = 0; i < (points.length / 3) * 2; i++)
      assert.ok(Math.abs(widths.getX(vertex++) - width) < 1e-6);
  assert.equal(vertex, widths.count);
});

test("AC3: the width follows the current height of the picture", () => {
  const mesh = createRiverMesh(projectRivers(sample, hills));
  for (const height of [720, 320]) {
    // The renderer calls this before it draws the mesh, also after a resize.
    const renderer = { getSize: (size: Vector2) => size.set(640, height) };
    mesh.onBeforeRender(
      ...([renderer] as unknown as Parameters<typeof mesh.onBeforeRender>),
    );
    assert.equal(mesh.material.uniforms.viewHeight.value, height);
  }
});

test("AC5: the group shows the rivers only while the layer is on", async () => {
  const layer = createRiverLayer(() => Promise.resolve(sample), hills);
  assert.equal(layer.group.children.length, 0);
  await layer.setEnabled(true);
  assert.equal(layer.group.visible, true);
  assert.equal(layer.group.children.length, 1);
  await layer.setEnabled(false);
  assert.equal(layer.group.visible, false);
  await layer.setEnabled(true);
  assert.equal(layer.group.visible, true);
  assert.equal(layer.group.children.length, 1);
});
