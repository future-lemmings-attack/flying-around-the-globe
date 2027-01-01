// The terrain: which sample raises which vertex, closed poles and date line, and the
// height that the game asks for. See docs/terrain.md.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "vitest";
import {
  DoubleSide,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Scene,
  Vector3,
} from "three";
import type { BufferGeometry } from "three";
import { createClouds } from "../src/clouds.ts";
import { createCloudShadows } from "../src/cloudShadow.ts";
import {
  createGlobeGeometry,
  DETAIL_GRID,
  raiseTerrain,
} from "../src/earth/terrain.ts";
import { latLonToVector } from "../src/flight.ts";
import { createManeuvers } from "../src/maneuvers.ts";
import { createPlane } from "../src/plane.ts";
import { ALTITUDE, FLIGHT_ALTITUDE, RADIUS } from "../src/scale.ts";
import { createAircraftShadow } from "../src/shadows.ts";

const COLUMNS = 513;
const ROWS = 257;
/** Height of the largest sample, 65535, in scene units. */
const FULL = 0.3;
/** The developer's copy of the package; CI does not have it. */
const realTerrain = "local-assets/earth-v1.3.0/terrain.bin";

/** The message is made only for a failure, because some tests check every vertex. */
function close(actual: number, expected: number, epsilon = 1e-5) {
  if (!(Math.abs(actual - expected) < epsilon))
    assert.fail(`${actual} != ${expected}`);
}
const place = (lat: number, lon: number) =>
  latLonToVector(MathUtils.degToRad(lat), MathUtils.degToRad(lon));
/** The place of a sample: row 0 is the north pole, column 0 is 180° W. */
const samplePlace = (row: number, column: number) =>
  place(90 - (row * 180) / 256, (column * 360) / 512 - 180);
const vertex = (
  geometry: BufferGeometry,
  name: "position" | "normal",
  row: number,
  column: number,
) =>
  new Vector3().fromBufferAttribute(
    geometry.getAttribute(name),
    row * COLUMNS + column,
  );

/** Creates a globe. Input: the sample of each row and column. */
function globe(sample: (row: number, column: number) => number) {
  const samples = Uint16Array.from({ length: COLUMNS * ROWS }, (_, i) =>
    sample(Math.floor(i / COLUMNS), i % COLUMNS),
  );
  const geometry = createGlobeGeometry();
  return { geometry, surfaceRadius: raiseTerrain(geometry, samples) };
}
/** Uneven everywhere, also along the poles and between the two edges. */
const rough = (row: number, column: number) =>
  (row * 7919 + column * 104_729 + row * column * 31) % 65_536;

test("AC1: every sample raises the vertex at its own place", () => {
  // One sample on each side of the equator and of Greenwich, and one on both.
  const peaks = [
    [40, 90],
    [100, 300],
    [128, 256],
    [210, 400],
  ];
  const { geometry } = globe((r, c) =>
    peaks.some(([row, column]) => r === row && c === column) ? 65_535 : 0,
  );
  const positions = geometry.getAttribute("position");
  assert.equal(positions.count, 131_841);
  // One triangle in each cell of the two pole rows, two in the others.
  assert.equal(geometry.index?.count, 3 * (2 * 512 * 256 - 2 * 512));
  const raised: number[] = [];
  const point = new Vector3();
  for (let i = 0; i < positions.count; i++) {
    const radius = point.fromBufferAttribute(positions, i).length();
    if (radius > RADIUS + 1e-4) raised.push(i);
    else close(radius, RADIUS);
  }
  assert.deepEqual(
    raised,
    peaks.map(([row, column]) => row * COLUMNS + column),
  );
  for (const [row, column] of peaks) {
    const peak = vertex(geometry, "position", row, column);
    close(peak.length(), RADIUS + FULL);
    close(peak.normalize().distanceTo(samplePlace(row, column)), 0);
  }
});

test("AC2: the normals follow the slopes and have unit length", () => {
  const { geometry } = globe((r, c) => (r === 100 && c === 300 ? 65_535 : 0));
  const normals = geometry.getAttribute("normal");
  const normal = new Vector3();
  for (let i = 0; i < normals.count; i++)
    close(normal.fromBufferAttribute(normals, i).length(), 1);
  const tilt = (row: number, column: number) =>
    vertex(geometry, "normal", row, column).angleTo(samplePlace(row, column));
  // The neighbours lean away from the peak, a distant vertex does not lean.
  assert.ok(tilt(100, 301) > 0.3, `${tilt(100, 301)}`);
  assert.ok(tilt(101, 300) > 0.3, `${tilt(101, 300)}`);
  assert.ok(tilt(150, 100) < 0.01);
  const away = samplePlace(100, 301).sub(samplePlace(100, 300));
  assert.ok(vertex(geometry, "normal", 100, 301).dot(away) > 0);
});

