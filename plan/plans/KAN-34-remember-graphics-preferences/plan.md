Spec: plan/spec/KAN-34-remember-graphics-preferences/spec.md
Execution: inline (minden feladat a fő munkamenetben, sorban, egy átnézéssel a végén)

# KAN-34 megvalósítás: Remember Graphics Preferences

## Hatáselemzés (graphify)

- `src/main.ts`, `start()` és `selectResolution()`: **magas kockázat**, mert a `start()`
  god node, és minden indítás ezen megy át. A változás a `selectResolution()`
  függvényben marad; a `start()` és a képkockaciklus nem változik.
- `src/qualityScreen.ts`, `chooseResolution()`: **közepes kockázat.** Egyetlen hívója a
  `selectResolution()`. Új paramétert kap, és függeni fog az új tárolómodultól.
- `src/earth/quality.ts`: a meglévő függvények nem változnak. A `supportedResolutions()`
  új hívója a `selectResolution()`.
- `e2e/startGame.ts`: nem változik. Öt böngészős tesztfájl használja; tiszta tárolóval
  továbbra is a választót kapják.
- `vitest.config.ts`: a 100%-os sorlefedettség az új modulra is érvényes lesz.

## Szabályok

- Kódkeresés előtt `graphify query "<kérdés>"`, kódmódosítás után `graphify update .`.
- Előbb a teszt (piros), utána a kód (zöld). Új fájlhoz és függvényhez angol komment:
  cél, bemenet, visszatérési érték.
- A `docs/` mappa dokumentumai és a játék új feliratai angolok.
- Új függőség nem kell. Commit csak a fejlesztő kérésére.

## Kísérlettel igazolt tények

A lenti tesztkódot a repón kívüli másolatban, eldobható próbamegvalósítással kipróbáltam:

- A mostani kódon mind az 5 új Vitest-teszt és a 28 új böngészős teszt piros.
- A próbamegvalósítással a két érintett böngészős tesztfájl 70 tesztjéből 69 zöld volt. A
  kivétel az „AC5: the button works while the Earth is loading”: ott az `openSaved()` a
  sosem befejeződő betöltésre várt. A javítása után mind a 28 új teszt zöld.
- Az új Vitest-tesztekből az AC9 piros maradt, mert a dokumentáció még nem készült el.
- Hét szándékosan elrontott változatot is kipróbáltam, a tesztek mindet jelezték: bent
  maradó `#choose-quality`, elhagyott támogatásvizsgálat, figyelmen kívül hagyott
  WebGL-vesztés, a két elmaradó törlés, indítás előtti mentés, az iránytűt takaró gomb.

## Rögzített interfészek

| Hely                    | Név                                                                            | Szerep                                                                     |
| ----------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `src/earth/quality.ts`  | `QualityMode`                                                                  | `auto`, `1k`, `2k` vagy `4k`                                               |
| `src/earth/quality.ts`  | `parseQualityMode(value)`                                                      | az olvasott szövegből érvényes mód, különben `undefined`                   |
| `src/qualityStorage.ts` | `readQualityMode()`, `saveQualityMode(mode)`, `clearQualityMode()`             | az `earth-quality` kulcs kezelése; hibánál `console.warn`, kivétel nélkül  |
| `src/qualityScreen.ts`  | `chooseResolution(form, maxTextureSize, controlScheme, recommendation, saved)` | mint eddig; a `saved` az érvényes mentett mód, akkor is, ha nem támogatott |
| `index.html`            | `#quality-remember`                                                            | a „Remember my choice” jelölőnégyzet                                       |
| `index.html`            | `#measuring`                                                                   | teljes képernyős állapotjelzés mentett `auto` mérésekor, `role="status"`   |
| `index.html`            | `#change-quality`                                                              | a „Change quality” gomb, alapból `hidden`                                  |

A `#measuring` és a gomb az `#error` elem elé kerül, hogy a hibaüzenet mindkettőt
eltakarja.

## 1. AC-tesztek — kész

**Fájlok:** `tests/quality.test.ts`, új `tests/qualityStorage.test.ts`,
`e2e/loading.e2e.ts`, `e2e/device-detection.e2e.ts`.

**Változás:** bekerül a lenti tesztkód, és módosulnak a spec „Meglévő tesztek módosítása”
részében felsorolt tesztek.

**Kritériumok:** AC1–AC9.

