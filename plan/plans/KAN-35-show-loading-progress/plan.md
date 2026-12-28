Spec: plan/spec/KAN-35-show-loading-progress/spec.md
Execution: inline (minden feladat a fő munkamenetben, sorban, egy átnézéssel a végén)

# KAN-35 megvalósítás: Show Loading Progress

**Állapot:** az 1–5. feladat a terv megírása előtt, közvetlenül a jegyből készült el; a
terv ezeket utólag rögzíti. A terv után készült el a 6. feladat, amelynek hibája a hatáselemzéskor
derült ki. A mappanevet, az inline végrehajtást és a jóváhagyást a fejlesztő előre az
ajánlott lehetőségre bízta.

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`: **magas kockázat**, god node, szinte minden modult ez köt
  össze. Változik az indítás sorrendje, a képkocka számítása nem.
- `src/main.ts`, `showError()`: **közepes kockázat**, minden indítási hiba ezen megy át.
- `src/loadingScreen.ts`: új modul, egyetlen használója a `main.ts`.
- `src/earth/assets.ts`, `createEarthLoader()`: nem változik, de most kap először hívót,
  a `loadEarthPackage()` függvényt.
- `#compass` és `#speed`: az első képkockáig rejtettek, ezért az `e2e/compass.e2e.ts`
  nagyítási tesztjének el kell indítania a játékot.
- `e2e/startGame.ts`: nem változik, hat tesztfájl erre épül.

## Szabályok

- Kódkeresés előtt `graphify query`, kódmódosítás után `graphify update .`.
- Előbb a teszt (piros), utána a kód (zöld). Az új kódhoz angol komment kell.
- A `docs/` és a játék új feliratai angolok. Commit csak a fejlesztő kérésére.

## 1. AC-tesztek — kész

**Fájlok:** `e2e/loading.e2e.ts`, `e2e/compass.e2e.ts`.

**Változás:** a lenti tesztek a `loading.e2e.ts` végére kerülnek. Két régebbi teszt (AC3
és KAN-33 AC7) már az öt fájlt és az `earth.png` képet várja, az iránytű AC27 tesztje a
`startGame()` segédfüggvénnyel nyit.

**Kritériumok:** AC1–AC5. **Piros:** 13 bukás (11 új és 2 módosított teszt), mert nincs
betöltő, és a csomag nem töltődik. **Zöld:** az 5. feladat végére mind.

**Ellenőrzés:** `npx playwright test e2e/loading.e2e.ts -g "KAN-35"`, `npx eslint e2e`,
`npx prettier --check e2e`.

