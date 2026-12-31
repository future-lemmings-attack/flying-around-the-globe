// The results of the benchmark page: their fields, the calculations and the tables that the
// dev server prints. No DOM. Details: docs/performance.md.
import { formatMemory } from "../../src/diagnostics/flightReport.ts";
import type { EarthResolution } from "../../src/earth/assets.ts";

/** Name of the message to the dev server. */
export const BENCHMARK_EVENT = "earth:benchmark";

/** Numbers of objects on the graphics card. */
export interface Resources {
  textures: number;
  geometries: number;
}

export interface BenchmarkResult {
  device: {
    browser: string;
    graphics: string;
    cores?: number;
    memory?: number;
  };
  /** The frame of the game in CSS pixels, and the pixel ratio of the drawing. */
  view: { width: number; height: number; pixelRatio: number };
  /** Whether VITE_EARTH_DEBUG was on. */
  diagnostics: boolean;
  /** Whether the page was in the background, which makes the times useless. */
  interrupted: boolean;
  /** From the first request of the attempt to the visible HUD, in milliseconds. */
  starts: { level: EarthResolution; cache: string; loadMs: number }[];
  /** The flights after the warm-up, on the same route. */
  flights: (Resources & {
    level: EarthResolution;
    water: boolean;
    /** Whether the rivers were drawn; only the river suite sets it. */
    rivers?: boolean;
    /** Whether the city lights were on; only the suite of the lights sets it. */
    cityLights?: boolean;
    fps: number;
    averageMs: number;
    p95Ms: number;
    /** performance.memory.usedJSHeapSize, or null if the browser does not have it. */
    heapBytes: number | null;
    drawCalls: number;
    triangles: number;
  })[];
  /** The windows of the automatic mode in long flights; only the adaptive suite has them. */
  windows?: {
    level: EarthResolution;
    water: boolean;
    /** Number of the complete windows. */
    count: number;
    /** The smallest and the largest median of a window, and the same for the P95. */
    medianMs: [number, number];
    p95Ms: [number, number];
    /** The longest single frame of the flight. */
    longestMs: number;
    /** Windows that the game rates as slow and as fast. */
    slow: number;
    fast: number;
  }[];
  /** Repeated changes of the level in one flight; only the adaptive suite has them. */
  changes?: {
    before: Resources;
    after: Resources;
    list: {
      from: EarthResolution;
      to: EarthResolution;
      /** From the click until the new maps are visible. */
      ms: number;
      /** The longest frame during the change. */
      longestMs: number;
      /** How long after the change the last disturbed frame ended. */
      settledMs: number;
    }[];
  };
  /** The resources of a straight start and of a start with one failed attempt. */
  retry?: { level: EarthResolution; straight: Resources; retried: Resources };
  /** The Earth requests of the start with a retry, from its first one. */
  requests: { file: string; atMs: number }[];
  /** The graphics probe of the game, repeated. */
  probes: {
    samples: number;
    medianMs: number;
    p95Ms: number;
    durationMs: number;
    /** The level that the game would recommend. */
    level: string;
  }[];
}

/** Calculates the median. Input: the values in any order, at least one. */
export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = (sorted.length - 1) / 2;
  return (sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2;
}

/**
 * Finds the most requests in any window of a length.
 * Input: the times in any order and the length, both in milliseconds.
 * Returns their number; a window does not contain its own end.
 */
export function busiestWindow(
  times: readonly number[],
  lengthMs: number,
): number {
  const counts = times.map(
    (start) =>
      times.filter((time) => time >= start && time < start + lengthMs).length,
  );
  return Math.max(0, ...counts);
}

/** Writes a Markdown table. Input: the names of the columns and the rows. */
function table(columns: string[], rows: unknown[][]): string[] {
  const line = (cells: unknown[]) =>
    // The values come from a web page, so they must not break the table or the terminal.
    `| ${cells.map((cell) => String(cell).replace(/\p{Cc}|\|/gu, "?")).join(" | ")} |`;
  return ["", line(columns), line(columns.map(() => "---")), ...rows.map(line)];
}

/**
 * Writes the result for the terminal, as Markdown tables for docs/performance-baseline.md.
 * Input: the result, or the reason why there is none.
 * Returns the lines.
 */
