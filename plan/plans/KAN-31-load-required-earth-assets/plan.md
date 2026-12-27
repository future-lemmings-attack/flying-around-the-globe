Spec: plan/spec/KAN-31-load-required-earth-assets/spec.md
Execution: inline (minden feladat a fő munkamenetben, sorban, egy átnézéssel a végén)

# KAN-31 megvalósítás: Load Required Earth Assets

## Hatáselemzés (graphify)

- `src/earth/assets.ts`: új modul, a játék még nem hívja. A futó játékra nincs hatása.
  Alacsony kockázat.
- `tests/earth-assets.test.ts`: a KAN-28 tesztjei is itt vannak. Az új tesztek igény
  szerint importálják a betöltőt, így a régiek a hiánya mellett is lefutnak.
- `vitest.config.ts`: **közepes kockázat.** A küszöbök az összes mért fájlra együtt
  érvényesek, a sorlefedettség minimuma 100%. A betöltő minden sorának kell teszt.
- `README.md` és `docs/ci.md`: tartalmukat a `deployment-workflow.test.ts`, a
  `dependabot.test.ts`, az `earth-assets.test.ts` és az `earth-server.test.ts` is
  ellenőrzi.
- `src/main.ts`: érintetlen. A feladatok nem módosítanak god node-ot (`start()`,
  `createClouds()`, `advanceFlight()` stb.). A `docs/architecture.md` csak leírja őket.

## Szabályok

- Kódkeresés előtt `graphify query "<kérdés>"`, kódmódosítás után
  `graphify update .`.
- Előbb a teszt (piros), utána a kód (zöld). Új fájlhoz és függvényhez angol komment:
  cél, bemenet, visszatérési érték.
- Új függőség nem kell. Commit csak a fejlesztő kérésére.

## Kísérlettel igazolt tények

Az alábbi tesztkódot a repón kívüli másolatban, próbamegvalósítással kipróbáltam:

- A mostani kódon mind a 14 új Vitest-teszt és a 4 böngészős teszt piros. A korábbi
  tesztek zöldek maradnak.
- A próbamegvalósítással a betöltő minden Vitest- és böngészős tesztje zöld. A
  dokumentációs tesztek (AC12, AC13) a próbában pirosak maradtak, mert a dokumentumok
  még nem léteznek.
- Hat szándékosan elrontott változatot is kipróbáltam. A tesztek jeleznek, ha a késve elkészülő bitkép nyitva marad, a hiba nem
  állítja le a többi kérést, hiányzik az átirányítás tiltása vagy az első képkocka
  feltétele, illetve ha egy maszk sRGB színteret kap.
- A Three.js a `flipY` beállítást `ImageBitmap` képnél nem veszi figyelembe, és a
  textúra `dispose()` hívása a bitképet nem zárja le.
- A `import.meta.env` objektumot nem szabad egészben átadni, mert a build ekkor minden
  `VITE_` értéket beír a kimenetbe. A változókat egyenként kell olvasni.

## 1. AC-tesztek — kész

**Fájlok:** `tests/earth-assets.test.ts`, új `tests/docs.test.ts`, új
`e2e/earth-assets.e2e.ts`.

**Változás:** a lenti tesztkód bekerül. A `tests/earth-assets.test.ts` elején a fájl
kommentje megemlíti a betöltőt, az importok közé bekerül a `three` csomagból a
`NoColorSpace`, az `SRGBColorSpace` és a `Texture`, a `vitest` csomagból az `afterEach`
és a `vi`. A tesztnevek `KAN-31` előtagot kapnak, mert a fájlban már vannak `AC1`, `AC2`
stb. nevű tesztek.

**Kritériumok:** AC1–AC13.

**Várt eredmény:** 14 piros Vitest-teszt és 4 piros böngészős teszt. A betöltőé azért,
mert a modul nem létezik; a dokumentációé azért, mert a leírás hiányzik. A KAN-28
tesztjei zöldek. A `typecheck` a 2. feladatig hibát jelez a hiányzó modulra.

**Ellenőrzés:** `npx vitest run tests/earth-assets.test.ts tests/docs.test.ts`,
`npx playwright test e2e/earth-assets.e2e.ts`, `npx eslint tests e2e`,
`npx prettier --check tests e2e`.

