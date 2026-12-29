// The startup measurement of "npm run test:perf": every level with an empty and with a
// warm cache. It prints the reports. See docs/startup-performance.md.
import { expect, test } from "@playwright/test";
import { readLock, readManifest } from "../scripts/earth-package.ts";
import {
  formatReport,
  type StartupReport,
} from "../src/diagnostics/startupReport.ts";
import { EARTH_SIZES } from "../src/earth/quality.ts";
import { startAfterProbe, waitForReport } from "./startupReport.ts";
import { measuredPackage } from "./measuredPackage.ts";

/** Largest total size of the five startup files. Only 2K has a target. */
const TARGETS: Partial<Record<string, number>> = { "2k": 2 * 1024 ** 2 };

const { folder, real, lockRoot } = measuredPackage();
const { files } = readManifest(folder, readLock(lockRoot));

/** Describes the size of the files next to the target. Returns one line. */
function describeTarget({ resolution, fileBytes }: StartupReport): string {
  const target = TARGETS[resolution];
  if (target === undefined) return "size target: not applicable";
  return `size target: ${fileBytes! <= target ? "met" : "MISSED"} (${fileBytes} of ${target} bytes)`;
}

for (const level of ["1k", "2k", "4k"] as const)
  test(`KAN-47 AC1, AC3–AC6: startup in ${level}, cold and warm`, async ({
    page,
  }) => {
    // Every test has a new browser context, so the first start has an empty cache.
    const reports: StartupReport[] = [];
    for (const cache of ["cold", "warm"]) {
      await page.goto("/");
      await startAfterProbe(page, level);
      const report = await waitForReport(page);
      reports.push(report);
      console.log(
        `\n[${cache} cache, ${real ? "real" : "sample"} package]\n${formatReport(report)}\n  ${describeTarget(report)}`,
      );
      expect(report).toMatchObject({
        ...{ cache, resolution: level, version: "v1.3.0" },
        ...{ probe: "completed", attempts: 1 },
      });
      expect(report.probeMs).toBeGreaterThan(0);
      expect(report.loadToControllableMs).toBeGreaterThan(0);
      expect(report.requests).toHaveLength(5);
    }

    const [cold, warm] = reports;
    const listed = files
      .filter(
        ({ path }) => path.startsWith(`${level}/`) || path === "terrain.bin",
      )
      .reduce((total, { bytes }) => total + bytes, 0);
    if (real) expect(listed).toBe(EARTH_SIZES.bytes[level]);
    expect([cold.fileBytes, warm.fileBytes]).toEqual([listed, listed]);
    expect(cold.networkBytes!).toBeGreaterThanOrEqual(listed);
    expect(warm.networkBytes!).toBeLessThan(listed);
    expect(listed).toBeLessThanOrEqual(TARGETS[level] ?? Infinity);
  });