```ts
// KAN-35: the status from the opening of the page to the first playable frame.
interface GatedWindow {
  /** Frames wait in the queue until the test draws them. */
  __holdFrames: boolean;
  /** Callbacks that wait for a frame, by request number. */
  __queue: Map<number, FrameRequestCallback>;
  /** Every text of the loading status, in order. */
  __texts: string[];
  /** Every requested timer, in milliseconds. */
  __timers: number[];
}
const loading = (page: Page) => page.locator("#loading");
const status = (page: Page) => loading(page).getByRole("status");
const flight = (page: Page) =>
  page.evaluate(() => {
    const { __flightSmoke } = window as unknown as {
      __flightSmoke?: () => {
        frames: number;
        gameTime: number;
        smoke: boolean;
        controls: { left: boolean };
      };
    };
    const now = __flightSmoke?.();
    return now
      ? {
          frames: now.frames,
          gameTime: now.gameTime,
          smoke: now.smoke,
          left: now.controls.left,
        }
      : null;
  });

/** Opens the game so that the test can stop the frames and read what happened. */
async function openGated(page: Page) {
  await page.addInitScript(() => {
    const gated = window as unknown as GatedWindow;
    Object.assign(gated, {
      ...{ __holdFrames: false, __queue: new Map(), __texts: [], __timers: [] },
    });
    const request = window.requestAnimationFrame.bind(window);
    const cancel = window.cancelAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => {
      if (!gated.__holdFrames) return request(callback);
      const id = 1e9 + Math.random() * 1e9;
      gated.__queue.set(id, callback);
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      if (!gated.__queue.delete(id)) cancel(id);
    };
    const setTimer = window.setTimeout.bind(window);
    window.setTimeout = ((callback: () => void, delay = 0) => {
      gated.__timers.push(delay);
      return setTimer(callback, delay);
    }) as typeof window.setTimeout;
    document.addEventListener("DOMContentLoaded", () => {
      const element = document.querySelector("#loading [role=status]");
      if (!element) return;
      gated.__texts.push(element.textContent.trim());
      // The old and the new nodes also show the texts that were never painted.
      new MutationObserver((records) => {
        for (const { addedNodes } of records)
          for (const node of addedNodes)
            gated.__texts.push(node.textContent ?? "");
      }).observe(element, { childList: true, subtree: true });
    });
  });
  await page.goto("/");
}
const holdFrames = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as GatedWindow).__holdFrames = true;
  });
const queued = (page: Page) =>
  page.evaluate(() => (window as unknown as GatedWindow).__queue.size);
/** Draws one frame: runs every callback that waits for it. */
const drawFrame = (page: Page) =>
  page.evaluate(() => {
    const { __queue } = window as unknown as GatedWindow;
    const callbacks = [...__queue.values()];
    __queue.clear();
    for (const callback of callbacks) callback(performance.now());
  });

/** Stops the matching requests. Returns the waiting ones; continue() releases one. */
async function holdRequests(page: Page, pattern: RegExp) {
  const held: Route[] = [];
  await page.route(pattern, (route) => {
    held.push(route);
  });
  return held;
}
const startWith = async (page: Page, name: "1K" | "2K" | "4K") => {
  await level(page, name).check();
  await startButton(page).click();
};

/** Presses the flight keys and checks that nothing of the game runs or is visible. */
async function expectWaiting(page: Page) {
  await expect(page.locator("#compass")).toBeHidden();
  await expect(page.locator("#speed")).toBeHidden();
  await page.keyboard.down("a");
  await page.keyboard.press("g");
  const now = await flight(page);
  await page.keyboard.up("a");
  // Before the scene is ready there is no game state at all.
  if (now)
    expect(now).toEqual({ frames: 0, gameTime: 0, smoke: false, left: false });
}

for (const name of levelNames)
  test(`KAN-35 AC1: the status counts the files of ${name} from 0 to 5`, async ({
    page,
  }) => {
    await openGated(page);
    const held = await holdRequests(page, /\/earth\/v/);
    await startWith(page, name);
    // No map has arrived yet.
    await expect(loading(page)).toBeVisible();
    await expect(status(page)).toHaveText(
      `Loading the Earth… ${name} · 0 of 5 files ready`,
    );
    await expect.poll(() => held.length).toBe(5);
    await holdFrames(page);
    for (let count = 1; count <= 5; count++) {
      await held[count - 1].continue();
      await expect(status(page)).toContainText(
        `${name} · ${count} of 5 files ready`,
      );
    }
    await expect(status(page)).toHaveAttribute("aria-atomic", "true");
  });

test("KAN-35 AC1: the page opens with the loading status", async ({ page }) => {
  await holdRequests(page, /\/src\/main\.ts/);
  await page.goto("/", { waitUntil: "commit" });
  await expect(status(page)).toHaveText("Preparing the game…");
  await expect(loading(page)).toBeVisible();
});

for (const [reducedMotion, moving] of [
  ["reduce", false],
  ["no-preference", true],
] as const)
  test(`KAN-35 AC2: with ${reducedMotion} the animation is ${moving ? "on" : "off"}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await openGated(page);
    await holdRequests(page, /\/earth\/v/);
    await startWith(page, "1K");
    await expect(loading(page)).toBeVisible();
    const motion = await loading(page).evaluate((element) => ({
      running: document.getAnimations().length,
      transitions: [element, ...element.querySelectorAll("*")].filter(
        (part) => getComputedStyle(part).transitionDuration !== "0s",
      ).length,
    }));
    expect(motion.running > 0).toBe(moving);
    expect(motion.transitions).toBe(0);
  });

test("KAN-35 AC3: the real operations change the status, without a delay", async ({
  page,
}) => {
  await openGated(page);
  await expect(startButton(page)).toBeVisible();
  const maps = await holdRequests(page, /\/earth\/v/);
  const picture = await holdRequests(page, /\/earth\.png/);
  await level(page, "2K").check();
  await holdFrames(page);
  await page.evaluate(() => {
    (window as unknown as GatedWindow).__timers.length = 0;
  });
  await startButton(page).click();
  await expect.poll(() => maps.length).toBe(5);
  await expect.poll(() => picture.length).toBe(1);
  for (const route of maps) await route.continue();
  // The surface cannot be prepared until its picture arrives.
  await expect(status(page)).toHaveText(
    "Loading the Earth… 2K · 5 of 5 files ready",
  );
  await picture[0].continue();
  await expect(status(page)).toHaveText(
    "Getting ready for takeoff… 2K · 5 of 5 files ready",
  );
  await expect.poll(() => queued(page)).toBe(1);
  await drawFrame(page);
  await expect(loading(page)).toBeHidden();
  const { texts, timers } = await page.evaluate(() => {
    const { __texts, __timers } = window as unknown as GatedWindow;
    return { texts: __texts, timers: __timers };
  });
  expect(texts.filter((text) => text.endsWith("…"))).toEqual([
    "Preparing the game…",
    "Loading the Earth…",
    "Preparing the surface…",
    "Shaping the terrain…",
    "Getting ready for takeoff…",
  ]);
  // Three.js checks the shaders every 10 ms; nothing else may wait.
  expect(timers.filter((delay) => delay > 10)).toEqual([]);
});