test("AC2: the poles and the date line are closed even with uneven data", () => {
  const { geometry } = globe(rough);
  for (const name of ["position", "normal"] as const) {
    for (let row = 0; row < ROWS; row++)
      close(
        vertex(geometry, name, row, 0).distanceTo(
          vertex(geometry, name, row, COLUMNS - 1),
        ),
        0,
      );
    for (const row of [0, ROWS - 1])
      for (let column = 1; column < COLUMNS; column++)
        close(
          vertex(geometry, name, row, column).distanceTo(
            vertex(geometry, name, row, 0),
          ),
          0,
        );
  }
  for (const row of [0, 128, ROWS - 1])
    close(vertex(geometry, "normal", row, 0).length(), 1);
});

test("AC3: samples of 0 stay exactly at sea level", () => {
  const { geometry, surfaceRadius } = globe((_, c) => (c < 200 ? 0 : 30_000));
  close(vertex(geometry, "position", 128, 100).length(), RADIUS);
  assert.equal(surfaceRadius(place(0, -150)), RADIUS);
});

test.skipIf(!existsSync(realTerrain))(
  "AC3: the Himalaya rises and the open ocean is flat in the real data",
  () => {
    const data = readFileSync(realTerrain);
    const { surfaceRadius } = globe((r, c) =>
      data.readUInt16LE((r * COLUMNS + c) * 2),
    );
    const height = (lat: number, lon: number) =>
      surfaceRadius(place(lat, lon)) - RADIUS;
    const himalaya = height(28.8, 84.4);
    assert.ok(himalaya > 0.23 && himalaya < 0.25, `${himalaya}`);
    assert.equal(height(0, -150), 0);
    assert.equal(height(30, -40), 0);
  },
);

test("AC4: the asked height is the height of the drawn surface", () => {
  const { geometry, surfaceRadius } = globe(rough);
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }));
  const caster = new Raycaster();
  const directions: Vector3[] = [];
  // Evenly spread directions, then both sides of the date line, then the two poles.
  for (let i = 0; i < 1200; i++)
    directions.push(
      place(
        MathUtils.radToDeg(Math.asin(((i + 0.5) / 1200) * 2 - 1)),
        ((i * 137.508) % 360) - 180,
      ),
    );
  for (let lat = -88.3; lat < 89; lat += 3.7)
    directions.push(place(lat, 179.99), place(lat, -179.99));
  for (let lon = -171.3; lon < 180; lon += 13.1)
    for (const lat of [89.99, 89.6, -89.6, -89.99])
      directions.push(place(lat, lon));
  for (const direction of directions) {
    caster.set(new Vector3(), direction);
    // Only the cells around the direction are tested, because the mesh is large.
    const { x, y, z } = direction;
    const middle = Math.floor((Math.acos(y) / Math.PI) * 256);
    const column = Math.floor((Math.atan2(-z, x) / Math.PI + 1) * 256);
    const hits = [middle - 1, middle, middle + 1]
      .filter((row) => row >= 0 && row < 256)
      .flatMap((row) => {
        // The cells at the poles have one triangle, the others two.
        const size = row === 0 || row === 255 ? 3 : 6;
        const start = row === 0 ? 0 : 3 * (512 + (row - 1) * 1024);
        geometry.setDrawRange(start + Math.max(column - 1, 0) * size, 3 * size);
        return caster.intersectObject(mesh);
      });
    const [hit] = hits;
    assert.ok(hit, `no surface at ${direction.toArray().join()}`);
    close(surfaceRadius(direction), hit.distance, 0.003);
  }
});

test("AC4: the poles and the date line have one finite height", () => {
  const { geometry, surfaceRadius } = globe(rough);
  for (const [row, direction] of [
    [0, new Vector3(0, 1, 0)],
    [256, new Vector3(0, -1, 0)],
    [128, new Vector3(-1, 0, 0)],
    [128, new Vector3(-1, 0, -0)],
  ] as const) {
    const before = direction.clone();
    close(
      surfaceRadius(direction),
      vertex(geometry, "position", row, 0).length(),
    );
    assert.deepEqual(direction, before);
  }
  // Rounding may make a unit vector a little longer than 1.
  assert.ok(Number.isFinite(surfaceRadius(new Vector3(0, 1 + 1e-12, 0))));
});

