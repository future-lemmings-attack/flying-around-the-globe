Spec: plan/spec/KAN-47-measure-earth-startup-time/spec.md
Execution: inline (a fejlesztő az ajánlott megoldásokat kérte)

# KAN-47 megvalósítás: indulási riport

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`, `selectResolution()`, `loadUntilReady()`: **magas kockázat**, god node.
  Csak jelzések kerülnek bele, a sorrend és a várakozások nem változnak. Kikapcsolt állapotban a
  jelzések üresek.
- `scripts/earth-server.ts`, `createHandler()`: a dev és a preview közös kiszolgálója, minden
  böngészőteszt ezen át kapja a csomagot. A 200-as válasz egy új fejlécet kap, a 304 új válasz.
- `measureFrameTimes()`, `src/loadingScreen.ts`, `src/earth/assets.ts`: nem változik.
- `playwright.config.ts`: a szerver `VITE_EARTH_DEBUG=false` értéket kap, hogy a fejlesztő saját `.env`
  fájlja ne módosítsa a teszteket.

## 1. AC-tesztek (red) — kész

Fájlok: `e2e/startup-report.e2e.ts`, `e2e/startup.perf.ts`, `tests/startup-report.test.ts` (új),
a közös `e2e/debugServer.ts`, `e2e/startupReport.ts`, `e2e/measuredPackage.ts` (új), továbbá új teszt a
`tests/build-env.test.ts`, `tests/earth-server.test.ts` és `tests/docs.test.ts` fájlban.

Red: a modul, a riport, az ETag, a leírás és a parancs hiányzik. Az AC4, AC5, AC9 és AC10 tesztje már
most is teljesülhet: ezek azt védik, hogy a változás ne rontson el semmit.

Ellenőrzés: `npx vitest run tests/startup-report.test.ts tests/build-env.test.ts tests/earth-server.test.ts tests/docs.test.ts`

`tests/startup-report.test.ts`:

```ts
// The summary and the text of the startup report, without a browser.
import assert from "node:assert/strict";
import { test } from "vitest";
import {
  formatReport,
  summarizeRequests,
  type StartupReport,
} from "../src/diagnostics/startupReport.ts";
import { EARTH_SIZES } from "../src/earth/quality.ts";

const base = "http://localhost:5173/earth/v1.3.0/";
const names = ["land.webp", "ocean.webp", "surface.png", "lakes.png"];

/** Creates the browser's entry of a file. Input: path, network and file size, start. */
const entry = (
  path: string,
  transferSize: number,
  encodedBodySize: number,
  startTime = 1010,
) => ({
  name: base + path,
  startTime,
  duration: 25.4,
  transferSize,
  encodedBodySize,
});
/** Creates the five entries of a 2K start. Input: network size from the file size. */
const start = (transfer: (size: number, index: number) => number) =>
  [...names.map((name) => `2k/${name}`), "terrain.bin"].map((path, i) =>
    entry(path, transfer((i + 1) * 1000, i), (i + 1) * 1000),
  );
const summarize = (entries: ReturnType<typeof start>) =>
  summarizeRequests(entries, "v1.3.0", "2k", 1000);

const report: StartupReport = {
  version: "v1.3.0",
  resolution: "2k",
  probe: "completed",
  probeMs: 1084.26,
  loadToControllableMs: 2345.67,
  attempts: 2,
  ...summarize(start((size) => size + 300)),
  device: {
    browser: "Test/1.0",
    graphics: "Test GPU",
    cores: 8,
    memory: undefined,
    maxTextureSize: 4096,
  },
  view: { width: 1280, height: 720, pixelRatio: 1.5 },
};

