// The foam at the shores of the ocean and the glint of the lakes (KAN-41): their picture on
// an empty page, and the late loading of the noise in the game. See docs/ocean.md.
import { fileURLToPath } from "node:url";
import { expect, test, type Page, type Route } from "@playwright/test";
import { startGame } from "./startGame.ts";
import {
  brightness,
  difference,
  draw,
  expectFlying,
  ocean,
  openEmptyPage,
  state,
  type Cover,
  type Shot,
} from "./water.ts";

test.use({ viewport: { width: 640, height: 360 } });

const pacific: Shot["at"] = [5, -150];
/** Real maps: the green channel of 1K and the lakes of 4K. */
const realCover: Cover = { surface: "1k", lakes: "4k" };

/** Opens the empty page and serves the two real masks of the tests. */
async function openWithRealMasks(page: Page) {
  await openEmptyPage(page);
  for (const [url, file] of [
    ["**/1k/surface.png", "surface-1k.png"],
    ["**/4k/lakes.png", "lakes-4k.png"],
  ])
    await page.route(url, (route) =>
      route.fulfill({
        path: fileURLToPath(
          new URL(`fixtures/earth-masks/${file}`, import.meta.url),
        ),
      }),
    );
}

/** Returns a picture with the noise and one without it. */
async function withAndWithoutNoise(
  page: Page,
  cover: Cover,
  at: Shot["at"],
  extent?: number,
) {
  const shots = [{ at, time: 3 }];
  const [foam] = await draw(page, { cover, noise: true, shots, extent });
  const [plain] = await draw(page, { cover, shots, extent });
  return { foam, plain, gain: brightness(foam) - brightness(plain) };
}

test("AC1: the foam gets weaker away from the shore and is zero on open water", async ({
  page,
}) => {
  await openEmptyPage(page);
  const gains: number[] = [];
  for (const green of [10, 90, 170, 255]) {
    const cover: Cover = { surface: [0, green, 0], lakes: [0, 0, 0] };
    const { foam, plain, gain } = await withAndWithoutNoise(
      page,
      cover,
      pacific,
    );
    gains.push(gain);
    if (green === 255) expect(difference(foam, plain)).toBe(0);
  }
  expect(gains[0]).toBeGreaterThan(15);
  expect(gains[1]).toBeLessThan(gains[0]);
  expect(gains[2]).toBeLessThan(gains[1]);
  expect(gains[2]).toBeGreaterThan(0);
});

test("AC1: at a real shore only the side of the ocean has foam", async ({
  page,
}) => {
  await openWithRealMasks(page);
  // From the Atlantic to the land at 30 degrees south. The noise of the test has stripes;
  // this shore is not in the gap between two of them.
  const at = (lon: number) =>
    withAndWithoutNoise(page, realCover, [-30, lon], 0.05);
  expect((await at(17)).gain).toBeGreaterThan(5);
  for (const lon of [12, 19]) {
    const { foam, plain } = await at(lon);
    expect(difference(foam, plain), `${lon}`).toBe(0);
  }
});

test("AC1: the noise breaks up the foam, which moves", async ({ page }) => {
  await openEmptyPage(page);
  const [first, second] = await draw(page, {
    cover: { surface: [0, 60, 0], lakes: [0, 0, 0] },
    noise: true,
    shots: [3, 4].map((time) => ({ at: pacific, time })),
  });
  const reds = first.filter((_, i) => i % 4 === 0);
  expect(Math.max(...reds) - Math.min(...reds)).toBeGreaterThan(20);
  expect(difference(first, second)).toBeGreaterThan(5);
});

for (const [name, at] of [
  ["Balaton", [46.98, 18.06]],
  ["Lake Victoria", [-1, 33]],
  ["Lake Superior", [47.7, -87.5]],
] as [string, Shot["at"]][])
  test(`AC2: ${name} glints softly and has no foam`, async ({ page }) => {
    await openWithRealMasks(page);
    /** Returns how much brighter the place is from the side that mirrors the light. */
    const glint = async (cover: Cover | "ocean", extent: number) => {
      const [mirrored, behind] = await draw(page, {
        cover,
        layers: [],
        extent,
        shots: [30, -30].map((tilt) => ({ at, time: 3, tilt })),
      });
      return brightness(mirrored) - brightness(behind);
    };
    const lake = await glint(realCover, 0.002);
    expect(lake).toBeGreaterThan(3);
    expect(lake).toBeLessThan((await glint("ocean", 0.002)) / 2);

    // The lake and its shores, about 1.7 degrees in every direction.
    const { foam, plain } = await withAndWithoutNoise(page, realCover, at, 0.3);
    expect(difference(foam, plain)).toBe(0);
  });

test("AC2: the glint of a lake sparkles with the waves", async ({ page }) => {
  await openEmptyPage(page);
  const [first, second] = await draw(page, {
    cover: "lake",
    layers: ["a", "b"],
    shots: [3, 3.5].map((time) => ({ at: pacific, time })),
  });
  expect(difference(first, second)).toBeGreaterThan(2);
});

test("AC5: without the waves and the noise the water keeps its colours", async ({
  page,
}) => {
  await openEmptyPage(page);
  const shots = [{ at: pacific, time: 0, tilt: 30 }];
  /** Checks that every pixel has the given colour. */
  const expectColor = (picture: number[], color: readonly number[]) => {
    for (let i = 0; i < picture.length; i++)
      if (i % 4 < 3)
        expect(Math.abs(picture[i] - color[i % 4])).toBeLessThanOrEqual(2);
  };
  // The green channel of this ocean is 0, as at the shore.
  for (const noise of [false, true])
    expectColor((await draw(page, { cover: "ocean", noise, shots }))[0], ocean);
  const [lake] = await draw(page, { cover: "lake", shots });
  expectColor(lake, [0x2f, 0x7f, 0xb5]);
});

test("AC3: a late noise delays neither the flight nor the waves", async ({
  page,
}) => {
  const held: Route[] = [];
  await page.route("**/noise.png", (route) => void held.push(route));
  await startGame(page);
  await expect.poll(() => held.length).toBe(1);
  await expectFlying(page);
  await expect
    .poll(async () => (await state(page))!.waterTime)
    .toBeGreaterThan(0);
  expect((await state(page))!.foamTime).toBe(0);
  await held[0].continue();
  await expect
    .poll(async () => (await state(page))!.foamTime)
    .toBeGreaterThan(0);
  expect(held).toHaveLength(1);
});

for (const [problem, answer] of [
  ["is missing", (route: Route) => route.fulfill({ status: 404 })],
  ["breaks off", (route: Route) => route.abort()],
] as const)
  test(`AC4: the flight and the waves go on if the noise ${problem}`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    let asked = 0;
    await page.route("**/noise.png", (route) => {
      asked++;
      return answer(route);
    });
    await startGame(page);
    await expect.poll(() => asked).toBe(1);
    await expectFlying(page);
    await expect
      .poll(async () => (await state(page))!.waterTime)
      .toBeGreaterThan(0);
    expect((await state(page))!.foamTime).toBe(0);
    expect(errors).toEqual([]);
  });

test("AC4: the foam appears without the waves", async ({ page }) => {
  await page.route("**/wave-a.png", (route) => route.fulfill({ status: 404 }));
  await startGame(page);
  await expect
    .poll(async () => (await state(page))?.foamTime ?? 0)
    .toBeGreaterThan(0);
  expect((await state(page))!.waterTime).toBe(0);
});
