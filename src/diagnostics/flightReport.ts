// The report of the running flight: the windows of 5 seconds, the statistics of the frames
// and the text. It has no DOM, so the browser, the dev server and the tests share it. Only
// the dev server loads it, never the build. Details: docs/performance.md.
import type { EarthResolution } from "../earth/assets.ts";

/** Name of the message to the dev server. */
export const FLIGHT_EVENT = "earth:flight-report";

/** Active flight between two reports, in milliseconds. */
export const WINDOW_MS = 5000;

/** Largest number of stored frame times: 5 seconds with 400 frames per second. */
export const SAMPLE_CAPACITY = 2048;

/** The frames of one window. */
export interface FrameSummary {
  frames: number;
  /** Frames divided by the active time. */
  fps: number;
  averageMs: number;
  /** 95th percentile of the stored frame times, nearest rank. */
  p95Ms: number;
  /** Number of stored frame times, at most the capacity. */
  samples: number;
  capacity: number;
}

/** One report. */
export interface FlightReport extends FrameSummary {
  resolution: EarthResolution;
  /** Active flight since the start, without the time in the background. */
  activeSeconds: number;
  /** Of the last frame of the window. */
  drawCalls: number;
  triangles: number;
  /** Numbers of objects on the graphics card. They tell nothing about their bytes. */
  textures: number;
  geometries: number;
  /** Memory of the page and how it was measured; null if the browser does not tell it. */
  memory: { method: string; bytes: number } | null;
}

/**
 * Calculates the 95th percentile with the nearest rank, like quality.ts.
 * Input: the values in any order, at least one. Returns one of them.
 */
export function percentile95(values: ArrayLike<number>): number {
  const sorted = Array.from(values).sort((a, b) => a - b);
  return sorted[Math.ceil(0.95 * sorted.length) - 1];
}

/**
 * Collects frame times in a buffer of fixed size and divides the flight into windows. The
 * ends of the windows are multiples of WINDOW_MS, so uneven frames do not shift them.
 */
export function createFrameWindows() {
  const buffer = new Float32Array(SAMPLE_CAPACITY);
  let frames = 0;
  let windowMs = 0;
  let activeMs = 0;
  let nextEnd = WINDOW_MS;

  return {
    /** Active time since the beginning, in milliseconds. */
    get activeMs() {
      return activeMs;
    },
    /**
     * Adds a frame. If the buffer is full, the oldest frame time is replaced; the number
     * of the frames and the average still count every frame.
     * Input: the time since the previous frame in milliseconds.
     * Returns the summary if this frame ends a window, otherwise undefined.
     */
    add(frameMs: number): FrameSummary | undefined {
      buffer[frames % SAMPLE_CAPACITY] = frameMs;
      frames++;
      windowMs += frameMs;
      activeMs += frameMs;
      if (activeMs < nextEnd) return undefined;
      // After a very long frame the missed windows are not made up for.
      nextEnd = (Math.floor(activeMs / WINDOW_MS) + 1) * WINDOW_MS;
      const samples = Math.min(frames, SAMPLE_CAPACITY);
      const summary: FrameSummary = {
        frames,
        fps: (frames * 1000) / windowMs,
        averageMs: windowMs / frames,
        p95Ms: percentile95(buffer.subarray(0, samples)),
        samples,
        capacity: SAMPLE_CAPACITY,
      };
      frames = 0;
      windowMs = 0;
      return summary;
    },
  };
}

/**
 * Formats a size of the memory. Input: bytes. Returns MiB with one decimal.
 */
export const formatMemory = (bytes: number) =>
  `${(bytes / 1024 ** 2).toFixed(1)} MiB`;

/**
 * Writes the report for the terminal.
 * Input: the report.
 * Returns several lines without control characters inside them, because the report comes
 * from a web page.
 */
export function formatFlightReport(report: FlightReport): string {
  const { memory } = report;
  const rows: [name: string, value: string][] = [
    ["speed", `${report.fps.toFixed(1)} FPS, ${report.frames} frames`],
    [
      "frame time",
      `${report.averageMs.toFixed(1)} ms average, ${report.p95Ms.toFixed(1)} ms P95 (${report.samples} of ${report.capacity} samples)`,
    ],
    [
      "last frame",
      `${report.drawCalls} draw calls, ${report.triangles} triangles, ${report.textures} textures, ${report.geometries} geometries`,
    ],
    [
      "memory",
      memory
        ? `${formatMemory(memory.bytes)} (${memory.method})`
        : "not available in this browser",
    ],
  ];
  return [
    `Earth flight report: ${report.resolution.toUpperCase()}, ${Math.round(report.activeSeconds)} s`,
    ...rows.map(([name, value]) => `  ${name.padEnd(12)}${value}`),
  ]
    .map((line) => line.replace(/\p{Cc}/gu, "?"))
    .join("\n");
}
