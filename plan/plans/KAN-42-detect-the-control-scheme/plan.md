Spec: plan/spec/KAN-42-detect-the-control-scheme/spec.md
Execution: inline (minden feladat a fő munkamenetben, sorban, egy átnézéssel a végén)

# KAN-42 megvalósítás: Detect the Control Scheme

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`: **magas kockázat**, mert god node. A változás kicsi: egy
  állandó a `selectResolution()` hívása előtt és egy új mező a `__flightSmoke()`
  eredményében. A képkockaciklus nem változik.
- `src/input.ts`, `createInput()` és `src/qualityScreen.ts`: nem változik.
- `vitest.config.ts`: **közepes kockázat.** A 100%-os sorlefedettség az új modulra is
  érvényes lesz, a jeleket kiolvasó függvényre is.
- Meglévő böngészős tesztek: nem változnak, a `startGame()` segédfüggvényt az új tesztek
  is használják.

## Szabályok

- Kódkeresés előtt `graphify query "<kérdés>"`, kódmódosítás után `graphify update .`.
- Előbb a teszt (piros), utána a kód (zöld). Új fájlhoz és függvényhez angol komment:
  cél, bemenet, visszatérési érték.
- A `docs/` mappa dokumentumai angolul készülnek.
- Új függőség nem kell. Commit csak a fejlesztő kérésére.

## Kísérlettel igazolt tények

A lenti tesztkódot a repón kívüli másolatban, eldobható próbamegvalósítással
kipróbáltam:

- A mostani kódon mind a 25 új Vitest-teszt és a 8 új böngészős teszt piros.
- A próbamegvalósítással mind a 49 böngészős teszt zöld, a meglévő 41 is. A 25
  Vitest-tesztből 24 zöld; az AC7 piros maradt, mert a dokumentáció még nem létezik.
- Tíz szándékosan elrontott változatot is kipróbáltam, a tesztek mindet jelezték: hét
  hiányzó vagy hibás döntési szabályt, valamint a menet közben újraértékelt, az indítások
  között megjegyzett és az ablak szélességétől függő módot.

## Rögzített interfészek

A tesztek ezekre a nevekre építenek:

| Hely                              | Név                             | Bemenet és eredmény                                                                                                                       |
| --------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `src/controls/deviceDetection.ts` | `detectControlScheme(signals)`  | `joystick` vagy `keyboard`. A jelek: `userAgent`, `platform`, `maxTouchPoints`, `finePointer`, `coarsePointer`, `hover`, `anyFinePointer` |
| `src/controls/deviceDetection.ts` | `readInputSignals()`            | a böngésző pillanatnyi jelei a fenti alakban                                                                                              |
| smoke mód                         | `__flightSmoke().controlScheme` | az indításkor felismert mód                                                                                                               |

A böngészős tesztek a media query-ket pontosan `(pointer: fine)`, `(pointer: coarse)`,
`(hover: hover)` és `(any-pointer: fine)` alakban várják.

## 1. AC-tesztek — kész

**Fájlok:** új `tests/deviceDetection.test.ts` és `e2e/device-detection.e2e.ts`.

**Változás:** a lenti tesztkód bekerül.

**Kritériumok:** AC1–AC7.

**Várt eredmény:** 25 piros Vitest-teszt és 8 piros böngészős teszt, mert a modul, a
`controlScheme` mező és a dokumentum hiányzik. A `typecheck` a 2. feladatig hibát jelez a
hiányzó modulra.

**Ellenőrzés:** `npx vitest run tests/deviceDetection.test.ts`,
`npx playwright test e2e/device-detection.e2e.ts`, `npx eslint tests e2e`,
`npx prettier --check tests e2e`.

### `tests/deviceDetection.test.ts`

````ts
// Tests of the control scheme detection in src/controls/deviceDetection.ts, with the
// signals that real browsers report.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";

/** Imported on demand, so that every test fails on its own while it is missing. */
const detection = () => import("../src/controls/deviceDetection.ts");

const agents = {
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  ipad: "Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1",
  androidPhone:
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
  androidTablet:
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
  linux:
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  chromeOs:
    "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  windows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0",
};
const phone = { userAgent: agents.androidPhone, platform: "Linux armv81" };
const windows = { userAgent: agents.windows, platform: "Win32" };
const mac = { userAgent: agents.mac, platform: "MacIntel" };
const linux = { userAgent: agents.linux, platform: "Linux x86_64" };
const chromeOs = { userAgent: agents.chromeOs, platform: "Linux x86_64" };

/** Only a finger is available. */
const touch = {
  maxTouchPoints: 5,
  finePointer: false,
  coarsePointer: true,
  hover: false,
  anyFinePointer: false,
};
/** A mouse or a touchpad is the main input. */
const mouse = {
  maxTouchPoints: 0,
  finePointer: true,
  coarsePointer: false,
  hover: true,
  anyFinePointer: true,
};
/** A laptop with a touchscreen. */
const hybrid = { ...mouse, maxTouchPoints: 10 };

test.each([
  ["iPhone", { ...touch, userAgent: agents.iphone, platform: "iPhone" }],
  ["Android phone", { ...touch, ...phone }],
  ["Android tablet", { ...touch, ...phone, userAgent: agents.androidTablet }],
  ["iPad", { ...touch, userAgent: agents.ipad, platform: "iPad" }],
  ["iPad that looks like a Mac", { ...touch, ...mac }],
  ["Android tablet in desktop mode", { ...touch, ...linux }],
])("AC1: %s starts with the joystick", async (_name, signals) => {
  const { detectControlScheme } = await detection();
  assert.equal(detectControlScheme(signals), "joystick");
});

test.each([
  ["Windows desktop", { ...mouse, ...windows }],
  ["Mac", { ...mouse, ...mac }],
  ["Linux desktop", { ...mouse, ...linux }],
  ["Windows laptop with a touchscreen", { ...hybrid, ...windows }],
  ["Linux laptop with a touchscreen", { ...hybrid, ...linux }],
  ["ChromeOS laptop with a touchscreen", { ...hybrid, ...chromeOs }],
  ["Windows laptop that reports only touch", { ...touch, ...windows }],
])("AC2: %s starts with the keyboard", async (_name, signals) => {
  const { detectControlScheme } = await detection();
  assert.equal(detectControlScheme(signals), "keyboard");
});

test.each([
  ["Android with a mouse", { ...hybrid, ...phone }, "keyboard"],
  ["phone that reports hover", { ...touch, ...phone, hover: true }, "joystick"],
  [
    "phone with a stylus but no hover",
    { ...touch, ...phone, finePointer: true, anyFinePointer: true },
    "joystick",
  ],
  [
    "mobile name without touch",
    { ...touch, ...phone, maxTouchPoints: 0 },
    "keyboard",
  ],
  [
    "Mac with one touch point",
    { ...touch, ...mac, maxTouchPoints: 1 },
    "keyboard",
  ],
  [
    "Linux with a fine pointer besides touch",
    { ...touch, ...linux, anyFinePointer: true },
    "keyboard",
  ],
  [
    "Linux with touch and hover",
    { ...touch, ...linux, hover: true },
    "keyboard",
  ],
  [
    "Linux without a coarse pointer",
    { ...touch, ...linux, coarsePointer: false },
    "keyboard",
  ],
  ["ChromeOS tablet", { ...touch, ...chromeOs }, "keyboard"],
  ["Windows tablet", { ...touch, ...windows }, "keyboard"],
  [
    "no signals at all",
    {
      userAgent: "",
      platform: "",
      maxTouchPoints: 0,
      finePointer: false,
      coarsePointer: false,
      hover: false,
      anyFinePointer: false,
    },
    "keyboard",
  ],
])("AC5: %s", async (_name, signals, expected) => {
  const { detectControlScheme } = await detection();
  assert.equal(detectControlScheme(signals), expected);
});

test("AC7: the controls document covers the detection", () => {
  const read = (path: string) =>
    readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const text = read("docs/controls.md");
  for (const topic of [
    ...["src/controls/deviceDetection.ts", "detectControlScheme("],
    ...["maxTouchPoints", "userAgent", "pointer: fine", "pointer: coarse"],
    ...["hover: hover", "any-pointer: fine", "Windows", "ChromeOS", "iPad"],
    ...["controlScheme", "Firefox", "reload", "real touchscreen laptop"],
  ])
    assert.ok(text.includes(topic), topic);
  const prose = text.replace(/```[\s\S]*?```|`[^`]*`/g, "");
  assert.doesNotMatch(prose, /[áéíóöőúüű]/i);
  const module = "src/controls/deviceDetection.ts";
  for (const path of ["vitest.config.ts", "docs/architecture.md"])
    assert.ok(read(path).includes(module), path);
  assert.ok(read("README.md").includes("(docs/controls.md)"));
  assert.ok(
    read("docs/browser-tests.md").includes("e2e/device-detection.e2e.ts"),
  );
});
````

