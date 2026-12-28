Spec: plan/spec/KAN-36-retry-failed-earth-loads/spec.md
Execution: inline (minden feladat a fő munkamenetben, sorban, egy átnézéssel a végén)

# KAN-36 megvalósítás: Retry Failed Earth Loads

A mappanevet, az inline végrehajtást és a jóváhagyást a fejlesztő előre az ajánlott
lehetőségre bízta.

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`: **magas kockázat**, god node. Csak a letöltés része változik,
  a jelenet és a képkockaciklus nem.
- `src/earth/assets.ts`, `loadFiles()`: **magas kockázat**, a `load()` és a `loadWater()`
  közös alapja. A KAN-31 tesztjei változtatás nélkül zöldek maradnak.
- `src/loadingScreen.ts`, `createLoadingScreen()`: egyetlen használója a `main.ts`.
- `showError()` és `hasFailed()`: a futó letöltést is le kell állítaniuk.
- `src/earth/assets.ts` mért modul: a 100%-os sorlefedettség az új kódra is érvényes.

## Szabályok

- Kódkeresés előtt `graphify query`, kódmódosítás után `graphify update .`.
- Előbb a teszt (piros), utána a kód (zöld). Az új kódhoz angol komment kell.
- A `docs/` és a játék új feliratai angolok. Új függőség nem kell. Commit csak a
  fejlesztő kérésére.

## Rögzített interfészek

| Hely                   | Név                                 | Szerep                                                                         |
| ---------------------- | ----------------------------------- | ------------------------------------------------------------------------------ |
| `src/earth/assets.ts`  | `EarthAssetError.timedOut`          | igaz, ha 20 másodpercig nem jött adat                                          |
| `src/earth/assets.ts`  | `EarthAssetError.retryAfter`        | 429 esetén a várakozás másodpercben, különben `undefined`                      |
| `src/earth/assets.ts`  | `createEarthLoader().loadPicture()` | az `earth.png` betöltése ugyanazokkal a szabályokkal; az alkalmazás mappájából |
| `src/loadingScreen.ts` | `showFailure(error)`                | a hibaállapot; az ígéret a „Retry” megnyomásakor teljesül                      |
| `index.html`           | `#loading-retry`                    | a gomb, alapból `hidden`                                                       |

## 1. AC-tesztek — kész

**Fájlok:** `tests/earth-assets.test.ts`, `e2e/loading.e2e.ts`.

**Változás:** a lenti tesztek a fájlok végére kerülnek. Emellett:

- „KAN-35: a failed file…” törlődik, mert a hiba helye megváltozik; a KAN-36 AC1 váltja ki.
- „KAN-35 AC3”: a 20 másodperces időkorlát engedélyezett időzítő.
- „KAN-35 AC4: a graphics failure…”: a leállított letöltés számlálója 0-n marad. A
  kontextusvesztés a `loseGraphics()` segédfüggvénybe kerül.

**Kritériumok:** AC1–AC9. **Piros:** 3 Vitest- és 9 böngészős teszt. A „slow download”
teszt már előtte is zöld: azt védi, hogy az időkorlát ne szakítsa meg a haladó letöltést.

**Ellenőrzés:** `npx vitest run tests/earth-assets.test.ts`,
`npx playwright test loading -g "KAN-3[56]"`, `npx eslint tests e2e`, `npm run typecheck`.

A `tests/earth-assets.test.ts` végére:

```ts
// --- KAN-36: time limit, waiting time and retry ---

/** The error of a file, as the loading screen reads it. */
interface LoadError {
  file: string;
  status: number | undefined;
  timedOut: boolean;
  retryAfter: number | undefined;
}

test("KAN-36 AC5: 20 seconds without new data stop the loading", async () => {
  vi.useFakeTimers();
  const { createEarthLoader, EarthAssetError } = await loaderModule();
  // No response at all, and a response that stops in the middle.
  for (const started of [false, true]) {
    const browser = fakeBrowser();
    const failure = rejection(
      createEarthLoader({ source: "local" }).load("2k"),
    );
    for (const { file, respond } of browser.requests)
      if (file !== "2k/lakes.png") respond();
      else if (started)
        respond(
          200,
          new ReadableStream({
            start: (body) => body.enqueue(new Uint8Array(1)),
          }),
        );
    let stopped = false;
    void failure.then(() => (stopped = true));
    await vi.advanceTimersByTimeAsync(19_900);
    assert.equal(stopped, false);
    await vi.advanceTimersByTimeAsync(200);
    const error = await failure;
    assert.ok(error instanceof EarthAssetError);
    const { file, timedOut } = error as unknown as LoadError;
    assert.deepEqual([file, timedOut], ["2k/lakes.png", true]);
    assert.ok(browser.requests.every(({ init }) => init.signal?.aborted));
    assert.equal(browser.bitmaps.length, 3);
    assert.ok(browser.bitmaps.every(({ closed }) => closed === 1));
  }
});

test("KAN-36 AC5: a slow download that keeps arriving succeeds", async () => {
  vi.useFakeTimers();
  const { createEarthLoader } = await loaderModule();
  const browser = fakeBrowser();
  let body!: ReadableStreamDefaultController<Uint8Array>;
  const loading = createEarthLoader({ source: "local" }).load("2k");
  for (const { file, respond } of browser.requests)
    if (file !== "2k/lakes.png") respond();
    else respond(200, new ReadableStream({ start: (c) => void (body = c) }));
  // 75 seconds in total, with 15 seconds between two parts.
  for (const letter of "lakes") {
    await vi.advanceTimersByTimeAsync(15_000);
    body.enqueue(new TextEncoder().encode(letter));
  }
  body.close();
  await vi.advanceTimersByTimeAsync(0);
  const { lakes } = await loading;
  // The parts are joined in the right order.
  assert.equal((lakes.image as unknown as FakeBitmap).file, "lakes");
  // No timer is left behind.
  assert.equal(vi.getTimerCount(), 0);
});

test("KAN-36 AC6: Retry-After gives the waiting time of a 429", async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 28, 10, 0, 0) });
  const { createEarthLoader } = await loaderModule();
  const cases: [string | undefined, number][] = [
    ["5", 5],
    ["Mon, 28 Dec 2026 10:00:45 GMT", 45],
    [undefined, 30],
    ["soon", 30],
    ["-5", 30],
    ["3600", 300],
    ["Tue, 29 Dec 2026 10:00:00 GMT", 300],
  ];
  for (const [header, seconds] of cases) {
    const headers =
      header === undefined ? undefined : { "Retry-After": header };
    vi.stubGlobal("fetch", async () =>
      Promise.resolve(new Response("wait", { status: 429, headers })),
    );
    const error = (await rejection(
      createEarthLoader({ source: "local" }).load("1k"),
    )) as LoadError;
    assert.deepEqual(
      [error.status, error.retryAfter, error.timedOut],
      [429, seconds, false],
      String(header),
    );
  }
});

test("KAN-36 AC9: the failure, the time limit and 429 are documented", () => {
  const screen = readFileSync(join(root, "docs/loading-screen.md"), "utf8");
  for (const topic of ["Retry", "429", "20 seconds", "showFailure"])
    assert.ok(screen.includes(topic), `docs/loading-screen.md: ${topic}`);
  assert.doesNotMatch(screen, /There is no retry yet/);
  const assets = readFileSync(join(root, "docs/earth-assets.md"), "utf8");
  for (const topic of ["timedOut", "retryAfter", "Retry-After", "loadPicture"])
    assert.ok(assets.includes(topic), `docs/earth-assets.md: ${topic}`);
  assert.doesNotMatch(assets, /The loader has no timeout/);
});
```

Az `e2e/loading.e2e.ts` végére:

```ts
// KAN-36: a failed download can be repeated without reloading the page.
const retryButton = (page: Page) =>
  loading(page).getByRole("button", { name: "Retry" });
/** Answers every matching request with an error until the returned function runs. */
async function failRequests(
  page: Page,
  pattern: RegExp,
  answer: { status: number; headers?: Record<string, string> },
) {
  await page.route(pattern, (route) => route.fulfill(answer));
  return () => page.unroute(pattern);
}

test.describe("KAN-36 on a small touchscreen", () => {
  test.use({ viewport: { width: 320, height: 480 }, hasTouch: true });

  for (const [problem, reason] of [
    [404, "HTTP 404"],
    [403, "HTTP 403"],
    ["timeout", "no data for 20 seconds"],
  ] as const)
    test(`KAN-36 AC1: ${problem} names the file and offers a retry`, async ({
      page,
    }) => {
      await page.clock.install();
      await openGated(page);
      let repair = () => page.unroute(/\/lakes\.png/);
      if (problem === "timeout") {
        const held = await holdRequests(page, /\/lakes\.png/);
        await startWith(page, "2K");
        await expect.poll(() => held.length).toBe(1);
        await expect(status(page)).toContainText("4 of 5 files ready");
        await page.clock.fastForward(20_000);
      } else {
        repair = await failRequests(page, /\/lakes\.png/, { status: problem });
        await startWith(page, "2K");
      }
      await expect(status(page)).toHaveText(
        `Loading failed Could not load 2k/lakes.png (${reason}).`,
      );
      await expectWaiting(page);
      await expect(retryButton(page)).toBeEnabled();
      await retryButton(page).scrollIntoViewIfNeeded();
      await expect(retryButton(page)).toBeInViewport({ ratio: 1 });
      const overflow = await loading(page).evaluate(
        (element) => element.scrollWidth - element.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      await repair();
      await retryButton(page).tap();
      await expect(page.locator("#speed")).toBeVisible();
    });
});

test("KAN-36 AC2: 429 asks for patience and never repeats by itself", async ({
  page,
}) => {
  await page.clock.install();
  await openGated(page);
  const requests = earthRequests(page);
  const repair = await failRequests(page, /\/lakes\.png/, {
    status: 429,
    headers: { "Retry-After": "120" },
  });
  await startWith(page, "1K");
  await expect(status(page)).toHaveText(
    "Loading failed The server is busy: 1k/lakes.png (HTTP 429). Please wait 120 seconds, then retry.",
  );
  await expect(retryButton(page)).toBeDisabled();
  const { length } = requests;
  await page.clock.fastForward(90_000);
  await expect(retryButton(page)).toBeDisabled();
  await page.clock.fastForward(30_000);
  await expect(retryButton(page)).toBeEnabled();
  await expect(status(page)).toHaveText("Loading failed You can retry now.");
  await page.clock.fastForward(600_000);
  expect(requests).toHaveLength(length);
  await repair();
  await retryButton(page).click();
  await expect(page.locator("#speed")).toBeVisible();
});

test("KAN-36 AC3: a retry uses the same addresses and starts the flight", async ({
  page,
  baseURL,
}) => {
  await openGated(page);
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  const earth = () => urls.filter((url) => /\/earth(\.png|\/v)/.test(url));
  const repair = await failRequests(page, /\/lakes\.png/, { status: 404 });
  await startWith(page, "2K");
  await expect(retryButton(page)).toBeVisible();
  const first = earth().sort();
  expect(first).toEqual(startFiles("2k").map((path) => baseURL + path));
  // A reloaded page would lose this mark.
  await page.evaluate(() => (document.body.dataset.opened = "once"));
  await repair();
  urls.length = 0;
  await retryButton(page).dblclick();
  await expect(loading(page)).toBeHidden();
  await expect
    .poll(async () => (await flight(page))?.frames ?? 0)
    .toBeGreaterThan(1);
  expect(earth().sort()).toEqual(first);
  expect(urls.filter((url) => new URL(url).origin !== baseURL)).toEqual([]);
  expect((await state(page))?.resolution).toBe("2k");
  await expect(page.locator("body")).toHaveAttribute("data-opened", "once");
});

test("KAN-36 AC4: an old attempt leaves no count, texture or second loop", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const spied = window as unknown as {
      __bitmaps: ImageBitmap[];
      /** Finishes the held decodings; undefined if they are not held. */
      __held?: (() => void)[];
    };
    spied.__bitmaps = [];
    spied.__held = [];
    const decode = window.createImageBitmap.bind(window);
    window.createImageBitmap = async (...input: unknown[]) => {
      const bitmap = await (
        decode as (...input: unknown[]) => Promise<ImageBitmap>
      )(...input);
      spied.__bitmaps.push(bitmap);
      const { __held } = spied;
      if (__held) await new Promise<void>((resolve) => __held.push(resolve));
      return bitmap;
    };
  });
  const held = () =>
    page.evaluate(
      () => (window as unknown as { __held?: unknown[] }).__held?.length,
    );
  /** Returns how many decoded pictures still use memory. */
  const open = () =>
    page.evaluate(
      () =>
        (window as unknown as { __bitmaps: ImageBitmap[] }).__bitmaps.filter(
          ({ width }) => width > 0,
        ).length,
    );
  await openGated(page);
  const lakes = await holdRequests(page, /\/lakes\.png/);
  await startWith(page, "1K");
  // Three maps and earth.png have arrived and are being decoded.
  await expect.poll(held).toBe(4);
  await lakes[0].fulfill({ status: 404 });
  await expect(retryButton(page)).toBeVisible();

  // The old pictures get ready while the new attempt has no response yet.
  const maps = await holdRequests(page, /\/earth\/v/);
  await retryButton(page).click();
  await expect.poll(() => maps.length).toBe(5);
  await page.evaluate(() => {
    const spied = window as unknown as { __held?: (() => void)[] };
    const finish = spied.__held ?? [];
    spied.__held = undefined;
    for (const release of finish) release();
  });
  // Only earth.png of the new attempt may stay open.
  await expect.poll(open).toBe(1);
  await expect(status(page)).toHaveText(
    "Loading the Earth… 1K · 0 of 5 files ready",
  );

  // The second attempt fails too, after some of its files are ready.
  const isLakes = (route: Route) => route.request().url().includes("lakes");
  for (const route of maps) if (!isLakes(route)) await route.continue();
  await expect(status(page)).toContainText("4 of 5 files ready");
  await maps.find(isLakes)!.fulfill({ status: 404 });
  await expect(retryButton(page)).toBeVisible();
  await expect.poll(open).toBe(0);

  await page.unroute(/\/earth\/v/);
  await page.unroute(/\/lakes\.png/);
  await holdFrames(page);
  await retryButton(page).click();
  await expect.poll(() => queued(page)).toBe(1);
  for (let frames = 1; frames <= 4; frames++) {
    await drawFrame(page);
    expect((await flight(page))?.frames).toBe(frames);
    expect(await queued(page)).toBe(1);
  }
  await expect(loading(page)).toBeHidden();
  expect(await open()).toBe(0);
});

test("KAN-36 AC7: a failed earth.png stops the package and can be retried", async ({
  page,
}) => {
  await openGated(page);
  const maps = await holdRequests(page, /\/earth\/v/);
  const picture = await holdRequests(page, /\/earth\.png/);
  const cancelled: string[] = [];
  page.on("requestfailed", (request) => {
    if (request.url().includes("/earth/v")) cancelled.push(request.url());
  });
  await startWith(page, "1K");
  await expect.poll(() => maps.length).toBe(5);
  await expect.poll(() => picture.length).toBe(1);
  await picture[0].fulfill({ status: 500 });
  await expect(status(page)).toHaveText(
    "Loading failed Could not load earth.png (HTTP 500).",
  );
  await expect.poll(() => cancelled.length).toBe(5);
  await page.unroute(/\/earth\/v/);
  await page.unroute(/\/earth\.png/);
  await retryButton(page).click();
  await expect(page.locator("#speed")).toBeVisible();
});

test("KAN-36 AC8: a graphics failure replaces the retry", async ({ page }) => {
  await openGated(page);
  const requests = earthRequests(page);
  await failRequests(page, /\/lakes\.png/, { status: 404 });
  await startWith(page, "1K");
  await expect(retryButton(page)).toBeVisible();
  const { length } = requests;
  await loseGraphics(page);
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(loading(page)).toBeHidden();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expectWaiting(page);
  expect(requests).toHaveLength(length);
});
```

