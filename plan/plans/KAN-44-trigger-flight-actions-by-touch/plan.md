Spec: plan/spec/KAN-44-trigger-flight-actions-by-touch/spec.md
Execution: inline (minden feladat a fő munkamenetben, sorban, egy átnézéssel a végén)

# KAN-44 megvalósítás: Trigger Flight Actions by Touch

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`: **magas kockázat**, mert god node (84 kapcsolat). A változás
  kicsi: a `createInput()` műveletei közös objektumba kerülnek, és joystick módban egy új
  hívás kapja meg őket. A képkockaciklus nem változik.
- `createInput()`, `createJoystick()`, `createManeuvers()`, `createSmoke()`: nem változik.
- `src/style.css`, `#compass`: **közepes kockázat.** Az iránytű csak joystick módban
  mozdulhat el. Billentyűzetes módban az `e2e/compass.e2e.ts` a mostani helyét várja.
- `index.html`, érintéses útmutató: **közepes kockázat.** A „coming soon” szöveghez három
  meglévő tesztfájl kötődik, ezek az 1. feladatban módosulnak.
- `vitest.config.ts`: a 100%-os sorlefedettség az új modulra is érvényes.

## Szabályok

- Kódkeresés előtt `graphify query "<kérdés>"`, kódmódosítás után `graphify update .`.
- Előbb a teszt (piros), utána a kód (zöld). Új fájlhoz és függvényhez angol komment:
  cél, bemenet, visszatérési érték.
- A `docs/` mappa dokumentumai angolul készülnek.
- Új függőség nem kell. Commit csak a fejlesztő kérésére.

## Kísérlettel igazolt tények

A lenti tesztkódot a repón kívüli másolatban, eldobható próbamegvalósítással kipróbáltam:

- A mostani kódon mind a 11 új Vitest-teszt és mind a 13 új böngészős teszt piros. A
  módosított meglévő ellenőrzések közül egy Vitest- és hat böngészős teszt is piros, mert a
  „coming soon” szöveg még az oldalon van.
- A próbamegvalósítással az `e2e/mobile-controls.e2e.ts` és az
  `e2e/device-detection.e2e.ts` mind a 44 tesztje zöld, a 13 új háromszor egymás után is. Az
  `e2e/compass.e2e.ts` is zöld. A Vitest-tesztekből csak az AC9 maradt piros, mert a
  dokumentáció még nem készült el. A többi böngészős tesztet nem futtattam.
- Tizenegy szándékosan elrontott változatot is kipróbáltam, a tesztek mindet jelezték,
  köztük a csak `click` eseményre épülőt.
- **A rögzítés elvesztése:** a `setPointerCapture()` csak a következő mutatóeseménynél lép
  életbe. Előtte elengedve a böngésző nem küld `lostpointercapture` eseményt, ezért a teszt
  előbb mozdít az ujjon.
- **Futtatás ezen a gépen:** ha a Chromium hiányzó könyvtár miatt nem indul, a megoldás
  `sudo npx playwright install-deps chromium`. A próbához a könyvtárakat ideiglenes
  mappából, `LD_LIBRARY_PATH` változóval adtam meg.

## Rögzített interfészek

A tesztek ezekre a nevekre építenek:

| Hely                            | Név                                       | Bemenet és eredmény                                                                                           |
| ------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `src/controls/actionButtons.ts` | `createActionButtons(container, actions)` | a gombokat tartalmazó elem és a műveletek billentyűkód szerint; megjeleníti a gombokat és figyeli a mutatókat |
| `index.html`                    | `#action-buttons`                         | a három gomb tárolója a `#hud` elemben; `hidden` és `aria-hidden="true"`                                      |
| `index.html`                    | `[data-key]`                              | egy gomb, értéke `KeyF`, `KeyE` vagy `KeyG`, felülről lefelé ebben a sorrendben                               |
| `index.html`                    | `use[href]`                               | minden gomb rajza közös szimbólumra hivatkozik, az útmutató `dt` eleme ugyanarra                              |
| CSS-osztály                     | `pressed`                                 | a lenyomott gombon van rajta                                                                                  |

## 1. AC-tesztek — kész

**Fájlok:** új `tests/actionButtons.test.ts`; módosul az `e2e/mobile-controls.e2e.ts`, az
`e2e/device-detection.e2e.ts`, a `tests/virtualJoystick.test.ts` és a
`tests/quality.test.ts`.