### `tests/earth-assets.test.ts`

```ts
// --- KAN-31: the browser loader in src/earth/assets.ts ---

/** Imported on demand, so that the KAN-28 tests above do not depend on it. */
const loaderModule = () => import("../src/earth/assets.ts");
const levels = ["1k", "2k", "4k"] as const;
const maps = ["land.webp", "ocean.webp", "surface.png", "lakes.png"];
const startupFiles = (level: string) => [
  ...maps.map((name) => `${level}/${name}`),
  "terrain.bin",
];
const prefix = "/earth/v1.3.0/";

/** A request that the test answers by hand. */
interface FakeRequest {
  file: string;
  url: string;
  init: RequestInit;
  respond: (status?: number, body?: BodyInit) => void;
  fail: (cause: Error) => void;
}

/** A decoded image; the test can see whether it was closed. */
interface FakeBitmap {
  file: string;
  closed: number;
  options: ImageBitmapOptions;
}

/**
 * Replaces fetch() and createImageBitmap() until the end of the test.
 * Input: files whose decoding waits for finishDecoding().
 * Returns the requests and the decoded bitmaps, in the order they happened.
 */
function fakeBrowser(heldFiles: string[] = []) {
  const requests: FakeRequest[] = [];
  const bitmaps: FakeBitmap[] = [];
  const held = new Map<string, () => void>();
  vi.stubGlobal("fetch", (url: string, init: RequestInit = {}) => {
    const file = url.split("/v1.3.0/")[1];
    return new Promise<Response>((resolve, reject) => {
      const abort = () => reject(init.signal?.reason);
      if (init.signal?.aborted) return abort();
      init.signal?.addEventListener("abort", abort);
      requests.push({
        ...{ file, url, init, fail: reject },
        respond: (status = 200, body) =>
          resolve(
            new Response(
              body ??
                (file === "terrain.bin" ? new Uint8Array(terrainBytes) : file),
              { status },
            ),
          ),
      });
    });
  });
  vi.stubGlobal(
    "createImageBitmap",
    async (blob: Blob, options: ImageBitmapOptions) => {
      const file = await blob.text();
      if (file === "damaged") throw new Error("cannot decode");
      if (heldFiles.includes(file))
        await new Promise<void>((resolve) => held.set(file, resolve));
      const bitmap = { file, closed: 0, options, close: () => bitmap.closed++ };
      bitmaps.push(bitmap);
      return bitmap;
    },
  );
  const find = (file: string) => {
    const found = requests.find((request) => request.file === file);
    assert.ok(found, `no request for ${file}`);
    return found;
  };
  return {
    requests,
    bitmaps,
    find,
    files: () => requests.map(({ file }) => file).sort(),
    respondAll: () => requests.forEach(({ respond }) => respond()),
    finishDecoding: (file: string) => held.get(file)?.(),
  };
}

/** Lets every already possible promise step finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

/** Returns what the promise was rejected with; fails if it was fulfilled. */
async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => assert.fail("the operation must fail"),
    (cause) => cause,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test("KAN-31 AC1: each level requests its four maps and the shared terrain", async () => {
  const { createEarthLoader } = await loaderModule();
  const { version } = JSON.parse(readFileSync(join(root, lockName), "utf8"));
  for (const settings of [
    { source: "local" },
    { source: "" },
    { source: "remote", baseUrl: "/earth" },
  ])
    for (const level of levels) {
      const browser = fakeBrowser();
      const loading = createEarthLoader(settings).load(level);
      browser.respondAll();
      await loading;
      assert.deepEqual(
        browser.requests.map(({ url }) => url).sort(),
        startupFiles(level)
          .map((file) => `/earth/${version}/${file}`)
          .sort(),
      );
    }
  const nested = fakeBrowser();
  const loading = createEarthLoader({
    source: "local",
    appBase: "/game/",
  }).load("1k");
  nested.respondAll();
  await loading;
  for (const { url } of nested.requests)
    assert.ok(url.startsWith(`/game/earth/${version}/`), url);
});

test("KAN-31 AC2: all five requests start before the first response", async () => {
  const { createEarthLoader } = await loaderModule();
  const browser = fakeBrowser();
  const loading = createEarthLoader({ source: "local" }).load("2k");
  await settle();
  assert.deepEqual(browser.files(), startupFiles("2k").sort());
  browser.respondAll();
  await loading;
  assert.equal(browser.requests.length, 5);
});

test("KAN-31 AC3: colours are sRGB, data layers are decoded unchanged", async () => {
  const { createEarthLoader } = await loaderModule();
  const browser = fakeBrowser();
  const loader = createEarthLoader({ source: "local" });
  const loading = loader.load("4k");
  browser.respondAll();
  const { land, ocean, surface, lakes } = await loading;
  loader.markFirstFrame();
  const loadingWater = loader.loadWater();
  browser.respondAll();
  const { waveA, waveB, noise } = await loadingWater;

  for (const texture of [land, ocean])
    assert.equal(texture.colorSpace, SRGBColorSpace);
  for (const texture of [surface, lakes, waveA, waveB, noise])
    assert.equal(texture.colorSpace, NoColorSpace);
  assert.equal(browser.bitmaps.length, 7);
  for (const { file, options } of browser.bitmaps) {
    assert.equal(options.colorSpaceConversion, "none", file);
    assert.equal(options.premultiplyAlpha, "none", file);
    assert.equal(options.imageOrientation, "flipY", file);
  }
  // Each layer holds its own image, and Three.js uploads it.
  const layers = { land, ocean, surface, lakes };
  for (const [name, texture] of Object.entries(layers)) {
    const image = texture.image as unknown as FakeBitmap;
    assert.match(image.file, new RegExp(`^4k/${name}\\.`));
    assert.ok(texture.version > 0, name);
  }
});

test("KAN-31 AC4: every prepared file is counted once, in completion order", async () => {
  const { createEarthLoader } = await loaderModule();
  const browser = fakeBrowser(["1k/lakes.png"]);
  const events: { file: string; completed: number; total: number }[] = [];
  let done = false;
  const loading = createEarthLoader({ source: "local" })
    .load("1k", { onProgress: (event) => events.push({ ...event }) })
    .then(() => (done = true));

  const reversed = startupFiles("1k").reverse();
  for (const file of reversed) {
    browser.find(file).respond();
    await settle();
  }
  // lakes.png has arrived but is not decoded yet, so it is not counted.
  const others = reversed.filter((file) => file !== "1k/lakes.png");
  assert.deepEqual(
    events.map(({ file }) => file),
    others,
  );
  assert.equal(done, false);

  browser.finishDecoding("1k/lakes.png");
  await loading;
  assert.deepEqual(
    events,
    [...others, "1k/lakes.png"].map((file, index) => ({
      file,
      completed: index + 1,
      total: 5,
    })),
  );
});

test("KAN-31 AC5: cancelling stops the requests and frees every resource", async () => {
  const { createEarthLoader } = await loaderModule();
  const dispose = vi.spyOn(Texture.prototype, "dispose");
  const browser = fakeBrowser(["2k/surface.png"]);
  const loader = createEarthLoader({ source: "local" });
  const controller = new AbortController();
  const onProgress = vi.fn();
  const failure = rejection(
    loader.load("2k", { onProgress, signal: controller.signal }),
  );
  for (const file of ["2k/land.webp", "2k/ocean.webp", "terrain.bin"])
    browser.find(file).respond();
  browser.find("2k/surface.png").respond();
  await settle();
  assert.equal(onProgress.mock.calls.length, 3);

  const reason = new Error("the player left");
  controller.abort(reason);
  assert.equal(await failure, reason);
  for (const { file, init } of browser.requests)
    assert.equal(init.signal?.aborted, true, file);
  assert.equal(dispose.mock.calls.length, 2);
  assert.deepEqual(
    browser.bitmaps.map(({ file, closed }) => [file, closed]),
    [
      ["2k/land.webp", 1],
      ["2k/ocean.webp", 1],
    ],
  );
  // The image whose decoding ends after the cancellation is closed too.
  browser.finishDecoding("2k/surface.png");
  await settle();
  assert.equal(browser.bitmaps.length, 3);
  assert.equal(browser.bitmaps[2].closed, 1);
  assert.equal(onProgress.mock.calls.length, 3);

  // A signal that is already cancelled starts nothing.
  const count = browser.requests.length;
  const early = loader.load("2k", { signal: controller.signal });
  assert.equal(await rejection(early), reason);
  assert.equal(browser.requests.length, count);

  // After a successful load the textures belong to the caller.
  const next = new AbortController();
  const second = fakeBrowser();
  const loading = loader.load("2k", { signal: next.signal });
  second.respondAll();
  const layers = await loading;
  next.abort();
  await settle();
  assert.ok(second.bitmaps.every(({ closed }) => closed === 0));
  layers.dispose();
  layers.dispose();
  assert.ok(second.bitmaps.every(({ closed }) => closed === 1));
});

test("KAN-31 AC6: an error names the file and the HTTP status", async () => {
  const { createEarthLoader, EarthAssetError } = await loaderModule();
  const cases: [string, (request: FakeRequest) => void, number | undefined][] =
    [
      ["4k/lakes.png", ({ respond }) => respond(404, "missing"), 404],
      ["terrain.bin", ({ respond }) => respond(429, "wait"), 429],
      ["4k/land.webp", ({ fail }) => fail(new TypeError("offline")), undefined],
      ["4k/surface.png", ({ respond }) => respond(200, "damaged"), 200],
      ["terrain.bin", ({ respond }) => respond(200, "short"), 200],
    ];
  for (const [file, answer, status] of cases) {
    const browser = fakeBrowser();
    const failure = rejection(
      createEarthLoader({ source: "local" }).load("4k"),
    );
    browser.find("4k/ocean.webp").respond();
    await settle();
    answer(browser.find(file));
    const error = await failure;
    assert.ok(error instanceof EarthAssetError, String(error));
    assert.equal(error.file, file);
    assert.equal(error.status, status);
    assert.ok(error.message.includes(file), error.message);
    if (status) assert.ok(error.message.includes(String(status)));
    for (const request of browser.requests)
      assert.equal(request.init.signal?.aborted, true, request.file);
    assert.ok(browser.bitmaps.length > 0);
    assert.ok(browser.bitmaps.every(({ closed }) => closed === 1));
  }
});

test("KAN-31 AC7: a retry requests the same addresses", async () => {
  const { createEarthLoader } = await loaderModule();
  vi.stubEnv("VITE_EARTH_ASSET_SOURCE", "remote");
  vi.stubEnv("VITE_EARTH_ASSET_BASE_URL", "/earth");
  const loader = createEarthLoader();
  const first = fakeBrowser();
  const failure = rejection(loader.load("1k"));
  first.find("1k/land.webp").respond(404, "missing");
  await failure;
  await settle();
  // No other address is tried after the failure.
  assert.equal(first.requests.length, 5);

  vi.stubEnv("VITE_EARTH_ASSET_SOURCE", "local");
  vi.stubEnv("VITE_EARTH_ASSET_BASE_URL", "/other");
  vi.stubEnv("BASE_URL", "/moved/");
  const second = fakeBrowser();
  const loading = loader.load("1k");
  second.respondAll();
  await loading;
  const urls = (browser: typeof first) =>
    browser.requests.map(({ url }) => url);
  assert.deepEqual(urls(second), urls(first));
});

test("KAN-31 AC8: the water layers wait for the first playable frame", async () => {
  const { createEarthLoader } = await loaderModule();
  const browser = fakeBrowser();
  const loader = createEarthLoader({ source: "local" });
  const loading = loader.load("1k");
  browser.respondAll();
  await loading;
  assert.match(String(await rejection(loader.loadWater())), /first frame/i);
  assert.equal(browser.requests.length, 5);

  loader.markFirstFrame();
  const water = loader.loadWater();
  assert.deepEqual(
    browser.requests.slice(5).map(({ url }) => url),
    ["wave-a.png", "wave-b.png", "noise.png"].map((file) => prefix + file),
  );
  browser.respondAll();
  await water;
});

test("KAN-31 AC9: optional layers, the manifest and licences are not requested", async () => {
  const { createEarthLoader } = await loaderModule();
  const browser = fakeBrowser();
  const loader = createEarthLoader({ source: "local" });
  await settle();
  assert.equal(browser.requests.length, 0);
  const loading = loader.load("4k");
  browser.respondAll();
  await loading;
  loader.markFirstFrame();
  await settle();
  assert.equal(browser.requests.length, 5);
  const water = loader.loadWater();
  browser.respondAll();
  await water;
  await settle();
  assert.equal(browser.requests.length, 8);
  for (const { file } of browser.requests)
    assert.doesNotMatch(file, /manifest|LICENSE|ATTRIB|rivers|cities|night/);
});

test("KAN-31 AC10: only a same-origin path is accepted as the base address", async () => {
  const { createEarthLoader } = await loaderModule();
  const browser = fakeBrowser();
  for (const baseUrl of [
    "https://pub-1.r2.dev/earth",
    "//pub-1.r2.dev/earth",
    "/\\pub-1.r2.dev/earth",
    "earth",
    "",
    undefined,
  ])
    assert.throws(
      () => createEarthLoader({ source: "remote", baseUrl }),
      /VITE_EARTH_ASSET_BASE_URL/,
      String(baseUrl),
    );
  assert.throws(
    () => createEarthLoader({ source: "cdn" }),
    /VITE_EARTH_ASSET_SOURCE.*cdn/,
  );
  assert.equal(browser.requests.length, 0);

  const loader = createEarthLoader({
    source: "local",
    baseUrl: "https://pub-1.r2.dev/earth",
  });
  const loading = loader.load("1k");
  browser.respondAll();
  await loading;
  loader.markFirstFrame();
  const water = loader.loadWater();
  browser.respondAll();
  await water;
  for (const { url, init } of browser.requests) {
    assert.ok(url.startsWith(prefix), url);
    assert.equal(init.mode, "same-origin", url);
    assert.equal(init.redirect, "error", url);
  }
});

test("KAN-31 AC12: the loader is documented and its coverage is measured", () => {
  const read = (path: string) => readFileSync(join(root, path), "utf8");
  const guide = read("docs/earth-assets.md").split(
    "\n## The browser loader\n",
  )[1];
  assert.ok(guide, "docs/earth-assets.md must describe the loader");
  for (const text of [
    ...["src/earth/assets.ts", "createEarthLoader", "load(", "onProgress"],
    ...["AbortSignal", "EarthAssetError", "status", "dispose()"],
    ...["markFirstFrame()", "loadWater("],
  ])
    assert.ok(guide.includes(text), text);
  assert.ok(read("vitest.config.ts").includes('"src/earth/assets.ts"'));
});
```

