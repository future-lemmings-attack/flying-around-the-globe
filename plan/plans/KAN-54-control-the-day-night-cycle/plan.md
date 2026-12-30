Spec: plan/spec/KAN-54/spec.md
Execution: inline

# KAN-54 megvalósítás: a napszakváltás vezérlése

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`: **magas kockázat**, god node. Itt változik a képkocka időmérése, a Nap mozgatása és a panel
  bekötése. Minden böngészős teszt ezen fut át.
- `src/earth/dayNight.ts`: a `start()`, a felhők, a folyók és a gömb anyaga ugyanazt a napirány-vektort kapja, ezért
  azt csak helyben szabad módosítani. A `createDayNight()` és a `setSun()` viselkedése nem változik.
- `createQualityPanel()`, `createDestinationPanel()`: csak a `start()` hívja őket. A kódjuk nem változik, a kölcsönös
  bezárást a `start()` köti be, ahogy eddig.
- `src/style.css`: a `#guide`, az `#arrival` és a `#destination` helye is változik. Érintett tesztek:
  `mobile-controls`, `destination`, `guide`, `quality-switch`, `adaptive-quality`.
- `cameraPlace()`, `advanceFlight()`, shaderek, `src/input.ts`: nem változnak.

## Pontosítások a spechez

- A gomb egy 44 képpontos, rajzos gomb, „Time of day” hozzáférhető névvel és súgószöveggel: a felirat kis kijelzőn nem
  férne el a többi vezérlő mellett.
- Az időmérés külön, tiszta modulba kerül (`src/frameClock.ts`), hogy tesztórával vizsgálható legyen.
- A napóra két további tagot kap: `start(position)` induláskor azonnal a helyére teszi a Napot, `hold()` pedig a
  `__setSun()` teszthorog számára rögzíti.
- Az új logikai tesztek külön fájlba kerülnek (`tests/solar-time.test.ts`), így a KAN-53 tesztjei az 1. feladat után
  is zöldek maradnak.
- Az induló Nap 34,6° helyett 25°-ra lesz a géptől, ezért az induló kép árnyékai rövidebbek.

## Kísérlettel igazolt tények

- Az AC1–AC5 logikai tesztje egy eldobott, repón kívüli prototípussal zöld; a böngészős és a dokumentációs tesztek
  típus- és lintellenőrzése hibátlan. Az utóbbiak még nem futottak megvalósítás ellen.
- A Playwright órájával tíz perc kihagyás pontosan egy képkocka. A mai játék ekkor 0,05 s-ot lép.
- A géptől a képen legfeljebb 41,9°-ra lévő felszín látszik.
- Ezen a gépen a Chromiumhoz hiányzik a `libnspr4`, a `libnss3` és a `libasound2`. Megoldás:
  `npx playwright install-deps chromium` (rendszergazdai jog kell), vagy a csomagok kibontása egy ideiglenes mappába
  és `LD_LIBRARY_PATH`; az utóbbival a játék elindult.

## Szabályok

- Előbb a teszt, utána a kód. Kódmódosítás után `graphify update .`. Az új kódhoz angol komment kell (cél, bemenet,
  visszatérési érték), a `docs/` angol. Commit csak kérésre. Playwright egyszerre egy példányban.
- Ellenőrzés minden feladat végén: `npx vitest run <fájl>`, böngészős tesztnél `npx playwright test <fájl>`, majd
  `npx tsc --noEmit`, `npx eslint <fájlok>`, `npx prettier --check <fájlok>`.

## Feladatok

### 1. AC-tesztek — kész

**Fájlok:** új `tests/solar-time.test.ts`; bővül `e2e/day-night.e2e.ts` és `tests/docs.test.ts`.
**Piros:** nincs `createSolarTime()`, `frameClock.ts`, panel és dokumentáció. **Zöld:** AC1–AC5 logikája a 2. és 3.,
a böngészős tesztek a 4. és 5., az AC7 a 6. feladat végén.

