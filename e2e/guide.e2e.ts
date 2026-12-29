// The arrow to the destination, its distance and the arrival in the game. See
// docs/destination.md.
import { expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 640, height: 480 } });

/** The flight starts at 30° S, 26° E and goes north. */
const cities = [
  ["1", "Budapest", "HU", 47.501952, 19.081375],
  ["2", "Bloemfontein", "ZA", -29.119994, 26.229913],
  // Straight ahead, less than 7 degrees from the place of the arrival.
  ["3", "Aheadville", "BW", -21, 26],
  ["4", "Behindville", "ZA", -80, 26],
  ["5", "Sevastopol-on-the-very-long-river", "UA", 44.6, 33.5],
].map(([id, name, country, lat, lon]) => ({ id, name, country, lat, lon }));

interface GuideState {
  frames: number;
  gameTime: number;
  destination: { id: string } | null;
  /** The angle of the arrow in degrees, clockwise from up, and the shown kilometres. */
  guide: { angle: number; distance: number } | null;
}
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __flightSmoke: () => GuideState }).__flightSmoke(),
  );
const guide = (page: Page) => page.locator("#guide");
const arrival = (page: Page) => page.locator("#arrival");
const openButton = (page: Page) => page.locator("#destination-open");

async function fly(page: Page) {
  await page.route("**/cities/cities.json", (route) =>
    route.fulfill({ body: JSON.stringify(cities) }),
  );
  await startGame(page);
  await expect(openButton(page)).toBeVisible();
}
async function choose(page: Page, name: string) {
  await openButton(page).click();
  await page.locator("#destination-search").fill(name);
  await page.locator("#destination-list button").first().click();
}

test("AC1, AC3: the arrow appears with the name and the falling distance", async ({
  page,
}) => {
  await fly(page);
  await expect(guide(page)).toBeHidden();
  expect((await state(page)).guide).toBeNull();
  await choose(page, "Budapest");
  await expect(guide(page)).toBeVisible();
  await expect(guide(page)).toContainText("Budapest");
  // The plane flies about 250 km in a second, so only a wide range is stable here. The exact
  // distance is checked by tests/guide.test.ts.
  await expect(guide(page)).toContainText(/\d,\d\d0 km/);
  const box = (await guide(page).boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - 320)).toBeLessThan(1);
  expect(box.y).toBeLessThan(60);

  const { distance } = (await state(page)).guide!;
  expect(distance % 10).toBe(0);
  expect(distance).toBeLessThan(8700);
  expect(distance).toBeGreaterThan(5000);
  await expect
    .poll(async () => (await state(page)).guide!.distance)
    .toBeLessThan(distance - 100);
});

test("AC2: the arrow turns with the plane", async ({ page }) => {
  await fly(page);
  await choose(page, "Behindville");
  await expect(guide(page)).toBeVisible();
  /** Returns the angle of the drawn arrow, and that of the calculation. */
  const angles = () =>
    page.evaluate(() => {
      const arrow = document.querySelector("#guide-arrow")!;
      const { a, b } = new DOMMatrix(getComputedStyle(arrow).transform);
      const { __flightSmoke } = window as unknown as {
        __flightSmoke: () => GuideState;
      };
      return {
        drawn: (Math.atan2(b, a) * 180) / Math.PI,
        calculated: __flightSmoke().guide!.angle,
      };
    });
  const behind = await angles();
  expect(Math.abs(behind.drawn)).toBeGreaterThan(175);
  // Turning right brings a city that is behind to the right, then ahead.
  await page.keyboard.down("d");
  await expect
    .poll(async () => Math.abs((await angles()).drawn), { intervals: [50] })
    .toBeLessThan(120);
  await page.keyboard.up("d");
  const turned = await angles();
  expect(turned.drawn).toBeGreaterThan(20);
  expect(Math.abs(turned.drawn - turned.calculated)).toBeLessThan(0.2);
});

