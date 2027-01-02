// 8K and 16K in the game (G-23): the switching, the night maps, a saved choice, failures and a
// lost WebGL context. The sample package has no higher levels, so the test lists and serves
// them itself. See docs/graphics-quality.md.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { magentaShare } from "./magenta.ts";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 640, height: 480 } });

const halves = ["land", "surface", "lakes"].flatMap((name) => {
  const type = name === "land" ? "webp" : "png";
  return [`16k/${name}-west.${type}`, `16k/${name}-east.${type}`];
});
const eight = ["8k/land.webp", "8k/surface.png", "8k/lakes.png"];
const sharedOcean = "8k/ocean.webp";
const nights = [
  "night/lights.jpg",
  "night/lights-8k.jpg",
  "night/lights-16k.jpg",
];
const added = [...eight, ...halves, sharedOcean, ...nights];

interface GameState {
  frames: number;
  globe: string;
  cityLights: boolean;
}
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __flightSmoke: () => GameState }).__flightSmoke(),
  );
const globe = async (page: Page) => (await state(page)).globe;
const panel = (page: Page) => page.locator("#quality-panel");
const button = (page: Page, level: string) =>
  panel(page).locator(`[data-level="${level}"]`);

/** Returns a small PNG of one colour. Input: an open page, and a CSS colour. */
async function picture(page: Page, colour: string) {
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

/** The colour of a faked map: magenta land, everywhere dry and without lakes. */
const colourOf = (file: string) =>
  file.includes("/land") || file.includes("ocean")
    ? "#f0f"
    : file.includes("/surface")
      ? "#ff0"
      : "#000";

/**
 * Makes the package of the server list and deliver the higher levels and the night maps.
 * Input: the page, and the files to list; none gives a package without them.
 */
async function serve(page: Page, files = added) {
  const manifest = JSON.parse(
    readFileSync("e2e/fixtures/earth/manifest.json", "utf8"),
  ) as { files: { path: string; bytes: number; sha256: string }[] };
  manifest.files.push(
    ...files.map((path) => ({ path, bytes: 1_048_576, sha256: "0" })),
  );
  await page.route("**/manifest.json", (route) =>
    route.fulfill({ json: manifest }),
  );
  await page.route(/\/(8k|16k|night)\//, async (route) => {
    const file = new URL(route.request().url()).pathname;
    await route.fulfill(await picture(page, colourOf(file)));
  });
}

/**
 * Starts the flight and collects the requests of the package, without the version.
 * Input: the page, and the way to start it.
 */
async function fly(page: Page, start = startGame) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/earth/"))
      requests.push(pathname.replace(/^\/earth\/v[\d.]+\//, ""));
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
  await start(page);
  await expect(page.locator("#speed")).toBeVisible();
  await expect.poll(() => requests).toContain("manifest.json");
  return requests;
}

const openBitmaps = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __openBitmaps: () => number }).__openBitmaps(),
  );

/** Chooses a level in the panel and waits for it. */
async function choose(page: Page, level: string) {
  if (await panel(page).isHidden())
    await page.getByRole("button", { name: "Change quality" }).click();
  await button(page, level).click();
  await expect.poll(() => globe(page)).toBe(level);
}

