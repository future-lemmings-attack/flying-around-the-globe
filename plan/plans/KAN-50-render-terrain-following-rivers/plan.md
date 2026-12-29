Spec: plan/spec/KAN-50-render-terrain-following-rivers/spec.md
Execution: inline (a fejlesztő az ajánlott megoldásokat kérte)

# KAN-50 megvalósítás: a terepet követő folyók megjelenítése

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`: **magas kockázat**, god node. A réteg a jelenetbe kerül, a `window.__rivers` megszűnik.
- `src/earth/rivers.ts`, `createRiverLayer()`: bővül; a KAN-49 tesztjeinek változatlanul zöldnek kell maradniuk.
- `src/cityNameLayer.ts` és `src/destinationPanel.ts` nem változik, de a panel elrendezése igen.
- Az árnyékok, a csík és a füst `renderOrder` értéke 1, a felhőké 2; a folyók 0-val alattuk maradnak.
- A KAN-49 AC8 dokumentumtesztjéből kikerül a `window.__rivers` és a KAN-50 említése, mert a spec megszünteti.
- Az `e2e/rivers.e2e.ts` a fejlesztői elérés helyett a kapcsolót használja; a KAN-49 kérései (AC1, AC2, AC5, AC7)
  ott továbbra is ellenőrzöttek.

## Szabályok

- Kódmódosítás után `graphify update .`. Előbb a teszt, utána a kód. Az új kódhoz angol komment kell, a `docs/` és a
  játékos szövegei angolok. Commit csak kérésre. Playwright egyszerre egy példányban.

## Feladatok

### 1. AC-tesztek — kész

**Fájlok:** új `tests/river-mesh.test.ts`, `e2e/river-drawing.e2e.ts`; átírva `e2e/rivers.e2e.ts`; bővül
`tests/benchmark-results.test.ts`, `tests/docs.test.ts`, `e2e/flight-report.e2e.ts`, `e2e/earth.e2e.ts`.

**Piros:** hiányzik a `riverMesh.ts`, a réteg `group` objektuma, a kapcsoló, a mérés és a dokumentáció. **Zöld:** az 5.
feladat végén.

`tests/river-mesh.test.ts`:

```ts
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
```

`e2e/river-drawing.e2e.ts`:

```ts
// The picture of the rivers (KAN-50): unbroken from every distance, hidden behind the ground,
// and as wide as their data and the view tell. The tests need no game: they draw the layer on
// an empty page. See docs/rivers.md.
import { existsSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { MathUtils, Vector3 } from "three";
import { CAMERA_TILT, FLIGHT_ALTITUDE, RADIUS } from "../src/scale.ts";

const [WIDTH, HEIGHT] = [640, 480];
const FIELD_OF_VIEW = 42;
const COLUMNS = 513;
const sample = JSON.parse(
  readFileSync(
    new URL("../tests/fixtures/danube.geojson", import.meta.url),
    "utf8",
  ),
);
/** The developer's copy of the heights; CI does not have it. */
const realTerrain = new URL(
  "../local-assets/earth-v1.3.0/terrain.bin",
  import.meta.url,
);

type Point = [x: number, y: number, z: number];
interface Drawing {
  /** The content of terrain.bin as base64. */
  terrain: string;
  /** The rivers as GeoJSON. */
  rivers: unknown;
  shots: { camera: Point; target: Point; up: Point }[];
  /** The part of the rivers whose middle must be visible: a place and an angle in radians. */
  watch?: { place: Point; angle: number };
}

const place = (lat: number, lon: number) => {
  const [a, b] = [MathUtils.degToRad(lat), MathUtils.degToRad(lon)];
  return new Vector3(
    Math.cos(a) * Math.cos(b),
    Math.sin(a),
    -Math.cos(a) * Math.sin(b),
  );
};
/** Creates a terrain. Input: the sample of each row and column. */
function terrain(sampleAt: (row: number, column: number) => number) {
  const samples = Uint16Array.from({ length: COLUMNS * 257 }, (_, i) =>
    sampleAt(Math.floor(i / COLUMNS), i % COLUMNS),
  );
  return Buffer.from(samples.buffer).toString("base64");
}
const flat = terrain(() => 0);
/** Hills with slopes like those of the Alps. */
const hills = terrain(
  (row, column) =>
    16_000 + 9000 * Math.sin(column * 1.3) + 6000 * Math.cos(row * 1.7),
);
/** Creates a river along a meridian. */
const meridian = (width: number, lon = 0, name: string | null = null) => ({
  type: "Feature",
  properties: { id: `${lon} ${width}`, name, width },
  geometry: {
    type: "LineString",
    coordinates: [
      [lon, -5],
      [lon, 5],
    ],
  },
});
const collection = (...features: unknown[]) => ({
  ...{ type: "FeatureCollection", features },
});
/** Looks straight down. Input: the place and the distance from the smooth globe. */
const above = (lat: number, lon: number, distance: number) => ({
  camera: place(lat, lon)
    .multiplyScalar(RADIUS + distance)
    .toArray(),
  target: [0, 0, 0] as Point,
  up: [0, 1, 0] as Point,
});

/**
 * Draws a red globe with the rivers.
 * Returns for every shot how many of the watched points there are and how many of them do not
 * show the river, and the width of the river in the middle row of the picture, in pixels.
 */
async function draw(page: Page, drawing: Drawing) {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
  return page.evaluate(
    async ({ terrain, rivers, shots, watch, width, height, fov }) => {
      const paths = ["/@id/three", "/src/earth/rivers.ts"];
      const [THREE, { createRiverLayer, parseRivers }] = (await Promise.all(
        paths.map((path) => import(path)),
      )) as [typeof import("three"), typeof import("../src/earth/rivers.ts")];
      const terrainPath = "/src/earth/terrain.ts";
      const { createGlobeGeometry, raiseTerrain } = (await import(
        terrainPath
      )) as typeof import("../src/earth/terrain.ts");
      const bytes = Uint8Array.from(atob(terrain), (c) => c.charCodeAt(0));
      const geometry = createGlobeGeometry();
      const surface = raiseTerrain(geometry, new Uint16Array(bytes.buffer));

      const renderer = new THREE.WebGLRenderer({ antialias: true });
      renderer.setSize(width, height);
      const scene = new THREE.Scene();
      scene.add(
        new THREE.Mesh(
          geometry,
          new THREE.MeshBasicMaterial({ color: 0xff0000 }),
        ),
      );
      const layer = createRiverLayer(
        () => Promise.resolve(parseRivers(rivers)),
        surface,
      );
      scene.add(layer.group);
      await layer.setEnabled(true);

      // The points of the lines, and the middles between them.
      const watched: import("three").Vector3[] = [];
      if (watch) {
        const middle = new THREE.Vector3(...watch.place);
        for (const { points } of layer.lines)
          for (let i = 3; i < points.length; i += 3) {
            const point = new THREE.Vector3().fromArray(points, i);
            if (point.angleTo(middle) > watch.angle) continue;
            const before = new THREE.Vector3().fromArray(points, i - 3);
            watched.push(point, before.lerp(point, 0.5));
          }
      }
      const camera = new THREE.PerspectiveCamera(
        fov,
        width / height,
        0.05,
        100,
      );
      const gl = renderer.getContext();
      const pixels = new Uint8Array(width * height * 4);
      const results = shots.map((shot) => {
        camera.position.set(...shot.camera);
        camera.up.set(...shot.up);
        camera.lookAt(...shot.target);
        renderer.render(scene, camera);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        const blue = (x: number, y: number) => pixels[(y * width + x) * 4 + 2];
        let missing = 0;
        for (const point of watched) {
          const { x, y } = point.clone().project(camera);
          const column = Math.floor(((x + 1) / 2) * width);
          const row = Math.floor(((y + 1) / 2) * height);
          // The river has 181 blue and the ground 0; a thin line may share its pixel.
          if (blue(column, row) < 40) missing++;
        }
        let covered = 0;
        for (let x = 0; x < width; x++) covered += blue(x, height / 2) / 181;
        return { watched: watched.length, missing, covered };
      });
      renderer.dispose();
      renderer.forceContextLoss();
      return results;
    },
    { ...drawing, width: WIDTH, height: HEIGHT, fov: FIELD_OF_VIEW },
  );
}

for (const [name, heights] of [
  ["hills", () => hills],
  ["the real terrain", () => readFileSync(realTerrain).toString("base64")],
] as const)
  test(`AC1: the Danube at Budapest is unbroken from every distance on ${name}`, async ({
    page,
  }) => {
    test.skip(name !== "hills" && !existsSync(realTerrain), "no real package");
    const budapest = place(47.5, 19.05);
    const north = new Vector3(0, 1, 0)
      .addScaledVector(budapest, -budapest.y)
      .normalize();
    const target = budapest.clone().multiplyScalar(RADIUS + FLIGHT_ALTITUDE);
    // The tilted camera of the game moves away in small steps.
    const shots = Array.from({ length: 80 }, (_, i) => {
      const distance = 2 * 6 ** (i / 79);
      return {
        camera: target
          .clone()
          .addScaledVector(budapest, distance * Math.cos(CAMERA_TILT))
          .addScaledVector(north, -distance * Math.sin(CAMERA_TILT))
          .toArray(),
        target: target.toArray(),
        up: north.toArray(),
      };
    });
    const pictures = await draw(page, {
      ...{ terrain: heights(), rivers: sample, shots },
      watch: { place: budapest.toArray(), angle: MathUtils.degToRad(1) },
    });
    expect(pictures[0].watched).toBeGreaterThan(40);
    // One missing point in a single picture would be a flicker.
    expect(pictures.map(({ missing }) => missing)).toEqual(
      Array(shots.length).fill(0),
    );
  });

test("AC2: a river without a name is drawn like the Danube", async ({
  page,
}) => {
  const widths: number[] = [];
  for (const name of ["Danube", "Nile", null]) {
    const [{ covered }] = await draw(page, {
      ...{ terrain: flat, rivers: collection(meridian(1, 0, name)) },
      shots: [above(0, 0, 4)],
    });
    widths.push(covered);
  }
  expect(widths[0]).toBeGreaterThan(3);
  expect(widths[1]).toBe(widths[0]);
  expect(widths[2]).toBe(widths[0]);
});

test("AC3: the width follows the data and the view", async ({ page }) => {
  /** Returns the widths from near to far. Input: the width in the data. */
  const measure = async (width: number) =>
    (
      await draw(page, {
        ...{ terrain: flat, rivers: collection(meridian(width)) },
        shots: [2, 4, 40].map((distance) => above(0, 0, distance)),
      })
    ).map(({ covered }) => covered);
  const wide = await measure(2);
  const narrow = await measure(1);
  // Near: twice the data is twice the width, and half the distance too.
  expect(wide[1] / narrow[1]).toBeCloseTo(2, 0);
  expect(wide[0] / wide[1]).toBeCloseTo(2, 0);
  expect(narrow[1]).toBeGreaterThan(3);
  // Far: without the smallest width these would be 0.9 and 0.5 pixels.
  expect(wide[2]).toBeGreaterThan(2.5);
  expect(narrow[2]).toBeGreaterThan(1.5);
  expect(wide[2]).toBeGreaterThan(narrow[2] + 0.5);
});

test("AC7: the globe and the mountains hide a river", async ({ page }) => {
  const rivers = collection(meridian(2));
  // Low above the ground, looking to the east at the river.
  const low = {
    camera: place(0, -20).multiplyScalar(11.5).toArray(),
    target: place(0, 0).multiplyScalar(RADIUS).toArray(),
    up: place(0, 0).toArray(),
  };
  const shots = [low, above(0, 180, 4), above(0, 100, 20)];
  /** Returns the rows of river pixels as seen from the side. */
  const visible = async (heights: string) =>
    (
      await draw(page, {
        ...{ terrain: heights, rivers, shots },
        watch: { place: place(0, 0).toArray(), angle: 0.02 },
      })
    ).map(({ watched, missing }) => (watched - missing) / watched);
  expect(await visible(flat)).toEqual([1, 0, 0]);
  // A ridge 2.8 degrees in front of the river.
  const ridge = terrain((_, column) => (column === 252 ? 65_535 : 0));
  expect(await visible(ridge)).toEqual([0, 0, 0]);
});
```

`e2e/rivers.e2e.ts`:

```ts
// The switch of the rivers in the game (KAN-49, KAN-50): the late download, the drawing and
// the flight without the data. See docs/rivers.md.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 640, height: 480 } });

const file = "/earth/v1.3.0/rivers/global.geojson";
const sample = JSON.parse(
  readFileSync(
    new URL("../tests/fixtures/danube.geojson", import.meta.url),
    "utf8",
  ),
);
/** Wide rivers across the way of the plane, which starts at 30° S, 26° E to the north. */
const crossings = Array.from({ length: 30 }, (_, i) => ({
  type: "Feature",
  properties: { id: `crossing ${i}`, name: null, width: 2 },
  geometry: {
    type: "LineString",
    coordinates: [
      [15, i - 35],
      [37, i - 35],
    ],
  },
}));
const body = JSON.stringify({
  ...sample,
  features: [...sample.features, ...crossings],
});
const COUNT = 14 + crossings.length;

const state = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as {
        __flightSmoke: () => { frames: number; rivers: number };
      }
    ).__flightSmoke(),
  );
