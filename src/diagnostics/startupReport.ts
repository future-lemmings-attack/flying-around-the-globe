// The startup report of the developer: its fields, the summary of the downloads and its
// text. It has no DOM, so the browser, the dev server and the tests share it. Only the dev
// server loads it, never the build. Details: docs/startup-performance.md.
import type { EarthResolution } from "../earth/assets.ts";

/** Name of the message to the dev server, and of the mark that keeps the report. */
export const REPORT_EVENT = "earth:startup-report";

/** Number of files that a start needs: four maps and the terrain. */
const STARTUP_FILES = 5;

/** What the browser counts as the headers of an answer in transferSize, in bytes. */
const HEADER_BYTES = 300;

/** How the graphics probe ended; "skipped" if a saved level made it unnecessary. */
export type ProbeState = "completed" | "cancelled" | "failed" | "skipped";

/** The values of PerformanceResourceTiming that the summary uses. */
export type ResourceEntry = Pick<
  PerformanceResourceTiming,
  "name" | "startTime" | "duration" | "transferSize" | "encodedBodySize"
>;

/** The download of one file. */
export interface StartupRequest {
  /** Path inside the package, for example "2k/land.webp". */
  file: string;
  /** Start of the request after the start of the loading, in milliseconds. */
  startMs: number;
  durationMs: number;
  /** Traffic of the network with the headers; 0 if nothing was asked. */
  networkBytes: number;
  /** Size of the file, wherever it came from. */
  fileBytes: number;
  source: "network" | "cache";
}

/** What is known about the downloads of a start. */
export interface DownloadSummary {
  /** "cold": every file was downloaded, "warm": none of them. */
  cache: "cold" | "warm" | "mixed" | "unknown";
  /** Totals of the five files; null if the browser did not give the data. */
  networkBytes: number | null;
  fileBytes: number | null;
  requests: StartupRequest[];
}

/** One successful start. */
export interface StartupReport extends DownloadSummary {
  /** Version of the Earth package. */
  version: string;
  resolution: EarthResolution;
  probe: ProbeState;
  /** Length of the probe in milliseconds; null unless it was completed. */
  probeMs: number | null;
  /** From the start of the successful attempt to the first controllable frame. */
  loadToControllableMs: number;
  /** Number of attempts to download, with the successful one. */
  attempts: number;
  device: {
    browser: string;
    graphics: string;
    /** Logical processors and gigabytes; not every browser tells them. */
    cores: number | undefined;
    memory: number | undefined;
    maxTextureSize: number;
  };
  /** The window in CSS pixels, and the pixel ratio of the drawing. */
  view: { width: number; height: number; pixelRatio: number };
}

/**
 * Tells whether the file was downloaded. A file from the cache has no traffic, or only
 * that of a 304 answer, which can be larger than a very small file.
 */
const isDownloaded = ({ transferSize, encodedBodySize }: ResourceEntry) =>
  transferSize > HEADER_BYTES && transferSize >= encodedBodySize;

/**
 * Summarizes the downloads of the successful attempt.
 * Input: the entries of the browser, the package version, the level, and the start of the
 * attempt in milliseconds. Entries of other files and of older attempts are ignored.
 * Returns the requests in the given order and their totals.
 */
export function summarizeRequests(
  entries: readonly ResourceEntry[],
  version: string,
  resolution: EarthResolution,
  loadStart: number,
): DownloadSummary {
  const folder = `/earth/${version}/`;
  const requests: StartupRequest[] = [];
  for (const entry of entries) {
    const { pathname } = new URL(entry.name);
    const file = pathname.split(folder)[1] ?? "";
    if (entry.startTime < loadStart) continue;
    if (file !== "terrain.bin" && !file.startsWith(`${resolution}/`)) continue;
    requests.push({
      file,
      startMs: entry.startTime - loadStart,
      durationMs: entry.duration,
      networkBytes: entry.transferSize,
      fileBytes: entry.encodedBodySize,
      source: isDownloaded(entry) ? "network" : "cache",
    });
  }
  // The browser may keep fewer entries, or hide the sizes.
  if (
    requests.length !== STARTUP_FILES ||
    requests.some(({ fileBytes }) => fileBytes === 0)
  )
    return { cache: "unknown", networkBytes: null, fileBytes: null, requests };

  const downloaded = requests.filter(({ source }) => source === "network");
  const total = (key: "networkBytes" | "fileBytes") =>
    requests.reduce((sum, request) => sum + request[key], 0);
  return {
    cache:
      downloaded.length === STARTUP_FILES
        ? "cold"
        : downloaded.length === 0
          ? "warm"
          : "mixed",
    networkBytes: total("networkBytes"),
    fileBytes: total("fileBytes"),
    requests,
  };
}

/**
 * Writes the report for the terminal.
 * Input: the report.
 * Returns several lines without control characters inside them, because the report comes
 * from a web page.
 */
export function formatReport(report: StartupReport): string {
  const { probe, probeMs, attempts, device, view } = report;
  const ms = (value: number) => `${Math.round(value)} ms`;
  const bytes = (value: number | null) =>
    value === null ? "unknown" : `${value} bytes`;
  const known = (value: number | undefined, unit: string, name: string) =>
    value === undefined ? `unknown ${name}` : `${value} ${unit}`;
  const rows: [name: string, value: string][] = [
    ["graphics probe", probeMs === null ? probe : `${ms(probeMs)} (${probe})`],
    [
      "load to controllable",
      `${ms(report.loadToControllableMs)} (attempt ${attempts})`,
    ],
    ["cache", report.cache],
    ["network traffic", bytes(report.networkBytes)],
    ["size of the files", bytes(report.fileBytes)],
    ...report.requests.map((request): [string, string] => [
      `  ${request.file}`,
      `at ${ms(request.startMs)}, took ${ms(request.durationMs)}, ${request.source}, ${request.networkBytes} of ${request.fileBytes} bytes`,
    ]),
    ["browser", device.browser],
    [
      "device",
      `${device.graphics}, ${known(device.cores, "cores", "cores")}, ${known(device.memory, "GB memory", "memory")}, textures up to ${device.maxTextureSize}`,
    ],
    ["view", `${view.width} × ${view.height} at ${view.pixelRatio}`],
  ];
  return [
    `Earth startup report: ${report.version}, ${report.resolution.toUpperCase()}`,
    ...rows.map(([name, value]) => `  ${name.padEnd(22)}${value}`),
  ]
    .map((line) => line.replace(/\p{Cc}/gu, "?"))
    .join("\n");
}