**Változás:** a lenti tesztkód bekerül. A meglévő fájlokban a „coming soon” ellenőrzése
megfordul: a szöveg sehol sem lehet az oldalon. Az `e2e/mobile-controls.e2e.ts` két
ismétlődő része közös helyre kerül, a régi tesztek ellenőrzései nem változnak.

**Kritériumok:** AC1–AC9.

**Várt eredmény:** 12 piros Vitest-teszt (11 új, valamint a KAN-43 AC11 tesztje), és 19
piros böngészős teszt (13 új és 6 meglévő). A `typecheck` a 2. feladatig hibát jelez a
hiányzó modulra.

**Ellenőrzés:**
`npx vitest run tests/actionButtons.test.ts tests/virtualJoystick.test.ts tests/quality.test.ts`,
`npx playwright test e2e/mobile-controls.e2e.ts e2e/device-detection.e2e.ts`,
`npx eslint tests e2e`, `npx prettier --check tests e2e`.

### `tests/actionButtons.test.ts`

```ts
// Tests of the touch handling in src/controls/actionButtons.ts, with replaced elements,
// and of the text about the buttons in the page and in the documentation.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test, vi } from "vitest";

/** Imported on demand, so that every test fails on its own while it is missing. */
const buttons = () => import("../src/controls/actionButtons.ts");
const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const KEYS = ["KeyF", "KeyE", "KeyG"] as const;
type Key = (typeof KEYS)[number];

afterEach(() => {
  vi.unstubAllGlobals();
});

/**
 * The three buttons on fake elements, because the tests run without a browser.
 * Input: whether the browser refuses to capture the pointers.
 * Returns the number of calls of each action, the captured pointers, and the helpers that
 * send events and tell which buttons look pressed.
 */
async function connect({ failCapture = false } = {}) {
  const { createActionButtons } = await buttons();
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  const captured: [Key, number][] = [];
  const elements = KEYS.map((key) => {
    const classes = new Set<string>();
    return Object.assign(new EventTarget(), {
      dataset: { key },
      classes,
      classList: {
        add: (name: string) => classes.add(name),
        remove: (name: string) => classes.delete(name),
        toggle: (name: string, on: boolean) =>
          on ? classes.add(name) : classes.delete(name),
      },
      setPointerCapture: (id: number) => {
        if (failCapture) throw new Error("InvalidStateError");
        captured.push([key, id]);
      },
    });
  });
  const container = { hidden: true, querySelectorAll: () => elements };
  const calls = { KeyF: 0, KeyE: 0, KeyG: 0 };
  createActionButtons(container as unknown as HTMLElement, {
    KeyF: () => calls.KeyF++,
    KeyE: () => calls.KeyE++,
    KeyG: () => calls.KeyG++,
  });
  const send = (key: Key, type: string, pointerId: number) =>
    elements[KEYS.indexOf(key)].dispatchEvent(
      Object.assign(new Event(type), { pointerId }),
    );
  /** Interrupts the touch of pointer 7 in the given way. */
  const interrupt = (key: Key, reason: string) => {
    if (reason === "blur") window.dispatchEvent(new Event(reason));
    else if (reason === "visibilitychange") {
      document.hidden = true;
      document.dispatchEvent(new Event(reason));
      document.hidden = false;
      document.dispatchEvent(new Event(reason));
    } else send(key, reason, 7);
  };
  const pressed = () =>
    KEYS.filter((_, index) => elements[index].classes.has("pressed"));
  return { container, calls, captured, send, interrupt, pressed };
}

test.each(KEYS)("AC2: touching %s runs its action once", async (key) => {
  const { container, calls, captured, send, pressed } = await connect();
  assert.equal(container.hidden, false);
  const once = { KeyF: 0, KeyE: 0, KeyG: 0, [key]: 1 };
  send(key, "pointerdown", 7);
  assert.deepEqual(calls, once);
  assert.deepEqual(captured, [[key, 7]]);
  assert.deepEqual(pressed(), [key]);
  // A long touch that also moves.
  for (let i = 0; i < 50; i++) send(key, "pointermove", 7);
  assert.deepEqual(calls, once);
  // The browser sends all of these after a touch.
  for (const type of ["pointerup", "lostpointercapture", "click"])
    send(key, type, 7);
  assert.deepEqual(calls, once);
  assert.deepEqual(pressed(), []);
});

test("AC3: every button follows its own pointer", async () => {
  const { calls, send, pressed } = await connect();
  send("KeyF", "pointerdown", 7);
  send("KeyG", "pointerdown", 8);
  assert.deepEqual(calls, { KeyF: 1, KeyE: 0, KeyG: 1 });
  assert.deepEqual(pressed(), ["KeyF", "KeyG"]);
  // A second finger on a pressed button.
  send("KeyF", "pointerdown", 9);
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
    send("KeyF", type, 9);
  assert.deepEqual(calls, { KeyF: 1, KeyE: 0, KeyG: 1 });
  assert.deepEqual(pressed(), ["KeyF", "KeyG"]);
  send("KeyF", "pointerup", 7);
  assert.deepEqual(pressed(), ["KeyG"]);
  send("KeyG", "pointerup", 8);
  assert.deepEqual(pressed(), []);
});

test.each([
  ...["pointerup", "pointercancel", "lostpointercapture"],
  ...["visibilitychange", "blur"],
])("AC4: %s releases the button without an action", async (reason) => {
  for (const key of KEYS) {
    const { calls, send, interrupt, pressed } = await connect();
    send(key, "pointerdown", 7);
    interrupt(key, reason);
    assert.deepEqual(pressed(), []);
    for (const type of ["pointermove", "pointerup", "lostpointercapture"])
      send(key, type, 7);
    assert.equal(calls[key], 1);
    send(key, "pointerdown", 8);
    assert.equal(calls[key], 2);
    assert.deepEqual(pressed(), [key]);
  }
});

test("AC4: a failed capture leaves no pressed button", async () => {
  const { calls, send, pressed } = await connect({ failCapture: true });
  send("KeyG", "pointerdown", 7);
  assert.equal(calls.KeyG, 1);
  assert.deepEqual(pressed(), []);
  send("KeyG", "pointerdown", 8);
  assert.equal(calls.KeyG, 2);
});

test("AC9: the page and the documents describe the finished buttons", () => {
  assert.doesNotMatch(read("index.html"), /coming soon/i);
  const controls = read("docs/controls.md");
  for (const topic of [
    ...["src/controls/actionButtons.ts", "createActionButtons()"],
    ...["data-key", "pointerdown", "KeyF", "KeyE", "KeyG"],
  ])
    assert.ok(controls.includes(topic), `docs/controls.md: ${topic}`);
  assert.doesNotMatch(controls, /coming soon|do not exist yet/i);
  for (const [path, topic] of [
    ["docs/architecture.md", "src/controls/actionButtons.ts"],
    ["docs/COVERAGE.md", "src/controls/actionButtons.ts"],
    ["docs/browser-tests.md", "buttons"],
    ["docs/compass.md", "above the buttons"],
  ])
    assert.ok(read(path).includes(topic), `${path}: ${topic}`);
});
```

