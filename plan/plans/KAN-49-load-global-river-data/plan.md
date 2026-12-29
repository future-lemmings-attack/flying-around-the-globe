Spec: plan/spec/KAN-49-load-global-river-data/spec.md
Execution: inline (a fejlesztő az ajánlott megoldásokat kérte)

# KAN-49 megvalósítás: a globális folyóadatok betöltése

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`: **magas kockázat**, god node. Egy, csak a fejlesztői szerveren futó utasítás kerül bele.
- `src/earth/assets.ts`, `createEarthLoader()`: 21 kapcsolat. Új metódus és egy új ág a fájlok dekódolásában; a
  meglévő metódusok nem változnak.
- `src/earth/terrain.ts` és `src/flight.ts`: csak használjuk őket.

## Szabályok

- Kódmódosítás után `graphify update .`. Előbb a teszt, utána a kód. Az új kódhoz angol komment kell, a `docs/`
  angol. Commit csak kérésre.

## Feladatok

### 1. AC-tesztek — kész

**Fájlok:** új `tests/rivers.test.ts`, `e2e/rivers.e2e.ts`, `tests/fixtures/danube.geojson` (változatlan másolat);
bővül `tests/docs.test.ts`. A minta bájtjait `.prettierignore` és `.gitattributes` védi.

**Piros:** hiányzik a `rivers.ts`, a `loadRivers()`, a `window.__rivers` és a dokumentum. Az AC3 teszt minta-része
már ekkor zöld lehet, de a fájl a hiányzó modul importja miatt egészében piros. **Zöld:** a 2–4. feladat végén.

`tests/rivers.test.ts`:

```ts
// The rivers: the check of the data, the lines on the terrain and the state of the layer.
// The requests of the game are checked by e2e/rivers.e2e.ts. See docs/rivers.md.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, test, vi } from "vitest";
import { MathUtils, Vector3 } from "three";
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
```

`e2e/rivers.e2e.ts`:

```ts
// The requests of the river layer in the game (KAN-49). The layer is not drawn yet, so the
// tests switch it with window.__rivers. See docs/rivers.md.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 640, height: 480 } });

const file = "/earth/v1.3.0/rivers/global.geojson";
const sample = readFileSync(
  new URL("../tests/fixtures/danube.geojson", import.meta.url),
  "utf8",
);

type RiverLayer = ReturnType<
  (typeof import("../src/earth/rivers.ts"))["createRiverLayer"]
>;
type GameWindow = Window & {
  __rivers: RiverLayer;
  __flightSmoke: () => { frames: number };
};

const frames = (page: Page) =>
  page.evaluate(() => (window as unknown as GameWindow).__flightSmoke().frames);
/** Waits until the flight has drawn some more pictures. */
async function keepFlying(page: Page) {
  const before = await frames(page);
  await expect.poll(() => frames(page)).toBeGreaterThan(before + 3);
}
/** Switches the layer. Returns the names of the rivers that it has afterwards. */
const setEnabled = (page: Page, on: boolean) =>
  page.evaluate(async (value) => {
    const { __rivers } = window as unknown as GameWindow;
    await __rivers.setEnabled(value);
    return __rivers.lines.map(({ name }) => name);
  }, on);

/** Starts the game and returns the requests of the package, in their order. */
async function fly(page: Page) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (/^\/earth\/|\.geojson$/.test(pathname)) requests.push(pathname);
  });
  await startGame(page);
  await expect(page.locator("#destination-open")).toBeVisible();
  // The last files that the flight itself downloads.
  await expect
    .poll(() => requests.filter((path) => /wave|noise/.test(path)).length)
    .toBe(3);
  return requests;
}

/** Answers the request of the rivers with the sample. */
const serveRivers = (page: Page) =>
  page.route(`**${file}`, (route) =>
    route.fulfill({ contentType: "application/geo+json", body: sample }),
  );

test("AC1, AC2, AC7: only switching on loads the global file, once", async ({
  page,
}) => {
  await serveRivers(page);
  const requests = await fly(page);
  await keepFlying(page);
  expect(requests.filter((path) => path.includes("rivers"))).toEqual([]);
  const before = requests.length;

  expect(await setEnabled(page, true)).toEqual(Array(14).fill("Danube"));
  expect(await setEnabled(page, false)).toEqual([]);
  expect(await setEnabled(page, true)).toHaveLength(14);
  await keepFlying(page);
  expect(requests.slice(before)).toEqual([file]);
});