/** Waits until the flight has drawn some more pictures. */
async function keepFlying(page: Page) {
  const { frames } = await state(page);
  await expect
    .poll(async () => (await state(page)).frames)
    .toBeGreaterThan(frames + 3);
}
const toggle = (page: Page) =>
  page.getByRole("checkbox", { name: "Show rivers" });
const message = (page: Page) => page.locator("#rivers-status");

/** Counts the pixels of the picture that have the colour of the rivers. */
async function riverPixels(page: Page) {
  const picture = await page.locator("#app canvas").screenshot();
  return page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4)
      if (
        Math.abs(data[i] - 47) < 6 &&
        Math.abs(data[i + 1] - 127) < 6 &&
        Math.abs(data[i + 2] - 181) < 6
      )
        count++;
    return count;
  }, picture.toString("base64"));
}

/** Starts the game, opens the panel and returns the requests of the package. */
async function fly(page: Page) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (/^\/earth\/|\.geojson$/.test(pathname)) requests.push(pathname);
  });
  await page.route("**/cities/cities.json", (route) =>
    route.fulfill({ contentType: "application/json", body: "[]" }),
  );
  await startGame(page);
  await page.locator("#destination-open").click();
  // The last files that the flight and the panel download.
  await expect
    .poll(
      () =>
        requests.filter((path) => /wave|noise|cities|rivers/.test(path)).length,
    )
    .toBe(5);
  return requests;
}