### Módosítások a meglévő tesztfájlokban

```diff
--- a/e2e/mobile-controls.e2e.ts
+++ b/e2e/mobile-controls.e2e.ts
@@ -1,3 +1,4 @@
-// The virtual joystick of the running game, with real multi-touch input.
+// The virtual joystick and the action buttons of the running game, with real multi-touch
+// input.
 import { devices, expect, test, type Page } from "@playwright/test";
 import { startGame } from "./startGame.ts";
@@ -10,4 +11,7 @@
   bank: number;
   speed: number;
+  flip: number;
+  maneuver: "loop" | "roll" | null;
+  smoke: boolean;
 }
 const CRUISE_SPEED = 0.09;
@@ -105,4 +109,15 @@
 }

+/** Keeps the loading screen: the Earth waits until the returned function is called. */
+async function holdEarth(page: Page) {
+  let release = () => {};
+  const released = new Promise<void>((resolve) => (release = resolve));
+  await page.route(/\/earth\/.*\.(webp|png|jpe?g|avif|ktx2)/, async (route) => {
+    await released;
+    await route.continue();
+  });
+  return () => release();
+}
+
 test("AC1: dragging left in the bottom left corner turns the plane", async ({
   page,
@@ -256,11 +271,5 @@
   page,
 }) => {
-  // The picture of the Earth waits, so the loading screen stays.
-  let release = () => {};
-  const released = new Promise<void>((resolve) => (release = resolve));
-  await page.route(/\/earth\/.*\.(webp|png|jpe?g|avif|ktx2)/, async (route) => {
-    await released;
-    await route.continue();
-  });
+  const release = await holdEarth(page);
   await page.goto("/");
   await expect(page.locator("#quality")).toBeVisible();
@@ -281,7 +290,5 @@
   });

-  test("AC7: there is no joystick with the keyboard controls", async ({
-    page,
-  }) => {
+  test.beforeEach(async ({ page }) => {
     // The emulated touchscreen would hide the mouse of the laptop.
     await page.addInitScript(() => {
@@ -296,4 +303,9 @@
       };
     });
+  });
+
+  test("AC7: there is no joystick with the keyboard controls", async ({
+    page,
+  }) => {
     await fly(page);
     expect((await state(page))!.controlScheme).toBe("keyboard");
@@ -303,4 +315,20 @@
     await expect(joystick(page)).toBeHidden();
     await expectControls(page);
+  });
+
+  test("KAN-44 AC6: there are no buttons and the compass stays", async ({
+    page,
+  }) => {
+    await fly(page);
+    expect((await state(page))!.controlScheme).toBe("keyboard");
+    await expect(page.locator("#action-buttons")).toHaveCount(1);
+    await expect(page.locator("#action-buttons")).toBeHidden();
+    const compass = await box(page, "#compass");
+    const offset = 390 * 0.055;
+    expect(390 - compass.x - compass.width).toBeCloseTo(offset, 0);
+    expect(600 - compass.y - compass.height).toBeCloseTo(offset, 0);
+    // Touching the place of the buttons does nothing.
+    await page.touchscreen.tap(345, 560);
+    expect((await state(page))!.smoke).toBe(false);
   });
 });
--- a/e2e/device-detection.e2e.ts
+++ b/e2e/device-detection.e2e.ts
@@ -183,6 +183,4 @@
 const touchGuide = (page: Page) =>
   page.getByRole("region", { name: "Touch controls" });
-const comingSoon = (page: Page) =>
-  page.getByText("The right buttons are coming soon.");

 /** Checks that one guide is visible and that the player cannot choose the controls. */
@@ -191,5 +189,5 @@
   await expect(keyboardGuide(page)).toBeVisible({ visible: keyboard });
   await expect(touchGuide(page)).toBeVisible({ visible: !keyboard });
-  await expect(comingSoon(page)).toBeVisible({ visible: !keyboard });
+  await expect(page.getByText(/coming soon/i)).toHaveCount(0);
   await expect(page.getByRole("radio")).toHaveCount(4);
   await expect(page.locator("#quality select")).toHaveCount(0);
--- a/tests/virtualJoystick.test.ts
+++ b/tests/virtualJoystick.test.ts
@@ -75,6 +75,6 @@
 test("AC11: the guide and the documents describe the joystick", () => {
   const page = read("index.html");
-  assert.ok(page.includes("The right buttons are coming soon."));
-  assert.ok(!page.includes("Touch controls are coming soon."));
+  assert.ok(page.includes("Left joystick"));
+  assert.doesNotMatch(page, /coming soon/i);

   const controls = read("docs/controls.md");
--- a/tests/quality.test.ts
+++ b/tests/quality.test.ts
@@ -177,5 +177,5 @@
   for (const [path, topics] of [
     ["graphics-quality.md", ["EARTH_SIZES", "0.63", "1.45", "4.10", "4096"]],
-    ["controls.md", ["index.html", "data-scheme", "coming soon", "KAN-43"]],
+    ["controls.md", ["index.html", "data-scheme", "KAN-43"]],
     ["architecture.md", ["control guide"]],
     ["browser-tests.md", ["control guide"]],
```