test("a wrong number of samples is refused with both numbers", () => {
  assert.throws(
    () => raiseTerrain(createGlobeGeometry(), new Uint16Array(10)),
    /131841.*10/,
  );
});

/** The plane on its path above the place where +X is up. */
function placedPlane() {
  const plane = createPlane();
  const up = new Vector3(1, 0, 0);
  const heading = new Vector3(0, 1, 0);
  plane.group.position.copy(up).multiplyScalar(RADIUS + FLIGHT_ALTITUDE);
  plane.group.quaternion.setFromRotationMatrix(
    new Matrix4().makeBasis(
      new Vector3().crossVectors(up, heading),
      up,
      heading,
    ),
  );
  return plane;
}

test("AC7: the plane stays above the highest possible terrain in a roll", () => {
  const { surfaceRadius } = globe(() => 65_535);
  close(surfaceRadius(new Vector3(1, 0, 0)), RADIUS + FULL);
  const plane = placedPlane();
  const point = new Vector3();
  for (const bank of [-0.448, 0, 0.448]) {
    const maneuvers = createManeuvers();
    maneuvers.start();
    while (maneuvers.active) maneuvers.update(1 / 20);
    maneuvers.start();
    assert.equal(maneuvers.active, "roll");
    // The first round is the level flight.
    for (let level = true; level || maneuvers.active; level = false) {
      plane.update(maneuvers, bank, 0);
      plane.group.updateWorldMatrix(true, true);
      for (const mesh of [plane.body, plane.propeller]) {
        const positions = mesh.geometry.getAttribute("position");
        for (let i = 0; i < positions.count; i++) {
          point.fromBufferAttribute(positions, i);
          const radius = point.applyMatrix4(mesh.matrixWorld).length();
          assert.ok(radius > RADIUS + FULL, `${radius}`);
        }
      }
      maneuvers.update(1 / 20);
    }
  }
});

test("AC8: the shadows lie 0.08 above a plateau", () => {
  // 24030 is 0.11 units, the height of the start in southern Africa.
  const { surfaceRadius } = globe(() => 24_030);
  const scene = new Scene();
  const plane = placedPlane();
  const maneuvers = createManeuvers();
  plane.update(maneuvers, 0, 0);
  const shadow = createAircraftShadow(scene, plane.group, surfaceRadius);
  shadow.update(maneuvers, 0, plane.model);
  close(shadow.group.position.length(), RADIUS + 0.11 + 0.08, 1e-4);

  const system = createClouds(scene, RADIUS, ALTITUDE, new Vector3(1, 0, 0));
  system.update(0, 0);
  createCloudShadows(
    scene,
    system.clouds,
    system.meshes,
    surfaceRadius,
  ).update();
  const shadows = scene.children.at(-1)!.children;
  assert.equal(shadows.length, 240);
  for (const { position } of shadows)
    close(position.length(), RADIUS + 0.11 + 0.08, 1e-4);
});

test("G-21: the detail grid raises its own vertices and answers their height", () => {
  const columns = 1025;
  const samples = new Uint16Array(columns * 513);
  const [row, column] = [201, 601];
  samples[row * columns + column] = 65_535;
  const geometry = createGlobeGeometry(DETAIL_GRID);
  const surfaceRadius = raiseTerrain(geometry, samples, DETAIL_GRID, {
    normals: false,
  });
  const positions = geometry.getAttribute("position");
  assert.equal(positions.count, columns * 513);
  const peak = new Vector3().fromBufferAttribute(
    positions,
    row * columns + column,
  );
  close(peak.length(), RADIUS + FULL);
  const direction = place(90 - (row * 180) / 512, (column * 360) / 1024 - 180);
  close(peak.clone().normalize().distanceTo(direction), 0);
  close(surfaceRadius(direction), RADIUS + FULL, 1e-3);
  // Halfway to the next vertex the ground is halfway down. The edge is a straight line
  // and not an arc, so the tolerance is that of AC4.
  const halfway = direction
    .clone()
    .add(place(90 - (row * 180) / 512, ((column + 1) * 360) / 1024 - 180))
    .normalize();
  close(surfaceRadius(halfway), RADIUS + FULL / 2, 3e-3);
});

test("G-21: a sample count that does not fit the grid is refused", () => {
  assert.throws(() =>
    raiseTerrain(
      createGlobeGeometry(DETAIL_GRID),
      new Uint16Array(513 * 257),
      DETAIL_GRID,
    ),
  );
});
