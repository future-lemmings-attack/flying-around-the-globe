Spec: plan/spec/KAN-46/spec.md
Execution: inline (minden feladat a fő munkamenetben, sorban, egy átnézéssel a végén)

# KAN-46 megvalósítás: a vezérlés ellenőrzése több eszközön

## Hatáselemzés (graphify)

- `e2e/device-detection.e2e.ts`, `e2e/aircraft.e2e.ts`: **alacsony kockázat**, csak új
  tesztek és két bővített típus. A `startGame()` és az `emulate()` nem változik.
- `docs/controls.md`: **közepes kockázat.** A kézi próbák innen átkerülnek az új
  dokumentumba. A tartalmát négy Vitest-fájl ellenőrzi (`actionButtons`, `deviceDetection`,
  `quality`, `virtualJoystick`); a „real touchscreen laptop” kifejezésnek maradnia kell.
- `README.md`: az új dokumentum linkje kerül bele, mint a többié.
- `src/`: nem változik, god node-ot a munka nem érint.

## Szabályok

- Kódkeresés előtt `graphify query "<kérdés>"`, kódmódosítás után `graphify update .`.
- A `docs/` dokumentumai angolul készülnek.
- Ha egy teszt hibát talál a játékban, a javítás előtt a fejlesztő dönt.
- A jegyzőkönyvbe csak az ír eredményt, aki a próbát valódi eszközön elvégezte.
- Új függőség nem kell. Commit csak a fejlesztő kérésére.

## Mit ellenőriztem előre

A lenti tesztkódot a repón kívüli másolatban lefuttattam. Az AC1 öt profilja, az AC2 és az
AC3 a mostani kódon zöld, az AC6 piros, mert a dokumentum még nem létezik. A `tsc` és az
ESLint hibátlan. Egy profil öt indítása itt 27–39 másodperc volt. Utólag került bele a
`test.slow()`, mert a CI lassabb.

## Eredmény

- A négy érintett böngészős tesztfájl 84 tesztje, a 467 egységteszt, a lint és a
  típusellenőrzés sikeres. A játék forrása nem változott.
- A 3. feladat mind a hét rontását jelezte a teszt. Eltérés a tervtől: a „csak az érintési
  pontok száma dönt” rontást az érintőkijelzős laptop profilja kapja el, nem a sima laptopé,
  mert annak nincs érintési pontja.
- A 4. feladat (kézi próba, AC5) a fejlesztőre vár.

## 1. AC-tesztek — kész

Fájlok: `e2e/device-detection.e2e.ts`, `e2e/aircraft.e2e.ts`, `tests/docs.test.ts`.
Kritériumok: AC1, AC2, AC3, AC6.

Várt állapot a feladat után: AC6 piros, a többi zöld. A jegy meglévő működés ellenőrzését
kéri, ezért az eleve zöld teszteket a 3. feladat szándékos rontásokkal igazolja.

### `e2e/device-detection.e2e.ts`

A `DeviceState` típus a `controls`, a `flip`, a `maneuver` és a `smoke` mezővel bővül. Az
első, `on a laptop with a touchscreen` nevű blokk végére:

```ts
test("KAN-46 AC2: resizing and touching show no touch controls", async ({
  page,
}) => {
  await emulate(page, "laptop");
  await startGame(page);
  await flying(page);
  for (const [width, height] of [
    [390, 700],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height });
    // The places of the joystick and of the three buttons on a phone.
    for (const [x, y] of [
      [75, height - 75],
      ...[45, 111, 177].map((up) => [width - 45, height - up]),
    ]) {
      await page.touchscreen.tap(x, y);
      await expect(page.locator("#joystick")).toBeHidden();
      await expect(page.locator("#action-buttons")).toBeHidden();
    }
    const { controls, flip, maneuver, smoke } = (await state(page))!;
    expect(Object.values(controls)).toEqual([false, false, false, false]);
    expect({ flip, maneuver, smoke }).toEqual({
      ...{ flip: 0, maneuver: null, smoke: false },
    });
    expect(await scheme(page)).toBe("keyboard");
  }
});
```