### `e2e/mobile-controls.e2e.ts`, a fájl végére

```ts
// --- KAN-44: the buttons on the right ---

/** The three buttons from the top, with the key that does the same. */
const KEYS = ["KeyF", "KeyE", "KeyG"] as const;
type Key = (typeof KEYS)[number];
const buttonSelector = (key: Key) => `#action-buttons [data-key="${key}"]`;
/** The middle of a button. */
async function center(page: Page, key: Key) {
  const { x, y, width, height } = await box(page, buttonSelector(key));
  return { x: x + width / 2, y: y + height / 2 };
}
/** The keys of the buttons that look pressed. */
const pressedButtons = (page: Page) =>
  page
    .locator("#action-buttons .pressed")
    .evaluateAll((all) => all.map((one) => (one as HTMLElement).dataset.key));
const flip = async (page: Page) => (await state(page))!.flip;
const maneuver = async (page: Page) => (await state(page))!.maneuver;
const smoke = async (page: Page) => (await state(page))!.smoke;

for (const input of ["buttons", "keys"] as const)
  test(`KAN-44 AC1: the ${input} start the three actions`, async ({ page }) => {
    await fly(page);
    const touch = await touchscreen(page);
    const use = async (key: Key) => {
      const { x, y } = await center(page, key);
      if (input === "keys") return page.keyboard.press(key);
      await touch.press(1, x, y);
      await touch.lift(1);
    };
    await use("KeyF");
    await expect.poll(() => flip(page)).toBeCloseTo(Math.PI, 5);
    await use("KeyF");
    await expect.poll(() => flip(page)).toBe(0);
    await use("KeyE");
    expect(await maneuver(page)).toBe("loop");
    await expect.poll(() => maneuver(page)).toBeNull();
    await use("KeyE");
    expect(await maneuver(page)).toBe("roll");
    await use("KeyG");
    expect(await smoke(page)).toBe(true);
    await use("KeyG");
    expect(await smoke(page)).toBe(false);
  });