### `e2e/device-detection.e2e.ts`

```ts
// The control scheme that the running game chooses on phones, tablets and laptops.
import { devices, expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

interface DeviceState {
  controlScheme: string;
  resolution: string;
  frames: number;
  bank: number;
}
const state = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as { __flightSmoke?: () => DeviceState }
      ).__flightSmoke?.() ?? null,
  );
const scheme = async (page: Page) => (await state(page))?.controlScheme;
/** Waits until the game draws, so the detection is certainly over. */
const flying = (page: Page) =>
  expect.poll(async () => (await state(page))?.frames ?? 0).toBeGreaterThan(1);

type Device = "phone" | "laptop";

/**
 * Makes the browser report the signals of a phone or of a laptop with a touchscreen.
 * Input: the page before it is opened, and the device until setDevice() changes it.
 */
async function emulate(page: Page, device: Device) {
  await page.addInitScript((initial) => {
    const signals = {
      phone: {
        userAgent: "Mozilla/5.0 (Linux; Android 10; K) Chrome/140.0.0.0 Mobile",
        platform: "Linux armv81",
        maxTouchPoints: 5,
        matching: [
          "(pointer: coarse)",
          "(any-pointer: coarse)",
          "(hover: none)",
        ],
      },
      laptop: {
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0.0.0",
        platform: "Win32",
        maxTouchPoints: 10,
        matching: [
          ...["(pointer: fine)", "(any-pointer: fine)", "(hover: hover)"],
          "(any-pointer: coarse)",
        ],
      },
    };
    const current = () =>
      signals[(sessionStorage.getItem("device") ?? initial) as Device];
    for (const name of ["userAgent", "platform", "maxTouchPoints"] as const)
      Object.defineProperty(navigator, name, { get: () => current()[name] });
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query) => {
      const list = original(query);
      if (/pointer|hover/.test(query))
        Object.defineProperty(list, "matches", {
          get: () => current().matching.includes(query),
        });
      return list;
    };
  }, device);
}
/** Changes the signals of an open page; they survive a reload. */
const setDevice = (page: Page, device: Device) =>
  page.evaluate((name) => {
    sessionStorage.setItem("device", name);
    window.dispatchEvent(new Event("resize"));
  }, device);

for (const name of ["iPhone 13", "Pixel 7", "iPad Pro 11"])
  test(`AC1: the game chooses the joystick on ${name}`, async ({
    browser,
    baseURL,
  }) => {
    // Playwright emulates the browser name, the touchscreen and the media queries.
    const { userAgent, viewport, isMobile, hasTouch } = devices[name];
    const page = await browser.newPage({
      ...{ baseURL, userAgent, viewport, isMobile, hasTouch },
    });
    await startGame(page);
    await flying(page);
    expect(await scheme(page)).toBe("joystick");
    await page.close();
  });

test.describe("on a laptop with a touchscreen", () => {
  test.use({ viewport: { width: 1280, height: 720 }, hasTouch: true });

  test("AC2, AC3: resizing and touching keep the keyboard", async ({
    page,
  }) => {
    await emulate(page, "laptop");
    await page.addInitScript(() => {
      window.addEventListener("touchstart", () => {
        document.documentElement.dataset.touched = "true";
      });
    });
    const touched = page.locator("html[data-touched]");
    await page.goto("/");
    // On the quality screen.
    await page.setViewportSize({ width: 390, height: 700 });
    await page.getByRole("radio", { name: /– 1K/ }).tap();
    await expect(touched).toHaveCount(1);
    await page.getByRole("button", { name: "Repülés indítása" }).tap();
    await flying(page);
    expect(await scheme(page)).toBe("keyboard");
    // During the flight.
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.setViewportSize({ width: 390, height: 700 });
    await page.touchscreen.tap(195, 350);
    const { frames } = (await state(page))!;
    await expect
      .poll(async () => (await state(page))!.frames)
      .toBeGreaterThan(frames + 1);
    expect(await scheme(page)).toBe("keyboard");
  });
});

test("AC3: signals that change after the start do not matter", async ({
  page,
}) => {
  await emulate(page, "laptop");
  await page.goto("/");
  await expect(page.getByRole("radio", { name: /– 1K/ })).toBeVisible();
  await setDevice(page, "phone");
  await page.getByRole("radio", { name: /– 1K/ }).check();
  await page.getByRole("button", { name: "Repülés indítása" }).click();
  await flying(page);
  expect(await scheme(page)).toBe("keyboard");
  await setDevice(page, "laptop");
  await setDevice(page, "phone");
  expect(await scheme(page)).toBe("keyboard");
});

for (const [device, expected] of [
  ["phone", "joystick"],
  ["laptop", "keyboard"],
] as const)
  test(`AC4: every graphics mode starts with the ${expected} on a ${device}`, async ({
    page,
  }) => {
    // The other device comes first, so a remembered decision would be noticed.
    await emulate(page, device === "phone" ? "laptop" : "phone");
    await startGame(page);
    await flying(page);
    expect(await scheme(page)).not.toBe(expected);
    await setDevice(page, device);
    for (const [mode, level] of [
      [/Automatikus/, /^[124]k$/],
      [/– 1K/, /^1k$/],
      [/– 2K/, /^2k$/],
      [/– 4K/, /^4k$/],
    ]) {
      await page.reload();
      await page.getByRole("radio", { name: mode }).check();
      await page.getByRole("button", { name: "Repülés indítása" }).click();
      await expect.poll(() => scheme(page)).toBe(expected);
      expect((await state(page))?.resolution).toMatch(level);
    }
  });

test("AC6: the keyboard still turns the plane in joystick mode", async ({
  page,
}) => {
  await emulate(page, "phone");
  await startGame(page);
  await flying(page);
  expect(await scheme(page)).toBe("joystick");
  await page.keyboard.down("a");
  await expect
    .poll(async () => (await state(page))?.bank ?? 0)
    .toBeGreaterThan(0.2);
  await page.keyboard.up("a");
});
```