A fájl végére:

```ts
// KAN-46: the same device gets the same controls, whatever graphics mode is saved.
const windows = devices["Desktop Chrome"].userAgent;
const profiles = [
  { name: "phone", expected: "joystick", device: devices["Pixel 7"] },
  { name: "tablet", expected: "joystick", device: devices["iPad Pro 11"] },
  {
    name: "laptop",
    expected: "keyboard",
    device: {
      userAgent: devices["Desktop Safari"].userAgent,
      viewport: { width: 1280, height: 800 },
    },
    platform: "MacIntel",
  },
  {
    name: "touchscreen laptop",
    expected: "keyboard",
    device: {
      userAgent: windows,
      viewport: { width: 1366, height: 768 },
      hasTouch: true,
    },
    // The emulated touchscreen would hide the mouse, so emulate() sets all signals.
    signals: "laptop",
  },
  {
    name: "desktop",
    expected: "keyboard",
    device: { userAgent: windows, viewport: { width: 1920, height: 1080 } },
    platform: "Win32",
  },
] as const;

for (const profile of profiles)
  test(`KAN-46 AC1: every start on a ${profile.name} chooses the ${profile.expected}`, async ({
    browser,
    baseURL,
  }) => {
    // Five starts; the slow rendering of the CI needs more time.
    test.slow();
    const { userAgent, viewport } = profile.device;
    const context = await browser.newContext({
      ...{ baseURL, userAgent, viewport },
      isMobile: "isMobile" in profile.device && profile.device.isMobile,
      hasTouch: "hasTouch" in profile.device && profile.device.hasTouch,
    });
    const page = await context.newPage();
    if ("signals" in profile) await emulate(page, profile.signals);
    if ("platform" in profile)
      await page.addInitScript((value) => {
        Object.defineProperty(navigator, "platform", { get: () => value });
      }, profile.platform);
    // The first start: nothing is saved, the player chooses.
    await startGame(page);
    await flying(page);
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
    const chosen: Record<string, string | undefined> = {
      nothing: await scheme(page),
    };
    for (const mode of ["auto", "1k", "2k", "4k"]) {
      await page.evaluate((value) => {
        localStorage.setItem("earth-quality", value);
      }, mode);
      await page.reload();
      // Nobody presses the start button.
      await flying(page);
      await expect(page.locator("#quality")).toBeHidden();
      chosen[mode] = await scheme(page);
    }
    const { expected } = profile;
    expect(chosen).toEqual({
      ...{ nothing: expected, auto: expected },
      ...{ "1k": expected, "2k": expected, "4k": expected },
    });
    await context.close();
  });
```

### `e2e/aircraft.e2e.ts`

Az `AircraftState` típus a `bank` és a `controls` mezővel bővül. A fájl végére:

```ts
test("KAN-46 AC3: W, S, A, D, F, E and G do what they did before", async ({
  page,
}) => {
  test.slow();
  await page.setViewportSize({ width: 640, height: 360 });
  await ready(page);
  const read = async () => (await state(page))!;
  const active = async () => {
    const { controls } = await read();
    return Object.keys(controls).filter((name) => controls[name]);
  };
  const cruise = (await read()).speed;

  // The held keys: each sets its own field, and only while it is down.
  for (const [key, control, value, reached] of [
    ["w", "accelerate", "speed", (speed: number) => speed > cruise * 1.1],
    ["s", "brake", "speed", (speed: number) => speed < cruise * 0.9],
    ["a", "left", "bank", (bank: number) => bank > 0.2],
    ["d", "right", "bank", (bank: number) => bank < -0.2],
  ] as const) {
    await page.keyboard.down(key);
    await expect.poll(active, key).toEqual([control]);
    await expect
      .poll(async () => reached((await read())[value]), key)
      .toBe(true);
    await page.keyboard.up(key);
    await expect.poll(active, key).toEqual([]);
  }

  // The keys that act once.
  for (const flip of [Math.PI, 0]) {
    await page.keyboard.press("f");
    await expect.poll(async () => (await read()).flip).toBeCloseTo(flip, 5);
  }
  for (const maneuver of ["loop", "roll"]) {
    await page.keyboard.press("e");
    await expect.poll(async () => (await read()).maneuver).toBe(maneuver);
    await expect.poll(async () => (await read()).maneuver).toBeNull();
  }
  for (const smoke of [true, false]) {
    await page.keyboard.press("g");
    await expect.poll(async () => (await read()).smoke).toBe(smoke);
  }
  expect(await active()).toEqual([]);
});
```

