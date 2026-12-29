Spec: plan/spec/KAN-45/spec.md
Execution: inline (minden feladat a fő munkamenetben, sorban, egy átnézéssel a végén)

# KAN-45 megvalósítás: mobilvezérlők a betöltés után, mobilos HUD

## Hatáselemzés (graphify)

- `src/style.css`: **közepes kockázat.** Az egyetlen módosuló játékfájl. A `#compass`, a
  `#speed`, a `#change-quality`, a `#guide` és az `#arrival` helyét az `aircraft`, a
  `compass`, a `destination`, a `device-detection`, a `guide`, a `loading` és a
  `mobile-controls` böngészős tesztjei érintik.
- `src/main.ts`, `start()`: **magas kockázatú** god node, ezért nem nyúlunk hozzá, amíg egy
  teszt hibát nem mutat. Ez hívja a `createJoystick()` és a `createActionButtons()`
  függvényt.
- `startGame()`: sok böngészős teszt használja, nem változik.

## Szabályok

- Kódkeresés előtt `graphify query "<kérdés>"`, kódmódosítás után `graphify update .`.
- Az új CSS-szabályok magyar kommentet kapnak a KAN-45 számmal, mint a fájl többi része. A
  `docs/` dokumentumai angolul készülnek.
- Új függőség nem kell. Commit csak a fejlesztő kérésére.

## Mit ellenőriztem előre

A lenti tesztkód a repón kívüli másolatban átment a `tsc`, az ESLint és a Prettier
ellenőrzésén. Az AC9 tesztje ott a várt módon piros. **A böngészős teszteket nem futtattam**,
mert a gépen hiányzik a Chromium `libnspr4.so` könyvtára. A piros és zöld állapotuk alább
ezért várakozás, nem mérés.

## Eredmény

- Az alapmérésben a 156 meglévő tesztből kettő időtúllépéssel hibázott 7 szálon. A végső
  futtatásban, 4 szálon, mind a 174 teszt zöld.
- Az AC3 három alacsony mérete a várt okból volt piros. Az AC8 740×280-ban eleve zöld volt,
  568×232-ben a célválasztó panel hibája miatt volt piros.
- Az AC1 teszt szigorodott: páratlan számú F és G lenyomás, hogy ne oltsák ki egymást.
- A 4. feladat mind a hat rontását jelezte a megadott teszt.
- Valódi telefonon még nem volt kézi próba.

## 0. Előfeltétel — kész

A fejlesztő telepíti a Chromium rendszerkönyvtárait (rendszergazdai jog kell):
`npx playwright install-deps chromium`. Utána alapmérés a mostani kódon:
`npx playwright test compass aircraft guide destination device-detection mobile-controls loading`.
Ami már itt is hibás, azt a végső jelentés külön jelzi.

## 1. AC-tesztek — kész

Fájlok: `e2e/mobile-controls.e2e.ts`, `e2e/device-detection.e2e.ts`, `e2e/guide.e2e.ts`,
`tests/actionButtons.test.ts`. Kritériumok: AC1–AC9.

Várt állapot a feladat után:

| Teszt                          | Várt állapot | Ok                                           |
| ------------------------------ | ------------ | -------------------------------------------- |
| AC3: 740×280, 667×260, 568×232 | piros        | az iránytű a „Change quality” gombot fedi    |
| AC3: a többi öt méret          | zöld         | a mostani elrendezés elfér                   |
| AC8: 740×280, 568×232          | mérendő      | a célnyíl a géppel vagy a gombokkal ütközhet |
| AC9                            | piros        | a dokumentáció még nem írja le               |
| AC1, AC2, AC4, AC5, AC6, AC7   | zöld         | a KAN-43 és a KAN-44 már megvalósította      |

Az eleve zöld teszteket a 4. feladat szándékos rontásokkal igazolja. Ha valamelyik mégis
piros, az valódi hiba: a javítása előtt a fejlesztő tájékoztatást kap.

### `e2e/mobile-controls.e2e.ts`

Az érintőkijelzős laptop meglévő `beforeEach` blokkjának tartalma közös függvénybe kerül az
első teszt elé, és a `beforeEach` ezt hívja:

```ts
/** Makes the browser report a mouse, which the emulated touchscreen would hide. */
const reportMouse = (page: Page) =>
  page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query) => {
      const list = original(query);
      if (/pointer|hover/.test(query))
        Object.defineProperty(list, "matches", {
          value: /fine|hover: hover/.test(query),
        });
      return list;
    };
  });
```

A fájl végére:

```ts
// --- KAN-45: from the start to the flight, and the instruments on low screens ---

/** The places of the joystick and of the three buttons on the 320×568 screen. */
const FUTURE_PLACES = [
  [74, 494],
  [278, 414],
  [278, 470],
  [278, 526],
] as const;

/** Holds the Earth back and opens the quality screen. Returns the release function. */
async function openHeld(page: Page) {
  const release = await holdEarth(page);
  await page.goto("/");
  await expect(page.locator("#quality")).toBeVisible();
  return release;
}
/** Starts the flight with 1K and waits for the loading screen. */
async function startLoading(page: Page) {
  await page.getByRole("radio", { name: /– 1K/ }).check();
  await page.getByRole("button", { name: "Start flight" }).click();
  await expect(page.locator("#loading")).toBeVisible();
}

test("KAN-45 AC1: nothing controls the plane before the first frame", async ({
  page,
}) => {
  const release = await openHeld(page);
  const touch = await touchscreen(page);
  const tryEverything = async () => {
    await expect(joystick(page)).toBeHidden();
    await expect(page.locator("#action-buttons")).toBeHidden();
    for (const key of ["a", "w", "f", "e", "g"]) await page.keyboard.press(key);
    for (const [x, y] of FUTURE_PLACES) {
      await touch.press(1, x, y);
      // Unlike lifting, this cannot click on the quality screen.
      await touch.cancel();
    }
  };
  await tryEverything();
  await startLoading(page);
  await tryEverything();
  // An odd number of presses, because two of them would cancel each other.
  for (const key of ["f", "g"]) await page.keyboard.press(key);
  // This finger is still down when the joystick appears under it.
  const [[x, y]] = FUTURE_PLACES;
  await touch.press(1, x, y);
  release();
  await expect(joystick(page)).toBeVisible();
  await touch.move(1, x - 40, y);
  await expect.poll(async () => (await state(page))!.frames).toBeGreaterThan(2);
  await expectControls(page);
  const { flip: turned, maneuver: stunt, smoke: on } = (await state(page))!;
  expect({ turned, stunt, on }).toEqual({ turned: 0, stunt: null, on: false });
  // The places are right: a new touch steers there.
  await touch.lift(1);
  await touch.press(2, x - 40, y);
  await expectControls(page, "left");
});

for (const name of ["Pixel 7", "iPad Pro 11"])
  test(`KAN-45 AC2: the controls appear on both sides on ${name}`, async ({
    browser,
    baseURL,
  }) => {
    const device = devices[name];
    const page = await browser.newPage({
      ...{ baseURL, userAgent: device.userAgent, viewport: device.viewport },
      ...{ isMobile: device.isMobile, hasTouch: device.hasTouch },
    });
    const release = await openHeld(page);
    await startLoading(page);
    await expect(joystick(page)).toBeHidden();
    release();
    await expect(joystick(page)).toBeVisible();
    expect((await state(page))!.frames).toBeGreaterThan(0);
    const middle = (await page.evaluate(() => innerWidth)) / 2;
    const { x, radius } = await circle(page);
    expect(x + radius).toBeLessThan(middle);
    await expect(page.locator("#action-buttons [data-key]")).toHaveCount(3);
    for (const key of KEYS) {
      const button = await box(page, buttonSelector(key));
      expect(button.x, key).toBeGreaterThan(middle);
    }
    await page.close();
  });

for (const [width, height] of [
  [320, 568],
  [568, 320],
  [844, 340],
  [740, 280],
  [667, 260],
  [568, 232],
  [834, 1194],
  [1194, 834],
])
  test(`KAN-45 AC3: nothing is covered on ${width}×${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await fly(page);
    // The plane flies in the middle of the picture.
    const half = Math.min(width, height) * 0.15;
    const areas = [
      {
        ...{ label: "plane", x: width / 2 - half, y: height / 2 - half },
        ...{ width: 2 * half, height: 2 * half },
      },
    ];
    for (const label of [
      ...["#compass", "#joystick", "#speed"],
      ...["#change-quality", "#destination-open"],
      ...KEYS.map(buttonSelector),
    ])
      areas.push({ label, ...(await box(page, label)) });
    // Soft, so that one run lists every wrong pair.
    for (const [index, one] of areas.entries()) {
      expect.soft(one.x, one.label).toBeGreaterThanOrEqual(0);
      expect.soft(one.y, one.label).toBeGreaterThanOrEqual(0);
      expect.soft(one.x + one.width, one.label).toBeLessThanOrEqual(width);
      expect.soft(one.y + one.height, one.label).toBeLessThanOrEqual(height);
      for (const other of areas.slice(index + 1)) {
        const apart =
          one.x + one.width <= other.x ||
          other.x + other.width <= one.x ||
          one.y + one.height <= other.y ||
          other.y + other.height <= one.y;
        expect.soft(apart, `${one.label}, ${other.label}`).toBe(true);
      }
    }
    const compass = await box(page, "#compass");
    const top = await box(page, buttonSelector("KeyF"));
    expect(compass.y + compass.height).toBeLessThanOrEqual(top.y);
    for (const key of KEYS) {
      const button = await box(page, buttonSelector(key));
      expect(button.width, key).toBeGreaterThanOrEqual(48);
    }
  });