test("KAN-44 AC2: holding and moving the finger does not repeat", async ({
  page,
}) => {
  await fly(page);
  const { x, y } = await center(page, "KeyG");
  const touch = await touchscreen(page);
  await touch.press(1, x, y);
  // Every change of the smoke would be a repeated action.
  const start = Date.now();
  for (let step = 0; Date.now() - start < 1200; step++) {
    // On the button, then beside it, over the other buttons too.
    await touch.move(1, x - (step % 5) * 20, y - (step % 4) * 50);
    expect(await smoke(page)).toBe(true);
    expect(await maneuver(page)).toBeNull();
  }
  await touch.lift(1);
  expect(await smoke(page)).toBe(true);
  expect(await flip(page)).toBe(0);
  expect(await pressedButtons(page)).toEqual([]);
  // A finger that only slides onto a button does not start anything.
  await touch.press(1, 100, 150);
  await touch.move(1, x, y);
  await touch.lift(1);
  expect(await smoke(page)).toBe(true);
});

test("KAN-44 AC3: two fingers use two buttons", async ({ page }) => {
  await fly(page);
  const top = await center(page, "KeyF");
  const bottom = await center(page, "KeyG");
  const touch = await touchscreen(page);
  await touch.press(1, top.x, top.y);
  await touch.press(2, bottom.x, bottom.y);
  expect(await smoke(page)).toBe(true);
  expect(await pressedButtons(page)).toEqual(["KeyF", "KeyG"]);
  // A third finger on a pressed button.
  await touch.press(3, bottom.x + 5, bottom.y);
  expect(await smoke(page)).toBe(true);
  await touch.lift(3);
  expect(await pressedButtons(page)).toEqual(["KeyF", "KeyG"]);
  await touch.lift(1);
  expect(await pressedButtons(page)).toEqual(["KeyG"]);
  await touch.lift(2);
  expect(await pressedButtons(page)).toEqual([]);
  expect(await smoke(page)).toBe(true);
  await expect.poll(() => flip(page)).toBeCloseTo(Math.PI, 5);
});

for (const reason of [
  "pointercancel",
  "lostpointercapture",
  "visibilitychange",
  "blur",
])
  test(`KAN-44 AC4: ${reason} releases the button`, async ({ page }) => {
    await fly(page);
    const { x, y } = await center(page, "KeyG");
    const button = page.locator(buttonSelector("KeyG"));
    await button.evaluate((element) => {
      element.addEventListener("pointerdown", (event) => {
        element.dataset.pointer = String((event as PointerEvent).pointerId);
      });
    });
    const touch = await touchscreen(page);
    await touch.press(1, x, y);
    // The capture takes effect with the first movement; before it, it cannot be lost.
    await touch.move(1, x + 3, y);
    expect(await pressedButtons(page)).toEqual(["KeyG"]);
    if (reason === "pointercancel") await touch.cancel();
    else {
      await button.evaluate((element, name) => {
        if (name === "lostpointercapture")
          element.releasePointerCapture(
            Number((element as HTMLElement).dataset.pointer),
          );
        else if (name === "blur") window.dispatchEvent(new Event("blur"));
        else {
          // A headless page cannot really go to the background.
          Object.defineProperty(document, "hidden", { value: true });
          document.dispatchEvent(new Event("visibilitychange"));
        }
      }, reason);
      // The browser reports the lost capture together with the next movement.
      await touch.move(1, x - 3, y);
    }
    await expect.poll(() => pressedButtons(page)).toEqual([]);
    if (reason !== "pointercancel") await touch.lift(1);
    expect(await smoke(page)).toBe(true);
    // The next touch works, and only once.
    await touch.press(2, x, y);
    expect(await smoke(page)).toBe(false);
    await touch.lift(2);
    expect(await smoke(page)).toBe(false);
  });

