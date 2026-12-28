Spec: plan/spec/KAN-43-steer-with-a-virtual-joystick/spec.md
Execution: inline (minden feladat a fő munkamenetben, sorban, egy átnézéssel a végén)

# KAN-43 megvalósítás: Steer with a Virtual Joystick

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`: **magas kockázat**, mert god node (73 kapcsolat). A változás
  kicsi: az első képkocka után, a `createInput()` hívását követően egy feltételes hívás. A
  képkockaciklus nem változik.
- `Controls`, `createInput()`, `updateSpeed()`, `turnRate()`: nem változik. A joystick a
  `createInput()` által visszaadott objektumba ír, ezért a repülés kódja nem tud róla.
- `e2e/device-detection.e2e.ts`: **közepes kockázat.** A `comingSoon()` a megjegyzés régi
  szövegét keresi, az `expectOnlyGuide()` minden hívása erre épül.
- `vitest.config.ts`: **közepes kockázat.** A 100%-os sorlefedettség az új modulra is
  érvényes, a mutatókezelésre is, ezért ehhez egységtesztek kellenek.

## Szabályok

- Kódkeresés előtt `graphify query "<kérdés>"`, kódmódosítás után `graphify update .`.
- Előbb a teszt (piros), utána a kód (zöld). Új fájlhoz és függvényhez angol komment:
  cél, bemenet, visszatérési érték.
- A `docs/` mappa dokumentumai angolul készülnek.
- Új függőség nem kell. Commit csak a fejlesztő kérésére.

## Kísérlettel igazolt tények

A lenti tesztkódot a repón kívüli másolatban, eldobható próbamegvalósítással kipróbáltam:

- A mostani kódon mind a 11 Vitest-teszt és mind a 13 böngészős teszt piros.
- A próbamegvalósítással mind a 13 új böngészős teszt zöld, a módosított
  `e2e/device-detection.e2e.ts` 18 tesztje is. A 11 Vitest-tesztből 10 zöld; az AC11 piros
  maradt, mert a dokumentáció még nem készült el. A többi böngészős tesztet nem
  futtattam.
- Tizenegy szándékosan elrontott változatból a böngészős tesztek kilencet jeleztek. A
  másik kettőt a 3. feladat egységtesztjei fedik: a hiányzó `setPointerCapture()` hívást
  (érintésnél a böngésző magától is rögzít, egérnél nem), és a mutató nélküli
  visszaállítást, amely a lenyomott billentyűket törölné.
- **Több ujj szimulálása:** a Playwright csak koppintani tud, ezért a teszt a böngésző
  protokollját használja. Egy ujjat a `touchEnd` az ujj megnevezésével enged fel; ha a
  pont csak kimarad a `touchMove` listájából, a böngésző nem küld `pointerup` eseményt.
- **Futtatás ezen a gépen:** a Chromium indulásához hiányzik a `libnspr4`, a `libnss3` és
  a `libasound2t64`. Végleges megoldás: `sudo npx playwright install-deps chromium`. A
  próbához a könyvtárakat ideiglenes mappából, `LD_LIBRARY_PATH` változóval adtam meg.

## Rögzített interfészek

A tesztek ezekre a nevekre építenek:

| Hely                              | Név                                       | Bemenet és eredmény                                                                                                 |
| --------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `src/controls/virtualJoystick.ts` | `joystickControls(x, y, radius)`          | elmozdulás a középtől képpontban, a függőleges tengely lefelé mutat; eredménye új `Controls`                        |
| `src/controls/virtualJoystick.ts` | `createJoystick(element, knob, controls)` | a kör, a gomb és a közös `Controls`; megjeleníti a joystickot és figyeli a mutatókat, a `controls` mezőit módosítja |
| `index.html`                      | `#joystick`, `#joystick-knob`             | a kör és benne a gomb a `#hud` elemben; a kör `hidden` és `aria-hidden="true"`                                      |

## 1. AC-tesztek — kész

**Fájlok:** új `tests/virtualJoystick.test.ts` és `e2e/mobile-controls.e2e.ts`; módosul az
`e2e/device-detection.e2e.ts`.

**Változás:** a lenti tesztkód bekerül. Az `e2e/device-detection.e2e.ts` `comingSoon()`
függvénye a „The right buttons are coming soon.” szöveget keresi.

**Kritériumok:** AC1–AC11.

