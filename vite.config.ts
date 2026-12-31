// Vite configuration of the dev server, the build and the local preview.
// Vitest does not read it: vitest.config.ts takes precedence.
import { defineConfig } from "vite";
import { benchmark } from "./scripts/benchmark-server.ts";
import { diagnosticReports } from "./scripts/diagnostics-server.ts";
import { earthAssets } from "./scripts/earth-server.ts";

export default defineConfig({
  // benchmark() has to see the Earth requests before earthAssets() answers them.
  plugins: [benchmark(), earthAssets(), diagnosticReports()],
});
