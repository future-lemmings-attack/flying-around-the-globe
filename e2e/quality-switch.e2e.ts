// Changing the detail level during the flight (KAN-51): the panel, the four maps that change
// together, and the failures. See docs/graphics-quality.md.
import { expect, test, type Page, type Route } from "@playwright/test";
import { magentaPicture, magentaShare } from "./magenta.ts";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 640, height: 480 } });

interface GameState {
  frames: number;
  globe: string;
  waterTime: number;
  foamTime: number;
  controls: { right: boolean };
}
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __flightSmoke: () => GameState }).__flightSmoke(),
  );
const globe = async (page: Page) => (await state(page)).globe;
const changeButton = (page: Page) =>
  page.getByRole("button", { name: "Change quality" });
const panel = (page: Page) => page.locator("#quality-panel");
const level = (page: Page, name: "1K" | "2K" | "4K") =>
  panel(page).getByRole("button", { name });
const message = (page: Page) => page.locator("#quality-panel-status");
const maps = (name: string) =>
  ["lakes.png", "land.webp", "ocean.webp", "surface.png"].map(
    (file) => `/earth/v1.3.0/${name}/${file}`,
  );

/**
 * Starts the flight in 1K and waits for the files that arrive after the start.
 * Returns the requests of the package, which the test can empty.
 */
async function fly(page: Page) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/earth/")) requests.push(pathname);
  });
  // Counts the decoded pictures that still use memory.
  await page.addInitScript(() => {
    const bitmaps: ImageBitmap[] = [];
    const decode = window.createImageBitmap.bind(window) as (
      ...input: unknown[]
    ) => Promise<ImageBitmap>;
    window.createImageBitmap = async (...input: unknown[]) => {
      const bitmap = await decode(...input);
      bitmaps.push(bitmap);
      return bitmap;
    };
    Object.assign(window, {
      __openBitmaps: () => bitmaps.filter(({ width }) => width > 0).length,
    });
  });
  await startGame(page);
  await expect(page.locator("#speed")).toBeVisible();
  await expect.poll(() => requests.length).toBe(10);
  await expect
    .poll(async () => {
      const { waterTime, foamTime } = await state(page);
      return Math.min(waterTime, foamTime);
    })
    .toBeGreaterThan(0);
  requests.length = 0;
  return requests;
}
const openBitmaps = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __openBitmaps: () => number }).__openBitmaps(),
  );
/** Checks that the game draws new pictures. */
async function keepFlying(page: Page) {
  const { frames } = await state(page);
  await expect
    .poll(async () => (await state(page)).frames)
    .toBeGreaterThan(frames + 2);
}
/** Answers the land and the ocean of a level with magenta, which nothing else has. */
async function paint(page: Page, name: string) {
  const picture = await magentaPicture(page);
  await page.route(new RegExp(`/${name}/(land|ocean)\\.webp`), (route) =>
    route.fulfill(picture),
  );
}
/** Holds the requests of a file back. */
async function hold(page: Page, pattern: RegExp) {
  const held: Route[] = [];
  await page.route(pattern, (route) => void held.push(route));
  return held;
}

test("AC1: the panel opens during the flight", async ({ page }) => {
  const requests = await fly(page);
  await page.evaluate(() => Object.assign(window, { __samePage: true }));
  await expect(panel(page)).toBeHidden();
  await changeButton(page).click();
  await expect(changeButton(page)).toHaveAttribute("aria-expanded", "true");
  for (const [name, size] of [
    ["1K", "0.38 MiB"],
    ["2K", "1.20 MiB"],
    ["4K", "3.85 MiB"],
  ] as const) {
    await expect(level(page, name)).toBeEnabled();
    await expect(level(page, name)).toContainText(size);
  }
  await expect(panel(page).locator("[aria-current=true]")).toContainText("1K");

  // The plane flies on and can be steered.
  await keepFlying(page);
  await page.keyboard.down("d");
  await expect.poll(async () => (await state(page)).controls.right).toBe(true);
  await page.keyboard.up("d");
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();
  await expect(changeButton(page)).toBeFocused();
  await changeButton(page).click();
  await changeButton(page).click();
  await expect(panel(page)).toBeHidden();
  expect(requests).toEqual([]);
  expect(
    await page.evaluate(
      () => (window as unknown as { __samePage?: boolean }).__samePage,
    ),
  ).toBe(true);
});