## 2. Időkorlát, várakozási idő és `earth.png` (magas kockázat) — kész

**Fájl:** `src/earth/assets.ts`.

**Változás:** a válasz darabonként érkezik, és minden darab újraindítja a fájl
20 másodperces időzítőjét. Lejáratkor az egész művelet leáll. A `Retry-After` fejlécből
várakozási idő lesz. A `loadPicture()` a meglévő `loadFiles()` függvényt használja.

Az `earth.png` a térképekkel ellentétben a
színprofiljával együtt dekódolódik, különben a gömb színei megváltoznának.

**Kritériumok:** AC5, AC6. **Tesztek:** a „KAN-36 AC5” és „KAN-36 AC6” tesztek. Új
egységteszt: „KAN-36: the picture comes from the application folder”, bemenet az `appBase`
`/game/` értékkel, eredmény egyetlen `/game/earth.png` kérés és felszabadítható textúra.

**Ellenőrzés:** `npx vitest run tests/earth-assets.test.ts`, `npm run test:coverage`.

## 3. Hibaállapot a betöltőn — kész

**Fájlok:** `index.html`, `src/style.css`, `src/loadingScreen.ts`.

**Változás:** a státusz a hibát írja ki, alatta megjelenik a gomb, a rajz megáll. 429
esetén a gomb a várakozás végéig letiltott. A gomb megnyomása elrejti a gombot, így dupla
kattintás sem indít két próbálkozást.

