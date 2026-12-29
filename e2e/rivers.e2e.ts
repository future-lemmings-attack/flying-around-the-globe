// The switch of the rivers in the game (KAN-49, KAN-50): the late download, the drawing and
// the flight without the data. See docs/rivers.md.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 640, height: 480 } });

const file = "/earth/v1.3.0/rivers/global.geojson";
const sample = JSON.parse(
  readFileSync(
    new URL("../tests/fixtures/danube.geojson", import.meta.url),
    "utf8",
  ),
);
/** Wide rivers across the way of the plane, which starts at 30° S, 26° E to the north. */
const crossings = Array.from({ length: 30 }, (_, i) => ({
  type: "Feature",
  properties: { id: `crossing ${i}`, name: null, width: 2 },
  geometry: {
    type: "LineString",
    coordinates: [
      [15, i - 35],
      [37, i - 35],
    ],
  },
}));
const body = JSON.stringify({
  ...sample,
  features: [...sample.features, ...crossings],
});
const COUNT = 14 + crossings.length;

const state = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as {
        __flightSmoke: () => { frames: number; rivers: number };
      }
    ).__flightSmoke(),
  );
/** Waits until the flight has drawn some more pictures. */
async function keepFlying(page: Page) {
  const { frames } = await state(page);
  await expect
    .poll(async () => (await state(page)).frames)
    .toBeGreaterThan(frames + 3);
}
const toggle = (page: Page) =>
  page.getByRole("checkbox", { name: "Show rivers" });
const message = (page: Page) => page.locator("#rivers-status");

/** Counts the pixels of the picture that have the colour of the rivers. */
async function riverPixels(page: Page) {
  const picture = await page.locator("#app canvas").screenshot();
  return page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4)
      if (
        Math.abs(data[i] - 47) < 6 &&
        Math.abs(data[i + 1] - 127) < 6 &&
        Math.abs(data[i + 2] - 181) < 6
      )
        count++;
    return count;
  }, picture.toString("base64"));
}

/** Starts the game, opens the panel and returns the requests of the package. */
async function fly(page: Page) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (/^\/earth\/|\.geojson$/.test(pathname)) requests.push(pathname);
  });
  await page.route("**/cities/cities.json", (route) =>
    route.fulfill({ contentType: "application/json", body: "[]" }),
  );
  await startGame(page);
  await page.locator("#destination-open").click();
  // The last files that the flight and the panel download.
  await expect
    .poll(
      () =>
        requests.filter((path) => /wave|noise|cities|rivers/.test(path)).length,
    )
    .toBe(5);
  return requests;
}

/** Answers the request of the rivers with the sample. */
const serveRivers = (page: Page) =>
  page.route(`**${file}`, (route) =>
    route.fulfill({ contentType: "application/geo+json", body }),
  );

test("AC5: the rivers appear by themselves, and the switch hides and shows them", async ({
  page,
}) => {
  await serveRivers(page);
  const requests = await fly(page);
  await expect(toggle(page)).toBeChecked();
  await expect.poll(async () => (await state(page)).rivers).toBe(COUNT);
  await expect(message(page)).toHaveText("");
  await expect.poll(() => riverPixels(page)).toBeGreaterThan(200);

  await toggle(page).uncheck();
  await keepFlying(page);
  expect((await state(page)).rivers).toBe(0);
  expect(await riverPixels(page)).toBeLessThan(5);
  await toggle(page).check();
  await expect.poll(() => riverPixels(page)).toBeGreaterThan(200);
  // One file for all rivers, and only one request for it.
  expect(requests.filter((path) => path.includes("rivers"))).toEqual([file]);
});

test("AC5: the rivers do not delay the start", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/terrain.bin", async (route) => {
    await held;
    await route.continue();
  });
  // The rivers never arrive, but the plane can be flown.
  await page.route(`**${file}`, () => {});
  await startGame(page);
  await expect
    .poll(() => requests.some((url) => url.endsWith("/terrain.bin")))
    .toBe(true);
  await page.waitForTimeout(500);
  expect(requests.filter((url) => url.endsWith(file))).toEqual([]);
  answer();
  await expect(page.locator("#speed")).toBeVisible();
  await expect
    .poll(() => requests.filter((url) => url.endsWith(file)).length)
    .toBe(1);
  await keepFlying(page);
});

test("AC6: the flight goes on without the river data", async ({ page }) => {
  await page.route(`**${file}`, (route) => route.fulfill({ status: 404 }));
  await fly(page);
  await expect(message(page)).toHaveText("The rivers could not be loaded.");
  await expect(toggle(page)).not.toBeChecked();
  await keepFlying(page);
  await expect(page.locator("#error")).toBeHidden();

  await page.unroute(`**${file}`);
  await serveRivers(page);
  await toggle(page).check();
  await expect.poll(async () => (await state(page)).rivers).toBe(COUNT);
  await expect(message(page)).toHaveText("");
});

test("AC5: switching off during the download shows nothing", async ({
  page,
}) => {
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route(`**${file}`, async (route) => {
    await held;
    await route.fulfill({ body });
  });
  await fly(page);
  await expect(message(page)).toHaveText("Loading the rivers…");
  await toggle(page).uncheck();
  await expect(message(page)).toHaveText("");
  const response = page.waitForResponse(`**${file}`);
  answer();
  await response;
  await keepFlying(page);
  expect((await state(page)).rivers).toBe(0);
  await expect(message(page)).toHaveText("");
  await expect(toggle(page)).not.toBeChecked();
});

for (const [width, height] of [
  [320, 568],
  [568, 320],
])
  test.describe(`${width} x ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });
    test("AC8: the switches fit into the panel next to the list", async ({
      page,
    }) => {
      await serveRivers(page);
      await fly(page);
      await page.unroute("**/cities/cities.json");
      const panel = (await page.locator("#destination").boundingBox())!;
      expect(panel.y + panel.height).toBeLessThanOrEqual(height);
      for (const id of ["#city-names-toggle", "#rivers-toggle"]) {
        const row = (await page.locator(`label:has(${id})`).boundingBox())!;
        expect(row.height).toBeGreaterThanOrEqual(40);
        expect(row.x + row.width).toBeLessThanOrEqual(panel.x + panel.width);
        expect(row.y + row.height).toBeLessThanOrEqual(panel.y + panel.height);
      }
      await expect.poll(async () => (await state(page)).rivers).toBe(COUNT);
      await page.locator("label:has(#rivers-toggle)").tap();
      await expect.poll(async () => (await state(page)).rivers).toBe(0);
    });
  });
