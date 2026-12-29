// The startup report of the developer: when it is made, what it contains, and that the
// game does nothing of it without the switch. See docs/startup-performance.md.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { root, startVite, viteBin, type ViteServer } from "./debugServer.ts";
import {
  pageReports,
  startAfterProbe,
  waitForReport,
} from "./startupReport.ts";

const viewport = { width: 640, height: 480 };
test.use({ viewport });

const title = "Earth startup report";
/** Counts the reports in the terminal. */
const printed = (server: ViteServer) => server.output().split(title).length - 1;
const speed = (page: Page) => page.locator("#speed");

/** Saves a graphics mode before the page starts. */
const saveMode = (page: Page, mode: string) =>
  page.addInitScript(
    (value) => localStorage.setItem("earth-quality", value),
    mode,
  );

/** Returns the times of the marks of the diagnostics by name, in milliseconds. */
const marks = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      performance
        .getEntriesByType("mark")
        .filter(({ name }) => name.startsWith("earth:"))
        .map(({ name, startTime }) => [name, startTime]),
    ),
  );

/** Lists the elements of the page, to find an additional one. */
const elements = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("body *")].map(
      ({ tagName, id }) => `${tagName}#${id}`,
    ),
  );

/** Collects what the diagnostics would send: modules, other requests and messages. */
function watchTraffic(page: Page) {
  const traffic = { sockets: 0, diagnostics: [] as string[] };
  page.on("websocket", (socket) => {
    traffic.sockets++;
    socket.on("framesent", ({ payload }) => {
      if (String(payload).includes("earth:"))
        traffic.diagnostics.push(String(payload));
    });
  });
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || /diagnostics|startupRe/.test(pathname))
      traffic.diagnostics.push(`${request.method()} ${pathname}`);
  });
  return traffic;
}

test.describe("KAN-47 with VITE_EARTH_DEBUG=true", () => {
  let server: ViteServer;
  test.beforeAll(async () => {
    server = await startVite(["--mode", "smoke"], "true");
  });
  test.afterAll(() => server?.stop());

  test("KAN-47 AC2, AC6, AC7: one start prints one report without the time of the player", async ({
    page,
    baseURL,
  }) => {
    const before = printed(server);
    await page.goto(server.url);
    await startAfterProbe(page, "1K", 3000);
    await expect(speed(page)).toBeVisible();
    const report = await waitForReport(page);
    await expect.poll(() => printed(server)).toBe(before + 1);

    expect(report.probe).toBe("completed");
    expect(report.probeMs).toBeGreaterThan(0);
    expect(report.loadToControllableMs).toBeGreaterThan(0);
    expect(report.attempts).toBe(1);
    const times = await marks(page);
    const whole = times["earth:controllable"] - times["earth:probe-start"];
    expect(
      whole - report.probeMs! - report.loadToControllableMs,
    ).toBeGreaterThanOrEqual(3000);

    expect(report.requests.map(({ file }) => file).sort()).toEqual([
      ...["1k/lakes.png", "1k/land.webp", "1k/ocean.webp", "1k/surface.png"],
      "terrain.bin",
    ]);
    for (const { startMs, durationMs } of report.requests) {
      expect(startMs).toBeGreaterThanOrEqual(0);
      expect(startMs).toBeLessThan(report.loadToControllableMs);
      expect(durationMs).toBeGreaterThan(0);
    }
    expect(report.device.browser).toContain("Chrome");
    expect(report.device.maxTextureSize).toBeGreaterThan(1024);
    expect(report.view).toMatchObject(viewport);

    const text = server.output().split(title).at(-1)!;
    for (const part of ["v1.3.0", "1K", "terrain.bin", "640 × 480", "Chrome"])
      expect(text).toContain(part);

    // The page has the same elements as without the switch, and no second report comes.
    const withReport = await elements(page);
    await page.waitForTimeout(1500);
    expect(printed(server)).toBe(before + 1);
    expect(await pageReports(page)).toHaveLength(1);
    await page.goto(baseURL!);
    await startAfterProbe(page, "1K");
    await expect(speed(page)).toBeVisible();
    expect(withReport).toEqual(await elements(page));
  });

  test("KAN-47 AC2, AC7: a retry gives one report of the successful attempt", async ({
    page,
  }) => {
    const before = printed(server);
    await page.route(/\/lakes\.png/, (route) => route.fulfill({ status: 500 }));
    await page.goto(server.url);
    await startAfterProbe(page, "1K");
    const retry = page.getByRole("button", { name: "Retry" });
    await expect(retry).toBeVisible();
    const failed = await page.evaluate(() => performance.now());
    await page.waitForTimeout(3000);
    expect(printed(server)).toBe(before);
    expect(await pageReports(page)).toEqual([]);

    await page.unroute(/\/lakes\.png/);
    await retry.click();
    await expect(speed(page)).toBeVisible();
    const report = await waitForReport(page);
    await expect.poll(() => printed(server)).toBe(before + 1);
    expect(report.attempts).toBe(2);
    expect(report.requests).toHaveLength(5);
    const times = await marks(page);
    expect(times["earth:load-start"]).toBeGreaterThanOrEqual(failed + 3000);
    expect(report.loadToControllableMs).toBeCloseTo(
      times["earth:controllable"] - times["earth:load-start"],
      0,
    );
    await page.waitForTimeout(1500);
    expect(printed(server)).toBe(before + 1);
  });

  test("KAN-47 AC3, AC8: the second start is warm and keeps the size of the files", async ({
    page,
  }) => {
    const reports = [];
    for (let i = 0; i < 2; i++) {
      await page.goto(server.url);
      await startAfterProbe(page, "2K");
      reports.push(await waitForReport(page));
    }
    const [cold, warm] = reports;
    for (const { version, resolution } of reports)
      expect([version, resolution]).toEqual(["v1.3.0", "2k"]);
    expect([cold.cache, warm.cache]).toEqual(["cold", "warm"]);
    expect(cold.networkBytes!).toBeGreaterThanOrEqual(cold.fileBytes!);
    expect(warm.fileBytes).toBe(cold.fileBytes);
    expect(warm.networkBytes!).toBeLessThan(warm.fileBytes!);
  });

  test("KAN-47 AC8: a saved level skips the probe, an early start cancels it", async ({
    page,
    context,
  }) => {
    await page.goto(server.url);
    await page.getByRole("radio", { name: /– 1K/ }).check();
    await page.getByRole("button", { name: "Start flight" }).click();
    const early = await waitForReport(page);
    // On a fast machine the probe may still end before the click.
    expect(["cancelled", "completed"]).toContain(early.probe);
    expect(early.probeMs === null).toBe(early.probe === "cancelled");

    const saved = await context.newPage();
    await saveMode(saved, "2k");
    await saved.goto(server.url);
    const report = await waitForReport(saved);
    expect(report).toMatchObject({
      resolution: "2k",
      probe: "skipped",
      probeMs: null,
    });
    await expect.poll(() => server.output()).toContain("skipped");
  });
});

