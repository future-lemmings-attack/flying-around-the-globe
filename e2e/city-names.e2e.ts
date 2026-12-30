// The names of the cities next to their places in the game. See docs/destination.md.
import { expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 1280, height: 720 } });

/** The flight starts at 30° S, 26° E and goes north. */
const cities = [
  ["1", "Durban", -29.863067, 30.978065],
  // At the same place as Durban.
  ["2", "Durban Twin", -29.863067, 30.978065],
  ["3", "Windhoek", -22.55941, 17.08323],
  ["4", "Harare", -17.82772, 31.05337],
  ["5", "Honolulu", 21.30694, -157.85833],
  ["6", "Lusaka", -15.40669, 28.28713],
].map(([id, name, lat, lon]) => ({ id, name, country: "ZA", lat, lon }));

interface NamesState {
  frames: number;
  names: { id: string; x: number; y: number }[];
  destination: { id: string; screen: [number, number] } | null;
  lights: [type: string, intensity: number, color: number, place: number[]][];
}
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __flightSmoke: () => NamesState }).__flightSmoke(),
  );
const labels = (page: Page) => page.locator("#city-names > :visible");
const toggle = (page: Page) =>
  page.getByRole("checkbox", { name: "Show city names" });
const openButton = (page: Page) => page.locator("#destination-open");

/** Starts the game with the sample list. Returns the requests of the package. */
async function fly(page: Page) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/earth/")) requests.push(pathname);
  });
  await page.route("**/cities/cities.json", (route) =>
    route.fulfill({ body: JSON.stringify(cities) }),
  );
  await startGame(page);
  await expect(openButton(page)).toBeVisible();
  return requests;
}
async function choose(page: Page, name: string) {
  await openButton(page).click();
  await page.locator("#destination-search").fill(name);
  await page.locator("#destination-list button").first().click();
}
/** Turns the names on or off in the panel and closes it. */
async function setNames(page: Page, on: boolean) {
  await openButton(page).click();
  await toggle(page).setChecked(on);
  await openButton(page).click();
}

/** Returns the pin and the label of the destination, both from the same frame. */
const pinAndLabel = (page: Page) =>
  page.evaluate(() => {
    const { destination } = (
      window as unknown as { __flightSmoke: () => NamesState }
    ).__flightSmoke();
    const label = document.querySelector("#city-names .destination")!;
    const { left, right, top, bottom } = label.getBoundingClientRect();
    return { screen: destination!.screen, left, right, top, bottom };
  });

test("AC1: the name stays next to the pin while the camera moves", async ({
  page,
}) => {
  await fly(page);
  await setNames(page, false);
  await choose(page, "Harare");
  await expect(labels(page)).toHaveText(["Harare"]);
  const check = async () => {
    const { screen, left, right, top, bottom } = await pinAndLabel(page);
    const [x, y] = screen;
    const { height } = page.viewportSize()!;
    // The label is beside the head of the pin, whose radius is about 3% of the picture.
    const gap = Math.max(left - x, x - right);
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(height * 0.035 + 12);
    expect(y).toBeGreaterThan(top);
    expect(y).toBeLessThan(bottom);
    return y;
  };
  const start = await check();
  await page.keyboard.down("d");
  for (let i = 0; i < 5; i++) {
    await page.waitForTimeout(150);
    await check();
  }
  await page.keyboard.up("d");
  await expect.poll(check).not.toBeCloseTo(start, 0);
  await page.setViewportSize({ width: 900, height: 700 });
  await expect.poll(() => page.evaluate(() => innerWidth)).toBe(900);
  // The names move with the next drawn picture.
  const { frames } = await state(page);
  await expect
    .poll(async () => (await state(page)).frames)
    .toBeGreaterThan(frames + 1);
  await check();
});