`tests/solar-time.test.ts`:

```ts
// The time of the day (KAN-54): the constant day, the speed of the cycle, the time in the
// background and the border of the cycle. A test clock replaces the browser. The panel is
// tested by e2e/day-night.e2e.ts. See docs/day-night.md.
import assert from "node:assert/strict";
import { Color, MathUtils, Scene, Vector3 } from "three";
import { test } from "vitest";
import {
  createDayNight,
  createSolarTime,
  sunDirection,
  sunlight,
} from "../src/earth/dayNight.ts";
import { createFlight, NO_CONTROLS } from "../src/flight.ts";
import { createFrameClock } from "../src/frameClock.ts";
import { createManeuvers, stepFlight } from "../src/maneuvers.ts";

/** The time of a frame in seconds, the longest that the game uses. */
const FRAME = 0.05;
/** The seconds of a whole day at speed 1. */
const DAY = 600;
/** The fastest turn of the Sun after a change of the mode, in radians per second. */
const TURN = Math.PI / 3;
const START = sunDirection(-30, 26);
const near = (a: number, b: number, limit = 1e-6) =>
  assert.ok(Math.abs(a - b) <= limit, `${a} and ${b}`);

/** Creates the Sun of the game at the start of the flight. */
function createSun() {
  const direction = sunDirection(-15, 60);
  const time = createSolarTime(direction);
  time.start(START);
  /** Passes the given seconds in frames. Returns the largest turn of one frame. */
  const pass = (seconds: number, position = START) => {
    let largest = 0;
    for (let i = 0; i < Math.round(seconds / FRAME); i++) {
      const before = direction.clone();
      time.advance(FRAME, position);
      largest = Math.max(largest, before.angleTo(direction));
    }
    return largest;
  };
  return { direction, time, pass };
}

test("KAN-54 AC1: the constant day stays bright on a flight around the Earth", () => {
  const { direction, time } = createSun();
  assert.equal(time.mode, "day");
  const day = createDayNight(new Scene());
  // Over both poles, back to the start and further.
  const flight = createFlight(START.clone(), new Vector3(0, 1, 0));
  const maneuvers = createManeuvers();
  const color = new Color();
  let travelled = 0;
  while (travelled < 2.2 * Math.PI) {
    // The ground 42 degrees away is the farthest in the picture.
    const farthest =
      flight.position.angleTo(direction) + MathUtils.degToRad(42);
    assert.deepEqual(
      sunlight(Math.cos(farthest), color).toArray(),
      [1, 1, 1],
      `after ${travelled}`,
    );
    const { lat, lon } = placeOf(direction);
    day.setSun(lat, lon);
    day.update(flight.position);
    assert.deepEqual(day.light.toArray(), [1, 1, 1]);
    near(direction.length(), 1);
    const before = flight.position.clone();
    stepFlight(flight, maneuvers, NO_CONTROLS, FRAME);
    travelled += before.angleTo(flight.position);
    time.advance(FRAME, flight.position);
  }
});

test("KAN-54 AC2: the Sun moves ten times as far at ten times the speed", () => {
  const measure = (speed: number) => {
    const { direction, time, pass } = createSun();
    time.setMode("cycle");
    // The Sun reaches the path of the cycle first.
    pass(3);
    time.setSpeed(speed);
    const phase = time.phase;
    const before = direction.clone();
    pass(10);
    return {
      phase: MathUtils.euclideanModulo(time.phase - phase, 1),
      angle: before.angleTo(direction),
    };
  };
  const [slow, fast] = [measure(1), measure(10)];
  near(slow.phase, 10 / DAY);
  near(fast.phase, 10 * slow.phase);
  assert.ok(fast.angle > 5 * slow.angle, `${fast.angle}, ${slow.angle}`);
});

test("KAN-54 AC3: ten minutes in the background do not move the Sun", () => {
  const { direction, time } = createSun();
  const clock = createFrameClock();
  time.setMode("cycle");
  let now = 1000;
  const frame = (milliseconds: number) => {
    now += milliseconds;
    time.advance(clock.next(now), START);
  };
  for (let i = 0; i < 200; i++) frame(16);
  const phase = time.phase;
  const before = direction.clone();
  clock.reset();
  frame(600_000);
  assert.equal(time.phase, phase);
  assert.deepEqual(direction, before);
  // Then it goes on from there.
  frame(16);
  near(time.phase - phase, (0.016 * time.speed) / DAY, 1e-9);
});

test("KAN-54 AC4: the end of a whole day is not a jump", () => {
  const { direction, time, pass } = createSun();
  time.setMode("cycle");
  time.setSpeed(10);
  pass(3);
  const step = (FRAME * 10) / DAY;
  let borders = 0;
  // Two whole days of one minute.
  for (let i = 0; i < 2 * (DAY / 10 / FRAME); i++) {
    const phase = time.phase;
    const before = direction.clone();
    const light = sunlight(START.dot(direction), new Color()).toArray();
    time.advance(FRAME, START);
    assert.ok(time.phase >= 0 && time.phase < 1);
    near(MathUtils.euclideanModulo(time.phase - phase, 1), step, 1e-9);
    assert.ok(before.angleTo(direction) <= step * 2 * Math.PI + 1e-6);
    sunlight(START.dot(direction), new Color())
      .toArray()
      .forEach((value, channel) =>
        assert.ok(Math.abs(value - light[channel]) < 0.03, `flash at ${i}`),
      );
    if (time.phase < phase) {
      borders++;
      // The rest of the step is kept.
      near(time.phase, phase + step - 1, 1e-9);
    }
  }
  assert.equal(borders, 2);
});

test("KAN-54 AC5: a change of the mode or of the speed is gradual", () => {
  const { direction, time, pass } = createSun();
  const limit = TURN * FRAME + 1e-6;
  time.setMode("cycle");
  assert.ok(pass(3) <= limit);
  time.setSpeed(10);
  // Until midnight at the plane.
  let frames = 0;
  while (START.dot(direction) > -0.7) {
    assert.ok(++frames < 2000, "the night never comes");
    pass(FRAME);
  }
  const phase = time.phase;
  time.setSpeed(1);
  assert.equal(time.phase, phase);

  time.setMode("day");
  assert.ok(pass(3) <= limit);
  const light = sunlight(START.dot(direction), new Color()).toArray();
  assert.deepEqual(light, [1, 1, 1]);
  // The Sun on the exact opposite side has no shortest way.
  direction.copy(START).negate();
  assert.ok(pass(3) <= limit);
  assert.ok(START.angleTo(direction) < MathUtils.degToRad(25.01));
});

/** Returns the place in degrees where the Sun is overhead. */
function placeOf({ x, y, z }: Vector3) {
  return {
    lat: MathUtils.radToDeg(Math.asin(MathUtils.clamp(y, -1, 1))),
    lon: MathUtils.radToDeg(Math.atan2(-z, x)),
  };
}
```