## 2. Jelek kiolvasása és döntés — kész

**Fájlok:** új `src/controls/deviceDetection.ts`; módosul a `vitest.config.ts` és a
`docs/COVERAGE.md`.

**Változás:** a modul a jelek típusát, a tiszta döntési függvényt és a jeleket kiolvasó
függvényt tartalmazza. A döntés a spec táblázatának sorrendjét követi. A kommentek
megindokolják a nem magától értetődő szabályokat: az iPad Macként, az Android-tablet
Linuxként jelentkezik, a Firefox egyes laptopokon csak érintést jelez. A modul bekerül a
mért modulok és a `docs/COVERAGE.md` listájába.

**Kritériumok:** AC1, AC2, AC5.

**Tesztek:** a `tests/deviceDetection.test.ts` AC1, AC2 és AC5 tesztjei; előtte piros,
utána zöld. Új egységteszt ugyanott:

- „readInputSignals reads the browser”: helyettesített `navigator` és `matchMedia`
  esetén, amely csak a `(pointer: coarse)` lekérdezésre igaz, az eredmény a megadott
  azonosítót, platformot és érintési számot, valamint `coarsePointer: true` mellett három
  hamis értéket tartalmaz.

**Ellenőrzés:** `npx vitest run tests/deviceDetection.test.ts tests/docs.test.ts`,
`npm run test:coverage`, `npm run typecheck`, `npx eslint src tests`,
`npx prettier --check src tests docs`.

