// The terrain tiles of 8K and 16K in the browser (G-24): when they are requested, that their
// shader works, and that the flight does not depend on them. The sample package has neither
// higher levels nor tiles, so the test lists and serves them itself. See docs/terrain.md.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { levelFiles, levelTileFiles } from "../src/earth/availability.ts";
import { magentaShare } from "./magenta.ts";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 320, height: 240 } });
// The software WebGL of the test draws the dense tiles slowly.
test.setTimeout(420_000);

/** A flat normal map of two pixels. */
const normals = Buffer.from(
  "UklGRhwAAABXRUJQVlA4TBAAAAAvAQAAAAdQwAJG/wMR0f8A",
  "base64",
);
/** A height grid with one value everywhere. */
const plateau = (side: number, value: number) => {
  const data = Buffer.alloc(side * side * 2);
  for (let i = 0; i < data.length; i += 2) data.writeUInt16LE(value, i);
  return data;
};
/** 0.11 units for the High terrain and 0.18 for the tiles, so they can be told apart. */
const DETAIL = Buffer.alloc(1025 * 513 * 2, plateau(1, 24_030));
const GRIDS: Record<string, Buffer> = {
  "8k": plateau(129, 40_000),
  "16k": plateau(257, 40_000),
};
const detailFiles = ["terrain-1024x512.bin", "terrain-normal-4096x2048.webp"];
const added = [
  ...levelFiles("8k"),
  ...levelFiles("16k").filter((file) => !file.startsWith("8k/")),
  ...detailFiles,
  ...levelTileFiles("8k"),
  ...levelTileFiles("16k"),
];

interface GameState {
  frames: number;
  globe: string;
  surfaceHeight: number;
  terrainDetail: string;
  terrainTiles: { resident: number; loading: number };
}
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __flightSmoke: () => GameState }).__flightSmoke(),
  );
const tiles = async (page: Page) => (await state(page)).terrainTiles;

/** Returns a small magenta, dry or lakeless PNG for a map of a higher level. */
async function picture(page: Page, file: string) {
  const colour = /land|ocean/.test(file)
    ? "#f0f"
    : file.includes("surface")
      ? "#ff0"
      : "#000";
  const data = await page.evaluate((fill) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 4;
    const context = canvas.getContext("2d")!;
    context.fillStyle = fill;
    context.fillRect(0, 0, 4, 4);
    return canvas.toDataURL("image/png").split(",")[1];
  }, colour);
  return { contentType: "image/png", body: Buffer.from(data, "base64") };
}

/**
 * Serves the higher levels with their tiles and starts a flight.
 * Input: the page, and a tile file that the server does not have.
 * Returns the requested tile files and the errors of the console.
 */
async function fly(page: Page, broken = "") {
  const manifest = JSON.parse(
    readFileSync("e2e/fixtures/earth/manifest.json", "utf8"),
  ) as { files: { path: string; bytes: number; sha256: string }[] };
  manifest.files.push(
    ...added.map((path) => ({ path, bytes: 1_048_576, sha256: "0" })),
  );
  await page.route("**/manifest.json", (route) =>
    route.fulfill({ json: manifest }),
  );
  await page.route(/\/(8k|16k)\/[\w-]+\.(webp|png)$/, async (route) =>
    route.fulfill(await picture(page, route.request().url())),
  );
  await page.route(/\/terrain-(1024x512\.bin|normal-[\w]+\.webp)$/, (route) =>
    route.fulfill({
      body: route.request().url().endsWith(".bin") ? DETAIL : normals,
    }),
  );
  const requests: string[] = [];
  await page.route(/\/terrain-tiles\//, (route) => {
    const file = route.request().url().split("terrain-tiles/")[1];
    requests.push(file);
    if (file === broken) return route.fulfill({ status: 404 });
    const level = file.split("/")[0];
    return route.fulfill({
      body: file.endsWith(".bin") ? GRIDS[level] : normals,
    });
  });
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await startGame(page);
  await expect(page.locator("#speed")).toBeVisible();
  return { requests, errors };
}

/** Chooses a level in the panel and waits for it. */
async function choose(page: Page, level: "4k" | "8k" | "16k") {
  const panel = page.locator("#quality-panel");
  if (await panel.isHidden())
    await page.getByRole("button", { name: "Change quality" }).click();
  await panel.locator(`[data-level="${level}"]`).click();
  await expect.poll(async () => (await state(page)).globe).toBe(level);
}

/** Waits until the tiles around the aircraft are there and have reached their heights. */
async function settled(page: Page) {
  await expect
    .poll(async () => (await tiles(page)).resident)
    .toBeGreaterThan(3);
  await expect.poll(async () => (await tiles(page)).loading).toBe(0);
  await expect
    .poll(async () => (await state(page)).surfaceHeight)
    .toBeCloseTo(0.183, 2);
}

test("no tile below 8K; tiles at 8K and 16K, and none after leaving", async ({
  page,
}) => {
  const { requests, errors } = await fly(page);
  await choose(page, "4k");
  await expect.poll(async () => (await state(page)).terrainDetail).toBe("on");
  expect(requests).toEqual([]);

  await choose(page, "8k");
  await settled(page);
  expect(requests.every((file) => file.startsWith("8k/"))).toBe(true);
  await expect.poll(() => magentaShare(page)).toBeGreaterThan(0.2);

  await choose(page, "16k");
  await expect
    .poll(() => requests.filter((file) => file.startsWith("16k/")).length)
    .toBeGreaterThan(3);

  await choose(page, "4k");
  await expect.poll(async () => (await tiles(page)).resident).toBe(0);
  expect((await tiles(page)).loading).toBe(0);
  expect((await state(page)).surfaceHeight).toBeCloseTo(0.11, 2);
  expect(errors.filter((text) => /shader|WebGL/i.test(text))).toEqual([]);
});

test("a missing tile keeps its place on the High terrain", async ({ page }) => {
  // The tile under the start at 30° S, 26° E.
  const { requests } = await fly(page, "8k/5-9.bin");
  await choose(page, "8k");
  await expect
    .poll(async () => (await tiles(page)).resident)
    .toBeGreaterThan(3);
  await expect.poll(async () => (await tiles(page)).loading).toBe(0);
  expect((await state(page)).surfaceHeight).toBeCloseTo(0.11, 2);
  const { frames } = await state(page);
  await expect
    .poll(async () => (await state(page)).frames)
    .toBeGreaterThan(frames + 10);
  expect(requests.filter((file) => file === "8k/5-9.bin")).toHaveLength(1);
});

test("tiles follow the aircraft over the date line and to a pole", async ({
  page,
}) => {
  const { requests, errors } = await fly(page);
  await choose(page, "8k");
  await settled(page);
  const setFlight = (lat: number, lon: number) =>
    page.evaluate(
      ([a, b]) =>
        (
          window as unknown as {
            __setFlight: (lat: number, lon: number) => void;
          }
        ).__setFlight(a, b),
      [lat, lon],
    );
  await setFlight(10, 179);
  await expect.poll(() => requests).toContain("8k/3-0.bin");
  await expect.poll(() => requests).toContain("8k/3-15.bin");
  await settled(page);
  await setFlight(86, 20);
  await expect.poll(() => requests).toContain("8k/0-0.bin");
  await settled(page);
  expect((await tiles(page)).resident).toBeLessThanOrEqual(16);
  expect(errors.filter((text) => /shader|WebGL/i.test(text))).toEqual([]);
});