test("KAN-35 AC4: nothing runs on the quality screen", async ({ page }) => {
  await openGated(page);
  await expect(startButton(page)).toBeVisible();
  await expect(loading(page)).toBeHidden();
  await expectWaiting(page);
});

test("KAN-35 AC4: nothing runs while terrain.bin is missing", async ({
  page,
}) => {
  await openGated(page);
  const terrain = await holdRequests(page, /\/terrain\.bin/);
  await startWith(page, "1K");
  await expect(status(page)).toHaveText(
    "Loading the Earth… 1K · 4 of 5 files ready",
  );
  await expectWaiting(page);
  expect(await flight(page)).toBeNull();
  await terrain[0].continue();
  await expect(loading(page)).toBeHidden();
});

test("KAN-35 AC4, AC5: the first frame hands over the controls to one loop", async ({
  page,
}) => {
  await openGated(page);
  await level(page, "1K").check();
  await holdFrames(page);
  await startButton(page).click();
  await expect(status(page)).toContainText("5 of 5 files ready");
  await expect.poll(() => queued(page)).toBe(1);
  // Every file is ready, but the first frame is not drawn.
  await expect(loading(page)).toBeVisible();
  expect(await flight(page)).not.toBeNull();
  await expectWaiting(page);

  await drawFrame(page);
  await expect(loading(page)).toBeHidden();
  await expect(page.locator("#compass")).toBeVisible();
  await expect(page.locator("#speed")).toBeVisible();
  expect(await flight(page)).toMatchObject({ frames: 1, gameTime: 0 });
  await page.keyboard.down("a");
  expect((await flight(page))?.left).toBe(true);
  // A second loop would request and draw a second frame.
  for (let frames = 2; frames <= 5; frames++) {
    expect(await queued(page)).toBe(1);
    await drawFrame(page);
    expect((await flight(page))?.frames).toBe(frames);
  }
  expect((await flight(page))?.gameTime).toBeGreaterThan(0);
  await page.keyboard.up("a");
});

test("KAN-35: a failed file replaces the status with the error", async ({
  page,
}) => {
  await openGated(page);
  await page.route(/\/lakes\.png/, (route) => route.fulfill({ status: 404 }));
  await startWith(page, "1K");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(loading(page)).toBeHidden();
  await expectWaiting(page);
  expect(await flight(page)).toBeNull();
});
```

## 2. Betöltőképernyő — kész

**Fájlok:** `index.html`, `src/style.css`, `src/loadingScreen.ts`.

**Változás:** látható `#loading` szakasz `role="status"` régióval és rajzzal; a
`createLoadingScreen()` a szöveget és a láthatóságot kezeli; az animáció csak
`prefers-reduced-motion: no-preference` mellett létezik.

**Kritériumok:** AC1, AC2. **Tesztek:** „KAN-35 AC1: the page opens…”, „KAN-35 AC2: …”
(2 eset), előtte piros, utána zöld.

**Ellenőrzés:** `npx playwright test e2e/loading.e2e.ts -g "KAN-35 AC[12]"`,
`npm run typecheck`, `npx eslint src`, `npx prettier --check src index.html`.

## 3. Az öt fájl bekötése (magas kockázat) — kész

**Fájl:** `src/main.ts`.

**Változás:** a `loadEarthPackage()` betölti a választott szintet, és minden kész fájlnál
frissíti a számlálót. A `start()` a művelet kezdetekor vált állapotot. A csomag nélküli
buildek kihagyják ezt a lépést. A `showError()` elrejti a betöltőt.

**Kritériumok:** AC1, AC3. **Tesztek:** „KAN-35 AC1: the status counts…” (3 eset),
„KAN-35 AC3: …”, „KAN-35: a failed file…”, a két módosított kérésteszt.

**Ellenőrzés:** `npx playwright test e2e/loading.e2e.ts`, `npm run typecheck`,
`npx vitest run tests/deployment-workflow.test.ts`.

## 4. Az első képkocka elválasztása (magas kockázat) — kész

**Fájlok:** `src/main.ts`, `index.html`.