/** Answers the request of the rivers with the sample. */
const serveRivers = (page: Page) =>
  page.route(`**${file}`, (route) =>
    route.fulfill({ contentType: "application/geo+json", body }),
  );

test("AC5: the rivers appear by themselves, and the switch hides and shows them", async ({
  page,
}) => {
  await serveRivers(page);
  const requests = await fly(page);
  await expect(toggle(page)).toBeChecked();
  await expect.poll(async () => (await state(page)).rivers).toBe(COUNT);
  await expect(message(page)).toHaveText("");
  await expect.poll(() => riverPixels(page)).toBeGreaterThan(200);

  await toggle(page).uncheck();
  await keepFlying(page);
  expect((await state(page)).rivers).toBe(0);
  expect(await riverPixels(page)).toBeLessThan(5);
  await toggle(page).check();
  await expect.poll(() => riverPixels(page)).toBeGreaterThan(200);
  // One file for all rivers, and only one request for it.
  expect(requests.filter((path) => path.includes("rivers"))).toEqual([file]);
});

test("AC5: the rivers do not delay the start", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/terrain.bin", async (route) => {
    await held;
    await route.continue();
  });
  // The rivers never arrive, but the plane can be flown.
  await page.route(`**${file}`, () => {});
  await startGame(page);
  await expect
    .poll(() => requests.some((url) => url.endsWith("/terrain.bin")))
    .toBe(true);
  await page.waitForTimeout(500);
  expect(requests.filter((url) => url.endsWith(file))).toEqual([]);
  answer();
  await expect(page.locator("#speed")).toBeVisible();
  await expect
    .poll(() => requests.filter((url) => url.endsWith(file)).length)
    .toBe(1);
  await keepFlying(page);
});