**Várt eredmény:** 11 piros Vitest-teszt és 13 piros böngészős teszt, mert a modul, a
`#joystick` elem és a dokumentáció hiányzik. Az `e2e/device-detection.e2e.ts` érintéses
útmutatót ellenőrző tesztjei is pirosak az új szövegig. A `typecheck` a 2. feladatig hibát
jelez a hiányzó modulra.

**Ellenőrzés:** `npx vitest run tests/virtualJoystick.test.ts`,
`npx playwright test e2e/mobile-controls.e2e.ts e2e/device-detection.e2e.ts`,
`npx eslint tests e2e`, `npx prettier --check tests e2e`.

### `tests/virtualJoystick.test.ts`

```ts
// Tests of the direction rules in src/controls/virtualJoystick.ts, and of the text about
// the joystick in the page and in the documentation.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { NO_CONTROLS, type Controls } from "../src/flight.ts";

/** Imported on demand, so that every test fails on its own while it is missing. */
const joystick = () => import("../src/controls/virtualJoystick.ts");
const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const RADIUS = 60;
/**
 * The controls of a drag.
 * Input: the direction in degrees, 0 is right and 90 is up, and the distance from the
 * middle as a part of the radius.
 */
async function drag(degrees: number, distance = 0.8): Promise<Controls> {
  const { joystickControls } = await joystick();
  const angle = (degrees * Math.PI) / 180;
  const length = distance * RADIUS;
  // The vertical axis of the screen points down.
  return joystickControls(
    Math.cos(angle) * length,
    -Math.sin(angle) * length,
    RADIUS,
  );
}
const only = (...names: (keyof Controls)[]): Controls => ({
  ...NO_CONTROLS,
  ...Object.fromEntries(names.map((name) => [name, true])),
});

test.each([
  ["left", 180, only("left")],
  ["right", 0, only("right")],
  ["up", 90, only("accelerate")],
  ["down", 270, only("brake")],
])("AC2: dragging %s sets one control", async (_name, degrees, expected) => {
  assert.deepEqual(await drag(degrees), expected);
});

test.each([
  ["up and left", 135, only("accelerate", "left")],
  ["up and right", 45, only("accelerate", "right")],
  ["down and left", 225, only("brake", "left")],
  ["down and right", 315, only("brake", "right")],
])("AC3: dragging %s sets two controls", async (_name, degrees, expected) => {
  assert.deepEqual(await drag(degrees), expected);
});

test("AC3: only a clearly slanted drag changes the speed too", async () => {
  assert.deepEqual(await drag(20), only("right"));
  assert.deepEqual(await drag(-20), only("right"));
  assert.deepEqual(await drag(160), only("left"));
  assert.deepEqual(await drag(25), only("accelerate", "right"));
  assert.deepEqual(await drag(-25), only("brake", "right"));
  assert.deepEqual(await drag(155), only("accelerate", "left"));
  // The same rule beside the vertical directions.
  assert.deepEqual(await drag(70), only("accelerate"));
  assert.deepEqual(await drag(65), only("accelerate", "right"));
});

test("AC4: the dead zone is a quarter of the radius", async () => {
  const { joystickControls } = await joystick();
  assert.deepEqual(joystickControls(0, 0, RADIUS), only());
  assert.deepEqual(joystickControls(-RADIUS / 4, 0, RADIUS), only());
  for (let degrees = 0; degrees < 360; degrees += 15) {
    assert.deepEqual(await drag(degrees, 0.24), only());
    assert.notDeepEqual(await drag(degrees, 0.26), only());
  }
});

test("AC11: the guide and the documents describe the joystick", () => {
  const page = read("index.html");
  assert.ok(page.includes("The right buttons are coming soon."));
  assert.ok(!page.includes("Touch controls are coming soon."));

  const controls = read("docs/controls.md");
  for (const topic of [
    ...["src/controls/virtualJoystick.ts", "joystickControls()"],
    ...["createJoystick()", "dead zone", "pointercancel"],
    ...["lostpointercapture", "visibilitychange", "blur", "KAN-44"],
  ])
    assert.ok(controls.includes(topic), `docs/controls.md: ${topic}`);
  assert.ok(!/joystick does not\s+exist yet/.test(controls));
  for (const [path, topic] of [
    ["docs/architecture.md", "src/controls/virtualJoystick.ts"],
    ["docs/COVERAGE.md", "src/controls/virtualJoystick.ts"],
    ["docs/browser-tests.md", "e2e/mobile-controls.e2e.ts"],
  ])
    assert.ok(read(path).includes(topic), `${path}: ${topic}`);
});
```