### `tests/docs.test.ts`

```ts
test("KAN-46 AC6: the device checks have their steps and a row for every case", () => {
  const text = read("docs/device-checks.md");
  for (const topic of [
    ...["npm run dev -- --mode smoke --host", "WSL", "__flightSmoke()"],
    ...[
      "navigator.userAgent",
      "navigator.platform",
      "navigator.maxTouchPoints",
    ],
    ...["(pointer: fine)", "(hover: hover)", "another application"],
  ])
    assert.ok(text.includes(topic), topic);
  const rows = text
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) =>
      line
        .split("|")
        .map((cell) => cell.trim())
        .slice(1, -1),
    );
  const head = rows.findIndex((cells) => cells[0] === "Date");
  assert.deepEqual(rows[head], [
    ...["Date", "Commit", "Device and system", "Browser", "Orientation"],
    ...["Saved mode", "Result", "Differences"],
  ]);
  const records = rows.slice(head + 2);
  for (const [device, orientation] of [
    ["phone", "portrait"],
    ["phone", "landscape"],
    ["tablet", "portrait"],
    ["tablet", "landscape"],
    ["touchscreen laptop", "landscape"],
  ]) {
    const record = records.find(
      (cells) => cells[2].includes(device) && cells[4] === orientation,
    );
    assert.ok(record, `${device}, ${orientation}`);
    assert.match(record[6], /^(not tested|pass|fail)$/);
    // Nobody may write a result without telling when and on what it was seen.
    if (record[6] !== "not tested")
      for (const cell of [0, 1, 3, 5]) assert.notEqual(record[cell], "");
  }
  for (const path of ["docs/controls.md", "docs/browser-tests.md"])
    assert.ok(read(path).includes("(device-checks.md"), path);
  assert.ok(read("README.md").includes("(docs/device-checks.md)"));
});
```

### Meglévő tesztek, amelyek az AC4-et bizonyítják

Az `e2e/mobile-controls.e2e.ts` tesztjei, változtatás nélkül:

- `AC6: other fingers do not disturb the turn`: a második ujj felengedése után a fordulás
  folytatódik.
- `AC3, AC4: one finger turns and accelerates until it is lifted`: az elengedés megszünteti.
- `AC5: visibilitychange stops the movement` és `AC5: blur stops the movement`: a háttérbe
  váltás megszünteti.

**Ellenőrzés:** `npx playwright test e2e/device-detection.e2e e2e/aircraft.e2e -g "KAN-46" --workers=4`,
`npx vitest run tests/docs.test.ts`, `npm run typecheck`, `npm run lint`.

## 2. Jegyzőkönyv és dokumentáció — kész

Fájlok: új `docs/device-checks.md`; `docs/controls.md`, `docs/browser-tests.md`, `README.md`.
Kritériumok: AC5 (előkészítés), AC6.

- `docs/device-checks.md`:
  - a játék megnyitása smoke módban a helyi hálózaton (`npm run dev -- --mode smoke --host`),
    és hogy a szerver ilyenkor a hálózat minden gépéről elérhető, ezért a próba után le kell
    állítani. WSL alatt a cím kívülről csak a Windows beállítása után érhető el; ehhez a
    `docs/performance.md` meglévő leírására hivatkozik;
  - a telefon és a tablet lépései: a `docs/controls.md` mostani hét pontja, az
    alkalmazásváltás és mindkét tájolás;
  - az érintőkijelzős laptop lépései, mind a négy mentett móddal;
  - mit kell feljegyezni hibás eszközválasztásnál;
  - a jegyzőkönyv öt sora „not tested” eredménnyel, és hogy személyes adat vagy
    eszközazonosító nem kerülhet bele.