### `tests/docs.test.ts`

````ts
// Checks the developer documentation: the required topics, the links between the
// documents and the list of the measured modules.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf8");

/** The new documents and what each of them must mention. */
const documents: Record<string, string[]> = {
  "docs/architecture.md": [
    ...["src/main.ts", "start()", "setAnimationLoop", "stepFlight()"],
    ...["earth.png", "camera", "showError()", "webglcontextlost"],
    ...readdirSync(join(root, "src"))
      .filter((name) => name.endsWith(".ts"))
      .map((name) => `src/${name}`),
  ],
  "docs/browser-tests.md": [
    ...["npm run test:smoke", "playwright.config.ts", "--mode smoke"],
    ...["__flightSmoke", "SwiftShader", "e2e/", "npx playwright install"],
  ],
  "docs/workflows.md": [
    ...["release.yml", "protect-main.yml", "pr-title.yml", "codeql.yml"],
    ...["scripts/validate-release-tag.mjs", "npm audit", "develop"],
  ],
  "docs/development.md": [
    ...["start.sh", "scripts/graphify-build.sh", "--full", "nvm"],
    ...["Node.js 24", "npm run dev"],
  ],
};

test("KAN-31 AC13: the missing developer documents exist in English", () => {
  const readme = read("README.md");
  for (const [path, topics] of Object.entries(documents)) {
    assert.ok(existsSync(join(root, path)), `${path} is missing`);
    const text = read(path);
    for (const topic of topics)
      assert.ok(text.includes(topic), `${path}: ${topic}`);
    // Quoted messages of the application may be Hungarian, the text may not.
    const prose = text.replace(/```[\s\S]*?```|`[^`]*`/g, "");
    assert.doesNotMatch(prose, /[áéíóöőúüű]/i, path);
    assert.ok(readme.includes(`(${path})`), `README.md must link to ${path}`);
  }
});

test("KAN-31 AC13: links work and no merge conflict is left in the README", () => {
  const files = ["README.md", "CONTRIBUTING.md"].concat(
    readdirSync(join(root, "docs"))
      .filter((name) => name.endsWith(".md"))
      .map((name) => `docs/${name}`),
  );
  for (const file of files)
    for (const [, target] of read(file).matchAll(/\]\(([^)#\s]+)[^)]*\)/g)) {
      if (/^[a-z]+:/.test(target)) continue;
      const path = join(root, dirname(file), target);
      assert.ok(existsSync(path), `${file}: ${target}`);
    }
  assert.doesNotMatch(read("docs/ci.md"), /docs\/stories/);
  const readme = read("README.md");
  assert.doesNotMatch(readme, /^<{7}|^={7}$|^>{7}|^(> ){7}|Stashed changes/m);
  assert.doesNotMatch(readme, /[áéíóöőúüű]/i);
});

test("KAN-31 AC13: the coverage document lists every measured module", () => {
  const measured = read("vitest.config.ts").match(/src\/[\w/]+\.ts/g) ?? [];
  assert.ok(measured.length > 0);
  const coverage = read("docs/COVERAGE.md");
  for (const path of measured) assert.ok(coverage.includes(path), path);
});
````

### `e2e/earth-assets.e2e.ts`

```ts
// Loads the smoke sample with the real browser decoder. The game does not use the
// loader yet, so the tests import the module on an empty page of the test server.
import { expect, test, type Page } from "@playwright/test";

const levels = ["1k", "2k", "4k"] as const;
type Loader = typeof import("../src/earth/assets.ts");

/** Opens an empty page that has the same origin as the game. */
async function openEmptyPage(page: Page) {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
}

for (const level of levels)
  test(`KAN-31 AC11: the ${level} sample loads from the test server`, async ({
    page,
    baseURL,
  }) => {
    await openEmptyPage(page);
    const requests: string[] = [];
    page.on("request", (request) => {
      if (/\/(1k|2k|4k)\/|\.bin|r2\.dev/.test(request.url()))
        requests.push(request.url());
    });
    const result = await page.evaluate(async (resolution) => {
      const path = "/src/earth/assets.ts";
      const { createEarthLoader } = (await import(path)) as Loader;
      const events: number[] = [];
      const layers = await createEarthLoader().load(resolution, {
        onProgress: ({ completed }) => events.push(completed),
      });
      const { land, ocean, surface, lakes, terrain } = layers;
      const sizes = [land, ocean, surface, lakes].map(({ image }) => {
        const bitmap = image as ImageBitmap;
        return bitmap instanceof ImageBitmap && bitmap.width > 0;
      });
      const samples = terrain.length;
      layers.dispose();
      return {
        events,
        sizes,
        samples,
        closed: (land.image as ImageBitmap).width,
      };
    }, level);
    expect(result).toEqual({
      events: [1, 2, 3, 4, 5],
      sizes: [true, true, true, true],
      samples: 513 * 257,
      closed: 0,
    });
    expect(requests.sort()).toEqual(
      ["lakes.png", "land.webp", "ocean.webp", "surface.png"]
        .map((name) => `${baseURL}/earth/v1.3.0/${level}/${name}`)
        .concat(`${baseURL}/earth/v1.3.0/terrain.bin`),
    );
  });

test("KAN-31 AC11: the top of a map is drawn at v = 1", async ({ page }) => {
  await openEmptyPage(page);
  // A picture with a red upper and a blue lower half replaces one of the maps.
  const picture = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 8;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#f00";
    context.fillRect(0, 0, 8, 4);
    context.fillStyle = "#00f";
    context.fillRect(0, 4, 8, 4);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.route("**/1k/land.webp", (route) =>
    route.fulfill({
      contentType: "image/png",
      body: Buffer.from(picture, "base64"),
    }),
  );
  const pixels = await page.evaluate(async () => {
    const paths = ["/src/earth/assets.ts", "/@id/three"];
    const { createEarthLoader } = (await import(paths[0])) as Loader;
    const THREE = (await import(paths[1])) as typeof import("three");
    const { land } = await createEarthLoader().load("1k");
    const renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true });
    renderer.setSize(8, 8);
    const scene = new THREE.Scene();
    // On a plane v = 1 is the upper edge.
    scene.add(
      new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.MeshBasicMaterial({ map: land }),
      ),
    );
    renderer.render(scene, new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1));
    const gl = renderer.getContext();
    // WebGL counts the rows from the bottom.
    return [7, 0].map((row) => {
      const pixel = new Uint8Array(4);
      gl.readPixels(4, row, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return [...pixel];
    });
  });
  expect(pixels).toEqual([
    [255, 0, 0, 255],
    [0, 0, 255, 255],
  ]);
});
```

## 2. A cím feloldása — kész

**Fájlok:** új `src/earth/assets.ts`.

**Változás:** a modul típusai, az `EarthAssetError` hibaosztály és a
`createEarthLoader()` függvény. Ez a beállításokból (`source`, `baseUrl`, `appBase`)
vagy a hiányzó értékeknél a build változóiból egyszer kiszámolja az alapcímet. A verziót
az `earth-assets.lock.json` adja. Hibás értéknél a változót és a kapott értéket
megnevező hibát dob. Ebben a feladatban a `load()` és a `loadWater()` még nincs kész.

**Kritériumok:** AC7, AC10.

**Tesztek:** az AC-teszteken túl egységtesztek a `tests/earth-assets.test.ts` fájlban:

- `KAN-31: a trailing slash in the base address is ignored`: `/earth/` alap → a kért cím
  `/earth/v1.3.0/…`, dupla perjel nélkül. A 3. feladat után zöld.

**Ellenőrzés:** `npm run typecheck`, `npx eslint src`, `npx prettier --check src`.

## 3. Az öt kötelező fájl és a víz betöltése — kész

**Fájlok:** `src/earth/assets.ts`.

**Változás:** egy közös belső művelet a fájlok listájával dolgozik, ezt használja a
`load()` és a `loadWater()` is:

- Minden kérés egyszerre indul, közös `AbortController` jelzéssel, `same-origin` móddal
  és tiltott átirányítással.
- A kép `createImageBitmap()` hívással készül, színátalakítás és alfa-szorzás nélkül,
  függőlegesen tükrözve, majd textúra lesz belőle a fájlhoz tartozó színtérrel. A
  `terrain.bin` méretét ellenőrzi, és little-endian értékként olvassa.
- Az elkészült réteget nyilvántartja, és csak ezután küld progress eseményt.
- Az első hiba vagy a hívó megszakítása leállítja a függő kéréseket, felszabadítja a
  kész textúrákat és bitképeket, majd elutasítja a műveletet. A késve elkészülő bitképet
  azonnal lezárja.
- Az eredmény `dispose()` függvénye mindent felszabadít, többször is hívható.
- A `loadWater()` a `markFirstFrame()` hívásáig kérés nélkül hibát ad.

**Kritériumok:** AC1–AC10, AC11.

**Tesztek:** a `KAN-31 AC1`–`AC10` és a böngészős `AC11` zöldre vált. További
egységtesztek:

- `KAN-31: terrain samples are read as little-endian`: `01 02` bájtpárokból álló fájl →
  minden érték `0x0201`, a hossz 131 841.
- `KAN-31: a missing wave texture keeps the loaded layers`: 404 a `wave-b.png` fájlra → a
  `loadWater()` hibázik, az öt korábbi réteg bitképe nyitva marad.
- `KAN-31: two failures report the first one`: egymás után két 404 → a hiba az elsőt
  nevezi meg, kezeletlen elutasítás nincs.

**Ellenőrzés:** `npx vitest run tests/earth-assets.test.ts`,
`npx playwright test e2e/earth-assets.e2e.ts`, `npm run typecheck`, `npx eslint src`,
`npx prettier --check src`, `graphify update .`.

## 4. A betöltő dokumentációja és a coverage — kész

**Fájlok:** `docs/earth-assets.md`, `vitest.config.ts`, `docs/COVERAGE.md`, angolul.

**Változás:** a `docs/earth-assets.md` új `## The browser loader` szakaszt kap: a cím
feloldása, a `load()`, a progress, a hibák, a megszakítás, a felszabadítás és a víz külön
betöltése. A `vitest.config.ts` mért fájljai közé bekerül a `src/earth/assets.ts`. A
`docs/COVERAGE.md` a tényleges modullistát adja meg.

