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