### `e2e/mobile-controls.e2e.ts`

```ts
// The virtual joystick of the running game, with real multi-touch input.
import { devices, expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

type Control = "accelerate" | "brake" | "left" | "right";
interface GameState {
  controls: Record<Control, boolean>;
  controlScheme: string;
  frames: number;
  bank: number;
  speed: number;
}
const CRUISE_SPEED = 0.09;

const { userAgent, isMobile, hasTouch } = devices["Pixel 7"];
// A small window, because the software renderer is slow.
test.use({
  ...{ userAgent, isMobile, hasTouch },
  viewport: { width: 320, height: 568 },
});

const state = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as { __flightSmoke?: () => GameState }
      ).__flightSmoke?.() ?? null,
  );
const joystick = (page: Page) => page.locator("#joystick");
const knob = (page: Page) => page.locator("#joystick-knob");

/** Starts the flight and waits until the game draws. */
async function fly(page: Page) {
  await startGame(page);
  await expect
    .poll(async () => (await state(page))?.frames ?? 0)
    .toBeGreaterThan(1);
}

/** Waits until exactly the given controls are active. */
const expectControls = (page: Page, ...active: Control[]) =>
  expect
    .poll(async () => {
      const { controls } = (await state(page))!;
      return (Object.keys(controls) as Control[])
        .filter((name) => controls[name])
        .sort();
    })
    .toEqual([...active].sort());

/** The box of an element that has to be visible already. */
async function box(page: Page, selector: string) {
  const element = page.locator(selector);
  await expect(element).toBeVisible({ timeout: 5000 });
  return (await element.boundingBox())!;
}
/** The middle and the radius of the joystick. */
async function circle(page: Page) {
  const { x, y, width, height } = await box(page, "#joystick");
  return { x: x + width / 2, y: y + height / 2, radius: width / 2 };
}
/** How far the knob is from the middle of the joystick, in pixels. */
async function knobOffset(page: Page) {
  const middle = await circle(page);
  const { x, y, width, height } = await box(page, "#joystick-knob");
  return Math.hypot(x + width / 2 - middle.x, y + height / 2 - middle.y);
}

/**
 * Fingers on the touchscreen. Playwright can only tap, so the events go through the
 * browser protocol, which creates real pointer events with pointer capture.
 */
async function touchscreen(page: Page) {
  const session = await page.context().newCDPSession(page);
  const points = new Map<number, { x: number; y: number }>();
  const send = (
    type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
    ids: Iterable<number>,
  ) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: [...ids].map((id) => ({ id, ...points.get(id)! })),
    });
  return {
    async press(id: number, x: number, y: number) {
      points.set(id, { x, y });
      await send("touchStart", points.keys());
    },
    async move(id: number, x: number, y: number) {
      points.set(id, { x, y });
      await send("touchMove", points.keys());
    },
    /** Lifts one finger; the others stay on the screen. */
    async lift(id: number) {
      // Unlike the other events, this one names the finger that leaves.
      await send("touchEnd", [id]);
      points.delete(id);
    },
    /** The system takes the touch away from the page, for example for a gesture. */
    async cancel() {
      points.clear();
      await send("touchCancel", []);
    },
  };
}

test("AC1: dragging left in the bottom left corner turns the plane", async ({
  page,
}) => {
  await fly(page);
  const { x, y, radius } = await circle(page);
  expect(x + radius).toBeLessThan(320 / 2);
  expect(y - radius).toBeGreaterThan(568 / 2);
  const touch = await touchscreen(page);
  await touch.press(1, x, y);
  await expectControls(page);
  await touch.move(1, x - radius * 0.8, y);
  await expectControls(page, "left");
  await expect.poll(async () => (await state(page))!.bank).toBeGreaterThan(0.2);
});

test("AC2, AC4: up and down change the speed, the middle restores it", async ({
  page,
}) => {
  await fly(page);
  const { x, y, radius } = await circle(page);
  const speed = async () => (await state(page))!.speed;
  const touch = await touchscreen(page);
  // Touching the edge steers at once.
  await touch.press(1, x, y - radius * 0.8);
  await expectControls(page, "accelerate");
  await expect.poll(speed).toBeGreaterThan(CRUISE_SPEED + 0.01);
  await touch.move(1, x, y + radius * 0.8);
  await expectControls(page, "brake");
  await expect.poll(speed).toBeLessThan(CRUISE_SPEED - 0.01);
  await touch.move(1, x + radius * 0.8, y);
  await expectControls(page, "right");
  // Back into the dead zone, with the finger still down.
  await touch.move(1, x + radius * 0.2, y);
  await expectControls(page);
  await expect.poll(speed).toBeCloseTo(CRUISE_SPEED, 3);
});

test("AC3, AC4: one finger turns and accelerates until it is lifted", async ({
  page,
}) => {
  await fly(page);
  const { x, y, radius } = await circle(page);
  const touch = await touchscreen(page);
  await touch.press(1, x, y);
  await touch.move(1, x - radius * 0.6, y - radius * 0.6);
  await expectControls(page, "left", "accelerate");
  await expect.poll(async () => (await state(page))!.bank).toBeGreaterThan(0.2);
  await expect
    .poll(async () => (await state(page))!.speed)
    .toBeGreaterThan(CRUISE_SPEED + 0.01);
  await touch.lift(1);
  await expectControls(page);
  expect(await knobOffset(page)).toBeLessThan(1);
  await expect
    .poll(async () => Math.abs((await state(page))!.bank))
    .toBeLessThan(0.01);
  await expect
    .poll(async () => (await state(page))!.speed)
    .toBeCloseTo(CRUISE_SPEED, 3);
});

for (const reason of [
  "pointercancel",
  "lostpointercapture",
  "visibilitychange",
  "blur",
])
  test(`AC5: ${reason} stops the movement`, async ({ page }) => {
    await fly(page);
    const { x, y, radius } = await circle(page);
    await joystick(page).evaluate((element) => {
      element.addEventListener("pointerdown", (event) => {
        element.dataset.pointer = String((event as PointerEvent).pointerId);
      });
    });
    const touch = await touchscreen(page);
    await touch.press(1, x, y);
    await touch.move(1, x - radius * 0.6, y - radius * 0.6);
    await expectControls(page, "left", "accelerate");
    expect(await knobOffset(page)).toBeGreaterThan(radius * 0.5);

    if (reason === "pointercancel") await touch.cancel();
    else
      await joystick(page).evaluate((element, name) => {
        if (name === "lostpointercapture")
          element.releasePointerCapture(Number(element.dataset.pointer));
        else if (name === "blur") window.dispatchEvent(new Event("blur"));
        else {
          // A headless page cannot really go to the background.
          Object.defineProperty(document, "hidden", { value: true });
          Object.defineProperty(document, "visibilityState", {
            value: "hidden",
          });
          document.dispatchEvent(new Event("visibilitychange"));
        }
      }, reason);
    // The browser reports the lost capture together with the next movement.
    if (reason !== "pointercancel")
      await touch.move(1, x - radius * 0.7, y - radius * 0.5);
    await expectControls(page);
    expect(await knobOffset(page)).toBeLessThan(1);
    if (reason !== "pointercancel") {
      await touch.move(1, x + radius * 0.8, y);
      await expectControls(page);
      await touch.lift(1);
    }
    // A new touch steers again.
    await touch.press(2, x + radius * 0.8, y);
    await expectControls(page, "right");
  });

test("AC6: other fingers do not disturb the turn", async ({ page }) => {
  await fly(page);
  const { x, y, radius } = await circle(page);
  const touch = await touchscreen(page);
  await touch.press(1, x, y);
  await touch.move(1, x - radius * 0.8, y);
  await expectControls(page, "left");
  // First beside the joystick, then on it.
  for (const [startX, startY] of [
    [260, 200],
    [x + radius * 0.6, y],
  ]) {
    await touch.press(2, startX, startY);
    await expectControls(page, "left");
    await touch.move(2, startX + 5, startY - 20);
    await expectControls(page, "left");
    await touch.lift(2);
    await expectControls(page, "left");
  }
  // The browser cancels all fingers together, so this one is only simulated.
  await joystick(page).evaluate((element) => {
    for (const type of ["pointercancel", "lostpointercapture", "pointerup"])
      element.dispatchEvent(
        new PointerEvent(type, { pointerId: 999, bubbles: true }),
      );
  });
  await expectControls(page, "left");
  await touch.move(1, x, y - radius * 0.8);
  await expectControls(page, "accelerate");
  // A finger that stayed on the joystick does not take it over.
  await touch.press(2, x + radius * 0.6, y);
  await touch.lift(1);
  await expectControls(page);
  await touch.move(2, x + radius * 0.8, y);
  await expectControls(page);
});

test("AC7: the joystick appears together with the first frame", async ({
  page,
}) => {
  // The picture of the Earth waits, so the loading screen stays.
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/earth\/.*\.(webp|png|jpe?g|avif|ktx2)/, async (route) => {
    await released;
    await route.continue();
  });
  await page.goto("/");
  await expect(page.locator("#quality")).toBeVisible();
  await expect(joystick(page)).toBeHidden();
  await page.getByRole("radio", { name: /– 1K/ }).check();
  await page.getByRole("button", { name: "Start flight" }).click();
  await expect(page.locator("#loading")).toBeVisible();
  await expect(joystick(page)).toBeHidden();
  release();
  await expect(joystick(page)).toBeVisible();
  expect((await state(page))!.frames).toBeGreaterThan(0);
});

test.describe("on a laptop with a touchscreen", () => {
  test.use({
    ...{ userAgent: devices["Desktop Chrome"].userAgent, isMobile: false },
    viewport: { width: 390, height: 600 },
  });

  test("AC7: there is no joystick with the keyboard controls", async ({
    page,
  }) => {
    // The emulated touchscreen would hide the mouse of the laptop.
    await page.addInitScript(() => {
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
    await fly(page);
    expect((await state(page))!.controlScheme).toBe("keyboard");
    await expect(joystick(page)).toHaveCount(1);
    await expect(joystick(page)).toBeHidden();
    await page.touchscreen.tap(60, 540);
    await expect(joystick(page)).toBeHidden();
    await expectControls(page);
  });
});

test("AC8: a finger outside the circle keeps steering", async ({ page }) => {
  await fly(page);
  const { x, y, radius } = await circle(page);
  const touch = await touchscreen(page);
  await touch.press(1, x, y);
  await touch.move(1, x + radius * 2.5, y);
  await expectControls(page, "right");
  await expect(knob(page)).toBeVisible();
  const outer = await box(page, "#joystick");
  const inner = await box(page, "#joystick-knob");
  // One pixel is left for rounding.
  expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width + 1);
  expect(await knobOffset(page)).toBeGreaterThan(radius * 0.3);
  await touch.move(1, x + radius * 2, y - radius * 2);
  await expectControls(page, "right", "accelerate");
});

test("AC9: the joystick fits beside the instruments", async ({ page }) => {
  await fly(page);
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [834, 1194],
    [1194, 834],
  ]) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(() => page.evaluate(() => [innerWidth, innerHeight]))
      .toEqual([width, height]);
    const own = await box(page, "#joystick");
    const name = `${width}×${height}`;
    expect(own.width, name).toBeGreaterThanOrEqual(112);
    expect(own.width, name).toBeLessThanOrEqual(160);
    expect(own.x, name).toBeGreaterThanOrEqual(0);
    expect(own.y + own.height, name).toBeLessThanOrEqual(height);
    // The plane flies in the middle of the picture.
    const half = Math.min(width, height) * 0.15;
    const plane = {
      ...{ x: width / 2 - half, y: height / 2 - half },
      ...{ width: 2 * half, height: 2 * half },
    };
    const others = { plane } as Record<string, typeof plane>;
    for (const selector of ["#speed", "#compass", "#change-quality"])
      others[selector] = await box(page, selector);
    for (const [other, area] of Object.entries(others)) {
      const apart =
        own.x + own.width <= area.x ||
        area.x + area.width <= own.x ||
        own.y + own.height <= area.y ||
        area.y + area.height <= own.y;
      expect(apart, `${name}: ${other}`).toBe(true);
    }
  }
});

test("AC10: touching elsewhere does not release a held key", async ({
  page,
}) => {
  await fly(page);
  await expect(joystick(page)).toBeVisible({ timeout: 5000 });
  await page.keyboard.down("a");
  await expectControls(page, "left");
  const touch = await touchscreen(page);
  await touch.press(1, 260, 200);
  await touch.lift(1);
  await expectControls(page, "left");
  await expect.poll(async () => (await state(page))!.bank).toBeGreaterThan(0.2);
  await page.keyboard.up("a");
  await expectControls(page);
});
```

