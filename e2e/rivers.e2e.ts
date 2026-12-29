// The requests of the river layer in the game (KAN-49). The layer is not drawn yet, so the
// tests switch it with window.__rivers. See docs/rivers.md.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 640, height: 480 } });

const file = "/earth/v1.3.0/rivers/global.geojson";
const sample = readFileSync(
  new URL("../tests/fixtures/danube.geojson", import.meta.url),
  "utf8",
);

type RiverLayer = ReturnType<
  (typeof import("../src/earth/rivers.ts"))["createRiverLayer"]
>;
type GameWindow = Window & {
  __rivers: RiverLayer;
  __flightSmoke: () => { frames: number };
};

const frames = (page: Page) =>
  page.evaluate(() => (window as unknown as GameWindow).__flightSmoke().frames);
/** Waits until the flight has drawn some more pictures. */
async function keepFlying(page: Page) {
  const before = await frames(page);
  await expect.poll(() => frames(page)).toBeGreaterThan(before + 3);
}
/** Switches the layer. Returns the names of the rivers that it has afterwards. */
const setEnabled = (page: Page, on: boolean) =>
  page.evaluate(async (value) => {
    const { __rivers } = window as unknown as GameWindow;
    await __rivers.setEnabled(value);
    return __rivers.lines.map(({ name }) => name);
  }, on);

/** Starts the game and returns the requests of the package, in their order. */
async function fly(page: Page) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (/^\/earth\/|\.geojson$/.test(pathname)) requests.push(pathname);
  });
  await startGame(page);
  await expect(page.locator("#destination-open")).toBeVisible();
  // The last files that the flight itself downloads.
  await expect
    .poll(() => requests.filter((path) => /wave|noise/.test(path)).length)
    .toBe(3);
  return requests;
}

/** Answers the request of the rivers with the sample. */
const serveRivers = (page: Page) =>
  page.route(`**${file}`, (route) =>
    route.fulfill({ contentType: "application/geo+json", body: sample }),
  );

test("AC1, AC2, AC7: only switching on loads the global file, once", async ({
  page,
}) => {
  await serveRivers(page);
  const requests = await fly(page);
  await keepFlying(page);
  expect(requests.filter((path) => path.includes("rivers"))).toEqual([]);
  const before = requests.length;

  expect(await setEnabled(page, true)).toEqual(Array(14).fill("Danube"));
  expect(await setEnabled(page, false)).toEqual([]);
  expect(await setEnabled(page, true)).toHaveLength(14);
  await keepFlying(page);
  expect(requests.slice(before)).toEqual([file]);
});

test("AC5: the flight goes on without the river data", async ({ page }) => {
  // The sample package has no rivers, so the server answers with 404.
  const requests = await fly(page);
  expect(await setEnabled(page, true)).toEqual([]);
  expect(requests.at(-1)).toBe(file);
  await keepFlying(page);
  await expect(page.locator("#error")).toBeHidden();

  await serveRivers(page);
  expect(await setEnabled(page, true)).toHaveLength(14);
});