## 3. Bekötés az indulásba (magas kockázat) — kész

**Fájl:** módosul a `src/main.ts`.

**Változás:** a `start()` a `selectResolution()` előtt egyszer kiolvassa a jeleket, és a
módot állandóban tartja. A `__flightSmoke()` megkapja a `controlScheme` mezőt. Komment
jelzi, hogy a módot a KAN-43 és a KAN-44 fogja használni.

**Kritériumok:** AC1–AC4, AC6.

**Tesztek:** az `e2e/device-detection.e2e.ts` összes tesztje; előtte piros, utána zöld. A
meglévő böngészős tesztek zöldek maradnak.

**Ellenőrzés:** `npm run test:smoke`, `npm run build`, `npm run lint`,
`npx prettier --check src e2e`, majd `graphify update .`.

## 4. Dokumentáció és záró ellenőrzés — kész

**Fájlok:** új `docs/controls.md`; módosul a `docs/architecture.md`, a
`docs/browser-tests.md` és a `README.md`.

**Változás (angolul):**

- `docs/controls.md`: a modul szerepe, a jelek, a döntési táblázat, a mód élettartama, az
  ismert korlátok, a szabályok indoklása forráshivatkozással, és a valódi érintőkijelzős
  laptopon végzendő ellenőrzés lépései. Jelzi, hogy a módnak még nincs látható hatása. A
  billentyűkhöz a `docs/aircraft.md` leírására hivatkozik.