test("KAN-44 AC5: the buttons do not disturb the turn", async ({ page }) => {
  await fly(page);
  const { x, y, radius } = await circle(page);
  const centers = new Map<Key, { x: number; y: number }>();
  for (const key of KEYS) centers.set(key, await center(page, key));
  const touch = await touchscreen(page);
  await touch.press(1, x, y);
  await touch.move(1, x - radius * 0.8, y);
  await expectControls(page, "left");
  for (const [key, middle] of centers) {
    await touch.press(2, middle.x, middle.y);
    await expectControls(page, "left");
    expect(await pressedButtons(page)).toEqual([key]);
    await touch.lift(2);
    await expectControls(page, "left");
  }
  expect(await maneuver(page)).toBe("loop");
  expect(await smoke(page)).toBe(true);
  await expect.poll(() => flip(page)).toBeCloseTo(Math.PI, 5);
  // The browser cancels all fingers together, so this one is only simulated.
  const { x: smokeX, y: smokeY } = centers.get("KeyG")!;
  await touch.press(2, smokeX, smokeY);
  await page.locator(buttonSelector("KeyG")).evaluate((element) => {
    for (const type of ["pointercancel", "lostpointercapture"])
      element.dispatchEvent(
        new PointerEvent(type, { pointerId: 999, bubbles: true }),
      );
  });
  await expectControls(page, "left");
  expect(await pressedButtons(page)).toEqual(["KeyG"]);
  // Releasing the joystick leaves the button pressed.
  await touch.lift(1);
  await expectControls(page);
  expect(await pressedButtons(page)).toEqual(["KeyG"]);
  await touch.lift(2);
  expect(await pressedButtons(page)).toEqual([]);
});

test("KAN-44 AC6: the buttons appear together with the first frame", async ({
  page,
}) => {
  const buttons = page.locator("#action-buttons");
  const release = await holdEarth(page);
  await page.goto("/");
  await expect(page.locator("#quality")).toBeVisible();
  await expect(buttons).toBeHidden();
  await page.getByRole("radio", { name: /– 1K/ }).check();
  await page.getByRole("button", { name: "Start flight" }).click();
  await expect(page.locator("#loading")).toBeVisible();
  await expect(buttons).toBeHidden();
  release();
  for (const key of KEYS)
    await expect(page.locator(buttonSelector(key))).toBeVisible();
  expect((await state(page))!.frames).toBeGreaterThan(0);
});

test("KAN-44 AC7: the buttons and the compass fit on every screen", async ({
  page,
}) => {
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
    const name = `${width}×${height}`;
    // The plane flies in the middle of the picture.
    const half = Math.min(width, height) * 0.15;
    const areas = [
      {
        ...{ label: "plane", x: width / 2 - half, y: height / 2 - half },
        ...{ width: 2 * half, height: 2 * half },
      },
    ];
    for (const label of [
      ...KEYS.map(buttonSelector),
      ...["#compass", "#joystick", "#speed", "#change-quality"],
    ])
      areas.push({ label, ...(await box(page, label)) });
    const buttons = areas.slice(1, 4);
    const compass = areas[4];
    for (const area of [...buttons, compass]) {
      expect(area.x, name).toBeGreaterThanOrEqual(0);
      expect(area.y, name).toBeGreaterThanOrEqual(0);
      expect(area.x + area.width, name).toBeLessThanOrEqual(width);
      expect(area.y + area.height, name).toBeLessThanOrEqual(height);
    }
    for (const button of buttons) {
      expect(button.x, name).toBeGreaterThan(width / 2);
      expect(button.width, name).toBeGreaterThanOrEqual(48);
      expect(button.width, name).toBeLessThanOrEqual(64);
      expect(button.height, name).toBeCloseTo(button.width, 1);
    }
    // From the top: the compass, F, E and G.
    const column = [compass, ...buttons];
    for (let i = 1; i < column.length; i++)
      expect(
        column[i].y - column[i - 1].y - column[i - 1].height,
        `${name}: gap above ${column[i].label}`,
      ).toBeGreaterThanOrEqual(7.9);
    for (const one of column)
      for (const other of areas) {
        if (one === other) continue;
        const apart =
          one.x + one.width <= other.x ||
          other.x + other.width <= one.x ||
          one.y + one.height <= other.y ||
          other.y + other.height <= one.y;
        expect(apart, `${name}: ${one.label}, ${other.label}`).toBe(true);
      }
  }
});

