// The reports during the flight, the resources after a retry and a change of the quality,
// and the benchmark page. See docs/performance.md.
import { expect, test, type Page } from "@playwright/test";
import type { WebGLRenderer } from "three";
import { startVite, type ViteServer } from "./debugServer.ts";
import { watchTraffic } from "./startupReport.ts";

test.use({ viewport: { width: 320, height: 240 } });

/** 15 seconds between frames, and the two frames in which the measurement starts. */
const FLIGHT = 15_000 + 2 * 50;
const speed = (page: Page) => page.locator("#speed");
const count = (text: string, part: string) => text.split(part).length - 1;

/**
 * Starts the flight with a clock that only the test moves, 50 ms between two frames.
 * Input: the page, the address of the game and the saved graphics mode.
 */
async function startWithClock(page: Page, url: string, mode: string) {
  await page.clock.install({ time: 0 });
  await page.addInitScript((value) => {
    localStorage.setItem("earth-quality", value);
    window.requestAnimationFrame = (callback) =>
      window.setTimeout(() => callback(performance.now()), 50);
    window.cancelAnimationFrame = (id) => window.clearTimeout(id);
  }, mode);
  await page.clock.pauseAt(1000);
  await page.goto(url);
  await expect(async () => {
    await page.clock.runFor(50);
    expect(await speed(page).isVisible()).toBe(true);
  }).toPass({ intervals: [20] });
}

test("KAN-48 AC6, AC7: 15 seconds of flight print three reports and nothing between them", async ({
  page,
}) => {
  const server = await startVite(["--mode", "smoke"], {
    VITE_EARTH_DEBUG: "true",
  });
  try {
    const traffic = watchTraffic(page);
    await startWithClock(page, server.url, "1k");
    await page.clock.runFor(FLIGHT);
    const flights = () => count(server.output(), "Earth flight report");
    await expect.poll(flights).toBe(3);
    await page.waitForTimeout(500);
    expect(flights()).toBe(3);
    expect(count(server.output(), "Earth startup report")).toBe(1);
    expect(traffic.messages).toHaveLength(4);
    const text = server.output().split("Earth flight report")[1];
    expect(text).toMatch(/: 1K, 5 s/);
    expect(text).toMatch(/20\.0 FPS, 100 frames/);
    expect(text).toMatch(/50\.0 ms average, 50\.0 ms P95/);
    expect(text).toMatch(
      /[1-9]\d* draw calls, [1-9]\d* triangles, [1-9]\d* textures, [1-9]\d* geometries/,
    );
    expect(text).toMatch(/MiB \(performance\.memory\.usedJSHeapSize\)/);
  } finally {
    await server.stop();
  }
});

test("KAN-48 AC10: without the switch 15 seconds of flight send nothing", async ({
  page,
}) => {
  const server = await startVite(["--mode", "smoke"], {
    VITE_EARTH_DEBUG: "false",
  });
  try {
    const traffic = watchTraffic(page);
    await startWithClock(page, server.url, "auto");
    await page.clock.runFor(FLIGHT);
    await page.waitForTimeout(500);
    expect(traffic.messages).toEqual([]);
    expect(traffic.diagnostics).toEqual([]);
    expect(server.output()).not.toContain("Earth flight report");
  } finally {
    await server.stop();
  }
});

