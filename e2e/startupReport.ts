// Shared by the browser tests that read the startup report.
import { expect, type Page } from "@playwright/test";
import type { StartupReport } from "../src/diagnostics/startupReport.ts";

/** Returns every startup report that the open page has made. */
export const pageReports = (page: Page): Promise<StartupReport[]> =>
  page.evaluate(() =>
    performance
      .getEntriesByName("earth:startup-report")
      .map((entry) => (entry as PerformanceMark).detail),
  );

/** Waits for the report of the open page. Returns it. */
export async function waitForReport(page: Page): Promise<StartupReport> {
  await expect.poll(async () => (await pageReports(page)).length).toBe(1);
  return (await pageReports(page))[0];
}

/**
 * Waits for the end of the probe, then starts a level by hand, so that the level does not
 * depend on the speed of the machine.
 * Input: the page with the quality screen, the level, and the waiting time of the player
 * after the probe, in milliseconds.
 */
export async function startAfterProbe(page: Page, level: string, wait = 0) {
  await expect(
    page.getByRole("radio", { name: /Automatic – recommended/ }),
  ).toBeVisible();
  await page.waitForTimeout(wait);
  await page
    .getByRole("radio", { name: new RegExp(`– ${level}`, "i") })
    .check();
  await page.getByRole("button", { name: "Start flight" }).click();
}

/**
 * Collects what the diagnostics would send.
 * Input: the page, before it is opened.
 * Returns the number of sockets, the messages of the diagnostics, and the requests for
 * their modules or with another method than GET.
 */
export function watchTraffic(page: Page) {
  const traffic = {
    sockets: 0,
    messages: [] as string[],
    diagnostics: [] as string[],
  };
  page.on("websocket", (socket) => {
    traffic.sockets++;
    socket.on("framesent", ({ payload }) => {
      if (String(payload).includes("earth:"))
        traffic.messages.push(String(payload));
    });
  });
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || /diagnostics|startupRe/.test(pathname))
      traffic.diagnostics.push(`${request.method()} ${pathname}`);
  });
  return traffic;
}
