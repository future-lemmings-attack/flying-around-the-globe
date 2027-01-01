// The automatic quality during the flight (KAN-52): the lowering, the offer and what must not
// start a download. The rules are tested in tests/adaptive-quality.test.ts, the numbers of the
// graphics card in flight-report.e2e.ts. See docs/graphics-quality.md.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 320, height: 240 } });

interface GameState {
  frames: number;
  globe: string;
  automatic: boolean;
}
const state = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as { __flightSmoke?: () => GameState }
      ).__flightSmoke?.() ?? null,
  );
const globe = async (page: Page) => (await state(page))?.globe;
const text = (page: Page) => page.locator("#quality-notice-text");
const accept = (page: Page) => page.locator("#quality-accept");
const decline = (page: Page) => page.getByRole("button", { name: "Not now" });
const maps = (name: string) =>
  ["lakes.png", "land.webp", "ocean.webp", "surface.png"].map(
    (file) => `/earth/v1.3.0/${name}/${file}`,
  );

/**
 * Starts the flight with a saved mode. Every frame seems to take __pace milliseconds, however fast it is drawn; the
 * probe normally recommends 2K at 25 ms. The 3G case uses 16 ms to exercise the 4K ceiling.
 * Returns the requests of the package, without those of the start.
 */
async function fly(page: Page, mode: string, on3g = false) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/earth/")) requests.push(pathname);
  });
  await page.addInitScript(
    ({ saved, mobile }) => {
      localStorage.setItem("earth-quality", saved);
      // A strong computer, wherever the test runs.
      for (const [name, value] of Object.entries({
        ...{
          hardwareConcurrency: 8,
          deviceMemory: 8,
          connection: mobile ? { effectiveType: "3g" } : undefined,
        },
      }))
        Object.defineProperty(navigator, name, { value });
      const game = window as unknown as { __pace: number };
      game.__pace = mobile ? 16 : 25;
      let now = 0;
      let drawn = 0;
      const request = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback) =>
        request((time) => {
          // Every callback of the same frame gets the same time.
          if (time !== drawn) now += game.__pace;
          drawn = time;
          callback(now);
        });
    },
    { saved: mode, mobile: on3g },
  );
  // Keep the 2 s probe timeout on the same clock as its 60 samples on software WebGL.
  if (on3g) {
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1000);
  }
  await page.goto("/");
  if (on3g) {
    await page.clock.runFor(2100);
    await page.clock.resume();
  }
  await expect(page.locator("#speed")).toBeVisible();
  await expect.poll(() => requests.length).toBe(10);
  requests.length = 0;
  return requests;
}
/** Changes the apparent length of the frames. */
const pace = (page: Page, ms: number) =>
  page.evaluate((value) => Object.assign(window, { __pace: value }), ms);
/** Waits until the game has drawn more pictures. */
async function draw(page: Page, count: number) {
  const { frames } = (await state(page))!;
  await expect
    .poll(async () => (await state(page))!.frames, { timeout: 170_000 })
    .toBeGreaterThan(frames + count);
}
/** Gives the decision equal frame times without drawing them. */
const feed = (page: Page, ms: number, count: number) =>
  page.evaluate(
    ([frameMs, times]) => {
      const { __addFrame } = window as unknown as {
        __addFrame: (ms: number) => void;
      };
      for (let i = 0; i < times; i++) __addFrame(frameMs);
    },
    [ms, count],
  );
/** The settling time, then the stable flight that an offer needs. */
const offer = (page: Page) => feed(page, 16, 2600);
/** 4K is offered only in a window whose shorter side is at least 600 pixels. */
const enlarge = (page: Page) =>
  page.setViewportSize({ width: 600, height: 600 });