test("KAN-47 AC3: the network traffic is separate from the size of the files", () => {
  const cold = summarize(start((size) => size + 300));
  assert.equal(cold.cache, "cold");
  assert.equal(cold.fileBytes, 15_000);
  assert.equal(cold.networkBytes, 16_500);
  // 304 answers count as 300 bytes, files used without a question as 0.
  const warm = summarize(start((_, i) => (i ? 300 : 0)));
  assert.equal(warm.cache, "warm");
  assert.equal(warm.fileBytes, 15_000);
  assert.equal(warm.networkBytes, 1200);
  // A 304 answer is larger than a very small file, but nothing was downloaded.
  const tiny = start(() => 300).map((item) => ({
    ...item,
    encodedBodySize: 40,
  }));
  assert.equal(summarize(tiny).cache, "warm");
});

test("KAN-47 AC4: the reference sizes of v1.3.0", () => {
  assert.deepEqual(EARTH_SIZES, {
    version: "v1.3.0",
    bytes: { "1k": 662_042, "2k": 1_519_264, "4k": 4_300_449 },
  });
});

test("KAN-47 AC5: the five files of 2K fit into 2 MiB", () => {
  assert.ok(EARTH_SIZES.bytes["2k"] <= 2 * 1024 ** 2);
});

test("KAN-47 AC8: a partly cached and an unknown start are recognised", () => {
  const mixed = summarize(start((size, i) => (i ? size + 300 : 300)));
  assert.equal(mixed.cache, "mixed");
  const all = start((size) => size + 300);
  const hidden = all.map((item, i) =>
    i ? item : { ...item, transferSize: 0, encodedBodySize: 0 },
  );
  for (const entries of [[], all.slice(1), hidden]) {
    const { cache, networkBytes, fileBytes } = summarize(entries);
    assert.deepEqual([cache, networkBytes, fileBytes], ["unknown", null, null]);
  }
});

test("KAN-47 AC6: only the requests of this attempt and level are listed", () => {
  const { requests } = summarize([
    entry("2k/lakes.png", 900, 600, 400),
    entry("1k/lakes.png", 900, 600),
    entry("wave-a.png", 900, 600),
    ...start((size) => size + 300),
  ]);
  assert.equal(requests.length, 5);
  assert.deepEqual(requests[0], {
    ...{ file: "2k/land.webp", startMs: 10, durationMs: 25.4 },
    ...{ networkBytes: 1300, fileBytes: 1000, source: "network" },
  });
});

test("KAN-47 AC1, AC6, AC8: the text has every field with its unit", () => {
  const text = formatReport(report);
  assert.match(text, /^Earth startup report/);
  for (const part of [
    ...["v1.3.0", "2K", "1084 ms", "2346 ms", "attempt 2", "cold"],
    ...["16500 bytes", "15000 bytes", "2k/land.webp", "terrain.bin"],
    ...["Test/1.0", "Test GPU", "8 cores", "unknown memory", "4096"],
    "1280 × 720 at 1.5",
  ])
    assert.ok(text.includes(part), `${part} in ${text}`);
  const skipped = formatReport({
    ...{ ...report, probe: "skipped", probeMs: null },
    ...{ cache: "unknown", networkBytes: null, fileBytes: null },
  });
  assert.match(skipped, /graphics probe +skipped\n/);
  assert.match(skipped, /network traffic +unknown\n/);
});

test("KAN-47: control characters do not reach the terminal", () => {
  const text = formatReport({
    ...report,
    device: { ...report.device, browser: "a\u001b[2Jb\nc" },
  });
  assert.doesNotMatch(text.replaceAll("\n", ""), /\p{Cc}/u);
  assert.equal(
    text.split("\n").length,
    formatReport(report).split("\n").length,
  );
});
```

`e2e/startup-report.e2e.ts`:

```ts
// The startup report of the developer: when it is made, what it contains, and that the
// game does nothing of it without the switch. See docs/startup-performance.md.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { root, startVite, viteBin, type ViteServer } from "./debugServer.ts";
import {
  pageReports,
  startAfterProbe,
  waitForReport,
} from "./startupReport.ts";

const viewport = { width: 640, height: 480 };
test.use({ viewport });

