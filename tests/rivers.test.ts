// The rivers: the check of the data, the lines on the terrain and the state of the layer.
// The requests of the game are checked by e2e/rivers.e2e.ts. See docs/rivers.md.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, test, vi } from "vitest";
import { MathUtils, Vector3, type Mesh } from "three";
import { createEarthLoader } from "../src/earth/assets.ts";
import {
  createRiverLayer,
  parseRivers,
  projectRivers,
  type River,
  type RiverLine,
} from "../src/earth/rivers.ts";
import { createGlobeGeometry, raiseTerrain } from "../src/earth/terrain.ts";
import { latLonToVector } from "../src/flight.ts";
import { tileKeyAt } from "../src/earth/tiles.ts";
import { RADIUS } from "../src/scale.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const samplePath = join(root, "tests/fixtures/danube.geojson");
const sample = JSON.parse(readFileSync(samplePath, "utf8"));
/** The developer's copy of the package; CI does not have it. */
const realPackage = join(root, "local-assets/earth-v1.3.0");
const hasPackage = existsSync(join(realPackage, "rivers/global.geojson"));

/** Longest distance of two neighbouring points: a quarter of a terrain cell, in radians. */
const LONGEST_STEP = (2 * Math.PI) / 512 / 4;

const place = (lat: number, lon: number) =>
  latLonToVector(MathUtils.degToRad(lat), MathUtils.degToRad(lon));
const pointsOf = ({ points }: RiverLine) =>
  Array.from({ length: points.length / 3 }, (_, i) =>
    new Vector3().fromArray(points, i * 3),
  );
/** Creates the surface of a globe. Input: the 513 x 257 samples. */
const surface = (samples: Uint16Array) =>
  raiseTerrain(createGlobeGeometry(), samples);
/** Uneven ground that is above the sea everywhere. */
const hills = surface(
  Uint16Array.from({ length: 513 * 257 }, (_, i) => 9000 + ((i * 7919) % 9000)),
);
const river = (coordinates: [number, number][], id = "1"): River => ({
  ...{ id, name: "Test", width: 1, coordinates },
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Checks the Danube at Budapest. Input: the lines and the surface below them. */
function checkBudapest(
  lines: RiverLine[],
  surfaceRadius: (direction: Vector3) => number,
) {
  const budapest = place(47.5, 19.05);
  const near = lines
    .filter(({ name }) => name === "Danube")
    .map((line) =>
      pointsOf(line)
        .map((point, index) => ({ point, index }))
        .filter(
          ({ point }) => point.angleTo(budapest) < MathUtils.degToRad(0.5),
        ),
    )
    .filter((points) => points.length > 0);
  // One line crosses the city, and it does not leave the area and come back.
  assert.equal(near.length, 1);
  const [run] = near;
  assert.ok(run.length >= 10, `${run.length} points`);
  run.forEach(({ point, index }, i) => {
    assert.equal(index, run[0].index + i);
    const direction = point.clone().normalize();
    const height = point.length() - surfaceRadius(direction);
    assert.ok(Math.abs(height) < 1e-5, `${height} above the ground`);
    assert.ok(point.length() > RADIUS);
  });
  const latitudes = run.map(({ point }) =>
    MathUtils.radToDeg(Math.asin(point.y / point.length())),
  );
  assert.ok(Math.max(...latitudes) > 47.7);
  assert.ok(Math.min(...latitudes) < 47.3);
}

test("AC1, AC2: only switching on requests a file, and only the global one", async () => {
  const urls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    urls.push(url);
    return new Response(JSON.stringify(sample));
  });
  const loader = createEarthLoader({ source: "local" });
  const layer = createRiverLayer(() => loader.loadRivers(), hills);
  await layer.setEnabled(false);
  assert.deepEqual(urls, []);
  assert.deepEqual(layer.lines, []);

  await Promise.all([layer.setEnabled(true), layer.setEnabled(true)]);
  assert.deepEqual(urls, ["/earth/v1.3.0/rivers/global.geojson"]);
  assert.equal(layer.lines.length, 14);
  checkBudapest(layer.lines, hills);
});

test("AC3: the Danube extract is only an unchanged test sample", () => {
  // Copied from the manifest of the package; see docs/rivers.md.
  assert.equal(
    createHash("sha256").update(readFileSync(samplePath)).digest("hex"),
    "4d972691a251b2c96297a1dd1306c2fa38f159b6f8a87a79242bd7e5bfa35a5d",
  );
  for (const folder of ["src", "scripts"])
    for (const name of readdirSync(join(root, folder), { recursive: true })) {
      const path = join(root, folder, String(name));
      if (/\.(ts|mjs|sh|css|glsl)$/.test(path))
        assert.doesNotMatch(readFileSync(path, "utf8"), /danube/i, path);
    }
});