test("AC2: a long slowdown does not change a manual level", async ({
  page,
}) => {
  // It draws 300 frames, which takes minutes in CI.
  test.slow();
  // Only the number of the frames counts, and a small picture is drawn faster.
  await page.setViewportSize({ width: 320, height: 240 });
  await page.clock.install();
  await page.addInitScript(() => {
    const slow = window as unknown as { __slow?: boolean };
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) =>
      slow.__slow
        ? window.setTimeout(() => callback(performance.now()), 100)
        : request(callback);
  });
  const requests = await fly(page);
  await page.evaluate(() => Object.assign(window, { __slow: true }));
  const { frames } = await state(page);
  await page.clock.runFor(30_000);
  expect((await state(page)).frames).toBeGreaterThan(frames + 250);
  expect(await globe(page)).toBe("1k");
  expect(requests).toEqual([]);
});

test("AC3, AC4, AC5: the four maps change together and the old ones are freed", async ({
  page,
}) => {
  const requests = await fly(page);
  await paint(page, "2k");
  const lakes = await hold(page, /\/2k\/lakes\.png/);
  const before = await openBitmaps(page);
  await changeButton(page).click();
  await level(page, "2K").click();
  await expect(message(page)).toHaveText("Loading 2K… 3 of 4 files ready");
  // Three new maps are ready, but the globe is still complete in 1K.
  await keepFlying(page);
  expect(await openBitmaps(page)).toBe(before + 3);
  expect(await magentaShare(page)).toBeLessThan(0.01);
  expect(await globe(page)).toBe("1k");
  const { waterTime } = await state(page);

  await lakes[0].continue();
  await expect.poll(() => globe(page)).toBe("2k");
  await expect.poll(() => magentaShare(page)).toBeGreaterThan(0.3);
  await expect(panel(page)).toBeHidden();
  expect(requests.sort()).toEqual(maps("2k"));
  expect((await state(page)).waterTime).toBeGreaterThan(waterTime);
  expect(await openBitmaps(page)).toBe(before);
  await changeButton(page).click();
  await expect(panel(page).locator("[aria-current=true]")).toContainText("2K");
});

test("AC6, AC7: a failed map keeps the old globe, and the flight goes on", async ({
  page,
}) => {
  await page.goto("/");
  await paint(page, "1k");
  const requests = await fly(page);
  await expect.poll(() => magentaShare(page)).toBeGreaterThan(0.3);
  const before = await openBitmaps(page);
  const lakes = await hold(page, /\/4k\/lakes\.png/);
  await changeButton(page).click();
  await level(page, "4K").click();
  await expect(message(page)).toHaveText("Loading 4K… 3 of 4 files ready");
  // The result is shown even if the player closed the panel.
  await changeButton(page).click();
  await expect(panel(page)).toBeHidden();
  await lakes[0].fulfill({ status: 429, headers: { "Retry-After": "7" } });
  await expect(message(page)).toHaveText(
    "4K could not be loaded. The flight goes on in 1K. Try again in 7 seconds.",
  );
  await keepFlying(page);
  expect(await globe(page)).toBe("1k");
  expect(await magentaShare(page)).toBeGreaterThan(0.3);
  expect(await openBitmaps(page)).toBe(before);
  await expect(page.locator("#error")).toBeHidden();
  // Nothing is repeated without the player.
  expect(requests.sort()).toEqual(maps("4k"));

  await page.unroute(/\/4k\/lakes\.png/);
  await level(page, "4K").click();
  await expect.poll(() => globe(page)).toBe("4k");
  expect(await magentaShare(page)).toBeLessThan(0.01);
  expect(await openBitmaps(page)).toBe(before);
});