## 2. Az irány kiszámítása — kész

**Fájlok:** új `src/controls/virtualJoystick.ts`; módosul a `vitest.config.ts` és a
`docs/COVERAGE.md`.

**Változás:** a tiszta `joystickControls()` függvény a holtjátékkal és a nyolc iránnyal, a
két határérték elnevezett állandóként. A modul bekerül a mért modulok és a
`docs/COVERAGE.md` listájába.

**Kritériumok:** AC2, AC3, AC4.

**Tesztek:** a `tests/virtualJoystick.test.ts` AC2, AC3 és AC4 tesztjei; előtte piros, utána
zöld.

**Ellenőrzés:** `npx vitest run tests/virtualJoystick.test.ts tests/docs.test.ts`,
`npm run typecheck`, `npx eslint src tests`,
`npx prettier --check src tests docs vitest.config.ts`.

## 3. A mutató követése és a visszaállítás — kész

**Fájl:** módosul a `src/controls/virtualJoystick.ts`.

**Változás:** a `createJoystick()` megjegyzi az első mutatót, rögzíti, és csak annak a
mozgását követi. A középpontot minden mozdulatnál újra kiolvassa. A gombot az ujj után
viszi, legfeljebb a kör széléig. Egyetlen közös visszaállító függvény szolgálja ki a spec
összes megszakító eseményét, és mutató nélkül nem csinál semmit. Sikertelen rögzítésnél
nem indul irányítás.

