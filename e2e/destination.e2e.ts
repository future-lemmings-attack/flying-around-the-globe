// The choice of the destination city in the game (KAN-56): the late download, the panel and
// the pin. See docs/destination.md.
import { expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 640, height: 480 } });

const listFile = "/earth/v1.3.0/cities/cities.json";
/** Durban is near the start, so its pin is on the first pictures. */
const cities = [
  ["1", "Durban", "ZA", -29.863067, 30.978065],
  ["2", "Budapest", "HU", 47.501952, 19.081375],
  ["3", "Sydney", "AU", -33.918065, 151.183234],
  ["4", "Suzhou", "CN", 31.304874, 120.595],
  ["5", "Suzhou", "CN", 33.636332, 116.978866],
  ["6", "Ōsaka", "JP", 34.75, 135.460145],
].map(([id, name, country, lat, lon]) => ({ id, name, country, lat, lon }));

interface DestinationState {
  frames: number;
  speed: number;
  bank: number;
  controls: Record<string, boolean>;
  destination: { id: string; position: [number, number, number] } | null;
}
const state = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __flightSmoke: () => DestinationState }
    ).__flightSmoke(),
  );
/** Returns the latitude and the longitude of the pin, or null without a destination. */
async function pinPlace(page: Page) {
  const { destination } = await state(page);
  if (!destination) return null;
  const [x, y, z] = destination.position;
  const degrees = 180 / Math.PI;
  return {
    id: destination.id,
    lat: Math.asin(y / Math.hypot(x, y, z)) * degrees,
    lon: Math.atan2(-z, x) * degrees,
  };
}

/** Serves the sample list, starts the game and returns the requests of the package. */
async function fly(page: Page, body = JSON.stringify(cities)) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/earth/")) requests.push(pathname);
  });
  await page.route(`**${listFile}`, (route) =>
    route.fulfill({ contentType: "application/json", body }),
  );
  await startGame(page);
  await expect(openButton(page)).toBeVisible();
  return requests;
}
const openButton = (page: Page) => page.locator("#destination-open");
const panel = (page: Page) => page.locator("#destination");
const search = (page: Page) =>
  page.getByRole("searchbox", { name: "City or country" });
const choice = (page: Page, name: string | RegExp) =>
  panel(page).getByRole("listitem").getByRole("button", { name });

/** Opens the panel and chooses the city found by the text. */
async function choose(page: Page, text: string, name: string | RegExp) {
  await openButton(page).click();
  await search(page).fill(text);
  await choice(page, name).click();
  await expect(panel(page)).toBeHidden();
}

test("AC1, AC4: opening the panel loads only the city list, and only once", async ({
  page,
}) => {
  const requests = await fly(page);
  await expect.poll(async () => (await state(page)).frames).toBeGreaterThan(3);
  expect(requests).not.toContain(listFile);
  const before = [...requests];

  await openButton(page).click();
  await expect(choice(page, "Budapest, Hungary")).toBeVisible();
  await page.keyboard.press("Escape");
  await choose(page, "syd", "Sydney, Australia");
  await openButton(page).click();
  await expect(choice(page, "Budapest, Hungary")).toBeVisible();
  // Neither the light map nor any other file of the package follows.
  const added = requests.filter((path) => !before.includes(path));
  expect(added.filter((path) => !/\/(wave|noise)/.test(path))).toEqual([
    listFile,
  ]);
  expect(requests.filter((path) => /night|lights/.test(path))).toEqual([]);
});

test("AC2, AC3: the pin moves to the chosen city", async ({ page }) => {
  await fly(page);
  expect(await pinPlace(page)).toBeNull();
  for (const [text, name, index] of [
    ["buda", "Budapest, Hungary", 1],
    ["sydney", "Sydney, Australia", 2],
    ["suz", /33\.6/, 4],
    ["suz", /31\.3/, 3],
  ] as const) {
    await choose(page, text, name);
    const { id, lat, lon } = cities[index];
    const place = (await pinPlace(page))!;
    expect(place.id).toBe(id);
    expect(place.lat).toBeCloseTo(lat as number, 4);
    expect(place.lon).toBeCloseTo(lon as number, 4);
    // The name is shown under the arrow, see guide.e2e.ts.
    await expect(openButton(page)).toHaveText("Destination");
  }
  // Only the last choice is marked in the list.
  await openButton(page).click();
  const marked = panel(page).locator("li [aria-current=true]");
  await expect(marked).toHaveCount(1);
  await expect(marked).toContainText("31.3");
  await page.getByRole("button", { name: "Clear destination" }).click();
  expect(await pinPlace(page)).toBeNull();
  await expect(openButton(page)).toHaveText("Destination");
});