**Várt eredmény:** 5 piros Vitest-teszt és 28 piros böngészős teszt. A jelölőnégyzet hiánya
miatt átmenetileg piros a KAN-32 AC11, a KAN-33 AC6 (billentyűzet), valamint a KAN-33 AC8,
AC10 és AC11 is. A `typecheck` a 2. feladatig hibát jelez a hiányzó nevekre.

**Ellenőrzés:** `npx vitest run tests/quality.test.ts tests/qualityStorage.test.ts`,
`npx playwright test -g "KAN-34" --timeout 15000`, `npx eslint tests e2e`,
`npx prettier --check tests e2e`.

A `tests/quality.test.ts` végére:

````ts
test("KAN-34 AC3: only the four exact modes are valid", async () => {
  const { parseQualityMode } = await quality();
  for (const mode of ["auto", "1k", "2k", "4k"])
    assert.equal(parseQualityMode(mode), mode);
  for (const value of [null, "", "8k", "4K", " 4k", "Auto", '{"mode":"4k"}'])
    assert.equal(parseQualityMode(value), undefined, String(value));
});

test("KAN-34 AC9: the documents cover the saved mode", () => {
  const read = (path: string) =>
    readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  for (const [path, topics] of [
    [
      "docs/graphics-quality.md",
      ["earth-quality", "#choose-quality", "src/qualityStorage.ts"],
    ],
    ["docs/graphics-quality.md", ["Remember my choice", "Change quality"]],
    ["docs/architecture.md", ["src/qualityStorage.ts", "saved"]],
    ["docs/browser-tests.md", ["saved"]],
    ["docs/controls.md", ["Change quality"]],
    ["vitest.config.ts", ["src/qualityStorage.ts"]],
  ] as const) {
    const text = read(path);
    for (const topic of topics)
      assert.ok(text.includes(topic), `${path}: ${topic}`);
    const prose = text.replace(/```[\s\S]*?```|`[^`]*`/g, "");
    assert.doesNotMatch(prose, /[áéíóöőúüű]/i, path);
  }
});
````

Az új `tests/qualityStorage.test.ts`:

```ts
// Tests of the saved graphics mode in src/qualityStorage.ts. The storage of the browser
// is replaced, because Node.js does not have one.
import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";

/** Imported on demand, so that every test fails on its own while it is missing. */
const storage = () => import("../src/qualityStorage.ts");

/** Puts a storage in place of localStorage. Returns its content. */
function useStorage(content: Record<string, string> = {}) {
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => content[key] ?? null,
    setItem: (key: string, value: string) => {
      content[key] = value;
    },
    removeItem: (key: string) => {
      delete content[key];
    },
  });
  return content;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("KAN-34 AC1, AC6: a mode is saved, read and removed under one key", async () => {
  const { clearQualityMode, readQualityMode, saveQualityMode } =
    await storage();
  const content = useStorage({ other: "kept" });
  assert.equal(readQualityMode(), undefined);
  for (const mode of ["auto", "1k", "2k", "4k"] as const) {
    saveQualityMode(mode);
    assert.deepEqual(content, { other: "kept", "earth-quality": mode });
    assert.equal(readQualityMode(), mode);
  }
  clearQualityMode();
  assert.deepEqual(content, { other: "kept" });
});

test("KAN-34 AC3: a wrong saved value counts as missing", async () => {
  const { readQualityMode } = await storage();
  useStorage({ "earth-quality": "8k" });
  assert.equal(readQualityMode(), undefined);
});

test("KAN-34 AC4: the errors of the storage only give a warning", async () => {
  const { clearQualityMode, readQualityMode, saveQualityMode } =
    await storage();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const fail = () => {
    throw new Error("denied");
  };
  const calls = () => {
    assert.equal(readQualityMode(), undefined);
    saveQualityMode("auto");
    clearQualityMode();
  };
  vi.stubGlobal("localStorage", {
    getItem: fail,
    setItem: fail,
    removeItem: fail,
  });
  calls();
  assert.equal(warn.mock.calls.length, 3);
  // Some browsers already refuse the access to the storage itself.
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage")!;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get: fail,
  });
  try {
    calls();
  } finally {
    Object.defineProperty(globalThis, "localStorage", original);
  }
  assert.equal(warn.mock.calls.length, 6);
});
```

Az `e2e/loading.e2e.ts` meglévő részében (a `measuring` a mérés két helye közül a láthatót
adja vissza, a két billentyűzetes teszt eggyel több Tabot nyom):

```diff
@@ -17,5 +17,5 @@
   page.getByRole("button", { name: "Start flight" });
 const measuring = (page: Page) =>