Az `e2e/day-night.e2e.ts` végére:

```ts
/** The state of the time of the day in the game (KAN-54). */
interface DayState extends GameState {
  gameTime: number;
  dayMode: "day" | "cycle";
  daySpeed: number;
  dayPhase: number;
  sun: [number, number, number];
}
const dayState = async (page: Page) => (await state(page)) as DayState;
const dayButton = (page: Page) =>
  page.getByRole("button", { name: "Time of day" });
const dayPanel = (page: Page) => page.locator("#day-night");
const constantDay = (page: Page) =>
  page.getByRole("radio", { name: "Constant day" });
const dayCycle = (page: Page) =>
  page.getByRole("radio", { name: "Day-night cycle" });
const speedSlider = (page: Page) => page.getByRole("slider", { name: "Speed" });
/** The angle between two directions of the Sun, in radians. */
const angleBetween = (a: number[], b: number[]) =>
  2 * Math.asin(Math.hypot(...a.map((value, i) => value - b[i])) / 2);

test("KAN-54 AC1, AC2, AC6: the panel changes the mode and the speed", async ({
  page,
}) => {
  await startGame(page);
  await expect(page.locator("#speed")).toBeVisible();
  const start = await dayState(page);
  expect(start.dayMode).toBe("day");
  expect(start.light).toEqual([1, 1, 1]);
  // At most 25 degrees from the plane.
  expect(start.sunHeight).toBeGreaterThan(Math.cos((25.1 * Math.PI) / 180));

  // The mouse.
  await expect(dayPanel(page)).toBeHidden();
  await dayButton(page).click();
  await expect(dayButton(page)).toHaveAttribute("aria-expanded", "true");
  await expect(constantDay(page)).toBeChecked();
  await expect(speedSlider(page)).toBeDisabled();
  await dayCycle(page).check();
  await expect(speedSlider(page)).toBeEnabled();
  await expect(speedSlider(page)).toHaveValue("5");
  await expect(dayPanel(page)).toContainText("One day: 2 min");
  const first = await dayState(page);
  expect(first.dayMode).toBe("cycle");
  await expect
    .poll(async () => (await dayState(page)).dayPhase)
    .not.toBe(first.dayPhase);

  // The keyboard.
  await speedSlider(page).focus();
  await page.keyboard.press("End");
  await expect(dayPanel(page)).toContainText("One day: 1 min");
  expect((await dayState(page)).daySpeed).toBe(10);
  await page.keyboard.press("Home");
  await expect(dayPanel(page)).toContainText("One day: 10 min");
  expect((await dayState(page)).daySpeed).toBe(1);
  await page.keyboard.press("Escape");
  await expect(dayPanel(page)).toBeHidden();
  await expect(dayButton(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await dayCycle(page).focus();
  await page.keyboard.press("ArrowUp");
  await expect(constantDay(page)).toBeChecked();
  expect((await dayState(page)).dayMode).toBe("day");
  await expect(speedSlider(page)).toBeDisabled();
});

test("KAN-54 AC3, AC4: the background does not move the Sun", async ({
  page,
}) => {
  /** Tells the page that it is hidden or visible; a headless page is always visible. */
  const setHidden = (hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        value,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  await page.clock.install();
  await startGame(page);
  await expect(page.locator("#speed")).toBeVisible();
  await dayButton(page).click();
  await dayCycle(page).check();
  await speedSlider(page).fill("10");
  // From here only the test moves the time.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.clock.runFor(3000);
  const before = await dayState(page);

  await setHidden(true);
  await setHidden(false);
  // One frame, ten minutes later.
  await page.clock.fastForward(600_000);
  const back = await dayState(page);
  expect(back.frames).toBe(before.frames + 1);
  expect(back.dayPhase).toBe(before.dayPhase);
  expect(back.sun).toEqual(before.sun);

  await page.clock.runFor(200);
  const later = await dayState(page);
  const seconds = later.gameTime - back.gameTime;
  expect(seconds).toBeGreaterThan(0);
  expect(seconds).toBeLessThan(0.25);
  // Speed 10 is one turn in a minute.
  const angle = angleBetween(back.sun, later.sun);
  expect(angle).toBeGreaterThan(0);
  expect(angle).toBeLessThanOrEqual((seconds * 2 * Math.PI) / 60 + 1e-6);
});

test("KAN-54 AC5: the constant day ends the night", async ({ page }) => {
  await startGame(page);
  await expect(page.locator("#speed")).toBeVisible();
  // The Sun of a test stays until the next choice of a mode.
  const night = (await setSun(page, [30, -154])) as DayState;
  expect(Math.max(...night.light)).toBeLessThan(0.2);
  await dayButton(page).click();
  await dayCycle(page).check();
  await constantDay(page).check();
  await expect
    .poll(async () => (await dayState(page)).light)
    .toEqual([1, 1, 1]);
  expect((await dayState(page)).gameTime - night.gameTime).toBeGreaterThan(1);
  await expect(page.locator("#error")).toBeHidden();
});

for (const [width, height] of [
  [320, 568],
  [568, 320],
  [568, 232],
])
  test.describe(`KAN-54 on ${width} x ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });
    test("AC6: the button covers nothing, and only one panel is open", async ({
      page,
    }) => {
      await startGame(page);
      await expect(page.locator("#joystick")).toBeVisible();
      await expect(page.locator("#destination-open")).toBeVisible();
      const button = (await dayButton(page).boundingBox())!;
      expect(button.width).toBeGreaterThanOrEqual(44);
      expect(button.height).toBeGreaterThanOrEqual(44);
      for (const selector of [
        ...["#change-quality", "#destination-open", "#speed", "#joystick"],
        ...["#compass", "#action-buttons"],
      ]) {
        const other = (await page.locator(selector).boundingBox())!;
        const apart =
          button.x + button.width <= other.x ||
          other.x + other.width <= button.x ||
          button.y + button.height <= other.y ||
          other.y + other.height <= button.y;
        expect(apart, selector).toBe(true);
      }

      await dayButton(page).tap();
      await dayCycle(page).tap();
      await expect(speedSlider(page)).toBeEnabled();
      const box = (await dayPanel(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(height);

      for (const [opener, panel] of [
        ["#change-quality", "#quality-panel"],
        ["#destination-open", "#destination"],
      ]) {
        await page.locator(opener).tap();
        await expect(page.locator(panel)).toBeVisible();
        await expect(dayPanel(page)).toBeHidden();
        // Closed first, because on a small screen it may cover the button.
        await page.locator(opener).tap();
        await dayButton(page).tap();
        await expect(dayPanel(page)).toBeVisible();
        await page.locator(opener).tap();
        await expect(dayPanel(page)).toBeHidden();
        await page.locator(opener).tap();
      }
      // An open panel is closed by the button of the time too.
      await page.locator("#change-quality").tap();
      await dayButton(page).dispatchEvent("click");
      await expect(page.locator("#quality-panel")).toBeHidden();
      await expect(dayPanel(page)).toBeVisible();
    });
  });