- `docs/architecture.md`: az új modul és az indulás új lépése.
- `docs/browser-tests.md`: az új tesztfájl és a `controlScheme` mező.
- `README.md`: hivatkozás az új dokumentumra.

**Kritérium:** AC7.

**Tesztek:** a `tests/deviceDetection.test.ts` AC7 tesztje előtte piros, utána zöld. A
`tests/docs.test.ts` tesztjei zöldek maradnak.

**Ellenőrzés:** `npx vitest run tests/deviceDetection.test.ts tests/docs.test.ts`,
`npm run test:coverage`, `npm run lint`, `npm run format:check`, `npm run typecheck`,
`graphify update .`. A végén kritériumonkénti lista készül a tesztekkel és a tényleges
eredményekkel.

**Kézi ellenőrzés (a fejlesztő végzi):** valódi érintőkijelzős laptopon, Chrome-ban és
Firefoxban az AC2 és az AC3.

## Lefedettség

| Kritérium | Feladat | Teszt                                                                                                                                             |
| --------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC1       | 2, 3    | `deviceDetection.test.ts` „AC1: … starts with the joystick” (6 eset); `device-detection.e2e.ts` „AC1: the game chooses the joystick on…” (3 eset) |
| AC2       | 2, 3    | `deviceDetection.test.ts` „AC2: … starts with the keyboard” (7 eset); `device-detection.e2e.ts` „AC2, AC3: resizing and touching…”                |
| AC3       | 3       | `device-detection.e2e.ts` „AC2, AC3: resizing and touching…”, „AC3: signals that change after the start…”                                         |
| AC4       | 3       | `device-detection.e2e.ts` „AC4: every graphics mode starts with…” (2 eset)                                                                        |
| AC5       | 2       | `deviceDetection.test.ts` „AC5: …” (11 eset)                                                                                                      |
| AC6       | 3       | `device-detection.e2e.ts` „AC6: the keyboard still turns the plane…”; a meglévő böngészős tesztek                                                 |
| AC7       | 2, 4    | `deviceDetection.test.ts` „AC7: the controls document…”; `docs.test.ts`; `lint`, `typecheck`, `format:check`, coverage                            |

## Graphify queries

- 1. feladat: `graphify query "playwright e2e smoke flightSmoke startGame quality screen"`
- 2. feladat: `graphify query "device detection touch joystick keyboard input controls mobile"`
- 3. feladat: `graphify explain "src_main_start"`, `graphify explain "selectResolution()"`
- 4. feladat: `graphify explain "createInput()"`,
     `graphify query "architecture startup errors smoke mode browser tests"`
