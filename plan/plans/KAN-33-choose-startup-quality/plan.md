Spec: plan/spec/KAN-33-show-quality-and-controls/spec.md
Execution: inline (minden feladat a fő munkamenetben, sorban, egy átnézéssel a végén)

# KAN-33 megvalósítás: Show Quality and Controls

## Hatáselemzés (graphify)

- `src/main.ts`, `start()` és `selectResolution()`: **magas kockázat**, mert a `start()`
  god node. A változás kicsi: a `selectResolution()` megkapja a már felismert
  `controlScheme` értéket. A képkockaciklus nem változik.
- `src/qualityScreen.ts`, `chooseResolution()`: **közepes kockázat.** Egyetlen hívója a
  `selectResolution()`, de új függősége lesz a `src/earth/quality.ts`, és típusként a
  `src/controls/deviceDetection.ts`, amelyek más közösségben vannak.
- `src/earth/quality.ts`: a meglévő függvények nem változnak, csak új elemek kerülnek
  bele. A 100%-os sorlefedettség ezekre is érvényes.
- `e2e/startGame.ts`: nem változik, de öt böngészős tesztfájl használja. A `/– 1K/`
  névminta és a „Repülés indítása” gombnév ezért nem módosulhat.
- `tests/docs.test.ts`: nem változik, a módosított dokumentumokat is ellenőrzi.

## Szabályok

- Kódkeresés előtt `graphify query "<kérdés>"`, kódmódosítás után `graphify update .`.
- Előbb a teszt (piros), utána a kód (zöld). Új fájlhoz és függvényhez angol komment:
  cél, bemenet, visszatérési érték.
- A `docs/` mappa dokumentumai angolul készülnek.
- Új függőség nem kell. Commit csak a fejlesztő kérésére.

## Kísérlettel igazolt tények

A lenti tesztkódot a repón kívüli másolatban, eldobható próbamegvalósítással kipróbáltam:

- A mostani kódon mind a 3 új Vitest-teszt és a 17 új böngészős teszt piros.
- A próbamegvalósítással a két érintett böngészős tesztfájl mind a 42 tesztje zöld. Az új
  Vitest-tesztekből az AC12 piros maradt, mert a dokumentáció még nem készült el.
- Hat szándékosan elrontott változatot is kipróbáltam, a tesztek mindet jelezték: nem
  frissülő méret, a kézi választást felülíró ajánlás, mindkét útmutató megjelenítése, az
  ajánlásra korlátozott kézi szint, indítás előtti `/earth/` kérés, vízszintes túllógás.
- Az AC1 `aria-live` ellenőrzése a fenti futások után került a tesztbe. A módosított AC1
  a próbamegvalósítással külön futtatva zöld.

## Rögzített interfészek

A Vitest-tesztek az első kettőre, a böngészős tesztek a feliratokra építenek:

| Hely                   | Név                                                                     | Szerep                                                                                |
| ---------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `src/earth/quality.ts` | `EARTH_SIZES`                                                           | `version`: a csomag verziója; `bytes`: az öt induló fájl összmérete szintenként       |
| `src/earth/quality.ts` | `formatSize(bytes)`                                                     | felirat, például `1,45 MiB`                                                           |
| `src/earth/quality.ts` | `textureWidth(level)`                                                   | a szint térképeinek szélessége képpontban                                             |
| `src/qualityScreen.ts` | `chooseResolution(form, maxTextureSize, controlScheme, recommendation)` | mint eddig; a támogatott szinteket a `supportedResolutions()` hívásával maga számolja |
| `index.html`           | `#quality-size`                                                         | az „Adatcsomag mérete” sor, `aria-live="polite"`                                      |
| `index.html`           | `section[data-scheme=keyboard]`, `section[data-scheme=joystick]`        | a két útmutató, alapból `hidden`, a címük adja a nevüket                              |

## 1. AC-tesztek — kész

**Fájlok:** `tests/quality.test.ts`, `e2e/loading.e2e.ts`, `e2e/device-detection.e2e.ts`.

**Változás:** a lenti tesztkód a fájlok végére kerül. A nevük `KAN-33` előtagot kap, mert
a fájlokban már vannak más jegyekhez tartozó AC-számok.