**Változás:** a ciklus törzse külön függvény. A shaderek fordítása után egyszer fut le,
eltelt idő nélkül. Csak ezután tűnik el a betöltő, jelenik meg a `#hud`, jön létre a
billentyűkezelés és indul a ciklus. A smoke állapot új mezője a `gameTime`.

**Kritériumok:** AC4, AC5. **Tesztek:** „KAN-35 AC4: nothing runs…” (2 eset), „KAN-35
AC4, AC5: the first frame…”.

**Ellenőrzés:** `npx playwright test loading compass smoke`, `npm run typecheck`.

## 5. Dokumentáció — kész

**Fájlok:** `docs/loading-screen.md` (új), `docs/architecture.md`,
`docs/browser-tests.md`, `docs/ci.md`, `docs/earth-assets.md`, `docs/graphics-quality.md`,
`README.md`.

**Kritériumok:** AC1–AC5 leírása. **Teszt:** a `tests/docs.test.ts` a hiányzó modult és a
hibás hivatkozást jelzi.

**Ellenőrzés:** `npx vitest run tests/docs.test.ts`, `npm run format:check`.

## 6. Kontextusvesztés indítás közben (magas kockázat) — kész

**Fájlok:** `e2e/loading.e2e.ts`, `src/main.ts`, `docs/loading-screen.md`.

**Változás:** a `start()` minden várakozása után megnézi, hogy látható-e már a
hibaüzenet, és ha igen, befejezi az indítást. Így a betöltő nem tér vissza, és a hiba
alatt nem indul el a játék. A dokumentáció „Errors” része ezzel bővül.

**Kritérium:** AC4. **Teszt:** „KAN-35 AC4: a graphics failure during the …” (2 eset).
**Piros:** a `download` esetben a betöltő újra megjelenik, a `first frame` esetben a
műszerek láthatóvá válnak és elindul a ciklus. **Zöld:** csak a hibaüzenet látszik, és
nincs várakozó képkocka.

**Ellenőrzés:** `npx playwright test loading compass smoke`,
`npx vitest run tests/docs.test.ts`, `npm run lint`, `npm run format:check`,
`npm run typecheck`, `graphify update .`.

```ts
for (const moment of ["download", "first frame"] as const)
  test(`KAN-35 AC4: a graphics failure during the ${moment} stops the start`, async ({
    page,
  }) => {
    await openGated(page);
    const maps =
      moment === "download" ? await holdRequests(page, /\/earth\/v/) : [];
    await level(page, "1K").check();
    await holdFrames(page);
    const picture = page.waitForResponse(/\/earth\.png/);
    await startButton(page).click();
    await (await picture).finished();
    if (moment === "download") await expect.poll(() => maps.length).toBe(5);
    else await expect.poll(() => queued(page)).toBe(1);

    await page.locator("#app canvas").evaluate((canvas) => {
      const gl = (canvas as HTMLCanvasElement).getContext("webgl2");
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    });
    await expect(page.getByRole("alert")).toBeVisible();
    for (const route of maps) await route.continue();
    // The hidden counter still works, so it shows when the last file is ready.
    await expect(page.locator("#loading-files")).toContainText("5 of 5");
    await drawFrame(page);

    await expect(page.getByRole("alert")).toBeVisible();
    await expect(loading(page)).toBeHidden();
    await expectWaiting(page);
    // No loop asks for the next frame.
    expect(await queued(page)).toBe(0);
  });
```

**Kézi ellenőrzés (a fejlesztő végzi):** valódi képernyőolvasó.

## Lefedettség

| Kritérium | Feladat | Teszt (`e2e/loading.e2e.ts`)                                                         |
| --------- | ------- | ------------------------------------------------------------------------------------ |
| AC1       | 2, 3    | „KAN-35 AC1: the status counts…” (3 eset), „KAN-35 AC1: the page opens…”             |
| AC2       | 2       | „KAN-35 AC2: …” (2 eset)                                                             |
| AC3       | 3       | „KAN-35 AC3: the real operations…”                                                   |
| AC4       | 4, 6    | „KAN-35 AC4: nothing runs…” (2 eset), „KAN-35 AC4, AC5: …”, „…graphics failure…” (2) |
| AC5       | 4       | „KAN-35 AC4, AC5: the first frame hands over…”                                       |

## Graphify queries

- 1. feladat: `graphify query "openGated holdRequests startGame"`
- 2. feladat: `graphify explain "createLoadingScreen()"`
- 3. feladat: `graphify path "loadEarthPackage()" "createEarthLoader()"`
- 4. és 6. feladat: `graphify query "createLoadingScreen loadEarthPackage start showError"`
- 5. feladat: `graphify query "Loading screen Startup"`