**Kritériumok:** AC1, AC2. **Tesztek:** „KAN-36 AC1” (3 eset) és „KAN-36 AC2”, a 4.
feladat után zöldek.

**Ellenőrzés:** `npm run typecheck`, `npx eslint src`, `npx prettier --check src index.html`.

## 4. Újrapróbálás a `start()` folyamatában (magas kockázat) — kész

**Fájl:** `src/main.ts`.

**Változás:** a betöltő egyszer jön létre. Egy próbálkozás az öt fájl és az `earth.png`
közös, megszakítható művelete; hiba esetén a másik ág leáll, és a már kész eredménye
felszabadul. Csak az `EarthAssetError` próbálható újra. A `showError()` leállítja a futó
letöltést, a `hasFailed()` ugyanezt a jelzést olvassa.

**Kritériumok:** AC1–AC4, AC7, AC8. **Tesztek:** a böngészős KAN-36 tesztek, és a KAN-35
tesztjei zöldek maradnak.

**Ellenőrzés:** `npx playwright test`, `npx vitest run tests/deployment-workflow.test.ts`,
`npm run build`. Az `earth.png` új dekódolása miatt a gömb textúrájának képpontjait össze
kell vetni a korábbi betöltéssel.

## 5. Dokumentáció és záró ellenőrzés — kész

**Fájlok (angolul):** `docs/loading-screen.md`, `docs/earth-assets.md`,
`docs/architecture.md`, `docs/browser-tests.md`, `README.md`, ha érintett.

**Kritérium:** AC9. **Teszt:** „KAN-36 AC9: …”, `tests/docs.test.ts`.

**Ellenőrzés:** `npm test`, `npm run test:coverage`, `npm run lint`,
`npm run format:check`, `npm run typecheck`, `graphify update .`.

**Kézi ellenőrzés (a fejlesztő végzi):** képernyőolvasóval a hiba és a várakozás végének
felolvasása.

## Lefedettség

| Kritérium | Feladat | Teszt                                                                     |
| --------- | ------- | ------------------------------------------------------------------------- |
| AC1       | 3, 4    | `loading.e2e.ts` „KAN-36 AC1: …” (3 eset)                                 |
| AC2       | 3, 4    | `loading.e2e.ts` „KAN-36 AC2: …”                                          |
| AC3       | 4       | `loading.e2e.ts` „KAN-36 AC3: …”                                          |
| AC4       | 4       | `loading.e2e.ts` „KAN-36 AC4: …”                                          |
| AC5       | 2       | `earth-assets.test.ts` „KAN-36 AC5: …” (2 teszt); böngészőben AC1 timeout |
| AC6       | 2       | `earth-assets.test.ts` „KAN-36 AC6: …”                                    |
| AC7       | 2, 4    | `loading.e2e.ts` „KAN-36 AC7: …”                                          |
| AC8       | 4       | `loading.e2e.ts` „KAN-36 AC8: …”                                          |
| AC9       | 5       | `earth-assets.test.ts` „KAN-36 AC9: …”; `docs.test.ts`                    |

## Graphify queries

- 1. feladat: `graphify query "openGated holdRequests startGame"`
- 2. feladat: `graphify explain "loadFiles()"`, `graphify explain "EarthAssetError"`
- 3. feladat: `graphify explain "createLoadingScreen()"`
- 4. feladat: `graphify query "createLoadingScreen loadEarthPackage start showError"`
- 5. feladat: `graphify query "The browser loader Errors and cancelling Loading screen"`
