// Vite plugin that prints the reports of the game in the terminal of the dev server. It
// uses the existing connection of Vite and opens no new address. The build and the preview
// do not have it. Details: docs/startup-performance.md and docs/performance.md.
import type { Plugin, ViteDevServer } from "vite";
import {
  FLIGHT_EVENT,
  formatFlightReport,
} from "../src/diagnostics/flightReport.ts";
import {
  formatReport,
  REPORT_EVENT,
} from "../src/diagnostics/startupReport.ts";

/**
 * Prints every message with a name.
 * Input: the dev server, the name, and the function that writes the text of a message.
 */
export function printMessages<Message>(
  { config, ws }: ViteDevServer,
  event: string,
  format: (message: Message) => string,
) {
  ws.on(event, (message: Message) => {
    try {
      config.logger.info(`\n${format(message)}\n`);
    } catch {
      // Anything can arrive from a page, and it must not stop the server.
      config.logger.warn(`An unreadable ${event} message arrived.`);
    }
  });
}

/**
 * Creates the plugin that is switched on in vite.config.ts.
 * Returns the plugin; it only listens if VITE_EARTH_DEBUG is exactly "true".
 */
export function diagnosticReports(): Plugin {
  return {
    name: "diagnostic-reports",
    apply: "serve",
    configureServer(server) {
      if (server.config.env.VITE_EARTH_DEBUG !== "true") return;
      printMessages(server, REPORT_EVENT, formatReport);
      printMessages(server, FLIGHT_EVENT, formatFlightReport);
    },
  };
}