const title = "Earth startup report";
/** Counts the reports in the terminal. */
const printed = (server: ViteServer) => server.output().split(title).length - 1;
const speed = (page: Page) => page.locator("#speed");

/** Saves a graphics mode before the page starts. */
const saveMode = (page: Page, mode: string) =>
  page.addInitScript(
    (value) => localStorage.setItem("earth-quality", value),
    mode,
  );

/** Returns the times of the marks of the diagnostics by name, in milliseconds. */
const marks = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      performance
        .getEntriesByType("mark")
        .filter(({ name }) => name.startsWith("earth:"))
        .map(({ name, startTime }) => [name, startTime]),
    ),
  );

/** Lists the elements of the page, to find an additional one. */
const elements = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("body *")].map(
      ({ tagName, id }) => `${tagName}#${id}`,
    ),
  );

/** Collects what the diagnostics would send: modules, other requests and messages. */
function watchTraffic(page: Page) {
  const traffic = { sockets: 0, diagnostics: [] as string[] };
  page.on("websocket", (socket) => {
    traffic.sockets++;
    socket.on("framesent", ({ payload }) => {
      if (String(payload).includes("earth:"))
        traffic.diagnostics.push(String(payload));
    });
  });
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || /diagnostics|startupRe/.test(pathname))
      traffic.diagnostics.push(`${request.method()} ${pathname}`);
  });
  return traffic;
}