export function formatBenchmark(
  result: BenchmarkResult | { error: string },
): string {
  const end = "End of the benchmark";
  if ("error" in result)
    return `Benchmark failed: ${result.error.replace(/\p{Cc}/gu, "?")}\n${end}`;
  const { device, view, starts, flights, retry, requests, probes } = result;
  const name = (level: string) => level.toUpperCase();
  const lines = [
    `Benchmark, diagnostics ${result.diagnostics ? "on" : "off"}`,
    ...table(
      ["Browser", "Graphics", "Cores", "Memory", "View"],
      [
        [
          ...[device.browser, device.graphics, device.cores ?? "unknown"],
          device.memory ? `${device.memory} GB` : "unknown",
          `${view.width} × ${view.height} at ${view.pixelRatio}`,
        ],
      ],
    ),
  ];
  if (result.interrupted)
    lines.push("", "The page was interrupted in the background. Repeat it.");

  const groups = new Map<string, BenchmarkResult["starts"]>();
  for (const start of starts) {
    const key = `${start.level} ${start.cache}`;
    groups.set(key, [...(groups.get(key) ?? []), start]);
  }
  // The suites of the rivers and of the city lights measure no starts.
  if (starts.length > 0)
    lines.push(
      ...table(
        ["Level", "Cache", "Starts", "Median load ms", "Range ms"],
        [...groups.values()].map((group) => {
          const times = group.map(({ loadMs }) => loadMs);
          const range = [Math.min(...times), Math.max(...times)].map(
            Math.round,
          );
          return [
            ...[name(group[0].level), group[0].cache, group.length],
            ...[Math.round(median(times)), range.join("–")],
          ];
        }),
      ),
    );
  // The adaptive suite lists its flights as windows.
  if (flights.length > 0)
    lines.push(
      ...table(
        [
          ...["Level", "Water", "FPS", "Average ms", "P95 ms", "JS heap"],
          ...["Draw calls", "Triangles", "Textures", "Geometries"],
        ],
        flights.map((flight) => [
          ...[name(flight.level), flight.water ? "on" : "off"],
          ...[flight.fps, flight.averageMs, flight.p95Ms].map((value) =>
            value.toFixed(1),
          ),
          flight.heapBytes === null
            ? "not available"
            : formatMemory(flight.heapBytes),
          ...[flight.drawCalls, flight.triangles],
          ...[flight.textures, flight.geometries],
        ]),
      ),
    );
  for (const [title, layer] of [
    ["Rivers", "rivers"],
    ["City lights", "cityLights"],
  ] as const) {
    const compared = [false, true].map((on) =>
      flights.filter((flight) => flight[layer] === on),
    );
    if (compared.some(({ length }) => length === 0)) continue;
    lines.push(
      ...table(
        [
          ...[title, "Flights", "Average ms", "P95 ms"],
          ...["Draw calls", "Triangles"],
        ],
        compared.map((group, i) => [
          ...[i === 1 ? "on" : "off", group.length],
          ...(["averageMs", "p95Ms"] as const).map((field) =>
            median(group.map((flight) => flight[field])).toFixed(1),
          ),
          ...(["drawCalls", "triangles"] as const).map((field) =>
            Math.round(median(group.map((flight) => flight[field]))),
          ),
        ]),
      ),
    );
  }
  const range = (values: [number, number]) =>
    values.map((value) => value.toFixed(1)).join("–");
  if (result.windows)
    lines.push(
      ...table(
        [
          ...["Level", "Water", "Windows", "Median ms", "P95 ms"],
          ...["Longest frame ms", "Slow", "Fast"],
        ],
        result.windows.map((flight) => [
          ...[name(flight.level), flight.water ? "on" : "off", flight.count],
          ...[range(flight.medianMs), range(flight.p95Ms)],
          ...[Math.round(flight.longestMs), flight.slow, flight.fast],
        ]),
      ),
    );
  if (result.changes) {
    const { before, after, list } = result.changes;
    const kinds = new Map<string, typeof list>();
    for (const change of list) {
      const kind = `${name(change.from)} → ${name(change.to)}`;
      kinds.set(kind, [...(kinds.get(kind) ?? []), change]);
    }
    const [first, last] = [before, after].map(
      ({ textures, geometries }) => `${textures} / ${geometries}`,
    );
    lines.push(
      ...table(
        [
          ...["Change", "Number", "Median ms", "Longest ms"],
          ...["Longest frame ms", "Last disturbed frame after ms"],
        ],
        [...kinds].map(([kind, changes]) => [
          ...[kind, changes.length],
          Math.round(median(changes.map(({ ms }) => ms))),
          ...(["ms", "longestMs", "settledMs"] as const).map((field) =>
            Math.round(Math.max(...changes.map((change) => change[field]))),
          ),
        ]),
      ),
      ...table(
        [
          ...["Changes", "Textures / geometries before"],
          ...["After the changes", "Equal"],
        ],
        [[list.length, first, last, first === last ? "yes" : "NO"]],
      ),
    );
  }
  if (retry) {
    const [straight, retried] = [retry.straight, retry.retried].map(
      ({ textures, geometries }) => `${textures} / ${geometries}`,
    );
    lines.push(
      ...table(
        [
          ...["Level", "Textures / geometries, straight start"],
          ...["After a retry", "Equal"],
        ],
        [
          [
            ...[name(retry.level), straight, retried],
            straight === retried ? "yes" : "NO",
          ],
        ],
      ),
    );
  }
  if (requests.length > 0) {
    const times = requests.map(({ atMs }) => atMs);
    lines.push(
      ...table(
        ["Earth requests", "Busiest 1 s", "Busiest 10 s", "Busiest 60 s"],
        [
          [
            times.length,
            ...[1000, 10_000, 60_000].map((ms) => busiestWindow(times, ms)),
          ],
        ],
      ),
      ...table(
        ["Request", "At ms"],
        requests.map(({ file, atMs }) => [file, Math.round(atMs)]),
      ),
    );
  }
  if (probes.length > 0)
    lines.push(
      ...table(
        ["Probe", "Samples", "Median ms", "P95 ms", "Length ms", "Level"],
        probes.map((probe, i) => [
          ...[i + 1, probe.samples, probe.medianMs.toFixed(1)],
          ...[probe.p95Ms.toFixed(1), Math.round(probe.durationMs)],
          name(probe.level),
        ]),
      ),
    );
  return [...lines, "", end].join("\n");
}