-  page.getByText("Measuring graphics performance…");
+  page.getByText("Measuring graphics performance…").filter({ visible: true });
 const state = (page: Page) =>
   page.evaluate(
@@ -197,4 +197,6 @@
   await page.keyboard.press("ArrowDown");
   await expect(level(page, "1K")).toBeChecked();
+  // The checkbox is between the levels and the button.
+  await page.keyboard.press("Tab");
   await page.keyboard.press("Tab");
   await expect(startButton(page)).toBeFocused();
@@ -484,4 +486,5 @@
   await expect(size(page)).toHaveText("Data package size: 1.45 MiB");
   await page.keyboard.press("Tab");
+  await page.keyboard.press("Tab");
   await expect(startButton(page)).toBeFocused();
   await page.keyboard.press("Enter");
```

Az `e2e/loading.e2e.ts` végére:

```ts
// KAN-34: the saved mode, the starts without the quality screen and the way back.
const remember = (page: Page) =>
  page.getByRole("checkbox", { name: "Remember my choice" });
const changeButton = (page: Page) =>
  page.getByRole("button", { name: "Change quality" });
const option = (page: Page, mode: string) =>
  mode === "auto" ? auto(page) : level(page, mode.toUpperCase() as "1K");
/** Returns everything that the game stored. */
const stored = (page: Page) =>
  page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
/** Waits until the flight is ready, without moving the clock. Returns its level. */
const readyLevel = async (page: Page) => {
  await expect.poll(() => state(page)).not.toBeNull();
  return (await state(page))?.resolution;
};
/** Tells whether the quality screen was visible at any time since the page opened. */
const chooserSeen = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __chooserSeen?: boolean }).__chooserSeen,
  );

/**
 * Opens the game with a saved value. The clock stands, see openWithClock().
 * Input: the value or null, the pace of the frames and MAX_TEXTURE_SIZE.
 */
async function openSaved(
  page: Page,
  value: string | null,
  pace = 16,
  maxTextureSize = 4096,
) {
  await page.addInitScript(() => {
    new MutationObserver((records) => {
      for (const { target } of records)
        if (
          (target as Element).id === "quality" &&
          !(target as HTMLElement).hidden
        )
          Object.assign(window, { __chooserSeen: true });
    }).observe(document, { subtree: true, attributeFilter: ["hidden"] });
  });
  await openWithClock(page, pace, maxTextureSize);
  await expect(startButton(page)).toBeVisible();
  await page.evaluate((saved) => {
    if (saved !== null) localStorage.setItem("earth-quality", saved);
  }, value);
  // A test may hold back the picture of the Earth, so the page may never finish loading.
  await page.reload({ waitUntil: "commit" });
}

for (const mode of ["auto", "1k", "2k", "4k"])
  test(`KAN-34 AC1: starting with the checkbox saves ${mode}`, async ({
    page,
  }) => {
    await openWithClock(page, 16);
    await finishProbe(page);
    await expect(remember(page)).not.toBeChecked();
    await option(page, mode).check();
    await remember(page).check();
    expect(await stored(page)).toEqual({});
    await startButton(page).click();
    await readyLevel(page);
    expect(await stored(page)).toEqual({ "earth-quality": mode });
  });

test("KAN-34 AC1: starting without the checkbox saves nothing", async ({
  page,
}) => {
  await openWithClock(page, 16);
  await level(page, "2K").check();
  await expect(remember(page)).not.toBeChecked();
  await startButton(page).click();
  expect(await readyLevel(page)).toBe("2k");
  expect(await stored(page)).toEqual({});
});

for (const mode of ["1k", "2k", "4k"])
  test(`KAN-34 AC2: a saved ${mode} starts without the screen and the probe`, async ({
    page,
  }) => {
    // The recommendation would be 2K. The clock stands, so a probe could not end.
    await openSaved(page, mode, 30);
    expect(await readyLevel(page)).toBe(mode);
    await expect(measuring(page)).toBeHidden();
    expect(await chooserSeen(page)).toBeUndefined();
    expect(await startedLevel(page)).toBe(mode);
  });