test("AC6: the flight goes on without the river data", async ({ page }) => {
  await page.route(`**${file}`, (route) => route.fulfill({ status: 404 }));
  await fly(page);
  await expect(message(page)).toHaveText("The rivers could not be loaded.");
  await expect(toggle(page)).not.toBeChecked();
  await keepFlying(page);
  await expect(page.locator("#error")).toBeHidden();

  await page.unroute(`**${file}`);
  await serveRivers(page);
  await toggle(page).check();
  await expect.poll(async () => (await state(page)).rivers).toBe(COUNT);
  await expect(message(page)).toHaveText("");
});

test("AC5: switching off during the download shows nothing", async ({
  page,
}) => {
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route(`**${file}`, async (route) => {
    await held;
    await route.fulfill({ body });
  });
  await fly(page);
  await expect(message(page)).toHaveText("Loading the rivers…");
  await toggle(page).uncheck();
  await expect(message(page)).toHaveText("");
  const response = page.waitForResponse(`**${file}`);
  answer();
  await response;
  await keepFlying(page);
  expect((await state(page)).rivers).toBe(0);
  await expect(message(page)).toHaveText("");
  await expect(toggle(page)).not.toBeChecked();
});

for (const [width, height] of [
  [320, 568],
  [568, 320],
])
  test.describe(`${width} x ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });
    test("AC8: the switches fit into the panel next to the list", async ({
      page,
    }) => {
      await serveRivers(page);
      await fly(page);
      await page.unroute("**/cities/cities.json");
      const panel = (await page.locator("#destination").boundingBox())!;
      expect(panel.y + panel.height).toBeLessThanOrEqual(height);
      for (const id of ["#city-names-toggle", "#rivers-toggle"]) {
        const row = (await page.locator(`label:has(${id})`).boundingBox())!;
        expect(row.height).toBeGreaterThanOrEqual(40);
        expect(row.x + row.width).toBeLessThanOrEqual(panel.x + panel.width);
        expect(row.y + row.height).toBeLessThanOrEqual(panel.y + panel.height);
      }
      await expect.poll(async () => (await state(page)).rivers).toBe(COUNT);
      await page.locator("label:has(#rivers-toggle)").tap();
      await expect.poll(async () => (await state(page)).rivers).toBe(0);
    });
  });
```

`tests/benchmark-results.test.ts`, változás:

```diff
@@ -80,0 +81,20 @@ test("KAN-48 AC2, AC4, AC5: the tables contain every result", () => {
+test("KAN-50 AC4: the flights with and without the rivers are compared", () => {
+  assert.doesNotMatch(formatBenchmark(result), /Rivers \|/);
+  const flight = { ...result.flights[0], averageMs: 10, p95Ms: 12 };
+  const text = formatBenchmark({
+    ...result,
+    flights: [
+      { ...flight, rivers: false },
+      { ...flight, rivers: true, averageMs: 11, triangles: 2000 },
+      { ...flight, rivers: false, averageMs: 10.4, p95Ms: 13 },
+      { ...flight, rivers: true, averageMs: 12, p95Ms: 14, triangles: 2000 },
+    ],
+  });
+  for (const row of [
+    "| Rivers | Flights | Average ms | P95 ms | Draw calls | Triangles |",
+    "| off | 2 | 10.2 | 12.5 | 40 | 1000 |",
+    "| on | 2 | 11.5 | 13.0 | 40 | 2000 |",
+  ])
+    assert.ok(text.includes(row), `${row} in\n${text}`);
+});
+

```

`e2e/flight-report.e2e.ts`, változás:

```diff
@@ -191,0 +192,29 @@ test.describe("KAN-48 in benchmark mode", () => {
+
+  test("KAN-50 AC4: the river run flies the same route with and without rivers", async ({
+    page,
+  }) => {
+    const before = server.output().length;
+    const requests: string[] = [];
+    await page.route("**/rivers/global.geojson", (route) => {
+      requests.push(route.request().url());
+      return route.fulfill({ path: "tests/fixtures/danube.geojson" });
+    });
+    await page.goto(
+      `${server.url}/e2e/benchmark/?suite=rivers&seconds=1&warmup=1&repeats=2`,
+    );
+    const text = () => server.output().slice(before);
+    await expect
+      .poll(text, { timeout: 150_000 })
+      .toContain("End of the benchmark");
+    expect(text()).not.toContain("Benchmark failed");
+    const [off, on] = ["off", "on"].map((rivers) =>
+      text().match(
+        new RegExp(
+          `\\| ${rivers} \\| 2 \\| [\\d.]+ \\| [\\d.]+ \\| \\d+ \\| (\\d+) \\|`,
+        ),
+      ),
+    );
+    expect(Number(on![1])).toBeGreaterThan(Number(off![1]));
+    // Every flight loads them, so only the drawing differs.
+    expect(requests).toHaveLength(4);
+  });

```

`e2e/earth.e2e.ts`, változás:

```diff
@@ -423,0 +424,3 @@ test.describe("the build without the Earth package", () => {
+    // No rivers either (KAN-50).
+    await expect(page.locator("#rivers-toggle")).toBeHidden();
+    expect(requests.join()).not.toContain("rivers");

```

`tests/docs.test.ts`, változás:

```diff
@@ -171 +171 @@ test("KAN-49 AC8: the rivers are documented", () => {
-    ...["setEnabled(", "surfaceRadius", "window.__rivers", "KAN-50"],
+    ...["setEnabled(", "surfaceRadius"],
@@ -180,0 +181,24 @@ test("KAN-49 AC8: the rivers are documented", () => {
+test("KAN-50 AC9: the drawing of the rivers is documented", () => {
+  const rivers = read("docs/rivers.md");
+  for (const topic of [
+    ...["src/earth/riverMesh.ts", "river.vert.glsl", "river.frag.glsl"],
+    ...["createRiverMesh()", "RIVER_WIDTH", "RIVER_DEPTH_LEAD", "MIN_PIXELS"],
+    ...["src/riverSwitch.ts", "Show rivers", "horizon", "suite=rivers"],
+  ])
+    assert.ok(rivers.includes(topic), topic);
+  assert.doesNotMatch(
+    ["rivers", "architecture", "browser-tests"]
+      .map((name) => read(`docs/${name}.md`))
+      .concat(read("README.md"))
+      .join("\n"),
+    /not drawn yet|window\.__rivers/,
+  );
+  for (const name of ["RIVER_WIDTH", "RIVER_DEPTH_LEAD"])
+    assert.ok(read("docs/scale.md").includes(`\`${name}\``), name);
+  assert.ok(read("docs/performance.md").includes("suite=rivers"));
+  assert.match(
+    read("docs/performance-baseline.md"),
+    /## Rivers\n[\s\S]*\| off +\|[\s\S]*\| on +\|/,
+  );
+});
+