**Kritériumok:** AC1–AC12.

**Várt eredmény:** 3 piros Vitest-teszt és 17 piros böngészős teszt. A `typecheck` a 2.
feladatig hibát jelez a hiányzó `EARTH_SIZES` és `formatSize` miatt.

**Ellenőrzés:** `npx vitest run tests/quality.test.ts`,
`npx playwright test -g "KAN-33" --timeout 40000`, `npx eslint tests e2e`,
`npx prettier --check tests e2e`.

A `tests/quality.test.ts` végére:

````ts
test("KAN-33 AC2: the sizes are shown in MiB with a decimal comma", async () => {
  const { EARTH_SIZES, formatSize } = await quality();
  assert.deepEqual(EARTH_SIZES.bytes, {
    "1k": 662_042,
    "2k": 1_519_264,
    "4k": 4_300_449,
  });
  assert.equal(formatSize(EARTH_SIZES.bytes["1k"]), "0,63 MiB");
  assert.equal(formatSize(EARTH_SIZES.bytes["2k"]), "1,45 MiB");
  assert.equal(formatSize(EARTH_SIZES.bytes["4k"]), "4,10 MiB");
});

test("KAN-33 AC11: the sizes belong to the locked package version", async () => {
  const { EARTH_SIZES } = await quality();
  const lock = JSON.parse(
    readFileSync(new URL("../earth-assets.lock.json", import.meta.url), "utf8"),
  ) as { version: string };
  assert.equal(
    EARTH_SIZES.version,
    lock.version,
    "Update EARTH_SIZES in src/earth/quality.ts from the new manifest.",
  );
});