test.describe("KAN-47 with VITE_EARTH_DEBUG=true", () => {
  let server: ViteServer;
  test.beforeAll(async () => {
    server = await startVite(["--mode", "smoke"], "true");
  });
  test.afterAll(() => server?.stop());

  test("KAN-47 AC2, AC6, AC7: one start prints one report without the time of the player", async ({
    page,
    baseURL,
  }) => {
    const before = printed(server);
    await page.goto(server.url);
    await startAfterProbe(page, "1K", 3000);
    await expect(speed(page)).toBeVisible();
    const report = await waitForReport(page);
    await expect.poll(() => printed(server)).toBe(before + 1);

    expect(report.probe).toBe("completed");
    expect(report.probeMs).toBeGreaterThan(0);
    expect(report.loadToControllableMs).toBeGreaterThan(0);
    expect(report.attempts).toBe(1);
    const times = await marks(page);
    const whole = times["earth:controllable"] - times["earth:probe-start"];
    expect(
      whole - report.probeMs! - report.loadToControllableMs,
    ).toBeGreaterThanOrEqual(3000);

    expect(report.requests.map(({ file }) => file).sort()).toEqual([
      ...["1k/lakes.png", "1k/land.webp", "1k/ocean.webp", "1k/surface.png"],
      "terrain.bin",
    ]);
    for (const { startMs, durationMs } of report.requests) {
      expect(startMs).toBeGreaterThanOrEqual(0);
      expect(startMs).toBeLessThan(report.loadToControllableMs);
      expect(durationMs).toBeGreaterThan(0);
    }
    expect(report.device.browser).toContain("Chrome");
    expect(report.device.maxTextureSize).toBeGreaterThan(1024);
    expect(report.view).toMatchObject(viewport);

    const text = server.output().split(title).at(-1)!;
    for (const part of ["v1.3.0", "1K", "terrain.bin", "640 × 480", "Chrome"])
      expect(text).toContain(part);

    // The page has the same elements as without the switch, and no second report comes.
    const withReport = await elements(page);
    await page.waitForTimeout(1500);
    expect(printed(server)).toBe(before + 1);
    expect(await pageReports(page)).toHaveLength(1);
    await page.goto(baseURL!);
    await startAfterProbe(page, "1K");
    await expect(speed(page)).toBeVisible();
    expect(withReport).toEqual(await elements(page));
  });

  test("KAN-47 AC2, AC7: a retry gives one report of the successful attempt", async ({
    page,
  }) => {
    const before = printed(server);
    await page.route(/\/lakes\.png/, (route) => route.fulfill({ status: 500 }));
    await page.goto(server.url);
    await startAfterProbe(page, "1K");
    const retry = page.getByRole("button", { name: "Retry" });
    await expect(retry).toBeVisible();
    const failed = await page.evaluate(() => performance.now());
    await page.waitForTimeout(3000);
    expect(printed(server)).toBe(before);
    expect(await pageReports(page)).toEqual([]);

    await page.unroute(/\/lakes\.png/);
    await retry.click();
    await expect(speed(page)).toBeVisible();
    const report = await waitForReport(page);
    await expect.poll(() => printed(server)).toBe(before + 1);
    expect(report.attempts).toBe(2);
    expect(report.requests).toHaveLength(5);
    const times = await marks(page);
    expect(times["earth:load-start"]).toBeGreaterThanOrEqual(failed + 3000);
    expect(report.loadToControllableMs).toBeCloseTo(
      times["earth:controllable"] - times["earth:load-start"],
      0,
    );
    await page.waitForTimeout(1500);
    expect(printed(server)).toBe(before + 1);
  });

  test("KAN-47 AC3, AC8: the second start is warm and keeps the size of the files", async ({
    page,
  }) => {
    const reports = [];
    for (let i = 0; i < 2; i++) {
      await page.goto(server.url);
      await startAfterProbe(page, "2K");
      reports.push(await waitForReport(page));
    }
    const [cold, warm] = reports;
    for (const { version, resolution } of reports)
      expect([version, resolution]).toEqual(["v1.3.0", "2k"]);
    expect([cold.cache, warm.cache]).toEqual(["cold", "warm"]);
    expect(cold.networkBytes!).toBeGreaterThanOrEqual(cold.fileBytes!);
    expect(warm.fileBytes).toBe(cold.fileBytes);
    expect(warm.networkBytes!).toBeLessThan(warm.fileBytes!);
  });

  test("KAN-47 AC8: a saved level skips the probe, an early start cancels it", async ({
    page,
    context,
  }) => {
    await page.goto(server.url);
    await page.getByRole("radio", { name: /– 1K/ }).check();
    await page.getByRole("button", { name: "Start flight" }).click();
    const early = await waitForReport(page);
    // On a fast machine the probe may still end before the click.
    expect(["cancelled", "completed"]).toContain(early.probe);
    expect(early.probeMs === null).toBe(early.probe === "cancelled");

    const saved = await context.newPage();
    await saveMode(saved, "2k");
    await saved.goto(server.url);
    const report = await waitForReport(saved);
    expect(report).toMatchObject({
      resolution: "2k",
      probe: "skipped",
      probeMs: null,
    });
    await expect.poll(() => server.output()).toContain("skipped");
  });
});

for (const value of ["", "false", "TRUE"])
  test(`KAN-47 AC9: VITE_EARTH_DEBUG=${JSON.stringify(value)} measures and sends nothing`, async ({
    page,
  }) => {
    const server = await startVite(["--mode", "smoke"], value);
    try {
      const traffic = watchTraffic(page);
      await saveMode(page, "auto");
      await page.goto(server.url);
      // The probe of the game still chooses the level.
      await expect(speed(page)).toBeVisible();
      await page.waitForTimeout(1500);
      expect(await marks(page)).toEqual({});
      expect(traffic.diagnostics).toEqual([]);
      expect(printed(server)).toBe(0);
    } finally {
      await server.stop();
    }
  });