```

A `tests/docs.test.ts` végére:

```ts
test("KAN-54 AC7: the time of the day is documented", () => {
  const day = read("docs/day-night.md");
  for (const topic of [
    ...["## The time of the day", "Constant day", "Day-night cycle"],
    ...["createSolarTime(", "createFrameClock()", "createDayNightPanel("],
    ...["src/dayNightPanel.ts", "src/frameClock.ts"],
    ...["advance(", "setMode(", "setSpeed(", "hold()", "dayPhase"],
    ...["25°", "60°", "10 minutes", "background"],
    ...["tests/solar-time.test.ts", "e2e/day-night.e2e.ts"],
  ])
    assert.ok(day.includes(topic), topic);
  assert.doesNotMatch(day, /[áéíóöőúüű]/i);
  // Sentences that were true only until this change.
  assert.doesNotMatch(day, /does not move it yet/);
  assert.doesNotMatch(day, /the player cannot control the time of the day/);
  for (const path of ["src/dayNightPanel.ts", "src/frameClock.ts"])
    assert.ok(read("docs/architecture.md").includes(path), path);
});
```

**Ellenőrzés:** `npx vitest run tests/solar-time.test.ts tests/docs.test.ts` és
`npx playwright test e2e/day-night.e2e.ts -g KAN-54`: minden új teszt a fenti okból piros, a régiek zöldek.

### 2. Napóra: `src/earth/dayNight.ts` (AC1, AC2, AC4, AC5) — kész

**Változás:** új `createSolarTime(direction)`, amely a kapott vektort helyben módosítja.

- Állandók: 25°-os távolság, 60°/s forgási korlát, 600 s-os nap 1× sebességnél, 1–10 közötti sebesség, alapérték 5.
- `advance(delta, position)` állandó nappalnál a Napot a gép felé fordítja, amíg 25°-on belülre nem ér. Ciklusban
  lépteti a fázist (euklideszi maradékkal), majd a −15° szélességi kör megfelelő pontja felé fordítja a Napot. A
  fordulás mindkét esetben a legrövidebb íven és legfeljebb a korláttal történik.
- A 0 fázis a 180° hosszúság; a hosszúság a fázissal nyugat felé csökken. Ciklusra váltva a fázis a Nap pillanatnyi
  hosszúságából adódik; ha már ciklus van, nem változik.
- Átellenes helyzetben rögzített, a Napra merőleges tengely. Nulla `delta` semmit sem változtat.

**Egységtesztek** (`tests/solar-time.test.ts`):

- `the speed must be between 1 and 10`: `0`, `11`, `NaN`, `Infinity` → hiba, a sebesség 5 marad.
- `a long step keeps a valid phase`: 10×, 1000 s → a fázis 0 és 1 közötti, a hosszú lépés maradéka.
- `nothing changes without time`: `advance(0, …)` mindkét módban → azonos fázis és irány.
- `the cycle starts from the present Sun`: állandó nappal után ciklus → a Nap hosszúsága az első képkockán legfeljebb
  3°-ot változik; a ciklus ismételt kiválasztása nem módosítja a fázist.
- `a held Sun waits for the next choice`: `hold()` után `advance()` nem mozgat, `setMode()` után igen.

**Piros → zöld:** a függvény hiányzik → AC1, AC2, AC4, AC5 zöld, amint a 3. feladat fájlja is megvan (közös import).

### 3. Képkockaóra: új `src/frameClock.ts` (AC3) — kész

**Változás:** `createFrameClock()`; a `next(time)` a játékidőt adja másodpercben, legfeljebb 0,05-öt, az első hívásra és
`reset()` után 0-t. A `vitest.config.ts` lefedettségi listájába bekerül.

**Egységteszt** (`tests/solar-time.test.ts`): `a frame is at most 0.05 seconds`: 1000, 1016, 2016 ms → 0; 0,016; 0,05.

**Piros → zöld:** nincs ilyen modul → a teljes `tests/solar-time.test.ts` zöld.

### 4. Bekötés a játékba: `src/main.ts` (**magas kockázat**; AC1, AC3, AC4) — kész

**Változás:**

- A `start()` létrehozza a napórát a közös iránnyal, és a gép kezdőhelyével azonnal beállítja a Napot, még a rétegek
  létrehozása előtt.
- A `drawFrame()` a képkockaórától kapja a `delta` értéket, és a `dayNight.update()` előtt hívja az `advance()`-t.
  A `lastTime` változó megszűnik.
- `visibilitychange` eseményre a képkockaóra újraindul, elrejtéskor és visszatéréskor is.
- A `__flightSmoke()` új mezői: `dayMode`, `daySpeed`, `dayPhase`, `sun`. A `__setSun()` a Nap áthelyezése után
  `hold()`-ot hív.

**Tesztek:** a KAN-53 böngészős tesztjei változatlanul zöldek; a `smoke`, `terrain`, `scale` és `city-names` teszt is
lefut, mert az induló Nap máshol áll. A háttér tesztjéhez a panel is kell, az az 5. feladat végén zöld.

### 5. Gomb és panel: új `src/dayNightPanel.ts`, `index.html`, `src/style.css`, `src/main.ts` (AC1–AC6) — kész

**Változás:**

- `index.html`: a `#hud` végén `#day-night-open` gomb és `#day-night` panel. A panelen két választógomb, `Speed` nevű
  csúszka (1–10, egész lépés) és a nap hossza („One day: 2 min”, tört percnél „2 min 30 s”).
