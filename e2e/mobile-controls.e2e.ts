// The virtual joystick and the action buttons of the running game, with real multi-touch
// input.
import { devices, expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

type Control = "accelerate" | "brake" | "left" | "right";
interface GameState {
  controls: Record<Control, boolean>;
  controlScheme: string;
  frames: number;
  bank: number;
  speed: number;
  flip: number;
  maneuver: "loop" | "roll" | null;
  smoke: boolean;
}
const CRUISE_SPEED = 0.039;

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

/** Keeps the loading screen: the Earth waits until the returned function is called. */
async function holdEarth(page: Page) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/earth\/.*\.(webp|png|jpe?g|avif|ktx2)/, async (route) => {
    await released;
    await route.continue();
  });
  return () => release();
}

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
  await expect.poll(speed).toBeGreaterThan(CRUISE_SPEED + 0.005);
  await touch.move(1, x, y + radius * 0.8);
  await expectControls(page, "brake");
  await expect.poll(speed).toBeLessThan(CRUISE_SPEED - 0.005);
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
    .toBeGreaterThan(CRUISE_SPEED + 0.005);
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
  const release = await holdEarth(page);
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

  test.beforeEach(({ page }) => reportMouse(page));

  test("AC7: there is no joystick with the keyboard controls", async ({
    page,
  }) => {
    await fly(page);
    expect((await state(page))!.controlScheme).toBe("keyboard");
    await expect(joystick(page)).toHaveCount(1);
    await expect(joystick(page)).toBeHidden();
    await page.touchscreen.tap(60, 540);
    await expect(joystick(page)).toBeHidden();
    await expectControls(page);
  });

  test("KAN-44 AC6: there are no buttons and the compass stays", async ({
    page,
  }) => {
    await fly(page);
    expect((await state(page))!.controlScheme).toBe("keyboard");
    await expect(page.locator("#action-buttons")).toHaveCount(1);
    await expect(page.locator("#action-buttons")).toBeHidden();
    const compass = await box(page, "#compass");
    const offset = 390 * 0.055;
    expect(390 - compass.x - compass.width).toBeCloseTo(offset, 0);
    expect(600 - compass.y - compass.height).toBeCloseTo(offset, 0);
    // Touching the place of the buttons does nothing.
    await page.touchscreen.tap(345, 560);
    expect((await state(page))!.smoke).toBe(false);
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
      ...["#change-quality", "#destination-open", "#day-night-open"],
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