test("AC2, AC5: the cities of this side of the Earth have names until they are switched off", async ({
  page,
}) => {
  await fly(page);
  // The names appear without opening the panel.
  await expect(labels(page).filter({ hasText: "Harare" })).toHaveCount(1);
  await expect(labels(page).filter({ hasText: "Windhoek" })).toHaveCount(1);
  // It is on the other side of the Earth, even when it is the destination.
  await expect(labels(page).filter({ hasText: "Honolulu" })).toHaveCount(0);
  await choose(page, "Honolulu");
  await expect(page.locator("#guide")).toBeVisible();
  await openButton(page).click();
  await expect(toggle(page)).toBeChecked();
  await openButton(page).click();
  await setNames(page, false);
  await expect(labels(page)).toHaveCount(0);

  await choose(page, "Harare");
  await expect(labels(page)).toHaveText(["Harare"]);
  await page.locator("#guide-remove").click();
  await expect(labels(page)).toHaveCount(0);
  await setNames(page, true);
  await expect(labels(page).filter({ hasText: "Harare" })).toHaveCount(1);
});

test("AC3: the destination is readable at a crowded place", async ({
  page,
}) => {
  await fly(page);
  const durban = labels(page).filter({ hasText: "Durban" });
  await expect(durban).toHaveText(["Durban"]);
  await choose(page, "Durban Twin");
  await expect(durban).toHaveText(["Durban Twin"]);
});

test("AC4: the switch changes no light and loads no night data", async ({
  page,
}) => {
  const requests = await fly(page);
  await expect(labels(page)).not.toHaveCount(0);
  // One of the lamps moves with the plane, so its place does not count.
  const lamps = async () =>
    (await state(page)).lights.map((lamp) => lamp.slice(0, 3));
  const lights = await lamps();
  expect(lights).toHaveLength(2);
  await setNames(page, false);
  await expect(labels(page)).toHaveCount(0);
  expect(await lamps()).toEqual(lights);
  await setNames(page, true);
  await expect(labels(page)).not.toHaveCount(0);
  expect(await lamps()).toEqual(lights);
  expect(requests.filter((path) => path.includes("/cities/"))).toHaveLength(1);
  expect(requests.filter((path) => /night|lights/.test(path))).toEqual([]);
});

for (const [width, height, touch] of [
  [320, 568, true],
  [568, 320, true],
  [1280, 720, false],
] as const)
  test.describe(`${width} x ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    test("AC6, AC8: the names fit and let the pointer through", async ({
      page,
    }) => {
      // A dense grid of cities around the start.
      const grid = Array.from({ length: 400 }, (_, i) => ({
        ...{ id: `g${i}`, name: `City number ${i}`, country: "ZA" },
        ...{ lat: -45 + (i % 20) * 2, lon: 5 + Math.floor(i / 20) * 2 },
      }));
      await page.route("**/cities/cities.json", (route) =>
        route.fulfill({ body: JSON.stringify(grid) }),
      );
      await startGame(page);
      await openButton(page).click();
      const row = (await page
        .locator("label:has(#city-names-toggle)")
        .boundingBox())!;
      expect(row.height).toBeGreaterThanOrEqual(40);
      expect(row.x + row.width).toBeLessThanOrEqual(width);
      await expect(toggle(page)).toBeChecked();
      await openButton(page).click();
      await expect.poll(() => labels(page).count()).toBeGreaterThan(3);
      // Read in one step, because the labels move.
      const boxes = await labels(page).evaluateAll((all) =>
        all.map((label) => {
          const { left, right, top, bottom } = label.getBoundingClientRect();
          const { pointerEvents } = getComputedStyle(label);
          return { left, right, top, bottom, pointerEvents };
        }),
      );
      boxes.forEach((a, i) => {
        expect(a.pointerEvents).toBe("none");
        expect(a.left).toBeGreaterThanOrEqual(0);
        expect(a.top).toBeGreaterThanOrEqual(0);
        expect(a.right).toBeLessThanOrEqual(width);
        expect(a.bottom).toBeLessThanOrEqual(height);
        for (const b of boxes.slice(i + 1))
          expect(
            a.right <= b.left ||
              b.right <= a.left ||
              a.bottom <= b.top ||
              b.bottom <= a.top,
          ).toBe(true);
      });
    });
  });