**Kritériumok:** AC4, AC5, AC6, AC8, AC10.

**Tesztek:** új egységtesztek ugyanabban a Vitest-fájlban, helyettesített elemekkel és
`EventTarget` alapú `window` és `document` objektummal; előtte piros, utána zöld:

- „the joystick captures its pointer”: a 7-es mutató lenyomása után a `setPointerCapture()`
  egyszer, 7-tel hívódik meg, és a `Controls` objektum ugyanaz marad.
- „only its own pointer steers and releases”: a 8-as mutató lenyomása, mozgása és
  felengedése után a 7-essel beállított `left` igaz marad; a 7-es felengedésekor hamis.
- „every interruption resets the joystick”: `pointerup`, `pointercancel`,
  `lostpointercapture`, rejtett lap és `blur` után négy hamis mező, a gomb eltolása üres.
- „a visible page does not reset it”: `visibilitychange` látható lapnál nem változtat.
- „without a pointer the keys stay”: mutató nélkül a rejtett lap, a `blur` és egy idegen
  `pointerup` után a kézzel igazra állított `left` igaz marad.
- „a failed capture does not steer”: ha a `setPointerCapture()` hibát dob, nincs kivétel,
  a mezők hamisak, és a következő érintés irányít.
- „the middle is read again after a resize”: a kör helyének változása után ugyanaz a
  mutatóhely az új középponthoz képest ad irányt.

