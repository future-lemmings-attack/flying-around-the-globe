// The denser terrain of 4K in the browser: when it is requested, and that the flight does
// not depend on it. See docs/terrain.md.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 640, height: 360 } });

const DETAIL = ["terrain-1024x512.bin", "terrain-normal-4096x2048.webp"];
/** A flat normal map of two pixels; the sample package has no detail files. */
const normals = Buffer.from(
  "UklGRhwAAABXRUJQVlA4TBAAAAAvAQAAAAdQwAJG/wMR0f8A",
  "base64",
);
/** A plateau of 0.11 units, which the sample terrain does not have everywhere. */
const plateau = Buffer.alloc(1025 * 513 * 2);
for (let i = 0; i < plateau.length; i += 2) plateau.writeUInt16LE(24_030, i);

interface GameState {
  frames: number;
  terrainDetail: string;
  surfaceHeight: number;
}
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __flightSmoke: () => GameState }).__flightSmoke(),
  );
const detail = async (page: Page) => (await state(page)).terrainDetail;

/**
 * Answers the detail files and starts a flight in a level.
 * Input: the page, the level, and whether the files are missing from the server.
 * Returns the names of the detail files that were requested, and whether the game was
 * already flying then.
 */
async function fly(page: Page, level: "1K" | "2K" | "4K", missing = false) {
  const requests: { file: string; flying: boolean }[] = [];
  await page.route(
    /\/terrain-(1024x512\.bin|normal-4096x2048\.webp)$/,
    async (route) => {
      const file = route.request().url().split("/").at(-1)!;
      const flying = await page.locator("#speed").isVisible();
      requests.push({ file, flying });
      await route.fulfill(
        missing
          ? { status: 404, body: "missing" }
          : { body: file.endsWith(".bin") ? plateau : normals },
      );
    },
  );
  expect((await page.goto("/"))?.ok()).toBe(true);
  await page.getByRole("radio", { name: new RegExp(`– ${level}`) }).check();
  await page.getByRole("button", { name: "Start flight" }).click();
  await expect(page.locator("#speed")).toBeVisible();
  return requests;
}

/** Changes the level in the panel of the flight. */
async function choose(page: Page, level: "2K" | "4K") {
  const panel = page.locator("#quality-panel");
  if (!(await panel.isVisible()))
    await page.getByRole("button", { name: "Change quality" }).click();
  await panel.getByRole("button", { name: level }).click();
}

test("4K gets the detail after control, and leaving it restores the base", async ({
  page,
}) => {
  const requests = await fly(page, "4K");
  await expect.poll(() => detail(page)).toBe("on");
  expect(requests.map(({ file }) => file).sort()).toEqual(DETAIL);
  expect(requests.every(({ flying }) => flying)).toBe(true);
  expect((await state(page)).surfaceHeight).toBeCloseTo(0.11, 2);

  await choose(page, "2K");
  await expect.poll(() => detail(page)).toBe("off");
  expect((await state(page)).surfaceHeight).not.toBeCloseTo(0.11, 3);
  await choose(page, "4K");
  await expect.poll(() => detail(page)).toBe("on");
});

for (const level of ["1K", "2K"] as const)
  test(`${level} never requests the detail`, async ({ page }) => {
    const requests = await fly(page, level);
    await expect
      .poll(async () => (await state(page)).frames)
      .toBeGreaterThan(30);
    expect(requests).toEqual([]);
    expect(await detail(page)).toBe("off");
  });

test("without the files the flight goes on over the base terrain", async ({
  page,
}) => {
  const requests = await fly(page, "4K", true);
  await expect.poll(() => detail(page)).toBe("failed");
  expect(requests.length).toBeGreaterThan(0);
  const { frames } = await state(page);
  await expect
    .poll(async () => (await state(page)).frames)
    .toBeGreaterThan(frames + 2);
});