test("KAN-45 AC4: the smoke goes on and off during a turn", async ({
  page,
}) => {
  await fly(page);
  const { x, y, radius } = await circle(page);
  const button = await center(page, "KeyG");
  const touch = await touchscreen(page);
  await touch.press(1, x - radius * 0.8, y);
  await expectControls(page, "left");
  for (const on of [true, false]) {
    await touch.press(2, button.x, button.y);
    expect(await smoke(page)).toBe(on);
    await expectControls(page, "left");
    await touch.lift(2);
    expect(await smoke(page)).toBe(on);
    await expectControls(page, "left");
  }
});

for (const hasTouch of [false, true])
  test.describe(`on a low ${hasTouch ? "touchscreen laptop" : "desktop"} window`, () => {
    test.use({
      ...{ userAgent: devices["Desktop Chrome"].userAgent, isMobile: false },
      ...{ hasTouch, viewport: { width: 740, height: 280 } },
    });

    test("KAN-45 AC5: there are no touch controls and the instruments stay", async ({
      page,
    }) => {
      await reportMouse(page);
      await fly(page);
      expect((await state(page))!.controlScheme).toBe("keyboard");
      await expect(joystick(page)).toBeHidden();
      await expect(page.locator("#action-buttons")).toBeHidden();
      const offset = 280 * 0.055;
      const compass = await box(page, "#compass");
      expect(740 - compass.x - compass.width).toBeCloseTo(offset, 0);
      expect(280 - compass.y - compass.height).toBeCloseTo(offset, 0);
      const speed = await box(page, "#speed");
      expect(speed.x).toBeCloseTo(offset, 0);
      expect(Math.abs(speed.y + speed.height / 2 - 140)).toBeLessThan(1);
      const quality = await box(page, "#change-quality");
      expect(740 - quality.x - quality.width).toBeCloseTo(16, 0);
      expect(quality.y).toBeCloseTo(16, 0);
    });
  });