test("KAN-47 AC10: the build with VITE_EARTH_DEBUG=true sends nothing", async ({
  page,
}) => {
  const dist = mkdtempSync(join(tmpdir(), "debug-build-"));
  let server: ViteServer | undefined;
  try {
    const env: NodeJS.ProcessEnv = { ...process.env, VITE_EARTH_DEBUG: "true" };
    delete env.NODE_ENV;
    execFileSync(
      process.execPath,
      [viteBin, "build", "--outDir", dist, "--emptyOutDir", "--bypass-lock"],
      { cwd: root, env },
    );
    server = await startVite(["preview", "--outDir", dist], "true");
    const traffic = watchTraffic(page);
    await saveMode(page, "auto");
    await page.goto(server.url);
    await expect(speed(page)).toBeVisible();
    await page.waitForTimeout(1500);
    expect(traffic).toEqual({ sockets: 0, diagnostics: [] });
    expect(await marks(page)).toEqual({});
    expect(printed(server)).toBe(0);
  } finally {
    await server?.stop();
    rmSync(dist, { recursive: true, force: true });
  }
});
```

`e2e/startup.perf.ts`:

```ts
// The startup measurement of "npm run test:perf": every level with an empty and with a
// warm cache. It prints the reports. See docs/startup-performance.md.
import { expect, test } from "@playwright/test";
import { readLock, readManifest } from "../scripts/earth-package.ts";
import {
  formatReport,
  type StartupReport,
} from "../src/diagnostics/startupReport.ts";
import { EARTH_SIZES } from "../src/earth/quality.ts";
import { startAfterProbe, waitForReport } from "./startupReport.ts";
import { measuredPackage } from "./measuredPackage.ts";

/** Largest total size of the five startup files. Only 2K has a target. */
const TARGETS: Partial<Record<string, number>> = { "2k": 2 * 1024 ** 2 };

const { folder, real, lockRoot } = measuredPackage();
const { files } = readManifest(folder, readLock(lockRoot));

/** Describes the size of the files next to the target. Returns one line. */
function describeTarget({ resolution, fileBytes }: StartupReport): string {
  const target = TARGETS[resolution];
  if (target === undefined) return "size target: not applicable";
  return `size target: ${fileBytes! <= target ? "met" : "MISSED"} (${fileBytes} of ${target} bytes)`;
}

for (const level of ["1k", "2k", "4k"] as const)
  test(`KAN-47 AC1, AC3–AC6: startup in ${level}, cold and warm`, async ({
    page,
  }) => {
    // Every test has a new browser context, so the first start has an empty cache.
    const reports: StartupReport[] = [];
    for (const cache of ["cold", "warm"]) {
      await page.goto("/");
      await startAfterProbe(page, level);
      const report = await waitForReport(page);
      reports.push(report);
      console.log(
        `\n[${cache} cache, ${real ? "real" : "sample"} package]\n${formatReport(report)}\n  ${describeTarget(report)}`,
      );
      expect(report).toMatchObject({
        ...{ cache, resolution: level, version: "v1.3.0" },
        ...{ probe: "completed", attempts: 1 },
      });
      expect(report.probeMs).toBeGreaterThan(0);
      expect(report.loadToControllableMs).toBeGreaterThan(0);
      expect(report.requests).toHaveLength(5);
    }

    const [cold, warm] = reports;
    const listed = files
      .filter(
        ({ path }) => path.startsWith(`${level}/`) || path === "terrain.bin",
      )
      .reduce((total, { bytes }) => total + bytes, 0);
    if (real) expect(listed).toBe(EARTH_SIZES.bytes[level]);
    expect([cold.fileBytes, warm.fileBytes]).toEqual([listed, listed]);
    expect(cold.networkBytes!).toBeGreaterThanOrEqual(listed);
    expect(warm.networkBytes!).toBeLessThan(listed);
    expect(listed).toBeLessThanOrEqual(TARGETS[level] ?? Infinity);
  });