- `docs/controls.md`: a kézi lépések helyén rövid összefoglaló és hivatkozás.
- `docs/browser-tests.md`: a fájltáblázat két sora frissül, és hivatkozik a kézi próbára.
- `README.md`: az új dokumentum a listába kerül.

**Teszt:** `KAN-46 AC6` zöld. **Ellenőrzés:**
`npx vitest run tests/docs.test.ts tests/actionButtons.test.ts tests/deviceDetection.test.ts tests/quality.test.ts tests/virtualJoystick.test.ts`,
`npx prettier --check docs README.md`.

## 3. Az eleve zöld tesztek igazolása és végső ellenőrzés — kész

Kritériumok: AC1–AC4, AC6. A rontások a repón kívüli másolatban futnak, egyenként.
Mindegyiknél a megadott tesztnek pirosnak kell lennie:

| Rontás                                           | Teszt         |
| ------------------------------------------------ | ------------- |
| mentett módnál a vezérlés mindig billentyűzet    | AC1, telefon  |
| az érintési pontok száma egyedül dönt            | AC1, laptop   |
| egy érintés megjeleníti a joystickot             | AC2           |
| az A és a D felcserélve                          | AC3           |
| a G ugyanazt teszi, mint az E                    | AC3           |
| a joystick bármelyik ujj felengedésére visszaáll | AC4 (meglévő) |
| a joystick a háttérbe váltásra nem áll vissza    | AC4 (meglévő) |

Utána:

- `npx playwright test e2e/device-detection.e2e e2e/aircraft.e2e e2e/mobile-controls.e2e e2e/compass.e2e --workers=4`
- `npm test`, `npm run lint`, `npm run typecheck`, `npx prettier --check` a módosított fájlokra
- `graphify update .`
- Jelentés: minden AC a tesztjével és az eredményével. Az AC5 „nem ellenőrzött”.

## 4. Kézi próba (a fejlesztő feladata)

Kritérium: AC5. Az agent nem végezheti el. A fejlesztő a `docs/device-checks.md` lépéseit
követi egy valódi telefonon, egy valódi tableten és egy érintőkijelzős laptopon, majd kitölti
az öt sort. A jegy ezzel zárható le. Hiba esetén külön javítás készül.

**Teszt:** a jegyzőkönyv öt sora „pass”. A `KAN-46 AC6` teszt ellenőrzi, hogy eredmény mellett
a dátum, a commit, a böngésző és a mentett mód sem hiányzik.

## Lefedettség

| AC  | Feladat | Teszt                                                                     |
| --- | ------- | ------------------------------------------------------------------------- |
| AC1 | 1, 3    | `KAN-46 AC1: every start on a … chooses the …` (5 profil)                 |
| AC2 | 1, 3    | `KAN-46 AC2: resizing and touching show no touch controls`                |
| AC3 | 1, 3    | `KAN-46 AC3: W, S, A, D, F, E and G do what they did before`              |
| AC4 | 1, 3    | `mobile-controls.e2e.ts`: a fent felsorolt négy meglévő teszt             |
| AC5 | 2, 4    | kézi próba, a jegyzőkönyv öt sora                                         |
| AC6 | 1, 2, 3 | `KAN-46 AC6: the device checks have their steps and a row for every case` |

## Graphify queries

- 1. feladat: `graphify explain "emulate()"`,
     `graphify query "keyboard W S A D F E G flight controls browser test"`
- 2. feladat: `graphify explain "controls.md"`
- 3. feladat: `graphify query "device detection saved graphics mode control scheme regression test"`,
     `graphify explain "createInput()"`