test("AC1, AC4: every level can be chosen, and only its files arrive", async ({
  page,
}) => {
  await serve(page);
  const requests = await fly(page);
  await page.getByRole("button", { name: "Change quality" }).click();
  await expect(button(page, "8k")).toContainText("4.00 MiB");
  await expect(button(page, "16k")).toContainText(
    "needs very much graphics memory",
  );

  /** Switches and returns the daytime maps that were requested for it. */
  const change = async (level: string) => {
    requests.length = 0;
    await choose(page, level);
    return requests.filter((file) => /^\d+k\//.test(file)).sort();
  };
  expect(await change("8k")).toEqual([...eight, sharedOcean].sort());
  await expect.poll(() => magentaShare(page)).toBeGreaterThan(0.2);
  // The shared ocean is not requested again.
  expect(await change("16k")).toEqual([...halves].sort());
  await expect.poll(() => magentaShare(page)).toBeGreaterThan(0.2);
  expect(await change("8k")).toEqual([...eight].sort());
  expect(await change("2k")).toHaveLength(4);
  expect(await change("16k")).toEqual([...halves, sharedOcean].sort());
  const open = await openBitmaps(page);
  await change("1k");
  await change("8k");
  await change("16k");
  await expect.poll(() => openBitmaps(page)).toBe(open);
});

test("AC2: a 4K flight asks for no 8K or 16K daytime map", async ({ page }) => {
  await serve(page);
  const requests = await fly(page);
  await choose(page, "4k");
  await page.evaluate(() => {
    const { __addFrame } = window as unknown as {
      __addFrame: (frameMs: number) => void;
    };
    for (let i = 0; i < 10_000; i++) __addFrame(10);
  });
  expect(requests.filter((file) => /^(8k|16k)\//.test(file))).toEqual([]);
});

test("AC3: a failed level keeps the globe and can be tried again", async ({
  page,
}) => {
  await serve(page);
  await fly(page);
  await page.route("**/16k/lakes-east.png", (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.getByRole("button", { name: "Change quality" }).click();
  const open = await openBitmaps(page);
  await button(page, "16k").click();
  await expect(page.locator("#quality-panel-status")).toContainText(
    "16K could not be loaded",
  );
  expect(await globe(page)).toBe("1k");
  await expect.poll(() => openBitmaps(page)).toBe(open);

  await page.unroute("**/16k/lakes-east.png");
  await button(page, "16k").click();
  await expect.poll(() => globe(page)).toBe("16k");
});

test("AC5: every level shows its night map, only while the lights are on", async ({
  page,
}) => {
  await serve(page);
  const requests = await fly(page);
  const asked = () => requests.filter((file) => file.startsWith("night/"));
  await choose(page, "4k");
  expect(asked()).toEqual([]);

  await page.getByRole("button", { name: /day|night|time/i }).click();
  await page.locator("#city-lights-toggle").check();
  await expect.poll(asked).toEqual(["night/lights-8k.jpg"]);
  // The 16K night map is one file, so it needs 16384-pixel textures; without them the
  // 8K map stays. The table itself is checked by tests/night-level.test.ts.
  const maxTextureSize = await page.evaluate(() =>
    document
      .createElement("canvas")
      .getContext("webgl2")!
      .getParameter(WebGL2RenderingContext.MAX_TEXTURE_SIZE),
  );
  const expected = ["night/lights-8k.jpg"];
  if (maxTextureSize >= 16384) expected.push("night/lights-16k.jpg");
  await choose(page, "8k");
  await choose(page, "16k");
  await expect.poll(asked).toEqual(expected);
  await choose(page, "2k");
  await expect.poll(asked).toEqual([...expected, "night/lights.jpg"]);
  expect((await state(page)).cityLights).toBe(true);
});

test("AC6: a saved 16K starts at 4K and then upgrades", async ({ page }) => {
  await serve(page);
  await page.addInitScript(() => localStorage.setItem("earth-quality", "16k"));
  const requests = await fly(page, async (game) => {
    await game.goto("/");
  });
  await expect.poll(() => globe(page)).toBe("16k");
  expect(requests).toContain("4k/land.webp");
  expect(requests.indexOf("4k/land.webp")).toBeLessThan(
    requests.indexOf("16k/land-west.webp"),
  );
});

test("AC7: a package without the higher levels offers none", async ({
  page,
}) => {
  await serve(page, []);
  await page.addInitScript(() => localStorage.setItem("earth-quality", "8k"));
  const requests = await fly(page, async (game) => {
    await game.goto("/");
  });
  await page.getByRole("button", { name: "Change quality" }).click();
  await expect(button(page, "4k")).toBeVisible();
  await expect(button(page, "8k")).toBeHidden();
  await expect(button(page, "16k")).toBeHidden();
  expect(await globe(page)).toBe("4k");
  expect(requests.filter((file) => /^(8k|16k)\//.test(file))).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem("earth-quality"))).toBe(
    "8k",
  );
});

test("AC3: a context lost at 16K brings the flight back in 4K", async ({
  page,
}) => {
  await serve(page);
  await fly(page);
  await choose(page, "16k");
  await page.evaluate(async () => {
    const context = document.querySelector("canvas")!.getContext("webgl2")!;
    const extension = context.getExtension("WEBGL_lose_context")!;
    extension.loseContext();
    await new Promise((resolve) => setTimeout(resolve, 500));
    extension.restoreContext();
  });
  await expect.poll(() => globe(page)).toBe("4k");
  const { frames } = await state(page);
  await expect
    .poll(async () => (await state(page)).frames)
    .toBeGreaterThan(frames + 5);
  await expect(page.locator("#error")).toBeHidden();
});

test("AC6: a saved 16K that fails stays in 4K and stays saved", async ({
  page,
}) => {
  await serve(page);
  await page.route("**/16k/land-west.webp", (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.addInitScript(() => localStorage.setItem("earth-quality", "16k"));
  await fly(page, async (game) => {
    await game.goto("/");
  });
  await expect(page.locator("#quality-panel-status")).toContainText(
    "16K could not be loaded",
  );
  expect(await globe(page)).toBe("4k");
  expect(await page.evaluate(() => localStorage.getItem("earth-quality"))).toBe(
    "16k",
  );
});

test("AC6: the quality screen keeps Automatic for a saved 8K", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("earth-quality", "8k"));
  await page.goto("/#choose-quality");
  await expect(page.getByRole("radio", { name: /Automatic/ })).toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: "Remember my choice" }),
  ).toBeChecked();
  await expect(
    page.getByRole("button", { name: "Start flight" }),
  ).toBeEnabled();
});