- `createDayNightPanel(solarTime, onOpen)`: a `createQualityPanel()` mintájára nyit, zár és kezeli az Escape billentyűt.
  Indításkor a felületet állítja a napórához, mert a böngésző újratöltéskor visszaállíthatja a mezőket.
- `src/main.ts`: a panel az `earth.png` gömbjével is létrejön. Egy panel nyitása a másik kettőt bezárja.
- Elrendezés: alapesetben a gomb a „Destination” gomb alatt van, a `#destination` és az új panel pedig tőle jobbra
  nyílik. 480 képpont szélességig a „Destination” mellett van, a panel mindkettő alatt nyílik. 250 képpontnál
  alacsonyabb érintős ablakban a joystick mellé kerül. 481–600 képpontos álló ablakban a `#guide` és az `#arrival` lejjebb
  csúszik. A panel szükség esetén görög.

**Tesztek:**

- `e2e/mobile-controls.e2e.ts`, `KAN-45 AC3`: a vizsgált elemek közé bekerül a `#day-night-open`. Piros: nincs ilyen
  elem. Zöld: mind a nyolc méreten szabadon áll.
- `e2e/destination.e2e.ts`, `AC8`: ugyanez a kiegészítés.
- Változatlanul zöld: `guide`, `quality-switch`, `adaptive-quality`.