test("AC4: the mark can be removed at the arrow and in the panel", async ({
  page,
}) => {
  await fly(page);
  await choose(page, "Budapest");
  await page.getByRole("button", { name: "Remove destination" }).click();
  await expect(guide(page)).toBeHidden();
  expect((await state(page)).destination).toBeNull();
  await expect(openButton(page)).toBeFocused();
  await openButton(page).click();
  await expect(page.locator("#destination [aria-current]")).toHaveCount(0);
  const clear = page.getByRole("button", { name: "Clear destination" });
  await expect(clear).toBeHidden();

  // An open panel follows a change that is made outside of it.
  await page.locator("#destination-list button").first().click();
  await openButton(page).click();
  await expect(page.locator("#destination [aria-current]")).toHaveCount(1);
  await page.locator("#guide-remove").dispatchEvent("click");
  await expect(page.locator("#destination [aria-current]")).toHaveCount(0);
  await expect(clear).toBeHidden();
});

test("AC5: flying over the city shows the arrival and ends the guidance", async ({
  page,
}) => {
  await fly(page);
  await choose(page, "Aheadville");
  await expect(guide(page)).toBeVisible();
  await expect(arrival(page)).toBeEmpty();
  await expect(arrival(page)).toHaveText("Arrived in Aheadville");
  await expect(guide(page)).toBeHidden();
  expect((await state(page)).destination).toBeNull();
  // Seconds of the game: a slow test machine draws fewer frames than real time needs.
  const shown = (await state(page)).gameTime;
  await expect(arrival(page)).toBeEmpty();
  const visible = (await state(page)).gameTime - shown;
  expect(visible).toBeGreaterThan(2.5);
  expect(visible).toBeLessThan(5.5);

  // A near city counts as an arrival at once, and a new choice replaces the message.
  await choose(page, "Budapest");
  await expect(guide(page)).toBeVisible();
});

test("AC5: a new destination replaces the message", async ({ page }) => {
  await fly(page);
  await choose(page, "Bloemfontein");
  await expect(arrival(page)).toHaveText("Arrived in Bloemfontein");
  await choose(page, "Budapest");
  await expect(guide(page)).toBeVisible();
  await expect(arrival(page)).toBeEmpty();
});

for (const [width, height, touch] of [
  [320, 568, true],
  [568, 320, true],
  // KAN-45 AC8: low landscape windows.
  [740, 280, true],
  [568, 232, true],
  [1280, 720, false],
] as const)
  test.describe(`${width} x ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    test("AC9: the arrow and its label cover nothing", async ({ page }) => {
      await fly(page);
      await choose(page, "Sevastopol");
      await expect(guide(page)).toBeVisible();
      const own = (await guide(page).boundingBox())!;
      expect(own.x).toBeGreaterThanOrEqual(0);
      expect(own.x + own.width).toBeLessThanOrEqual(width);
      // The end of a long name is cut, never the distance.
      const distance = page.locator("#guide-distance");
      const text = (await distance.boundingBox())!;
      expect(text.x + text.width).toBeLessThanOrEqual(own.x + own.width + 0.5);
      await expect(distance).toHaveText(/^\d,\d+0 km$/);
      const half = Math.min(width, height) * 0.15;
      const areas: Record<string, typeof own> = {
        plane: {
          ...{ x: width / 2 - half, y: height / 2 - half },
          ...{ width: 2 * half, height: 2 * half },
        },
      };
      for (const selector of [
        ...["#destination-open", "#change-quality", "#speed", "#compass"],
        ...(touch ? ["#joystick", "#action-buttons"] : []),
      ])
        areas[selector] = (await page.locator(selector).boundingBox())!;
      for (const [name, area] of Object.entries(areas)) {
        const apart =
          own.x + own.width <= area.x ||
          area.x + area.width <= own.x ||
          own.y + own.height <= area.y ||
          area.y + area.height <= own.y;
        expect(apart, name).toBe(true);
      }
      const remove = page.locator("#guide-remove");
      const button = (await remove.boundingBox())!;
      expect(Math.min(button.width, button.height)).toBeGreaterThanOrEqual(40);
      await (touch ? remove.tap() : remove.click());
      await expect(guide(page)).toBeHidden();
    });
  });