test("AC2: the pin is visible in the picture", async ({ page }) => {
  await fly(page);
  /** Returns how many pixels of the picture have the red of the pin. */
  const redPixels = async () => {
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
        if (data[i] > 200 && data[i + 1] < 70 && data[i + 2] < 100) count++;
      return count;
    }, picture.toString("base64"));
  };
  // The red letter of the compass is not on the canvas, but it covers it.
  await page.addStyleTag({ content: "#compass { visibility: hidden }" });
  expect(await redPixels()).toBeLessThan(5);
  await choose(page, "durb", "Durban, South Africa");
  await expect.poll(redPixels).toBeGreaterThan(20);
});

test("AC5: the search ignores accents and tells when nothing is found", async ({
  page,
}) => {
  await fly(page);
  await openButton(page).click();
  await search(page).fill("osaka");
  await expect(panel(page).getByRole("listitem")).toHaveCount(1);
  await expect(choice(page, "Ōsaka, Japan")).toBeVisible();
  await search(page).fill("atlantis");
  await expect(panel(page).getByRole("listitem")).toHaveCount(0);
  await expect(panel(page).getByRole("status")).toHaveText("No city found.");
  // The country finds its cities too.
  await search(page).fill("south africa");
  await expect(panel(page).locator("li")).toHaveText(["Durban, South Africa"]);
});

test("AC6: typing does not steer, and a held key can be released", async ({
  page,
}) => {
  await fly(page);
  await page.keyboard.down("d");
  await expect.poll(async () => (await state(page)).controls.right).toBe(true);
  await openButton(page).click();
  await expect(search(page)).toBeFocused();
  await page.keyboard.up("d");
  expect((await state(page)).controls.right).toBe(false);

  for (const key of ["w", "a", "s", "d", "f", "e", "g"]) {
    await page.keyboard.down(key);
    const { controls } = await state(page);
    expect(Object.values(controls)).not.toContain(true);
    await page.keyboard.up(key);
  }
  await expect(search(page)).toHaveValue("wasdfeg");
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();
  await expect(openButton(page)).toBeFocused();
  // The plane can be controlled again.
  await page.keyboard.down("a");
  await expect.poll(async () => (await state(page)).controls.left).toBe(true);
  await page.keyboard.up("a");
});

for (const [problem, wrong] of [
  ["missing", { status: 404 }],
  ["damaged", { status: 200, body: '[{"id":"1"}]' }],
] as const)
  test(`AC7: a ${problem} list can be loaded again`, async ({ page }) => {
    await fly(page);
    await page.route(`**${listFile}`, (route) => route.fulfill(wrong));
    await openButton(page).click();
    await expect(panel(page).getByRole("status")).toHaveText(
      "The cities could not be loaded.",
    );
    const { frames } = await state(page);
    await expect
      .poll(async () => (await state(page)).frames)
      .toBeGreaterThan(frames);
    await expect(page.locator("#error")).toBeHidden();
    await page.unroute(`**${listFile}`);
    await page.route(`**${listFile}`, (route) =>
      route.fulfill({ body: JSON.stringify(cities) }),
    );
    await panel(page).getByRole("button", { name: "Retry" }).click();
    await expect(choice(page, "Budapest, Hungary")).toBeVisible();
    await expect(
      panel(page).getByRole("button", { name: "Retry" }),
    ).toBeHidden();
  });

for (const [width, height] of [
  [320, 568],
  [568, 320],
])
  test.describe(`${width} x ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });
    test("AC8: the button covers nothing and the panel fits", async ({
      page,
    }) => {
      await fly(page);
      await expect(page.locator("#joystick")).toBeVisible();
      await openButton(page).tap();
      await choice(page, "Durban, South Africa").tap();
      await expect(panel(page)).toBeHidden();
      const button = (await openButton(page).boundingBox())!;
      expect(button.x).toBeGreaterThanOrEqual(0);
      expect(button.height).toBeGreaterThanOrEqual(40);
      for (const selector of [
        ...["#change-quality", "#speed", "#joystick", "#compass"],
        "#action-buttons",
      ]) {
        const other = (await page.locator(selector).boundingBox())!;
        const apart =
          button.x + button.width <= other.x ||
          other.x + other.width <= button.x ||
          button.y + button.height <= other.y ||
          other.y + other.height <= button.y;
        expect(apart, selector).toBe(true);
      }
      await openButton(page).tap();
      const box = (await panel(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(button.y + button.height);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      await page.getByRole("button", { name: "Clear destination" }).tap();
      expect(await pinPlace(page)).toBeNull();
    });
  });