test("AC8: another choice stops the running one", async ({ page }) => {
  await fly(page);
  const stopped: string[] = [];
  page.on("requestfailed", (request) => stopped.push(request.url()));
  await hold(page, /\/4k\/lakes\.png/);
  const before = await openBitmaps(page);
  await changeButton(page).click();
  await level(page, "4K").click();
  await expect(message(page)).toHaveText("Loading 4K… 3 of 4 files ready");
  await level(page, "2K").click();
  await expect.poll(() => globe(page)).toBe("2k");
  expect(stopped.filter((url) => url.includes("/4k/lakes"))).toHaveLength(1);

  await changeButton(page).click();
  await level(page, "4K").click();
  await expect(message(page)).toHaveText("Loading 4K… 3 of 4 files ready");
  await level(page, "2K").click();
  await expect(message(page)).toHaveText("");
  await keepFlying(page);
  expect(await globe(page)).toBe("2k");
  expect(await openBitmaps(page)).toBe(before);
});

test("AC9: only a remembered mode follows the change, and only after success", async ({
  page,
}) => {
  const saved = () =>
    page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
  await fly(page);
  await changeButton(page).click();
  await level(page, "2K").click();
  await expect.poll(() => globe(page)).toBe("2k");
  expect(await saved()).toEqual({});

  await page.evaluate(() => localStorage.setItem("earth-quality", "auto"));
  await page.route(/\/4k\/lakes\.png/, (route) =>
    route.fulfill({ status: 404 }),
  );
  await changeButton(page).click();
  await level(page, "4K").click();
  await expect(message(page)).toContainText("4K could not be loaded.");
  expect(await saved()).toEqual({ "earth-quality": "auto" });
  await level(page, "1K").click();
  await expect.poll(() => globe(page)).toBe("1k");
  expect(await saved()).toEqual({ "earth-quality": "1k" });

  await changeButton(page).click();
  await panel(page)
    .getByRole("button", { name: "Restart with the quality screen" })
    .click();
  await expect(
    page.getByRole("button", { name: "Start flight" }),
  ).toBeVisible();
  await expect(page.getByRole("radio", { name: /– 1K/ })).toBeChecked();
});

for (const [width, height] of [
  [320, 568],
  [568, 320],
])
  test.describe(`${width} x ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });
    test("AC10: the panel fits, and only one panel is open", async ({
      page,
    }) => {
      await page.addInitScript(() => {
        const original = WebGL2RenderingContext.prototype.getParameter;
        WebGL2RenderingContext.prototype.getParameter = function (name) {
          return name === this.MAX_TEXTURE_SIZE
            ? 2048
            : original.call(this, name);
        };
      });
      await page.route(/\/2k\/lakes\.png/, (route) =>
        route.fulfill({ status: 404 }),
      );
      await fly(page);
      await changeButton(page).tap();
      await expect(level(page, "4K")).toBeDisabled();
      await expect(level(page, "4K")).toContainText("not supported");
      await level(page, "2K").tap();
      // The panel is the tallest with the message.
      await expect(message(page)).toContainText("2K could not be loaded.");
      const box = (await panel(page).boundingBox())!;
      const button = (await changeButton(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(button.y + button.height);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      for (const item of await panel(page).getByRole("button").all()) {
        await expect(item).toBeInViewport({ ratio: 1 });
        expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(40);
      }

      const other = page.locator("#destination");
      await page.locator("#destination-open").tap();
      await expect(other).toBeVisible();
      await expect(panel(page)).toBeHidden();
      await changeButton(page).tap();
      await expect(panel(page)).toBeVisible();
      await expect(other).toBeHidden();
    });
  });
