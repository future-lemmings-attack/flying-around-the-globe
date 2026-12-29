// Vite plugin that prints the startup reports of the game in the terminal of the dev
// server. It uses the existing connection of Vite and opens no new address. The build and
// the preview do not have it. Details: docs/startup-performance.md.
import type { Plugin } from "vite";
import {
  formatReport,
  REPORT_EVENT,
  type StartupReport,
} from "../src/diagnostics/startupReport.ts";

/**
 * Creates the plugin that is switched on in vite.config.ts.
 * Returns the plugin; it only listens if VITE_EARTH_DEBUG is exactly "true".
 */
export function startupReports(): Plugin {
  return {
    name: "startup-reports",
    apply: "serve",
    configureServer({ config, ws }) {
      if (config.env.VITE_EARTH_DEBUG !== "true") return;
      ws.on(REPORT_EVENT, (report: StartupReport) => {
        try {
          config.logger.info(`\n${formatReport(report)}\n`);
        } catch {
          // Anything can arrive from a page, and it must not stop the server.
          config.logger.warn("An unreadable startup report arrived.");
        }
      });
    },
  };
}