test.describe("KAN-48 in benchmark mode", () => {
  let server: ViteServer;
  test.beforeAll(async () => {
    server = await startVite(["--mode", "smoke"], {
      VITE_EARTH_DEBUG: "false",
      VITE_EARTH_BENCHMARK: "true",
    });
  });
  test.afterAll(() => server?.stop());

  /** Waits until the water has started, then reads the resources of the renderer. */
  const resources = async (page: Page) => {
    await expect
      .poll(() =>
        page.evaluate(() => {
          const { __flightSmoke: state } = window as unknown as {
            __flightSmoke?: () => { waterTime: number; foamTime: number };
          };
          return state ? Math.min(state().waterTime, state().foamTime) : 0;
        }),
      )
      .toBeGreaterThan(1);
    return page.evaluate(async () => {
      const path = "/e2e/benchmark/resources.ts";
      const { countResources } = (await import(
        path
      )) as typeof import("./benchmark/resources.ts");
      return countResources(
        (window as unknown as { __earthRenderer: WebGLRenderer })
          .__earthRenderer,
      );
    });
  };
  /** Starts a level on the quality screen. */
  const choose = async (page: Page, level: string) => {
    await page.getByRole("radio", { name: new RegExp(`– ${level}`) }).check();
    await page.getByRole("button", { name: "Start flight" }).click();
  };

  test("KAN-48 AC8: a retry and a change of the quality keep no resources", async ({
    page,
  }) => {
    await page.goto(server.url);
    await choose(page, "1K");
    const straight = await resources(page);
    expect(straight.textures).toBeGreaterThan(7);

    for (const level of ["4K", "1K"]) {
      await page.getByRole("button", { name: "Change quality" }).click();
      const panel = page.locator("#quality-panel");
      await panel.getByRole("button", { name: level }).click();
      // The panel closes when the new maps are visible (KAN-51 AC5).
      await expect(panel).toBeHidden();
      expect(await resources(page), level).toEqual(straight);
    }

    await page.route(/\/lakes\.png/, (route) => route.fulfill({ status: 500 }));
    await page.reload();
    await choose(page, "1K");
    const retry = page.getByRole("button", { name: "Retry" });
    await expect(retry).toBeVisible();
    await page.unroute(/\/lakes\.png/);
    await retry.click();
    expect(await resources(page)).toEqual(straight);
  });

  test("KAN-48 AC2, AC4, AC5: the benchmark page prints every table", async ({
    page,
  }) => {
    await page.goto(
      // The address works without the slash at the end too.
      `${server.url}/e2e/benchmark?seconds=1&warmup=1&repeats=1&probes=2`,
    );
    // A click or a key of the user would change the route.
    await expect(page.locator("iframe")).toHaveAttribute("inert", "");
    await expect
      .poll(() => server.output(), { timeout: 170_000 })
      .toContain("End of the benchmark");
    const text = server.output();
    expect(text).not.toContain("Benchmark failed");
    expect(text).toContain("diagnostics off");
    for (const level of ["1K", "2K", "4K"]) {
      expect(text).toMatch(new RegExp(`\\| ${level} \\| cold \\| 1 \\| \\d+`));
      expect(text).toMatch(new RegExp(`\\| ${level} \\| warm \\| 1 \\| \\d+`));
      for (const water of ["on", "off"])
        expect(text).toMatch(
          new RegExp(`\\| ${level} \\| ${water} \\| [\\d.]+ \\| [\\d.]+`),
        );
    }
    // The resources after a retry are those of a straight start.
    expect(text).toMatch(/\| 2K \| (\d+ \/ \d+) \| \1 \| yes \|/);
    // Five files, five again after the failure, three of the water, the rivers, the city
    // list and the manifest.
    expect(text).toMatch(/\| 16 \| \d+ \| \d+ \| 16 \|/);
    expect(text).toMatch(/\| 2 \| \d+ \| [\d.]+ \| [\d.]+ \| \d+ \| [124]K \|/);
    // The saved quality of the developer is untouched.
    expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({});
  });

  test("KAN-48 AC9: the overhead run flies the same level repeatedly", async ({
    page,
  }) => {
    const before = server.output().length;
    await page.goto(
      `${server.url}/e2e/benchmark/?suite=overhead&seconds=1&warmup=1&repeats=2`,
    );
    const text = () => server.output().slice(before);
    await expect
      .poll(text, { timeout: 100_000 })
      .toContain("End of the benchmark");
    expect(text()).toMatch(/\| 2K \| cold \| 2 \|/);
    expect(count(text(), "| 2K | on |")).toBe(2);
  });

  test("KAN-50 AC4: the river run flies the same route with and without rivers", async ({
    page,
  }) => {
    const before = server.output().length;
    const requests: string[] = [];
    await page.route("**/rivers/global.geojson", (route) => {
      requests.push(route.request().url());
      return route.fulfill({ path: "tests/fixtures/danube.geojson" });
    });
    await page.goto(
      `${server.url}/e2e/benchmark/?suite=rivers&seconds=1&warmup=1&repeats=2`,
    );
    const text = () => server.output().slice(before);
    await expect
      .poll(text, { timeout: 150_000 })
      .toContain("End of the benchmark");
    expect(text()).not.toContain("Benchmark failed");
    const [off, on] = ["off", "on"].map((rivers) =>
      text().match(
        new RegExp(
          `\\| ${rivers} \\| 2 \\| [\\d.]+ \\| [\\d.]+ \\| \\d+ \\| (\\d+) \\|`,
        ),
      ),
    );
    expect(Number(on![1])).toBeGreaterThan(Number(off![1]));
    // Every flight loads them, so only the drawing differs.
    expect(requests).toHaveLength(4);
  });

  test("KAN-52 AC6: the adaptive run lists the windows and frees every replaced map", async ({
    page,
  }) => {
    // The page flies five times and changes the level eight times. CI draws a frame in more
    // than 250 ms, so there every window takes much longer than 5 seconds.
    test.setTimeout(420_000);
    const before = server.output().length;
    // A flight of a second is shorter than a window, so the page has to go on until its end.
    await page.goto(
      `${server.url}/e2e/benchmark/?suite=adaptive&seconds=1&warmup=1&repeats=2&rest=1`,
    );
    const text = () => server.output().slice(before);
    // An unreadable message would never be followed by the end.
    await expect
      .poll(text, { timeout: 400_000 })
      .toMatch(/End of the benchmark|unreadable/);
    expect(text()).not.toContain("unreadable");
    expect(text()).not.toContain("Benchmark failed");
    for (const level of ["1K", "4K"])
      for (const water of ["on", "off"])
        expect(text()).toMatch(
          new RegExp(`\\| ${level} \\| ${water} \\| [1-9]\\d* \\| [\\d.]+–`),
        );
    for (const change of ["1K → 2K", "2K → 4K", "4K → 2K", "2K → 1K"])
      expect(text()).toContain(`| ${change} | 2 |`);
    expect(text()).toMatch(/\| 8 \| (\d+ \/ \d+) \| \1 \| yes \|/);
  });
});
