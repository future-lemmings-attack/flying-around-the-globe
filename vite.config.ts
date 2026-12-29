// Vite configuration of the dev server, the build and the local preview.
// Vitest does not read it: vitest.config.ts takes precedence.
import { defineConfig } from "vite";
import { startupReports } from "./scripts/diagnostics-server.ts";
import { earthAssets } from "./scripts/earth-server.ts";

export default defineConfig({ plugins: [earthAssets(), startupReports()] });