test("AC4: the Danube at Budapest is one unbroken line on the ground", () => {
  checkBudapest(projectRivers(parseRivers(sample), hills), hills);
});

test.skipIf(!hasPackage)(
  "AC2, AC4, AC6: the real global file has the Danube, and its lines follow the terrain",
  () => {
    const text = readFileSync(
      join(realPackage, "rivers/global.geojson"),
      "utf8",
    );
    const rivers = parseRivers(JSON.parse(text));
    assert.equal(rivers.length, 1482);
    const danube = rivers.filter(({ name }) => name === "Danube");
    assert.deepEqual(danube, parseRivers(sample));

    const bytes = readFileSync(join(realPackage, "terrain.bin"));
    const ground = surface(
      Uint16Array.from({ length: 513 * 257 }, (_, i) =>
        bytes.readUInt16LE(i * 2),
      ),
    );
    const lines = projectRivers(rivers, ground);
    checkBudapest(lines, ground);
    let worst = 0;
    for (const line of lines)
      pointsOf(line).forEach((point, i, points) => {
        if (i === 0) return;
        const middle = point.clone().lerp(points[i - 1], 0.5);
        const height = middle.length() - ground(middle.clone().normalize());
        worst = Math.max(worst, Math.abs(height));
      });
    assert.ok(worst < 0.02, `${worst} from the ground`);
  },
);

test("AC5: a failure leaves the layer empty and can be tried again", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const load = vi
    .fn<() => Promise<River[]>>()
    .mockRejectedValueOnce(new Error("missing"))
    .mockResolvedValue(parseRivers(sample));
  const layer = createRiverLayer(load, hills);
  await layer.setEnabled(true);
  assert.deepEqual(layer.lines, []);
  assert.equal(warn.mock.calls.length, 1);
  await layer.setEnabled(true);
  assert.equal(layer.lines.length, 14);
  assert.equal(load.mock.calls.length, 2);
});

test("AC5: damaged data is refused, and the wrong river is named", () => {
  const feature = sample.features[0];
  const collection = (...features: unknown[]) => ({
    ...{ type: "FeatureCollection", features },
  });
  const withProperties = (change: object) =>
    collection(feature, {
      ...feature,
      properties: { ...feature.properties, id: "2", ...change },
    });
  const withGeometry = (change: object) =>
    collection(feature, {
      ...feature,
      properties: { ...feature.properties, id: "2" },
      geometry: { ...feature.geometry, ...change },
    });
  assert.equal(parseRivers(withProperties({ name: null }))[1].name, null);
  for (const wrong of [null, [], {}, { type: "FeatureCollection" }])
    assert.throws(() => parseRivers(wrong), /not a list of rivers/);
  for (const wrong of [
    collection(feature, null),
    collection(feature, {}),
    collection(feature, feature),
    withProperties({ id: 2 }),
    withProperties({ name: 5 }),
    withProperties({ width: 0 }),
    withProperties({ width: "1" }),
    withGeometry({ type: "MultiLineString" }),
    withGeometry({ coordinates: null }),
    withGeometry({ coordinates: [[19, 47]] }),
    withGeometry({ coordinates: [[19, 47], null] }),
    withGeometry({
      coordinates: [
        [19, 47],
        [19, 91],
      ],
    }),
    withGeometry({
      coordinates: [
        [19, 47],
        [181, 47],
      ],
    }),
  ])
    assert.throws(() => parseRivers(wrong), /wrong river at index 1/);
});

test("AC6: every source point is kept and the steps between them are short", () => {
  const long = river([
    [10, 0],
    [13, 0],
    [13, 0.01],
  ]);
  // Crossing the date line leads the short way, not around the Earth.
  const dateLine = river(
    [
      [179.9, 10],
      [-179.9, 10],
    ],
    "2",
  );
  const rivers = [long, dateLine, ...parseRivers(sample)];
  const lines = projectRivers(rivers, hills);
  assert.deepEqual(
    lines.map(({ id, name, width }) => [id, name, width]),
    rivers.map(({ id, name, width }) => [id, name, width]),
  );
  lines.forEach((line, i) => {
    const points = pointsOf(line);
    let next = 0;
    points.forEach((point, k) => {
      const direction = point.clone().normalize();
      assert.ok(Math.abs(point.length() - hills(direction)) < 1e-5);
      if (k > 0)
        assert.ok(point.angleTo(points[k - 1]) < LONGEST_STEP * 1.0001);
      const [lon, lat] = rivers[i].coordinates[next] ?? [];
      if (lon !== undefined && direction.distanceTo(place(lat, lon)) < 1e-6)
        next++;
    });
    assert.equal(next, rivers[i].coordinates.length, line.id);
  });
  assert.ok(pointsOf(lines[1]).length < 5);
});

