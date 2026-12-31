import { expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 1280, height: 720 } });

interface AircraftState {
  frames: number;
  speed: number;
  bank: number;
  controls: Record<string, boolean>;
  flip: number;
  maneuver: string | null;
  smoke: boolean;
  puffs: number;
}
const state = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as { __flightSmoke?: () => AircraftState }
      ).__flightSmoke?.() ?? null,
  );
const ready = async (page: Page) => {
  await startGame(page);
  await expect
    .poll(async () => (await state(page))?.frames ?? 0)
    .toBeGreaterThan(1);
};
const kmh = async (page: Page) =>
  Number.parseInt((await page.locator("#speed").textContent()) ?? "", 10);

test("AC23: a sebességmutató bal oldalt, középen áll, az iránytűt nem fedi", async ({
  page,
}) => {
  await ready(page);
  for (const size of [
    { width: 1280, height: 720 },
    { width: 800, height: 900 },
    { width: 390, height: 700 },
  ]) {
    await page.setViewportSize(size);
    const speed = (await page.locator("#speed").boundingBox())!;
    const compass = (await page.locator("#compass").boundingBox())!;
    expect(speed.x).toBeGreaterThanOrEqual(0);
    expect(speed.x + speed.width).toBeLessThan(size.width / 2);
    expect(
      Math.abs(speed.y + speed.height / 2 - size.height / 2),
    ).toBeLessThanOrEqual(1);
    expect(
      speed.x + speed.width <= compass.x || speed.y + speed.height <= compass.y,
    ).toBe(true);
  }
});

test("AC24: csak szám és km/h, átengedi az egeret, követi a sebességet", async ({
  page,
}) => {
  test.slow();
  // The speed changes with the drawn frames, and a small picture is drawn faster.
  await page.setViewportSize({ width: 480, height: 270 });
  await ready(page);
  const speed = page.locator("#speed");
  await expect(speed).toHaveText(/^\d+ km\/h$/);
  expect(await kmh(page)).toBe(240);
  const hit = await speed.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return document.elementFromPoint(
      box.x + box.width / 2,
      box.y + box.height / 2,
    )?.tagName;
  });
  expect(hit).toBe("CANVAS");
  await page.keyboard.down("w");
  await expect.poll(() => kmh(page)).toBeGreaterThan(350);
  await page.keyboard.up("w");
  await page.keyboard.down("s");
  await expect.poll(() => kmh(page)).toBeLessThan(190);
  await page.keyboard.up("s");
  // A lassú CI-renderelés miatt a közepes sebesség elérése tovább tarthat.
  await expect.poll(() => kmh(page), { timeout: 180_000 }).toBe(240);
});

test("AC9, AC12, AC17: F, E és G a böngészőben is működik, hiba nélkül", async ({
  page,
}) => {
  // A két manőver legalább 72 képkocka. A méret itt nem számít, a kisebb ablak
  // viszont gyorsítja a szoftveres rajzolást.
  await page.setViewportSize({ width: 640, height: 360 });
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await ready(page);

  await page.keyboard.press("f");
  await expect
    .poll(async () => (await state(page))?.flip)
    .toBeCloseTo(Math.PI, 5);
  await page.keyboard.press("g");
  await expect.poll(async () => (await state(page))?.smoke).toBe(true);
  await expect
    .poll(async () => (await state(page))?.puffs ?? 0)
    .toBeGreaterThan(3);
  for (const maneuver of ["loop", "roll"]) {
    await page.keyboard.press("e");
    await expect.poll(async () => (await state(page))?.maneuver).toBe(maneuver);
    // A hurok legalább 44 képkocka (2,2 s / 0,05 s), a lassú CI-n ez sokáig tart.
    await expect
      .poll(async () => (await state(page))?.maneuver, { timeout: 60_000 })
      .toBe(null);
  }
  await page.keyboard.press("g");
  await expect.poll(async () => (await state(page))?.smoke).toBe(false);
  expect(errors).toEqual([]);
});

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