**Kritériumok:** AC12, AC13 (coverage rész).

**Tesztek:** a `KAN-31 AC12` és a `KAN-31 AC13: the coverage document …` zöldre vált.

**Ellenőrzés:** `npx vitest run tests/earth-assets.test.ts tests/docs.test.ts`,
`npm run test:coverage`, `npx prettier --check docs vitest.config.ts`.

## 5. A kimaradt fejlesztői dokumentáció — kész

**Fájlok:** új `docs/architecture.md`, `docs/browser-tests.md`, `docs/workflows.md` és
`docs/development.md`, valamint `README.md` és `docs/ci.md`, angolul.

**Változás:** a négy új dokumentum a spec táblázata szerinti tartalommal, a jelenlegi kód
alapján. Ami már máshol le van írva, arra hivatkoznak. A `README.md` mindegyikre
hivatkozik, és kikerülnek belőle az ütközésjelölők a duplikált és a magyar szöveggel
együtt. A `docs/ci.md` fájlból kikerül a nem létező hivatkozás.

**Kritériumok:** AC13.

**Tesztek:** a `KAN-31 AC13` mindhárom tesztje zöldre vált. A tesztek a témák meglétét
nézik, a leírás helyességét a kóddal kézzel kell összevetni.

**Ellenőrzés:**
`npx vitest run tests/docs.test.ts tests/deployment-workflow.test.ts tests/dependabot.test.ts tests/earth-assets.test.ts tests/earth-server.test.ts`,
`npx prettier --check README.md docs`.