```

`tests/build-env.test.ts`, új teszt:

```ts
test("KAN-47 AC10: VITE_EARTH_DEBUG=true puts no diagnostics into any build", () => {
  const development = mkdtempSync(join(tmpdir(), "build-development-"));
  try {
    execFileSync(
      process.execPath,
      [
        ...[join(root, "node_modules/vite/bin/vite.js"), "build"],
        ...["--outDir", development, "--emptyOutDir"],
      ],
      {
        cwd: root,
        env: {
          ...process.env,
          VITE_EARTH_DEBUG: "true",
          VITE_EARTH_ASSET_SOURCE: "local",
          NODE_ENV: "development",
        },
        stdio: "pipe",
      },
    );
    for (const folder of [output, development]) {
      const files = readdirSync(folder, {
        recursive: true,
        withFileTypes: true,
      }).filter((entry) => entry.isFile());
      assert.ok(files.some(({ name }) => name.endsWith(".js")));
      for (const { parentPath, name } of files) {
        assert.doesNotMatch(name, /startupRe|diagnostics/);
        assert.doesNotMatch(
          readFileSync(join(parentPath, name), "latin1"),
          /earth:(startup|probe|load|controllable)|startupRecorder|VITE_EARTH_DEBUG|loadToControllable|probeStarted/,
          name,
        );
      }
    }
  } finally {
    rmSync(development, { recursive: true, force: true });
  }
}, 60_000);
```

`tests/earth-server.test.ts`, új teszt:

```ts
test(
  "KAN-47 AC11: an unchanged file is answered with 304, a changed one with 200",
  async () => {
    await withProject(async (project) => {
      const path = `${base}/noise.png`;
      const file = join(project, defaultPackage, "noise.png");
      for (const command of commands) {
        writeFileSync(file, "first");
        await withServer(project, command, async ({ get }) => {
          const first = await get(path);
          assert.equal(first.status, 200);
          assert.equal(first.headers["cache-control"], "no-cache");
          const etag = String(first.headers.etag);
          assert.match(etag, /^"[^"]+"$/);
          for (const known of [etag, `W/${etag}`, `"other", ${etag}`]) {
            const same = await get(path, "GET", { "if-none-match": known });
            assert.equal(same.status, 304, known);
            assert.equal(same.body.length, 0);
            assert.equal(same.headers.etag, etag);
            assert.equal(same.headers["cache-control"], "no-cache");
          }
          writeFileSync(file, "second");
          const changed = await get(path, "GET", { "if-none-match": etag });
          assert.equal(changed.status, 200);
          assert.equal(changed.body.toString(), "second");
          assert.notEqual(changed.headers.etag, etag);
        });
      }
    });
  },
  timeout,
);
```

`tests/docs.test.ts`, új teszt:

```ts
test("KAN-47 AC12: the startup report is documented", () => {
  const startup = read("docs/startup-performance.md");
  for (const topic of [
    ...["VITE_EARTH_DEBUG=true", "npm run dev", "npm run test:perf", "ETag"],
    ...["`version`", "`resolution`", "`probe`", "`probeMs`", "`attempts`"],
    ...["`loadToControllableMs`", "`cache`", "`networkBytes`", "`fileBytes`"],
    ...["`requests`", "`device`", "`view`", "import.meta.hot", "2 MiB"],
    ...["src/diagnostics/startupReport.ts", "startupRecorder.ts"],
    "scripts/diagnostics-server.ts",
  ])
    assert.ok(startup.includes(topic), topic);
  assert.doesNotMatch(startup, /[áéíóöőúüű]/i);
  assert.ok(read("README.md").includes("(docs/startup-performance.md)"));
  assert.ok(read("docs/workflows.md").includes("startup-performance.yml"));
});
```

## 2. A riport összesítése és szövege — kész

- Fájl: `src/diagnostics/startupReport.ts` (új), `vitest.config.ts`, `docs/COVERAGE.md`.
- Változás: a riport típusa, a kérések összesítése a gyorsítótár állapotával, a szöveg előállítása a
  vezérlőkarakterek szűrésével, és az üzenet neve.
- AC: AC1, AC3, AC6, AC8. Teszt: `tests/startup-report.test.ts`, red: nincs modul, green: mind átmegy.
- Ellenőrzés: `npx vitest run tests/startup-report.test.ts`, ESLint, Prettier.

## 3. ETag a helyi Föld-szerverben — kész

- Fájl: `scripts/earth-server.ts`, `docs/earth-assets.md`.
- Változás: a tartalom SHA-256 értéke az ETag, egyező `If-None-Match` esetén 304 törzs nélkül.
- AC: AC3, AC11. Teszt: `tests/earth-server.test.ts` „KAN-47 AC11", red: nincs ETag, green: 304 és 200.
- Ellenőrzés: `npx vitest run tests/earth-server.test.ts`.

## 4. Mérés a játékban és kiírás a terminálba (magas kockázat) — kész

- Fájlok: `src/diagnostics/startupRecorder.ts` (új), `src/main.ts`, `scripts/diagnostics-server.ts`
  (új), `vite.config.ts`, `playwright.config.ts`.
- Változás: a kapcsolóval betöltött modul Performance markokkal jelöli a próba, a letöltés és az első
  irányítható képkocka határait. A riport az első képkocka megjelenése után készül, és a Vite
  kapcsolatán megy a szerverhez, amely kiírja.
- AC: AC2, AC6, AC7, AC8, AC9, AC10. Teszt: `e2e/startup-report.e2e.ts`, `tests/build-env.test.ts`.
- Ellenőrzés: `npx playwright test startup-report loading.e2e`, típusellenőrzés, ESLint, Prettier.

## 5. A teljesítménymérés parancsa és workflow-ja — kész

- Fájlok: `playwright.perf.config.ts` (új), `package.json` (`test:perf`), `tsconfig.json`,
  `.github/workflows/startup-performance.yml` (új, kézi indítás).
- AC: AC1, AC3, AC4, AC5, AC6. Teszt: `e2e/startup.perf.ts`, a valódi és a mintacsomaggal is.
- Ellenőrzés: `npm run test:perf`, majd `EARTH_LOCAL_DIR=/nonexistent npm run test:perf`.

## 6. Dokumentáció — kész

- Fájlok: `docs/startup-performance.md` (új), `README.md`, `docs/architecture.md`,
  `docs/browser-tests.md`, `docs/earth-assets.md`, `docs/ci.md`, `docs/workflows.md`,
  `docs/graphics-quality.md`.
- AC: AC12. Teszt: `tests/docs.test.ts` „KAN-47 AC12".

## Lefedettség

| AC   | Feladat | Teszt                                                                        |
| ---- | ------- | ---------------------------------------------------------------------------- |
| AC1  | 2, 5    | `startup.perf.ts`, `startup-report.test.ts` AC1                              |
| AC2  | 4       | `startup-report.e2e.ts` AC2 (két teszt)                                      |
| AC3  | 2, 3, 5 | `startup-report.test.ts` AC3, `startup-report.e2e.ts` AC3, `startup.perf.ts` |
| AC4  | 5       | `startup-report.test.ts` AC4, `startup.perf.ts`                              |
| AC5  | 5       | `startup-report.test.ts` AC5, `startup.perf.ts`                              |
| AC6  | 2, 4, 5 | `startup-report.test.ts` AC6, `startup-report.e2e.ts` AC6, `startup.perf.ts` |
| AC7  | 4       | `startup-report.e2e.ts` AC7 (két teszt)                                      |
| AC8  | 2, 4    | `startup-report.test.ts` AC8, `startup-report.e2e.ts` AC8                    |
| AC9  | 4       | `startup-report.e2e.ts` AC9                                                  |
| AC10 | 4       | `build-env.test.ts` AC10, `startup-report.e2e.ts` AC10                       |
| AC11 | 3       | `earth-server.test.ts` AC11                                                  |
| AC12 | 6       | `docs.test.ts` AC12                                                          |

## Graphify queries

- 2. feladat: `graphify explain "EarthResolution"`
- 3. feladat: `graphify explain "createHandler()"`, `graphify explain "readListedFile()"`
- 4. feladat: `graphify explain "selectResolution()"`, `graphify explain "loadUntilReady()"`
- 5. feladat: `graphify query "vite config earth package build env dev server plugin"`
- 6. feladat: `graphify query "Earth assets local server smoke mode"`