```

### 2. Build river strip geometry (AC1, AC2, AC5) — kész

**Fájlok:** új `src/earth/riverMesh.ts`, `src/earth/shaders/river.vert.glsl`, `src/earth/shaders/river.frag.glsl`;
`src/earth/rivers.ts`, `vitest.config.ts`.

- Minden ponthoz két csúcs a középvonalon, oldalirányú eltolással; a töréseknél korlátozott illesztés.
- A réteg az első sikeres betöltéskor készíti el a hálót, és a `group` láthatóságát kapcsolja.
- Külön egységteszt nem kell: a `river-mesh.test.ts` közvetlenül ezt a modult ellenőrzi.

**Ellenőrzés:** `npx vitest run tests/river-mesh.test.ts tests/rivers.test.ts`

### 3. Tune view-dependent widths (AC1, AC3, AC7) — kész

**Fájlok:** `src/earth/shaders/river.vert.glsl`, `src/earth/riverMesh.ts`, `src/scale.ts`.

- Szélesség a kamera távolságából és a rajzfelület magasságából; mélységi előny; halványulás a horizontnál.

**Ellenőrzés:** `npx playwright test e2e/river-drawing.e2e.ts`; kézi ellenőrzés képeken a valódi csomaggal Budapestnél.

### 4. A kapcsoló a játékban (AC5, AC6, AC8) — magas kockázat: `start()` — kész

**Fájlok:** új `src/riverSwitch.ts`; `src/main.ts`, `index.html`, `src/style.css`.

**Ellenőrzés:** `npx playwright test e2e/rivers.e2e.ts e2e/destination.e2e.ts e2e/city-names.e2e.ts e2e/earth.e2e.ts`

### 5. Mérés és dokumentáció (AC4, AC9) — kész

**Fájlok:** `e2e/benchmark/main.ts`, `e2e/benchmark/results.ts`, `src/main.ts` (kezdőpont); `docs/rivers.md`,
`docs/scale.md`, `docs/performance.md`, `docs/performance-baseline.md`, `docs/architecture.md`,
`docs/browser-tests.md`, `docs/destination.md`, `docs/COVERAGE.md`, `README.md`.

**Ellenőrzés:** `npx vitest run tests/benchmark-results.test.ts tests/docs.test.ts tests/build-env.test.ts`,
`npx playwright test e2e/flight-report.e2e.ts`; egy valódi mérés a helyi csomaggal.

### 6. Alapból bekapcsolva (AC5, AC6) — kész

**Fájlok:** `src/riverSwitch.ts`, `e2e/benchmark/main.ts`, `e2e/rivers.e2e.ts`, `e2e/flight-report.e2e.ts`,
`e2e/loading.e2e.ts`, `e2e/fixtures/earth/` (egy rövid folyó, hogy a tesztek indulásakor ne legyen 404), `tests/earth-assets.test.ts`,
`docs/`.

- A `createRiverSwitch()` az első képkocka után bekapcsolja a réteget. Az „off” mérések kikapcsolják.
- Legrosszabb esetben 14 helyett 15 kérés jut egy indulásra.

**Ellenőrzés:** a teljes Playwright-készlet, mert minden indulás változik.

## Lefedettség

| AC  | Feladat | Teszt                                                                                                |
| --- | ------- | ---------------------------------------------------------------------------------------------------- |
| AC1 | 2, 3    | `river-mesh.test.ts` AC1 (három); `river-drawing.e2e.ts` AC1 (dombok, valódi terep)                  |
| AC2 | 2       | `river-mesh.test.ts` AC2, AC3; `river-drawing.e2e.ts` AC2                                            |
| AC3 | 3       | `river-drawing.e2e.ts` AC3                                                                           |
| AC4 | 5       | `benchmark-results.test.ts` KAN-50 AC4; `flight-report.e2e.ts` KAN-50 AC4; `docs.test.ts` KAN-50 AC9 |
| AC5 | 2, 4    | `river-mesh.test.ts` AC5; `rivers.e2e.ts` AC5 (három)                                                |
| AC6 | 4       | `rivers.e2e.ts` AC6                                                                                  |
| AC7 | 3       | `river-drawing.e2e.ts` AC7                                                                           |
| AC8 | 4       | `rivers.e2e.ts` AC8 (két méret); `destination.e2e.ts` AC8                                            |
| AC9 | 5       | `docs.test.ts` KAN-50 AC9                                                                            |

## Graphify queries

- 2. feladat: `graphify explain "createRiverLayer()"`
- 3. feladat: `graphify explain "cameraPlace()"`, `graphify explain "createEarthMaterial()"`
- 4. feladat: `graphify explain "createCityNameLayer()"`, `graphify explain "createDestinationPanel()"`
- 5. feladat: `graphify query "benchmark measureFlight formatBenchmark"`