test("KAN-34 AC2: a saved automatic mode measures at every start", async ({
  page,
}) => {
  const requests = earthRequests(page);
  await openSaved(page, "auto", 50);
  for (const [pace, expected] of [
    [50, "1k"],
    [16, "4k"],
    [0, "2k"],
  ] as const) {
    await setPace(page, pace);
    await page.reload();
    await expect(measuring(page)).toBeVisible();
    await expect(measuring(page)).toHaveRole("status");
    expect(requests).toEqual([]);
    await finishProbe(page);
    expect(await readyLevel(page)).toBe(expected);
    expect(await chooserSeen(page)).toBeUndefined();
    expect(requests.splice(0)).toEqual(["/earth.png"]);
  }
  expect(await stored(page)).toEqual({ "earth-quality": "auto" });
});

test("KAN-34 AC2: a lost WebGL context stops the automatic start", async ({
  page,
}) => {
  const requests = earthRequests(page);
  await openSaved(page, "auto");
  await expect(measuring(page)).toBeVisible();
  await page.locator("#app canvas").evaluate((canvas) => {
    const gl = (canvas as HTMLCanvasElement).getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  });
  await expect(page.getByRole("alert")).toBeVisible();
  await page.clock.runFor(2500);
  expect(await chooserSeen(page)).toBeUndefined();
  expect(requests).toEqual([]);
  expect(await state(page)).toBeNull();
});

test("KAN-34 AC3: a missing or wrong value brings back the screen", async ({
  page,
}) => {
  const requests = earthRequests(page);
  await openSaved(page, null);
  for (const value of [null, "8k", "4K", "", '{"mode":"4k"}']) {
    await page.evaluate((saved) => {
      if (saved !== null) localStorage.setItem("earth-quality", saved);
    }, value);
    await page.reload();
    await expect(startButton(page)).toBeVisible();
    await expect(auto(page)).toBeChecked();
    await expect(remember(page)).not.toBeChecked();
    await finishProbe(page);
    await expect(startButton(page)).toBeVisible();
  }
  expect(requests).toEqual([]);
});

test("KAN-34 AC3: a saved 4K that does not fit brings back the screen", async ({
  page,
}) => {
  const requests = earthRequests(page);
  await openSaved(page, "4k", 16, 2048);
  await expect(startButton(page)).toBeVisible();
  await expect(level(page, "4K")).toBeDisabled();
  await expect(auto(page)).toBeChecked();
  await expect(remember(page)).toBeChecked();
  await finishProbe(page);
  expect(requests).toEqual([]);
  await startButton(page).click();
  expect(await readyLevel(page)).toBe("2k");
  expect(await stored(page)).toEqual({ "earth-quality": "auto" });
});

