// Vite plugin of "npm run benchmark". It prints the results of the benchmark page and
// answers some requests of its games differently, so that the game itself needs no
// settings for the measurement. Details: docs/performance.md.
import type { Plugin } from "vite";
import {
  BENCHMARK_EVENT,
  formatBenchmark,
  type BenchmarkResult,
} from "../e2e/benchmark/results.ts";
import { printMessages } from "./diagnostics-server.ts";

/** The textures of the moving water; without them the water is static. */
const waterFile = /\/(wave-a|wave-b|noise)\.png$/;

/**
 * Creates the plugin. It has to stand before earthAssets() in vite.config.ts.
 * Returns the plugin; it does nothing unless VITE_EARTH_BENCHMARK is exactly "true".
 *
 * The benchmark page adds these to the address of the game, and the browser sends them in
 * the Referer header:
 * - water=off: the textures of the water are missing;
 * - cache=cold: the copy of the browser is ignored, so every file is sent again;
 * - fail=<id>: the first request for lakes.png with this id fails.
 */
export function benchmark(): Plugin {
  return {
    name: "earth-benchmark",
    apply: "serve",
    configureServer(server) {
      const { config, middlewares, httpServer } = server;
      if (config.env.VITE_EARTH_BENCHMARK !== "true") return;
      printMessages<BenchmarkResult | { error: string }>(
        server,
        BENCHMARK_EVENT,
        formatBenchmark,
      );
      httpServer?.once("listening", () =>
        config.logger.info(
          "\n  Open /e2e/benchmark/ on this server to start the benchmark.\n",
        ),
      );
      const failed = new Set<string>();
      middlewares.use((request, response, next) => {
        const [path, query] = (request.url ?? "").split("?");
        // Without the slash at the end Vite would answer with the game.
        if (path === "/e2e/benchmark") {
          response.statusCode = 302;
          response.setHeader(
            "Location",
            `${path}/${query === undefined ? "" : `?${query}`}`,
          );
          return response.end();
        }
        const { referer = "" } = request.headers;
        if (!path.includes("/earth/") || !URL.canParse(referer)) return next();
        const { searchParams } = new URL(referer);
        const refuse = (status: number) => {
          response.statusCode = status;
          response.setHeader("Cache-Control", "no-store");
          response.end();
        };
        if (searchParams.get("cache") === "cold")
          delete request.headers["if-none-match"];
        if (searchParams.get("water") === "off" && waterFile.test(path))
          return refuse(404);
        const id = searchParams.get("fail");
        if (id && path.endsWith("/lakes.png") && !failed.has(id)) {
          failed.add(id);
          return refuse(500);
        }
        next();
      });
    },
  };
}