test("KAN-44 AC8: the guide explains the drawings of the buttons", async ({
  page,
}) => {
  await page.goto("/");
  const guide = page.getByRole("region", { name: "Touch controls" });
  await expect(guide).toBeVisible();
  await expect(page.getByText(/coming soon/i)).toHaveCount(0);
  for (const [key, meaning] of [
    ["KeyF", "upside down"],
    ["KeyE", "aerobatics"],
    ["KeyG", "smoke"],
  ] as const) {
    // The term with the drawing is followed by its meaning.
    const drawing = await page
      .locator(`${buttonSelector(key)} use`)
      .getAttribute("href", { timeout: 5000 });
    const icon = guide.locator(`dt svg:has(use[href="${drawing}"])`);
    await expect(icon).toBeVisible();
    const { width, height } = (await icon.boundingBox())!;
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(16);
    await expect(
      guide.locator(`dt:has(use[href="${drawing}"]) + dd`),
    ).toContainText(meaning);
    // The drawing exists and is not empty.
    const size = await icon.locator("use").evaluate((use) => {
      const { width: w, height: h } = (use as SVGGraphicsElement).getBBox();
      return Math.min(w, h);
    });
    expect(size).toBeGreaterThan(0);
  }
});
```

## 2. A gombok mutatókezelése — kész

**Fájlok:** új `src/controls/actionButtons.ts`; módosul a `vitest.config.ts` és a
`docs/COVERAGE.md`.

**Változás:** a `createActionButtons()` minden gombhoz külön jegyzi meg a mutatót.
Lenyomáskor egyszer lefuttatja a gomb műveletét, rögzíti a mutatót, és felteszi a
`pressed` osztályt. Lenyomott gombon más ujjat nem fogad. A feloldás közös függvény a
spec összes megszakító eseményére, és nem indít műveletet; háttérbe váltáskor és `blur`
eseménynél mindhárom gombot feloldja. Ismeretlen `data-key` esetén induláskor beszédes
hibát dob, hogy az elírás ne maradjon rejtve. A modul bekerül a mért modulok és a
`docs/COVERAGE.md` listájába.

**Kritériumok:** AC2, AC3, AC4.

**Tesztek:** a `tests/actionButtons.test.ts` AC2, AC3 és AC4 tesztjei; előtte piros, utána
zöld. Új egységtesztek ugyanott:

- „a visible page does not release a button”: látható lapnál a `visibilitychange` után a
  lenyomott gombon marad a `pressed` osztály.
- „a button without an action is reported”: `KeyX` kódú gombnál a hívás hibát dob, és az
  üzenetben szerepel a `KeyX`.

**Ellenőrzés:** `npx vitest run tests/actionButtons.test.ts tests/docs.test.ts`,
`npm run typecheck`, `npx eslint src tests`,
`npx prettier --check src tests docs vitest.config.ts`.

## 3. Megjelenés és bekötés (magas kockázat) — kész

**Fájlok:** módosul az `index.html`, a `src/style.css` és a `src/main.ts`.

**Változás:**

- `index.html`: a három rajz egyszer, közös szimbólumként szerepel; a gombok és az
  útmutató is erre hivatkozik. A gombok a `#hud` elemben, alapból rejtve. Az útmutató
  „Right buttons” sora helyett soronként egy rajz és a jelentése áll, a megjegyzés törlődik.
- `src/style.css`: a gombok oszlopa a jobb alsó sarokban, 48 és 64 képpont közötti
  átmérővel, a joystickéval egyező színekkel, lenyomva eltérő háttérrel. A gombokon nincs
  görgetés, nagyítás és kijelölés. Az iránytű a gombok fölé kerül, ha a gombok láthatók.
- `src/main.ts`: az F, E és G művelete közös objektumba kerül, ezt kapja a `createInput()`
  és joystick módban a `createActionButtons()` is, még a képkockaciklus indulása előtt.

**Kritériumok:** AC1–AC8, és az AC9 megjegyzésre vonatkozó része.