test("KAN-45 AC7: turning the phone with two fingers down leaves nothing stuck", async ({
  page,
}) => {
  await fly(page);
  const touch = await touchscreen(page);
  let on = false;
  for (const [width, height] of [
    [568, 320],
    [320, 568],
  ]) {
    const { x, y, radius } = await circle(page);
    const button = await center(page, "KeyG");
    await touch.press(1, x - radius * 0.8, y);
    await touch.press(2, button.x, button.y);
    on = !on;
    await expectControls(page, "left");
    expect(await smoke(page)).toBe(on);

    await page.setViewportSize({ width, height });
    await expect
      .poll(() => page.evaluate(() => [innerWidth, innerHeight]))
      .toEqual([width, height]);
    const { frames } = (await state(page))!;
    await expect
      .poll(async () => (await state(page))!.frames)
      .toBeGreaterThan(frames + 1);
    expect(await smoke(page)).toBe(on);

    // The browser may have cancelled the fingers; then there is nothing to lift.
    for (const id of [2, 1])
      await touch.lift(id).catch(() => touch.cancel().catch(() => {}));
    await expectControls(page);
    expect(await pressedButtons(page)).toEqual([]);
    expect(await smoke(page)).toBe(on);

    // Both work at their new places.
    const moved = await circle(page);
    const { x: smokeX, y: smokeY } = await center(page, "KeyG");
    await touch.press(3, moved.x + moved.radius * 0.8, moved.y);
    await expectControls(page, "right");
    await touch.press(4, smokeX, smokeY);
    on = !on;
    expect(await smoke(page)).toBe(on);
    await touch.lift(4);
    await touch.lift(3);
    await expectControls(page);
  }
});
```

### `e2e/device-detection.e2e.ts`

Az első, `on a laptop with a touchscreen` nevű blokk végére:

```ts
test("KAN-45 AC6: every control of the quality screen works by touch", async ({
  page,
}) => {
  await emulate(page, "laptop");
  await page.goto("/");
  const start = page.getByRole("button", { name: "Start flight" });
  await expect(start).toBeEnabled();
  // 1K is the last one, because it starts the fastest.
  for (const name of [/– 4K/, /– 2K/, /Automatic/, /– 1K/]) {
    const level = page.getByRole("radio", { name });
    if (await level.isDisabled()) continue;
    await level.tap();
    await expect(level).toBeChecked();
  }
  const remember = page.getByLabel("Remember my choice");
  await remember.tap();
  await expect(remember).toBeChecked();
  await remember.tap();
  await expect(remember).not.toBeChecked();
  await start.tap();
  await flying(page);
  expect((await state(page))!.resolution).toBe("1k");
  expect(await scheme(page)).toBe("keyboard");
  await expect(page.locator("#joystick")).toBeHidden();
  await expect(page.locator("#action-buttons")).toBeHidden();
});
```

### `e2e/guide.e2e.ts` (AC8)

A meglévő `AC9: the arrow and its label cover nothing` teszt pontosan azt ellenőrzi, amit a
KAN-45 AC8 kér: a célnyíl az ablakban van, a távolság nincs levágva, semmit sem fed, és a
törlőgomb koppintásra működik. Ezért csak a méretlistája bővül:

```ts
  // KAN-45 AC8: low landscape windows.
  [740, 280, true],
  [568, 232, true],