for (const broken of ["access", "getItem", "setItem", "removeItem"])
  test(`KAN-34 AC4, AC5: the flight starts if ${broken} of the storage fails`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript((name) => {
      const fail = () => {
        throw new DOMException("denied", "SecurityError");
      };
      if (name === "access")
        Object.defineProperty(window, "localStorage", { get: fail });
      else Object.assign(Storage.prototype, { [name]: fail });
      // The test itself uses the session storage.
      const values = new Map<string, string>();
      Object.defineProperty(window, "sessionStorage", {
        value: { getItem: (key: string) => values.get(key) ?? null },
      });
    }, broken);
    await openWithClock(page, 16);
    for (const checked of [true, false]) {
      await level(page, "1K").check();
      await remember(page).setChecked(!checked);
      await remember(page).setChecked(checked);
      await startButton(page).click();
      expect(await readyLevel(page)).toBe("1k");
      await expect(page.getByRole("alert")).toBeHidden();
      // The way back does not need the storage.
      await changeButton(page).click();
      await expect(startButton(page)).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

test("KAN-34 AC5: the button in the flight changes the saved mode", async ({
  page,
}) => {
  await openSaved(page, "1k");
  expect(await startedLevel(page)).toBe("1k");
  await changeButton(page).click();
  await expect(startButton(page)).toBeVisible();
  await expect(changeButton(page)).toBeHidden();
  await expect(level(page, "1K")).toBeChecked();
  await expect(remember(page)).toBeChecked();
  expect(await stored(page)).toEqual({ "earth-quality": "1k" });
  await level(page, "2K").check();
  await startButton(page).click();
  expect(await readyLevel(page)).toBe("2k");
  expect(await stored(page)).toEqual({ "earth-quality": "2k" });
  await page.reload();
  expect(await readyLevel(page)).toBe("2k");
  expect(await chooserSeen(page)).toBeUndefined();
});

test("KAN-34 AC5: the button works during the measurement", async ({
  page,
}) => {
  const requests = earthRequests(page);
  await openSaved(page, "auto");
  await expect(measuring(page)).toBeVisible();
  await changeButton(page).click();
  await expect(startButton(page)).toBeVisible();
  await expect(auto(page)).toBeChecked();
  await expect(remember(page)).toBeChecked();
  await finishProbe(page);
  await expect(startButton(page)).toBeVisible();
  expect(requests).toEqual([]);
  // Without a decision the next start follows the saved mode again.
  await page.reload();
  await finishProbe(page);
  expect(await readyLevel(page)).toBe("4k");
  expect(await chooserSeen(page)).toBeUndefined();
});

test("KAN-34 AC5: the button works while the Earth is loading", async ({
  page,
}) => {
  let requested = false;
  // The answer never arrives.
  await page.route("**/earth.png", () => {
    requested = true;
  });
  await openSaved(page, "1k");
  await expect.poll(() => requested).toBe(true);
  await changeButton(page).click();
  await expect(startButton(page)).toBeVisible();
  await expect(level(page, "1K")).toBeChecked();
  await expect(page.getByRole("alert")).toBeHidden();
  expect(await state(page)).toBeNull();
});

test("KAN-34 AC6: clearing the checkbox removes the saved mode at once", async ({
  page,
}) => {
  await openSaved(page, "2k");
  await changeButton(page).click();
  await expect(remember(page)).toBeChecked();
  await remember(page).uncheck();
  expect(await stored(page)).toEqual({});
  await page.reload();
  await expect(startButton(page)).toBeVisible();
  await expect(remember(page)).not.toBeChecked();
});

test("KAN-34 AC6: starting without the checkbox removes a wrong value", async ({
  page,
}) => {
  await openSaved(page, "8k");
  await level(page, "1K").check();
  await expect(remember(page)).not.toBeChecked();
  await startButton(page).click();
  expect(await readyLevel(page)).toBe("1k");
  expect(await stored(page)).toEqual({});
});

test("KAN-34 AC8: the keyboard is enough to save and to change", async ({
  page,
}) => {
  await openWithClock(page, 16);
  await finishProbe(page);
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Tab");
  await expect(remember(page)).toBeFocused();
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  await expect(startButton(page)).toBeFocused();
  await page.keyboard.press("Enter");
  expect(await readyLevel(page)).toBe("1k");
  expect(await stored(page)).toEqual({ "earth-quality": "1k" });
  await page.keyboard.press("Tab");
  await expect(changeButton(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(startButton(page)).toBeVisible();
});

for (const [width, height] of [
  [320, 568],
  [1280, 720],
])
  test.describe(`on a touchscreen of ${width} × ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true });

    test("KAN-34 AC8: touching is enough, and the button covers nothing", async ({
      page,
    }) => {
      await openWithClock(page, 16);
      await expect(changeButton(page)).toBeHidden();
      await level(page, "1K").tap();
      await remember(page).tap();
      await expect(remember(page)).toBeChecked();
      await startButton(page).tap();
      expect(await readyLevel(page)).toBe("1k");
      await expect(changeButton(page)).toBeInViewport({ ratio: 1 });
      const button = (await changeButton(page).boundingBox())!;
      for (const selector of ["#compass", "#speed"]) {
        const other = (await page.locator(selector).boundingBox())!;
        const apart =
          button.x + button.width <= other.x ||
          other.x + other.width <= button.x ||
          button.y + button.height <= other.y ||
          other.y + other.height <= button.y;
        expect(apart, selector).toBe(true);
      }
      await changeButton(page).tap();
      await expect(startButton(page)).toBeVisible();
      await expect(changeButton(page)).toBeHidden();
    });
  });
```

Az `e2e/device-detection.e2e.ts` meglévő részében:

```diff
@@ -193,7 +193,8 @@
   await expect(comingSoon(page)).toBeVisible({ visible: !keyboard });
   await expect(page.getByRole("radio")).toHaveCount(4);
-  await expect(
-    page.locator("#quality :is(select, [type=checkbox])"),
-  ).toHaveCount(0);
+  await expect(page.locator("#quality select")).toHaveCount(0);
+  // The only checkbox belongs to the saved graphics mode.
+  await expect(page.locator("#quality [type=checkbox]")).toHaveCount(1);
+  await expect(page.getByLabel("Remember my choice")).toBeVisible();
   await expect(page.locator("#quality button")).toHaveCount(1);
 }
```

Az `e2e/device-detection.e2e.ts` végére:

```ts
for (const mode of ["auto", "1k", "2k", "4k"])
  test(`KAN-34 AC7: a saved ${mode} does not stop the detection`, async ({
    page,
  }) => {
    await emulate(page, "laptop");
    await page.goto("/");
    await page.evaluate((value) => {
      localStorage.setItem("earth-quality", value);
    }, mode);
    for (const [device, expected] of [
      ["phone", "joystick"],
      ["laptop", "keyboard"],
    ] as const) {
      await setDevice(page, device);
      await page.reload();
      // Nobody presses the start button.
      await expect.poll(() => scheme(page)).toBe(expected);
      expect(await page.evaluate(() => Object.entries(localStorage))).toEqual([
        ["earth-quality", mode],
      ]);
    }
  });
```

## 2. Érvényesítés és tárolás — kész

**Fájlok:** `src/earth/quality.ts`, új `src/qualityStorage.ts`, `vitest.config.ts`,
`docs/COVERAGE.md`.

**Változás:** bekerül a `QualityMode` és a `parseQualityMode()`. Az új modul három
függvénye külön-külön kezeli a tároló hibáit, a `localStorage` elérését is beleértve. Az új
modul felkerül a coverage-listára; a `docs/COVERAGE.md` listája ezzel együtt frissül, mert
a `tests/docs.test.ts` a kettőt összeveti.

**Kritériumok:** AC1, AC3, AC4, AC6.

**Tesztek:** a `quality.test.ts` „KAN-34 AC3: only the four exact modes…” és a
`qualityStorage.test.ts` mindhárom tesztje előtte piros, utána zöld. További egységteszt
nem kell, mert ezek a két új egység minden ágát lefedik.

**Ellenőrzés:**
`npx vitest run tests/quality.test.ts tests/qualityStorage.test.ts tests/docs.test.ts`
(csak az AC9 piros), `npm run typecheck`, `npx eslint src tests`,
`npx prettier --check src tests docs vitest.config.ts`, `graphify update .`.

## 3. Jelölőnégyzet a választóban — kész

**Fájlok:** `index.html`, `src/style.css`, `src/qualityScreen.ts`, `src/main.ts`.

**Változás:**

- `index.html`: a jelölőnégyzet a méretsor után, a vezérlési útmutató előtt.
- `src/qualityScreen.ts`: megnyitáskor a mentett módot jelöli ki, ha támogatott, különben
  az Automaticot; a négyzet akkor bejelölt, ha van érvényes mentés. A jelölés törlése
  azonnal töröl. Az indítás a négyzet szerint ment vagy töröl.
- `src/main.ts`: a `selectResolution()` beolvassa és átadja a mentett módot. A választó
  ebben a lépésben még mindig megjelenik.
- `src/style.css`: a négyzet a rádiógombok meglévő stílusát kapja.

**Kritériumok:** AC1, AC3, AC6.

**Tesztek:** az AC1 öt tesztje, az AC3 két böngészős tesztje és az „AC6: starting without
the checkbox…” zöld lesz, a KAN-32 és KAN-33 módosított tesztjei szintén.

**Ellenőrzés:** `npx playwright test e2e/loading.e2e.ts -g "KAN-34 AC(1|3)|KAN-33|AC11"`,
`npx playwright test e2e/device-detection.e2e.ts -g "KAN-33"`, `npm run typecheck`,
`npx eslint src`, `npx prettier --check src index.html`, `graphify update .`.

## 4. Közvetlen indítás és Change quality gomb (magas kockázat) — kész

**Fájlok:** `index.html`, `src/style.css`, `src/main.ts`.

**Változás:**

- `src/main.ts`, `selectResolution()`: a spec indulási táblázata szerint dönt. Támogatott
  kézi módnál a mérés el sem indul. Mentett `auto` esetén a `#measuring` látszik a mérés
  végéig, majd a játék az ajánlással indul; elveszett WebGL-környezetnél nem indul el.
- A gomb a `#choose-quality` jelölést teszi az URL végére és újratölt. A jelölést a
  választó megnyitása törli. A gomb mentett indításnál azonnal, egyébként a „Start flight”
  után jelenik meg.
- `index.html`, `src/style.css`: a `#measuring` és a gomb a jobb felső sarokban, látható
  fókuszjelzéssel.

**Kritériumok:** AC2, AC4, AC5, AC6, AC7, AC8.

**Tesztek:** az összes további `KAN-34` böngészős teszt előtte piros, utána zöld.

**Ellenőrzés:** `npx playwright test e2e/loading.e2e.ts e2e/device-detection.e2e.ts`,
`npm run typecheck`, `npx eslint src`, `npx prettier --check src index.html`,
`graphify update .`.

## 5. Dokumentáció és záró ellenőrzés — kész

**Fájlok:** `docs/graphics-quality.md`, `docs/architecture.md`, `docs/browser-tests.md`,
`docs/controls.md`.

**Változás (angolul):**

- `docs/graphics-quality.md`: a „The choice is not saved” állítás helyére a mentés leírása
  kerül: kulcs, értékek, indulási sorrend, a mentés és a törlés ideje, a `#choose-quality`
  jelölés, a tárolási hibák, az új függvények és elemek.
- `docs/architecture.md`: az új modul és az indulás mentett ága.
- `docs/browser-tests.md`: a tesztfájlok új területei, és hogy a `startGame()` tiszta
  tárolóra épít.
- `docs/controls.md`: mentett indításnál az útmutató kimarad, a „Change quality” gombbal
  érhető el; a felismerés ekkor is lefut.

**Kritérium:** AC9.

**Tesztek:** „KAN-34 AC9: the documents cover the saved mode” előtte piros, utána zöld. A
`tests/docs.test.ts` tesztjei zöldek maradnak.

**Ellenőrzés:** `npm run test:coverage`, `npm run lint`, `npm run format:check`,
`npm run build`, `npm run test:smoke` (a gomb minden repülésben megjelenik, ezért itt a
teljes böngészős csomag indokolt), `graphify update .`. A végén kritériumonkénti lista
készül a tesztekkel és a tényleges eredményekkel.

## Lefedettség

| Kritérium | Feladat | Teszt                                                                                                                                |
| --------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| AC1       | 2, 3    | `qualityStorage.test.ts` „AC1, AC6: …”; `loading.e2e.ts` „AC1: starting with the checkbox saves…” (4 eset), „AC1: starting without…” |
| AC2       | 4       | `loading.e2e.ts` „AC2: a saved … starts without…” (3 eset), „AC2: a saved automatic mode…”, „AC2: a lost WebGL context…”             |
| AC3       | 2, 3    | `quality.test.ts` „AC3: only the four exact modes…”; `qualityStorage.test.ts` „AC3: …”; `loading.e2e.ts` „AC3: …” (2 teszt)          |
| AC4       | 2, 4    | `qualityStorage.test.ts` „AC4: …”; `loading.e2e.ts` „AC4, AC5: the flight starts if…” (4 eset)                                       |
| AC5       | 4       | `loading.e2e.ts` „AC5: the button in the flight…”, „…during the measurement”, „…while the Earth is loading”, „AC4, AC5: …” (4 eset)  |
| AC6       | 2–4     | `qualityStorage.test.ts` „AC1, AC6: …”; `loading.e2e.ts` „AC6: clearing the checkbox…”, „AC6: starting without the checkbox…”        |
| AC7       | 4       | `device-detection.e2e.ts` „AC7: a saved … does not stop the detection” (4 eset)                                                      |
| AC8       | 3, 4    | `loading.e2e.ts` „AC8: the keyboard is enough…”, „AC8: touching is enough…” (2 méret)                                                |
| AC9       | 2, 5    | `quality.test.ts` „AC9: …”; `docs.test.ts`; `lint`, `typecheck`, `format:check`, coverage                                            |

Minden új teszt neve `KAN-34` előtagot kap.

## Graphify queries

- 1. feladat: `graphify explain "openWithClock()"`, `graphify explain "startGame()"`
- 2. feladat: `graphify explain "supportedResolutions()"`
- 3. feladat: `graphify explain "chooseResolution()"`
- 4. feladat: `graphify explain "selectResolution()"`, `graphify explain "src_main_start"`
- 5. feladat: `graphify query "quality screen startup choice saved mode localStorage"`