## 6. Záró ellenőrzés — kész

**Fájlok:** csak a talált hibák javítása.

**Kritériumok:** AC1–AC13.

**Ellenőrzés:**

- Az 5. feladat Vitest-parancsa a `tests/build-env.test.ts` fájllal kiegészítve
- `npm run test:coverage`, mert új fájl került a mérésbe
- `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm run build`
- `npm run test:smoke`
- Valódi csomaggal: a dev szerveren mindhárom felbontás betöltése böngészőben, ideiglenes,
  a repóba be nem kerülő szkripttel
- `graphify update .`

A jelentés minden kritériumhoz megadja a tesztet és a tényleges eredményt.

## Lefedettség

| AC   | Feladat | Teszt vagy bizonyíték                                                        |
| ---- | ------- | ---------------------------------------------------------------------------- |
| AC1  | 1, 3    | `KAN-31 AC1: …`                                                              |
| AC2  | 1, 3    | `KAN-31 AC2: …`                                                              |
| AC3  | 1, 3    | `KAN-31 AC3: …`                                                              |
| AC4  | 1, 3    | `KAN-31 AC4: …`                                                              |
| AC5  | 1, 3    | `KAN-31 AC5: …`                                                              |
| AC6  | 1, 3    | `KAN-31 AC6: …`, `KAN-31: two failures report the first one`                 |
| AC7  | 1, 2, 3 | `KAN-31 AC7: …`                                                              |
| AC8  | 1, 3    | `KAN-31 AC8: …`, `KAN-31: a missing wave texture …`                          |
| AC9  | 1, 3    | `KAN-31 AC9: …`                                                              |
| AC10 | 1, 2, 3 | `KAN-31 AC10: …`                                                             |
| AC11 | 1, 3, 6 | `KAN-31 AC11: …` (`e2e/earth-assets.e2e.ts`) + kézi próba a valódi csomaggal |
| AC12 | 1, 4, 6 | `KAN-31 AC12: …` + coverage, `lint`, `typecheck`, `format:check`             |
| AC13 | 1, 4, 5 | `KAN-31 AC13: …` (`tests/docs.test.ts`, három teszt)                         |

## Graphify queries

- 1\. feladat: `graphify explain "earth-assets.test.ts"`,
  `graphify explain "smoke.e2e.ts"`
- 2–3\. feladat: `graphify query "earth assets loader versioned url lock terrain.bin decode"`
- 4\. feladat: `graphify query "vitest coverage include thresholds"`,
  `graphify explain "Asset source"`
- 5\. feladat: `graphify query "load earth texture TextureLoader main start render first frame"`,
  `graphify query "developer documentation docs flight compass input speed smoke trail"`
- 6\. feladat: `graphify explain "vitest.config.ts"`