**Tesztek:** az `e2e/mobile-controls.e2e.ts` és az `e2e/device-detection.e2e.ts` összes
tesztje; előtte piros, utána zöld. A `tests/virtualJoystick.test.ts` AC11 tesztje is zöld
lesz. A többi böngészős teszt, köztük az iránytűé, zöld marad. A rajzokat álló és fekvő
képernyőképen is meg kell nézni.

**Ellenőrzés:** `npm run test:smoke`, `npm run build`, `npm run lint`,
`npx prettier --check src e2e index.html`, majd `graphify update .`.

## 4. Dokumentáció és záró ellenőrzés — kész

**Fájlok:** módosul a `docs/controls.md`, a `docs/architecture.md`, a
`docs/browser-tests.md` és a `docs/compass.md`.

**Változás (angolul):**

- `docs/controls.md`: a gombok működése (lenyomáskor indul, egy ujj egy művelet, a feloldás
  eseményei, miért nem `click`), a `createActionButtons()` bemenete, a `data-key` és a
  `KeyF`, `KeyE`, `KeyG` kapcsolata, hogyan lehet új gombot felvenni, és a valódi telefonon
  végzendő ellenőrzés. Kikerül, hogy a gombok még nem léteznek.
- `docs/architecture.md`: az új modul, és az indulás leírásában a gombok bekötése.
- `docs/browser-tests.md`: a tesztfájl leírásában a gombok.
- `docs/compass.md`: joystick módban az iránytű a gombok fölött van.

**Kritérium:** AC9.

**Tesztek:** a `tests/actionButtons.test.ts` AC9 tesztje előtte piros, utána zöld. A
`tests/docs.test.ts`, a `tests/quality.test.ts` és a `tests/virtualJoystick.test.ts`
tesztjei zöldek maradnak.

**Ellenőrzés:** `npm run test:coverage`, `npm run lint`, `npm run typecheck`, formázás a
módosított fájlokon, `graphify update .`. A végén kritériumonkénti lista készül a
tesztekkel és a tényleges eredményekkel.

**Kézi ellenőrzés (a fejlesztő végzi):** valódi iPhone-on és Android-telefonon a gombok
elérhetősége fordulás közben, a rajzok érthetősége, és hogy a gyors dupla érintés nem
nagyít.

## Lefedettség

| Kritérium | Feladat | Teszt                                                                                                                                                                |
| --------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC1       | 3       | `mobile-controls.e2e.ts` „KAN-44 AC1: the buttons / the keys start the three actions” (2 eset)                                                                       |
| AC2       | 2, 3    | `actionButtons.test.ts` „AC2: touching … runs its action once” (3 eset); `mobile-controls.e2e.ts` „KAN-44 AC2: holding and moving…”                                  |
| AC3       | 2, 3    | `actionButtons.test.ts` „AC3: every button follows its own pointer”; `mobile-controls.e2e.ts` „KAN-44 AC3: two fingers…”                                             |
| AC4       | 2, 3    | `actionButtons.test.ts` „AC4: …” (6 eset); `mobile-controls.e2e.ts` „KAN-44 AC4: … releases the button” (4 eset)                                                     |
| AC5       | 3       | `mobile-controls.e2e.ts` „KAN-44 AC5: the buttons do not disturb the turn”                                                                                           |
| AC6       | 3       | `mobile-controls.e2e.ts` „KAN-44 AC6: the buttons appear…”, „KAN-44 AC6: there are no buttons and the compass stays”                                                 |
| AC7       | 3       | `mobile-controls.e2e.ts` „KAN-44 AC7: the buttons and the compass fit…”                                                                                              |
| AC8       | 3       | `mobile-controls.e2e.ts` „KAN-44 AC8: the guide explains…”; `device-detection.e2e.ts` „KAN-33 AC11: the screen fits…” (2 eset)                                       |
| AC9       | 1–4     | `actionButtons.test.ts` „AC9: the page and the documents…”; `docs.test.ts`; `quality.test.ts` „KAN-33 AC12: …”; `lint`, `typecheck`, `format:check`, build, coverage |

## Graphify queries

- 1. feladat: `graphify query "mobile-controls e2e joystick startGame comingSoon touchGuide"`
- 2. feladat: `graphify explain "createJoystick()"`, `graphify explain "createInput()"`
- 3. feladat: `graphify explain "src_main_start"`,
     `graphify query "createInput toggleFlip smoke toggle createManeuvers createJoystick"`
- 4. feladat: `graphify query "compass HUD position style createCompass"`,
     `graphify query "architecture startup controls joystick browser tests"`