test("AC2, AC4, AC7: a slow flight gets the lower level, but not the background", async ({
  page,
}) => {
  test.slow();
  const requests = await fly(page, "auto");
  expect(await state(page)).toMatchObject({ globe: "2k", automatic: true });
  // Ten minutes in the background are one long frame.
  await page.evaluate(() => {
    const game = window as unknown as { __pace: number };
    game.__pace = 600_000;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await draw(page, 1);
  await pace(page, 25);
  await draw(page, 3);
  expect(requests).toEqual([]);

  // 5 seconds to settle and 10 seconds of slow flight.
  await pace(page, 250);
  await expect.poll(() => globe(page), { timeout: 170_000 }).toBe("1k");
  expect(requests.sort()).toEqual(maps("1k"));
  await expect(text(page)).toHaveText(
    "Quality lowered to 1K for a smoother flight.",
  );
  await expect(accept(page)).toBeHidden();
  // The saved mode is still the automatic one.
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({
    "earth-quality": "auto",
  });
  await page.getByRole("button", { name: "Change quality" }).click();
  await expect(
    page.locator("#quality-panel [aria-current=true]"),
  ).toContainText("1K");
  // The message leaves by itself.
  await expect(text(page)).toHaveText("");
});

test("AC3: the player accepts or refuses the offered level", async ({
  page,
}) => {
  const requests = await fly(page, "auto");
  await offer(page);
  await expect(text(page)).toHaveText("");
  await enlarge(page);
  await offer(page);
  await expect(text(page)).toHaveText(
    "The flight is smooth. Switch to 4K (3.85 MiB)?",
  );
  expect(requests).toEqual([]);
  await accept(page).click();
  await expect.poll(() => globe(page)).toBe("4k");
  // 4K also brings its denser terrain, after the maps.
  await expect
    .poll(() => requests.sort())
    .toEqual([
      ...maps("4k"),
      "/earth/v1.3.0/terrain-1024x512.bin",
      "/earth/v1.3.0/terrain-normal-4096x2048.webp",
    ]);
  await expect(text(page)).toHaveText("");
  expect(await state(page)).toMatchObject({ automatic: true });

  await page.reload();
  await expect.poll(() => state(page)).not.toBeNull();
  await expect(page.locator("#speed")).toBeVisible();
  await offer(page);
  // It can be reached with the keyboard.
  await decline(page).focus();
  await page.keyboard.press("Enter");
  await expect(text(page)).toHaveText("");
  await expect(accept(page)).toBeHidden();
  await offer(page);
  await expect(text(page)).toHaveText("");
  expect(await globe(page)).toBe("2k");
});

test("AC5: the same frames change nothing in the manual mode", async ({
  page,
}) => {
  const requests = await fly(page, "2k");
  expect(await state(page)).toMatchObject({ globe: "2k", automatic: false });
  await feed(page, 100, 1000);
  await offer(page);
  await draw(page, 3);
  expect(requests).toEqual([]);
  await expect(text(page)).toHaveText("");
});

test("AC5: choosing a level in the panel ends the automatic mode", async ({
  page,
}) => {
  const requests = await fly(page, "auto");
  await page.getByRole("button", { name: "Change quality" }).click();
  // Also the visible level.
  await page
    .locator("#quality-panel")
    .getByRole("button", { name: "2K" })
    .click();
  expect(await state(page)).toMatchObject({ automatic: false });
  await feed(page, 100, 1000);
  await draw(page, 3);
  expect(requests).toEqual([]);
});

test("AC8: a failed download keeps the flight and is not repeated at once", async ({
  page,
}) => {
  await page.route(/\/4k\/lakes\.png/, (route) =>
    route.fulfill({ status: 500 }),
  );
  await page.route(/\/1k\/lakes\.png/, (route) =>
    route.fulfill({ status: 500 }),
  );
  const requests = await fly(page, "auto");
  await feed(page, 100, 150);
  await expect.poll(() => requests.length).toBe(4);
  await draw(page, 3);
  // A lowering that nobody asked for fails silently.
  await expect(text(page)).toHaveText("");
  // Two thirds of the cooldown.
  await feed(page, 100, 200);
  await draw(page, 3);
  expect(requests.sort()).toEqual(maps("1k"));
  expect(await globe(page)).toBe("2k");

  await enlarge(page);
  await feed(page, 100, 100);
  await offer(page);
  await accept(page).click();
  await expect(text(page)).toHaveText(
    "4K could not be loaded. The flight goes on in 2K.",
  );
  await draw(page, 3);
  expect(await globe(page)).toBe("2k");
  await expect(page.locator("#error")).toBeHidden();
});

for (const [width, height] of [
  [320, 568],
  [568, 320],
  [568, 232],
])
  test.describe(`${width} x ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });
    test("AC7: the offer fits and covers no control", async ({ page }) => {
      // A phone gets no offer of 4K, so it starts in 2K and is lowered first.
      await fly(page, "auto");
      await feed(page, 100, 150);
      await expect.poll(() => globe(page)).toBe("1k");
      await feed(page, 100, 310);
      await offer(page);
      await expect(text(page)).toContainText("Switch to 2K (1.20 MiB)?");
      const box = (await page.locator("#quality-notice").boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      for (const button of [accept(page), decline(page)])
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(40);
      for (const selector of [
        ...["#joystick", "#action-buttons", "#compass", "#speed"],
        ...["#change-quality", "#destination-open"],
      ]) {
        const other = (await page.locator(selector).boundingBox())!;
        const apart =
          box.x + box.width <= other.x ||
          other.x + other.width <= box.x ||
          box.y + box.height <= other.y ||
          other.y + other.height <= box.y;
        expect(apart, selector).toBe(true);
      }
      await accept(page).tap();
      await expect.poll(() => globe(page)).toBe("2k");
    });
  });

test("G-18: automatic 3G can return to 4K after a slowdown", async ({
  page,
}) => {
  await enlarge(page);
  await fly(page, "auto", true);
  expect(await state(page)).toMatchObject({ globe: "4k", automatic: true });
  await feed(page, 100, 160);
  await expect.poll(() => globe(page)).toBe("2k");
  await feed(page, 16, 4100);
  await accept(page).click();
  await expect.poll(() => globe(page)).toBe("4k");
  await draw(page, 1);
});