test("AC7: switching off empties the layer, and switching on needs no request", async () => {
  let finish: (rivers: River[]) => void = () => {};
  const load = vi.fn(
    () => new Promise<River[]>((resolve) => (finish = resolve)),
  );
  const layer = createRiverLayer(load, hills);
  const loading = layer.setEnabled(true);
  // Switched off during the download: the late result must not appear.
  await layer.setEnabled(false);
  finish(parseRivers(sample));
  await loading;
  assert.deepEqual(layer.lines, []);
  await layer.setEnabled(true);
  assert.equal(layer.lines.length, 14);
  await layer.setEnabled(false);
  assert.deepEqual(layer.lines, []);
  assert.equal(load.mock.calls.length, 1);
});

/** The river mesh of a layer as the radius of each of its vertices. */
const radii = (layer: ReturnType<typeof createRiverLayer>) => {
  const mesh = layer.group.children[0] as Mesh;
  const positions = mesh.geometry.getAttribute("position");
  const point = new Vector3();
  return Array.from({ length: positions.count }, (_, i) => ({
    key: tileKeyAt(point.fromBufferAttribute(positions, i)),
    radius: point.length(),
  }));
};

test("G-24: only the points of the changed tiles move with the ground", async () => {
  let lift = 0;
  const layer = createRiverLayer(
    async () => [
      river([
        [10, 10],
        [80, 10],
      ]),
    ],
    () => RADIUS + lift,
  );
  await layer.setEnabled(true);
  const before = radii(layer);
  const changed = before[0].key;
  assert.ok(before.some(({ key }) => key !== changed));

  lift = 0.1;
  layer.follow(new Set([changed]), 0.01);
  // Not yet: the points move at most every tenth of a second.
  assert.deepEqual(radii(layer), before);
  layer.follow(new Set([changed]), 0.1);
  for (const [i, { key, radius }] of radii(layer).entries())
    assert.ok(
      Math.abs(radius - (key === changed ? RADIUS + 0.1 : RADIUS)) < 1e-5,
      `${i} ${radius}`,
    );

  // A change that stops is drawn at once, whatever the time.
  lift = 0.2;
  layer.follow(new Set([changed]), 0.01);
  layer.follow(new Set(), 0.01);
  assert.ok(Math.abs(radii(layer)[0].radius - (RADIUS + 0.2)) < 1e-5);
});

test("G-24: the points are closer together above 16K tiles only", async () => {
  const layer = createRiverLayer(
    async () => [
      river([
        [10, 10],
        [20, 10],
      ]),
    ],
    () => RADIUS,
  );
  await layer.setEnabled(true);
  layer.refresh(true);
  const detail = radii(layer).length;
  layer.setTileLevel("8k");
  assert.equal(radii(layer).length, detail);
  layer.setTileLevel("16k");
  assert.ok(radii(layer).length > 1.8 * detail);
  layer.setTileLevel(undefined);
  assert.equal(radii(layer).length, detail);
});

test.skipIf(!hasPackage)(
  "G-24: moving the real rivers of a tile takes a few milliseconds",
  async () => {
    const data = JSON.parse(
      readFileSync(join(realPackage, "rivers/global.geojson"), "utf8"),
    );
    const layer = createRiverLayer(
      async () => parseRivers(data),
      () => RADIUS,
    );
    await layer.setEnabled(true);
    layer.refresh(true);
    layer.setTileLevel("16k");
    // Central Europe, one of the tiles with the most rivers.
    const key = tileKeyAt(place(47, 19));
    const times = Array.from({ length: 20 }, () => {
      const start = performance.now();
      layer.follow(new Set([key]), 1);
      return performance.now() - start;
    }).sort((a, b) => a - b);
    console.log(`G-24 river update: median ${times[10].toFixed(2)} ms`);
    assert.ok(times[10] < 4, `${times[10]} ms`);
  },
);