test("KAN-33 AC12: the documents cover the sizes and the control guides", () => {
  const read = (path: string) =>
    readFileSync(new URL(`../docs/${path}`, import.meta.url), "utf8");
  for (const [path, topics] of [
    ["graphics-quality.md", ["EARTH_SIZES", "0.63", "1.45", "4.10", "4096"]],
    ["controls.md", ["index.html", "data-scheme", "hamarosan", "KAN-43"]],
    ["architecture.md", ["control guide"]],
    ["browser-tests.md", ["control guide"]],
    ["earth-assets.md", ["EARTH_SIZES"]],
  ] as const) {
    const text = read(path);
    for (const topic of topics)
      assert.ok(text.includes(topic), `${path}: ${topic}`);
    const prose = text.replace(/```[\s\S]*?```|`[^`]*`/g, "");
    assert.doesNotMatch(prose, /[áéíóöőúüű]/i, path);
  }
  assert.doesNotMatch(read("controls.md"), /no visible effect yet/);
});
````

Az `e2e/loading.e2e.ts` végére:

```ts
// KAN-33: data sizes, reasons of the disabled levels and the ways to start.
const size = (page: Page) => page.getByText(/^Adatcsomag mérete:/);
const sizes = { "1K": "0,63 MiB", "2K": "1,45 MiB", "4K": "4,10 MiB" } as const;
const levelNames = ["1K", "2K", "4K"] as const;
/** Lets the clock run and waits for the flight. Returns the level it started with. */
async function startedLevel(page: Page) {
  await page.clock.resume();
  await expect
    .poll(async () => (await state(page))?.frames ?? 0)
    .toBeGreaterThan(1);
  return (await state(page))?.resolution;
}

test("KAN-33 AC1: the status and the size wait for the measurement", async ({
  page,
}) => {
  await openWithClock(page, 16);
  await expect(measuring(page)).toBeVisible();
  await expect(size(page)).toHaveText("Adatcsomag mérete: a felmérés után");
  // Screen readers announce the changes of the size.
  await expect(size(page)).toHaveAttribute("aria-live", "polite");
  await expect(auto(page)).toBeChecked();
  await finishProbe(page);
  await expect(auto(page)).toBeChecked();
  await expect(auto(page)).toHaveAccessibleName("Automatikus – ajánlott 4K");
});

for (const [pace, recommended] of [
  [16, "4K"],
  [30, "2K"],
  [50, "1K"],
] as const)
  test(`KAN-33 AC2: the size follows the choice and the recommended ${recommended}`, async ({
    page,
  }) => {
    await openWithClock(page, pace);
    await finishProbe(page);
    await expect(size(page)).toHaveText(
      `Adatcsomag mérete: ${sizes[recommended]}`,
    );
    for (const name of levelNames) {
      await expect(level(page, name)).toHaveAccessibleName(
        new RegExp(`– ${name} · ${sizes[name]}$`),
      );
      await level(page, name).check();
      await expect(size(page)).toHaveText(`Adatcsomag mérete: ${sizes[name]}`);
    }
    await auto(page).check();
    await expect(size(page)).toHaveText(
      `Adatcsomag mérete: ${sizes[recommended]}`,
    );
  });

for (const [criterion, limit, disabled, enabled] of [
  ["AC3", 1024, { "2K": 2048, "4K": 4096 }, ["1K"]],
  ["AC9", 2048, { "4K": 4096 }, ["1K", "2K"]],
] as const)
  test(`KAN-33 ${criterion}: a limit of ${limit} disables levels with a reason`, async ({
    page,
  }) => {
    await openWithClock(page, 16, limit);
    for (const [name, needed] of Object.entries(disabled)) {
      const option = level(page, name as "2K" | "4K");
      await expect(option).toBeDisabled();
      const reason = `(ezen az eszközön nem támogatott: ${needed} képpontos textúra kell hozzá, az eszköz határa ${limit})`;
      await expect(page.getByText(reason)).toBeVisible();
      expect(await option.evaluate(labelText)).toContain(reason);
    }
    for (const name of enabled) {
      await expect(level(page, name)).toBeEnabled();
      await expect(level(page, name)).not.toHaveAccessibleName(/támogatott/);
    }
    await finishProbe(page);
    await expect(auto(page)).toHaveAccessibleName(
      `Automatikus – ajánlott ${enabled.at(-1)}`,
    );
  });

/** Returns the text of the label of an option, with single spaces. */
function labelText(input: Element) {
  const label = (input as HTMLInputElement).labels?.[0];
  return label?.textContent.replace(/\s+/g, " ") ?? "";
}

test("KAN-33 AC4: a supported level above the recommendation can be started", async ({
  page,
}) => {
  await openWithClock(page, 30);
  await finishProbe(page);
  await expect(auto(page)).toHaveAccessibleName("Automatikus – ajánlott 2K");
  await level(page, "4K").check();
  await expect(size(page)).toHaveText("Adatcsomag mérete: 4,10 MiB");
  await startButton(page).click();
  expect(await startedLevel(page)).toBe("4k");
});

test("KAN-33 AC5: a late result keeps the manual choice and its size", async ({
  page,
}) => {
  await openWithClock(page, 16);
  await expect(measuring(page)).toBeVisible();
  await level(page, "1K").check();
  await finishProbe(page);
  await expect(auto(page)).toHaveAccessibleName("Automatikus – ajánlott 4K");
  await expect(level(page, "1K")).toBeChecked();
  await expect(size(page)).toHaveText("Adatcsomag mérete: 0,63 MiB");
  await startButton(page).click();
  expect(await startedLevel(page)).toBe("1k");
});

test("KAN-33 AC6: the keyboard starts the game with the chosen level", async ({
  page,
}) => {
  await openWithClock(page, 16);
  await finishProbe(page);
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(level(page, "2K")).toBeChecked();
  await expect(size(page)).toHaveText("Adatcsomag mérete: 1,45 MiB");
  await page.keyboard.press("Tab");
  await expect(startButton(page)).toBeFocused();
  await page.keyboard.press("Enter");
  expect(await startedLevel(page)).toBe("2k");
});

test.describe("on a touchscreen", () => {
  test.use({ hasTouch: true });

  test("KAN-33 AC6: touching starts the game with the chosen level", async ({
    page,
  }) => {
    await openWithClock(page, 16);
    await level(page, "2K").tap();
    await expect(size(page)).toHaveText("Adatcsomag mérete: 1,45 MiB");
    await startButton(page).tap();
    expect(await startedLevel(page)).toBe("2k");
  });
});

test("KAN-33 AC7: choosing and showing sizes requests nothing of the Earth", async ({
  page,
}) => {
  const requests = earthRequests(page);
  await openWithClock(page, 16);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  await expect(size(page)).toBeVisible();
  for (const name of levelNames) await level(page, name).check();
  await finishProbe(page);
  for (const name of levelNames) await level(page, name).check();
  await auto(page).check();
  await expect(size(page)).toHaveText("Adatcsomag mérete: 4,10 MiB");
  await page.waitForLoadState("networkidle");
  expect(requests).toEqual([]);
  await startButton(page).click();
  await page.clock.resume();
  await expect.poll(() => requests).toEqual(["/earth.png"]);
});
```

Az `e2e/device-detection.e2e.ts` végére:

```ts
// KAN-33: the guide on the quality screen shows only the detected controls.
const keyboardGuide = (page: Page) =>
  page.getByRole("region", { name: "Irányítás billentyűzettel" });
const touchGuide = (page: Page) =>
  page.getByRole("region", { name: "Irányítás érintéssel" });
const comingSoon = (page: Page) =>
  page.getByText("Az érintéses irányítás hamarosan érkezik.");

/** Checks that one guide is visible and that the player cannot choose the controls. */
async function expectOnlyGuide(page: Page, expected: "keyboard" | "touch") {
  const keyboard = expected === "keyboard";
  await expect(keyboardGuide(page)).toBeVisible({ visible: keyboard });
  await expect(touchGuide(page)).toBeVisible({ visible: !keyboard });
  await expect(comingSoon(page)).toBeVisible({ visible: !keyboard });
  await expect(page.getByRole("radio")).toHaveCount(4);
  await expect(
    page.locator("#quality :is(select, [type=checkbox])"),
  ).toHaveCount(0);
  await expect(page.locator("#quality button")).toHaveCount(1);
}

for (const [name, expected] of [
  ["iPhone 13", "touch"],
  ["iPad Pro 11", "touch"],
  ["Desktop Chrome", "keyboard"],
] as const)
  test(`KAN-33 AC8, AC10: ${name} shows only the ${expected} guide`, async ({
    browser,
    baseURL,
  }) => {
    const { userAgent, viewport, isMobile, hasTouch } = devices[name];
    const page = await browser.newPage({
      ...{ baseURL, userAgent, viewport, isMobile, hasTouch },
    });
    await page.goto("/");
    await expectOnlyGuide(page, expected);
    const guide = expected === "touch" ? touchGuide(page) : keyboardGuide(page);
    const topics =
      expected === "touch"
        ? ["joystick", "fordulás", "gyorsítás", "műrepülés", "füst"]
        : ["W", "S", "A", "D", "F", "E", "G", "fordulás", "műrepülés", "füst"];
    for (const topic of topics) await expect(guide).toContainText(topic);
    await page.close();
  });

test.describe("the guide on a laptop with a touchscreen", () => {
  test.use({ viewport: { width: 1280, height: 720 }, hasTouch: true });

  test("KAN-33 AC8, AC10: touching and resizing keep the keyboard guide", async ({
    page,
  }) => {
    await emulate(page, "laptop");
    await page.goto("/");
    await expectOnlyGuide(page, "keyboard");
    await page.getByRole("radio", { name: /– 1K/ }).tap();
    await page.setViewportSize({ width: 390, height: 700 });
    await setDevice(page, "phone");
    await expectOnlyGuide(page, "keyboard");
  });
});

for (const device of ["phone", "laptop"] as const)
  test.describe(`on a small screen of a ${device}`, () => {
    test.use({ viewport: { width: 320, height: 568 } });

    test("KAN-33 AC11: the screen fits and the start button can be reached", async ({
      page,
    }) => {
      await emulate(page, device);
      // The reasons of the disabled levels are the longest texts.
      await page.addInitScript(() => {
        const original = WebGL2RenderingContext.prototype.getParameter;
        WebGL2RenderingContext.prototype.getParameter = function (name) {
          return name === this.MAX_TEXTURE_SIZE
            ? 1024
            : original.call(this, name);
        };
      });
      await page.goto("/");
      await expectOnlyGuide(page, device === "phone" ? "touch" : "keyboard");
      const overflow = await page
        .locator("#quality")
        .evaluate((form) => form.scrollWidth - form.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      const button = page.getByRole("button", { name: "Repülés indítása" });
      await button.scrollIntoViewIfNeeded();
      await expect(button).toBeInViewport({ ratio: 1 });
    });
  });
```

## 2. Adatméretek és textúraszélesség — kész

**Fájlok:** `src/earth/quality.ts`, `tests/quality.test.ts`.

**Változás:** bekerül az `EARTH_SIZES`, a `formatSize()` és a `textureWidth()`. A
komment megnevezi az öt fájlt és azt, hogy verzióváltáskor a manifestből kell frissíteni.
A szélesség a meglévő `LEVELS` listából jön.

**Kritériumok:** AC2, AC3, AC9, AC11.

**Tesztek:**

- „KAN-33 AC2: the sizes are shown in MiB…” és „KAN-33 AC11: the sizes belong to the
  locked package version”: előtte piros, utána zöld.
- Új egységteszt, „KAN-33 AC3, AC9: every level knows the width of its maps”: `1k`, `2k`,
  `4k` → 1024, 2048, 4096. Előtte piros, mert a függvény hiányzik.

**Ellenőrzés:** `npx vitest run tests/quality.test.ts` (csak az AC12 piros),
`npm run typecheck`, `npx eslint src tests`, `npx prettier --check src tests`,
`graphify update .`.

## 3. Méretek és indoklás a választóban (magas kockázat) — kész

**Fájlok:** `index.html`, `src/style.css`, `src/qualityScreen.ts`, `src/main.ts`.

**Változás:**

- `index.html`: a kézi szintek felirata saját elembe kerül, hogy az indoklás egy
  szövegként törjön; a lista után megjelenik a `#quality-size` sor.
- `src/qualityScreen.ts`: a `chooseResolution()` a rögzített paramétereket kapja. A
  szintek feliratához hozzáírja a méretet, a letiltottakéhoz az indoklást. A méretsor
  ugyanott frissül, ahol az indítógomb állapota: induláskor, módváltáskor és az ajánlás
  érkezésekor.
- `src/main.ts`: a `selectResolution()` átveszi a `controlScheme` értéket, és a
  `MAX_TEXTURE_SIZE` értékkel együtt továbbadja. A `supportedResolutions` importja
  innen kikerül.
- `src/style.css`: a méretsor térközei.

**Kritériumok:** AC1–AC7, AC9.

**Tesztek:** az `e2e/loading.e2e.ts` minden `KAN-33` tesztje előtte piros, utána zöld. A
fájl meglévő KAN-32-es tesztjei változtatás nélkül zöldek maradnak.

**Ellenőrzés:** `npx playwright test e2e/loading.e2e.ts`, `npm run typecheck`,
`npx eslint src`, `npx prettier --check src index.html`, `graphify update .`.

## 4. Vezérlési útmutató — kész

**Fájlok:** `index.html`, `src/style.css`, `src/qualityScreen.ts`.

**Változás:**

- `index.html`: a két útmutató a spec szövegével, az indítógomb előtt, alapból rejtve. Az
  érintéses útmutató végén áll a megjegyzés, mellette HTML-komment jelzi, hogy a
  joystickot elkészítő jegy törli.
- `src/qualityScreen.ts`: a felismert módhoz tartozó útmutatót megjeleníti, mielőtt a
  képernyő láthatóvá válik.
- `src/style.css`: kétoszlopos lista, amely 320 képpontos szélességben is elfér.

**Kritériumok:** AC8, AC10, AC11.

**Tesztek:** az `e2e/device-detection.e2e.ts` `KAN-33` tesztjei előtte pirosak, utána
zöldek. A fájl meglévő KAN-42-es tesztjei zöldek maradnak.

**Ellenőrzés:** `npx playwright test e2e/device-detection.e2e.ts`, `npm run typecheck`,
`npx eslint src`, `npx prettier --check src index.html`, `graphify update .`.

## 5. Dokumentáció és záró ellenőrzés — kész

**Fájlok:** `docs/graphics-quality.md`, `docs/controls.md`, `docs/architecture.md`,
`docs/browser-tests.md`, `docs/earth-assets.md`.

**Változás (angolul):**

- `docs/graphics-quality.md`: a méretek táblázata és forrása, a méretsor viselkedése, a
  tiltás indoklása, az új függvények és paraméterek. Kiemeli, hogy a kiírt érték a csomag
  mérete, és a betöltő bekötéséig nem egyezik a tényleges letöltéssel.
- `docs/controls.md`: az útmutatók helye (`index.html`, `data-scheme`) és szabályai. A „no
  visible effect yet” állítás helyére az kerül, hogy a mód az útmutatót választja ki. Leírja,
  hogy a „hamarosan” megjegyzést a KAN-43, illetve a KAN-44 törli.
- `docs/architecture.md`: az indulás leírása a vezérlési útmutatóval.
- `docs/browser-tests.md`: a két tesztfájl új területei.
- `docs/earth-assets.md`, „Changing the version”: új lépés az `EARTH_SIZES` frissítésére.

**Kritérium:** AC12.

**Tesztek:** „KAN-33 AC12: the documents cover…” előtte piros, utána zöld. A
`tests/docs.test.ts` tesztjei zöldek maradnak.

**Ellenőrzés:** `npx vitest run tests/quality.test.ts tests/docs.test.ts`,
`npm run test:coverage`, `npm run lint`, `npm run format:check`, `npm run build`,
`npx playwright test e2e/loading.e2e.ts e2e/device-detection.e2e.ts e2e/smoke.e2e.ts`,
`graphify update .`. A végén kritériumonkénti lista készül a tesztekkel és a tényleges
eredményekkel.

**Kézi ellenőrzés (a fejlesztő végzi):** a fókuszsorrend és a fókuszjelzés, valamint
valódi érintőkijelzős laptopon az útmutató és az érintéses indítás.

## Lefedettség

| Kritérium | Feladat | Teszt                                                                                                                                      |
| --------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| AC1       | 3       | `loading.e2e.ts` „KAN-33 AC1: the status and the size wait…”                                                                               |
| AC2       | 2, 3    | `quality.test.ts` „KAN-33 AC2: …”; `loading.e2e.ts` „KAN-33 AC2: …” (3 eset)                                                               |
| AC3       | 2, 3    | `quality.test.ts` „KAN-33 AC3, AC9: …”; `loading.e2e.ts` „KAN-33 AC3: a limit of 1024…”                                                    |
| AC4       | 3       | `loading.e2e.ts` „KAN-33 AC4: a supported level above…”                                                                                    |
| AC5       | 3       | `loading.e2e.ts` „KAN-33 AC5: a late result…”; mérés közbeni indításra a meglévő „AC10: starting during the probe keeps the manual choice” |
| AC6       | 3       | `loading.e2e.ts` „KAN-33 AC6: the keyboard starts…”, „KAN-33 AC6: touching starts…”                                                        |
| AC7       | 3       | `loading.e2e.ts` „KAN-33 AC7: choosing and showing sizes…”                                                                                 |
| AC8       | 4       | `device-detection.e2e.ts` „KAN-33 AC8, AC10: … shows only…” (3 eset), „…touching and resizing keep the keyboard guide”                     |
| AC9       | 2, 3    | `quality.test.ts` „KAN-33 AC3, AC9: …”; `loading.e2e.ts` „KAN-33 AC9: a limit of 2048…”                                                    |
| AC10      | 4       | `device-detection.e2e.ts` „KAN-33 AC8, AC10: …” (4 eset)                                                                                   |
| AC11      | 2, 4    | `quality.test.ts` „KAN-33 AC11: …”; `device-detection.e2e.ts` „KAN-33 AC11: the screen fits…” (2 eset)                                     |
| AC12      | 5       | `quality.test.ts` „KAN-33 AC12: …”; `docs.test.ts`; `lint`, `typecheck`, `format:check`, coverage                                          |

## Graphify queries

- 1. feladat: `graphify explain "startGame()"`, `graphify explain "openWithClock()"`
- 2. feladat: `graphify explain "supportedResolutions()"`
- 3. feladat: `graphify explain "chooseResolution()"`, `graphify explain "selectResolution()"`
- 4. feladat: `graphify path "main.ts" "deviceDetection.ts"`
- 5. feladat: `graphify query "graphics quality controls architecture browser tests"`