test("AC5: the flight goes on without the river data", async ({ page }) => {
  // The sample package has no rivers, so the server answers with 404.
  const requests = await fly(page);
  expect(await setEnabled(page, true)).toEqual([]);
  expect(requests.at(-1)).toBe(file);
  await keepFlying(page);
  await expect(page.locator("#error")).toBeHidden();

  await serveRivers(page);
  expect(await setEnabled(page, true)).toHaveLength(14);
});
```

`tests/docs.test.ts`, új teszt:

```ts
test("KAN-49 AC8: the rivers are documented", () => {
  const rivers = read("docs/rivers.md");
  for (const topic of [
    ...["src/earth/rivers.ts", "rivers/global.geojson", "loadRivers()"],
    ...["parseRivers()", "projectRivers()", "createRiverLayer()"],
    ...["setEnabled(", "surfaceRadius", "window.__rivers", "KAN-50"],
    ...["tests/fixtures/danube.geojson", "SHA-256", "Natural Earth"],
  ])
    assert.ok(rivers.includes(topic), topic);
  assert.doesNotMatch(rivers, /[áéíóöőúüű]/i);
  assert.ok(read("README.md").includes("(docs/rivers.md)"));
  assert.ok(read("docs/architecture.md").includes("src/earth/rivers.ts"));
  assert.ok(read("docs/earth-assets.md").includes("loadRivers(options)"));
});
```

**Ellenőrzés:** `npx vitest run tests/rivers.test.ts tests/docs.test.ts`, `npx playwright test e2e/rivers.e2e.ts`

### 2. Parse global river features (AC2, AC3, AC5) — kész

**Fájlok:** új `src/earth/rivers.ts` (`River`, `parseRivers()`), `src/earth/assets.ts` (`loadRivers()`).

- Az ellenőrző függvény a GeoJSON elemeiből `River` listát ad, és az első hibás elemet megnevezi.
- A betöltő új ága a folyófájlt ezzel dolgozza fel; hiba esetén a megszokott `EarthAssetError` jön.
- Egységteszt a `tests/earth-assets.test.ts` fájlban: „KAN-49: the rivers are one separate, checked request”; 200-as
  minta → a folyók; 404, HTML és hibás elem → `EarthAssetError` a `rivers/global.geojson` névvel. Piros: nincs
  `loadRivers`.

**Ellenőrzés:** `npx vitest run tests/rivers.test.ts tests/earth-assets.test.ts`, `npm run typecheck`, eslint és
prettier a módosított fájlokra.

### 3. Project rivers onto terrain (AC1, AC2, AC4–AC7) — magas kockázat: `start()` — kész

**Fájlok:** `src/earth/rivers.ts` (`projectRivers()`, `createRiverLayer()`), `src/main.ts`, `vitest.config.ts`.

- A vetítés a `latLonToVector()` irányait a főkör mentén sűríti, és a `surfaceRadius()` sugarára teszi.
- A réteg az első bekapcsoláskor tölt, a kész vonalakat megtartja, hiba után újra próbálható.
- A `start()` a fejlesztői szerveren `window.__rivers` néven közzéteszi; a kész buildben nincs nyoma.
- A lefedettségi mérésbe bekerül az új modul. Külön egységteszt nem kell: az AC-tesztek közvetlenül ezt hívják.

**Ellenőrzés:** `npx vitest run tests/rivers.test.ts tests/terrain.test.ts`, `npx playwright test e2e/rivers.e2e.ts`,
`npm run build`, és a `dist/` nem tartalmaz `__rivers` szöveget.

### 4. Dokumentáció (AC8) — kész

**Fájlok:** új `docs/rivers.md`; `README.md`, `docs/architecture.md`, `docs/earth-assets.md`,
`docs/browser-tests.md`, `docs/COVERAGE.md`.

**Ellenőrzés:** `npx vitest run tests/docs.test.ts`, prettier.

## Lefedettség

| AC  | Feladat | Teszt                                                                            |
| --- | ------- | -------------------------------------------------------------------------------- |
| AC1 | 3       | `rivers.test.ts` AC1, AC2; `rivers.e2e.ts` AC1, AC2, AC7                         |
| AC2 | 2, 3    | `rivers.test.ts` AC1, AC2 és a valódi fájl; `rivers.e2e.ts` AC1, AC2, AC7        |
| AC3 | 1, 2    | `rivers.test.ts` AC3                                                             |
| AC4 | 3       | `rivers.test.ts` AC4 és a valódi fájl                                            |
| AC5 | 2, 3    | `rivers.test.ts` AC5 (kettő); `earth-assets.test.ts` KAN-49; `rivers.e2e.ts` AC5 |
| AC6 | 3       | `rivers.test.ts` AC6 és a valódi fájl                                            |
| AC7 | 3       | `rivers.test.ts` AC7; `rivers.e2e.ts` AC1, AC2, AC7                              |
| AC8 | 4       | `docs.test.ts` KAN-49 AC8                                                        |

## Graphify queries

- 2. feladat: `graphify explain "createEarthLoader()"`, `graphify query "decodeTerrain parseCities loadFiles"`
- 3. feladat: `graphify explain "raiseTerrain()"`, `graphify explain "latLonToVector()"`
- 4. feladat: `graphify query "The browser loader City list Water layers"`