**Ellenőrzés:** `npx vitest run tests/virtualJoystick.test.ts`, `npm run test:coverage`,
`npm run typecheck`, `npx eslint src tests`, `npx prettier --check src tests`.

## 4. Megjelenés és bekötés (magas kockázat) — kész

**Fájlok:** módosul az `index.html`, a `src/style.css` és a `src/main.ts`.

**Változás:**

- `index.html`: a joystick a `#hud` elemben, alapból rejtve. Az érintéses útmutató
  megjegyzése az új szöveget kapja, a mellette álló komment már csak a KAN-44-re hivatkozik.
- `src/style.css`: félig átlátszó kör a bal alsó sarokban, az iránytűével azonos
  távolsággal, 112 és 160 képpont közötti átmérővel; a gomb középen. A körön nincs
  görgetés, nagyítás és kijelölés. A `hidden` attribútum elrejti.
- `src/main.ts`: a `createInput()` eredménye módosítható változóban is megmarad, és
  joystick módban ezt kapja meg a `createJoystick()`, még a képkockaciklus indulása előtt.
  A `controlScheme` melletti elavult komment frissül.

**Kritériumok:** AC1–AC10, és az AC11 útmutatóra vonatkozó része.

**Tesztek:** az `e2e/mobile-controls.e2e.ts` és az `e2e/device-detection.e2e.ts` összes
tesztje; előtte piros, utána zöld. A többi böngészős teszt zöld marad.