```

### `tests/actionButtons.test.ts`

```ts
test("KAN-45 AC9: the documents describe the low landscape layout", () => {
  for (const path of ["docs/controls.md", "docs/compass.md"]) {
    const text = read(path);
    for (const topic of ["low landscape", "320", "568×232"])
      assert.ok(text.includes(topic), `${path}: ${topic}`);
  }
});
```

**Ellenőrzés:** `npx playwright test mobile-controls device-detection guide -g "KAN-45|740 x 280|568 x 232"`,
`npx vitest run tests/actionButtons.test.ts`, `npm run typecheck`, `npm run lint`.

## 2. Alacsony fekvő nézet — kész

Fájl: `src/style.css`. Kritériumok: AC3, AC5, AC8. Közepes kockázat.

- Új médiaszabály legalább 560 képpont széles és 320 képpontnál alacsonyabb ablakra. Minden
  szabálya a meglévő feltétellel él: a funkciógombok látszanak.
- A „Change quality” gomb balra kerül, a „Destination” gomb mellé, azonos magasságban. A
  helye rögzített érték, így rejtett „Destination” mellett sem mozdul el.
- A sebességmérő a joystick mellé kerül, alulra, és elveszti a függőleges középre igazítást.
- A célnyíl és a megérkezés üzenete jobbra, közvetlenül a gomboszlop mellé igazodik. A
  szélessége legfeljebb a gép jobb széléig ér, így a géppel akkor sem ütközik, ha lelóg a
  magasságáig.
- Az iránytű, a gombok és a joystick szabályai nem változnak. A gombok mérete és a
  joystick mérete közös CSS-értékből jön, nem ismételt számból.
- A célválasztó panel egésze görgethető, mert a listának 568×232-es ablakban nem marad hely.
  A megvalósítás közben, a fejlesztő döntése alapján került be.
- Először a tényleges dobozméreteket kell megmérni. Ha a határ nem 320 képpont, a
  specifikáció és a dokumentáció is ezt a számot kapja.

**Tesztek:** az AC3 mind a nyolc mérete, az AC5 mindkét változata és az AC8 két mérete zöld.
Külön egységteszt nem kell, mert JavaScript nem változik.

**Ellenőrzés:** `npx playwright test mobile-controls guide compass aircraft destination loading`,
`npx prettier --check src/style.css`, majd `graphify update .`.

## 3. Dokumentáció — kész

Fájlok: `docs/controls.md`, `docs/compass.md`. Kritérium: AC9.

- `docs/controls.md`: új rész „The low landscape layout” címmel: mikor érvényes, melyik elem
  hová kerül, miért nem kisebbek a gombok, és hogy 568×232 a legkisebb támogatott méret. A
  kézi próbák listájába bekerül a telefon elforgatása két lent lévő ujjal, és a fekvő nézet
  látható böngészősávval.
- `docs/compass.md`: az elhelyezésnél rövid leírás és hivatkozás erre a részre.

**Teszt:** `KAN-45 AC9` zöld. **Ellenőrzés:** `npx vitest run tests/actionButtons.test.ts`,
`npx prettier --check docs plan`.

## 4. Az eleve zöld tesztek igazolása és végső ellenőrzés — kész

Kritériumok: AC1–AC9.

Ideiglenes rontások, egyenként, visszavonással. Mindegyiknél a megadott tesztnek pirosnak
kell lennie:

| Rontás                                                                    | Teszt |
| ------------------------------------------------------------------------- | ----- |
| a `start()` már a választó előtt létrehozza a billentyűzet kezelőjét      | AC1   |
| a gombok a joystick módban sem jelennek meg                               | AC2   |
| a füst gombjának lenyomása törli a `Controls` mezőit                      | AC4   |
| az új CSS-szabályok feltétele elmarad, így billentyűzetes módban is élnek | AC5   |
| a „Remember my choice” nem fogad mutatóeseményt                           | AC6   |
| a gomb a felengedéskor is lefuttatja a műveletet                          | AC7   |

A végén `git diff` igazolja, hogy egyik rontás sem maradt a kódban. Utána:

- `npx playwright test compass aircraft guide destination device-detection mobile-controls loading`
- `npm test`, `npm run lint`, `npm run format:check`, `npm run build`
- `graphify update .`
- Jelentés: minden AC a tesztjével és az eredményével. A valódi telefonon végzett kézi próba
  a fejlesztőé, addig „nem ellenőrzött”.

## Lefedettség

| AC  | Feladat | Teszt                                                             |
| --- | ------- | ----------------------------------------------------------------- |
| AC1 | 1, 4    | `KAN-45 AC1: nothing controls the plane before the first frame`   |
| AC2 | 1, 4    | `KAN-45 AC2: the controls appear on both sides on …` (2 eszköz)   |
| AC3 | 1, 2    | `KAN-45 AC3: nothing is covered on …` (8 méret)                   |
| AC4 | 1, 4    | `KAN-45 AC4: the smoke goes on and off during a turn`             |
| AC5 | 1, 2, 4 | `KAN-45 AC5: there are no touch controls and …` (2 változat)      |
| AC6 | 1, 4    | `KAN-45 AC6: every control of the quality screen works by touch`  |
| AC7 | 1, 4    | `KAN-45 AC7: turning the phone with two fingers down …`           |
| AC8 | 1, 2    | `guide.e2e.ts`: `740 x 280` és `568 x 232`                        |
| AC9 | 1, 3, 4 | `KAN-45 AC9: the documents describe …`, valamint a végső futtatás |

## Graphify queries

- 1. feladat: `graphify explain "touchscreen()"`, `graphify explain "holdEarth()"`
- 2. feladat: `graphify query "compass speedometer HUD layout orientation device mode"`,
     `graphify query "destination panel river switch HUD overlap action buttons compass"`
- 3. feladat: `graphify explain "Compass HUD"`, `graphify explain "createActionButtons()"`
- 4. feladat: `graphify path "src/main.ts" "createActionButtons()"`,
     `graphify path "src/main.ts" "createJoystick()"`