**Piros → zöld:** az `e2e/day-night.e2e.ts` összes KAN-54 tesztje zöld.

### 6. Dokumentáció és záró ellenőrzés (AC7) — kész

**Fájlok:** `docs/day-night.md` (új „The time of the day” fejezet, hangolás, tesztelés, az elavult mondatok törlése),
`docs/architecture.md` (két új fájl), `docs/browser-tests.md` (új állapotmezők).

**Záró ellenőrzés:** `npm test`, `npm run test:coverage`, `npm run lint`, `npm run format:check`, `npm run build`, az
érintett böngészős tesztek, `graphify update .`. Kézi ellenőrzés ciklus közben: másik böngészőlap, majd visszatérés. Ez a
fejlesztőre marad, mert fej nélküli böngészőben nincs valódi háttér.

**Piros → zöld:** `KAN-54 AC7: the time of the day is documented`.

## Lefedettség

| AC  | Feladat | Teszt                                                                                              |
| --- | ------- | -------------------------------------------------------------------------------------------------- |
| AC1 | 2, 4, 5 | `solar-time`: „the constant day stays bright…”; `day-night.e2e`: „AC1, AC2, AC6: the panel…”       |
| AC2 | 2, 5    | `solar-time`: „the Sun moves ten times as far…”; `day-night.e2e`: „AC1, AC2, AC6: the panel…”      |
| AC3 | 3, 4    | `solar-time`: „ten minutes in the background…”; `day-night.e2e`: „AC3, AC4: the background…”       |
| AC4 | 2, 4    | `solar-time`: „the end of a whole day is not a jump”; `day-night.e2e`: „AC3, AC4: the background…” |
| AC5 | 2, 5    | `solar-time`: „a change of the mode or of the speed…”; `day-night.e2e`: „AC5: the constant day…”   |
| AC6 | 5       | `day-night.e2e`: „AC1, AC2, AC6: the panel…” és „AC6: the button covers nothing…”; `KAN-45 AC3`    |
| AC7 | 6       | `docs`: „KAN-54 AC7: the time of the day is documented”                                            |

## Graphify queries

- 1. feladat: `graphify query "day night tests setSun game state"`
- 2. feladat: `graphify explain "createDayNight()"`, `graphify query "sun direction light day night"`
- 3. feladat: `graphify query "visibility hidden game loop delta time"`
- 4. feladat: `graphify explain "src/main.ts"`, `graphify query "drawFrame start flight state"`
- 5. feladat: `graphify explain "createQualityPanel()"`, `graphify explain "createDestinationPanel()"`
- 6. feladat: `graphify explain "Day and night"`