**Ellenőrzés:** `npm run test:smoke`, `npm run build`, `npm run lint`,
`npx prettier --check src e2e index.html`, majd `graphify update .`.

## 5. Dokumentáció és záró ellenőrzés — kész

**Fájlok:** módosul a `docs/controls.md`, a `docs/architecture.md` és a
`docs/browser-tests.md`.

**Változás (angolul):**

- `docs/controls.md`: a joystick működése (irányok, holtjáték, mutató követése, a
  visszaállító események, az utolsó esemény dönt a billentyűzettel együtt), a két
  függvény, a tesztek és a valódi telefonon végzendő ellenőrzés lépései. Kikerül, hogy a
  joystick még nem létezik; a jobb oldali gombok megjegyzését a KAN-44 törli.
- `docs/architecture.md`: az új modul, és az indulás leírásában a joystick bekötése.
- `docs/browser-tests.md`: az új tesztfájl, és hogyan lehet több ujjat szimulálni.

**Kritérium:** AC11.

**Tesztek:** a `tests/virtualJoystick.test.ts` AC11 tesztje előtte piros, utána zöld. A
`tests/docs.test.ts` és a `tests/deviceDetection.test.ts` tesztjei zöldek maradnak.

**Ellenőrzés:**
`npx vitest run tests/virtualJoystick.test.ts tests/deviceDetection.test.ts tests/docs.test.ts`,
`npm run test:coverage`, `npm run lint`, `npm run format:check`, `npm run typecheck`,
`graphify update .`. A végén kritériumonkénti lista készül a tesztekkel és a tényleges
eredményekkel.

**Kézi ellenőrzés (a fejlesztő végzi):** valódi iPhone-on és Android-telefonon átlós
irányítás két ujjal, alkalmazásváltás húzás közben, valamint hogy a joystick érintése nem
görget és nem nagyít.

## Lefedettség

| Kritérium | Feladat | Teszt                                                                                                                                                                          |
| --------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AC1       | 4       | `mobile-controls.e2e.ts` „AC1: dragging left…”                                                                                                                                 |
| AC2       | 2, 4    | `virtualJoystick.test.ts` „AC2: dragging … sets one control” (4 eset); `mobile-controls.e2e.ts` „AC2, AC4: up and down…”                                                       |
| AC3       | 2, 4    | `virtualJoystick.test.ts` „AC3: …” (5 eset); `mobile-controls.e2e.ts` „AC3, AC4: one finger turns and accelerates…”                                                            |
| AC4       | 2, 3, 4 | `virtualJoystick.test.ts` „AC4: the dead zone…”; `mobile-controls.e2e.ts` „AC2, AC4: …”, „AC3, AC4: …”                                                                         |
| AC5       | 3, 4    | `mobile-controls.e2e.ts` „AC5: … stops the movement” (4 eset); „every interruption resets the joystick”                                                                        |
| AC6       | 3, 4    | `mobile-controls.e2e.ts` „AC6: other fingers…”; „only its own pointer steers and releases”                                                                                     |
| AC7       | 4       | `mobile-controls.e2e.ts` „AC7: the joystick appears…”, „AC7: there is no joystick…”                                                                                            |
| AC8       | 3, 4    | `mobile-controls.e2e.ts` „AC8: a finger outside the circle…”                                                                                                                   |
| AC9       | 4       | `mobile-controls.e2e.ts` „AC9: the joystick fits…”                                                                                                                             |
| AC10      | 3, 4    | `mobile-controls.e2e.ts` „AC10: touching elsewhere…”; „without a pointer the keys stay”; a meglévő tesztek                                                                     |
| AC11      | 2, 4, 5 | `virtualJoystick.test.ts` „AC11: the guide and the documents…”; `device-detection.e2e.ts` „KAN-33 AC8, AC10: …”; `docs.test.ts`; `lint`, `typecheck`, `format:check`, coverage |

## Graphify queries

- 1. feladat: `graphify query "device detection e2e emulate phone startGame touchGuide comingSoon"`
- 2. feladat: `graphify query "Controls createInput updateSpeed turnRate NO_CONTROLS"`
- 3. feladat: `graphify explain "createInput()"`, `graphify explain "src_flight_controls"`
- 4. feladat: `graphify explain "src_main_start"`, `graphify path "createInput()" "updateSpeed()"`
- 5. feladat: `graphify query "architecture startup controls joystick browser tests"`