for (const value of ["", "false", "TRUE"])
  test(`KAN-47 AC9: VITE_EARTH_DEBUG=${JSON.stringify(value)} measures and sends nothing`, async ({
    page,
  }) => {
    const server = await startVite(["--mode", "smoke"], value);
    try {
      const traffic = watchTraffic(page);
      await saveMode(page, "auto");
      await page.goto(server.url);
      // The probe of the game still chooses the level.
      await expect(speed(page)).toBeVisible();
      await page.waitForTimeout(1500);
      expect(await marks(page)).toEqual({});
      expect(traffic.diagnostics).toEqual([]);
      expect(printed(server)).toBe(0);
    } finally {
      await server.stop();
    }
  });

test("KAN-47 AC10: the build with VITE_EARTH_DEBUG=true sends nothing", async ({
  page,
}) => {
  const dist = mkdtempSync(join(tmpdir(), "debug-build-"));
  let server: ViteServer | undefined;
  try {
    const env: NodeJS.ProcessEnv = { ...process.env, VITE_EARTH_DEBUG: "true" };
    delete env.NODE_ENV;
    execFileSync(
      process.execPath,
      [viteBin, "build", "--outDir", dist, "--emptyOutDir", "--bypass-lock"],
      { cwd: root, env },
    );
    server = await startVite(["preview", "--outDir", dist], "true");
    const traffic = watchTraffic(page);
    await saveMode(page, "auto");
    await page.goto(server.url);
    await expect(speed(page)).toBeVisible();
    await page.waitForTimeout(1500);
    expect(traffic).toEqual({ sockets: 0, diagnostics: [] });
    expect(await marks(page)).toEqual({});
    expect(printed(server)).toBe(0);
  } finally {
    await server?.stop();
    rmSync(dist, { recursive: true, force: true });
  }
});
