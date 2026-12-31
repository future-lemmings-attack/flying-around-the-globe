// Playwright configuration of "npm run test:perf", the startup measurement. The normal
// browser tests do not run it. See docs/startup-performance.md.
import { defineConfig } from "@playwright/test";
import { measuredPackage } from "./e2e/measuredPackage.ts";
import base from "./playwright.config.ts";

// The smoke mode serves the sample package.
const mode = measuredPackage().real ? "development" : "smoke";
const url = "http://127.0.0.1:4174";

export default defineConfig({
  ...base,
  testMatch: "**/*.perf.ts",
  // Parallel starts would slow each other down.
  workers: 1,
  reporter: "list",
  use: { ...base.use, baseURL: url },
  webServer: {
    // The measurement may run next to "npm run dev", which Vite would refuse.
    command: `npm exec vite -- --host 127.0.0.1 --port 4174 --strictPort --bypass-lock --mode ${mode}`,
    url,
    env: { VITE_EARTH_DEBUG: "true" },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
