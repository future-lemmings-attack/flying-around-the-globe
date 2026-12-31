// The calculations and the tables of the benchmark page, without a browser.
import assert from "node:assert/strict";
import { test } from "vitest";
import {
  busiestWindow,
  formatBenchmark,
  median,
  type BenchmarkResult,
} from "../e2e/benchmark/results.ts";

const counts = { textures: 20, geometries: 50 };
const result: BenchmarkResult = {
  device: { browser: "Test/1.0", graphics: "Test GPU", cores: 8, memory: 8 },
  view: { width: 1280, height: 720, pixelRatio: 1.5 },
  diagnostics: false,
  interrupted: false,
  starts: [
    { level: "2k", cache: "cold", loadMs: 900 },
    { level: "2k", cache: "cold", loadMs: 1100 },
    { level: "2k", cache: "cold", loadMs: 5000 },
    { level: "2k", cache: "warm", loadMs: 800 },
  ],
  flights: [
    {
      ...{ level: "4k", water: true, fps: 60, averageMs: 16.67, p95Ms: 17.2 },
      ...{ heapBytes: 52_428_800, drawCalls: 40, triangles: 1000, ...counts },
    },
    {
      ...{ level: "4k", water: false, fps: 60, averageMs: 16.6, p95Ms: 17 },
      ...{ heapBytes: null, drawCalls: 40, triangles: 1000, ...counts },
    },
  ],
  retry: { level: "2k", straight: counts, retried: counts },
  requests: [
    { file: "2k/land.webp", atMs: 0 },
    { file: "2k/lakes.png", atMs: 1 },
    { file: "2k/lakes.png", atMs: 700 },
    { file: "wave-a.png", atMs: 1500 },
    { file: "cities/cities.json", atMs: 12_000 },
  ],
  probes: [
    { samples: 60, medianMs: 16.7, p95Ms: 18, durationMs: 1100, level: "4k" },
    { samples: 60, medianMs: 16.6, p95Ms: 19, durationMs: 1100, level: "4k" },
  ],
};

test("KAN-48 AC5: the busiest window counts the requests inside it", () => {
  assert.equal(busiestWindow([], 1000), 0);
  assert.equal(busiestWindow([0, 1, 2, 700, 1500], 1000), 4);
  // A window of 1000 ms does not contain both of its ends.
  assert.equal(busiestWindow([0, 1000], 1000), 1);
  assert.equal(busiestWindow([1500, 0, 700], 1000), 2);
});

test("KAN-48 AC2: a single slow start does not change the median", () => {
  assert.equal(median([5000, 900, 1100]), 1100);
  assert.equal(median([1, 2]), 1.5);
});

test("KAN-48 AC2, AC4, AC5: the tables contain every result", () => {
  const text = formatBenchmark(result);
  for (const row of [
    "| 2K | cold | 3 | 1100 | 900–5000 |",
    "| 2K | warm | 1 | 800 | 800–800 |",
    "| 4K | on | 60.0 | 16.7 | 17.2 | 50.0 MiB | 40 | 1000 | 20 | 50 |",
    "| 4K | off | 60.0 | 16.6 | 17.0 | not available | 40 | 1000 | 20 | 50 |",
    "| 2K | 20 / 50 | 20 / 50 | yes |",
    "| 5 | 3 | 4 | 5 |",
    "| 1 | 60 | 16.7 | 18.0 | 1100 | 4K |",
  ])
    assert.ok(text.includes(row), `${row} in\n${text}`);
  assert.match(text, /diagnostics off/);
  assert.match(text, /Test GPU/);
  assert.doesNotMatch(text, /interrupted/);
  assert.match(
    formatBenchmark({ ...result, interrupted: true }),
    /interrupted/,
  );
});

test("KAN-50 AC4: the flights with and without the rivers are compared", () => {
  assert.doesNotMatch(formatBenchmark(result), /Rivers \|/);
  const flight = { ...result.flights[0], averageMs: 10, p95Ms: 12 };
  const text = formatBenchmark({
    ...result,
    flights: [
      { ...flight, rivers: false },
      { ...flight, rivers: true, averageMs: 11, triangles: 2000 },
      { ...flight, rivers: false, averageMs: 10.4, p95Ms: 13 },
      { ...flight, rivers: true, averageMs: 12, p95Ms: 14, triangles: 2000 },
    ],
  });
  for (const row of [
    "| Rivers | Flights | Average ms | P95 ms | Draw calls | Triangles |",
    "| off | 2 | 10.2 | 12.5 | 40 | 1000 |",
    "| on | 2 | 11.5 | 13.0 | 40 | 2000 |",
  ])
    assert.ok(text.includes(row), `${row} in\n${text}`);
});

test("KAN-55 AC6: the flights with and without the city lights are compared", () => {
  assert.doesNotMatch(formatBenchmark(result), /City lights \|/);
  const flight = { ...result.flights[0], averageMs: 10, p95Ms: 12 };
  const text = formatBenchmark({
    ...result,
    flights: [
      { ...flight, cityLights: false },
      { ...flight, cityLights: true, averageMs: 11, p95Ms: 13 },
    ],
  });
  for (const row of [
    "| City lights | Flights | Average ms | P95 ms | Draw calls | Triangles |",
    "| off | 1 | 10.0 | 12.0 | 40 | 1000 |",
    "| on | 1 | 11.0 | 13.0 | 40 | 1000 |",
  ])
    assert.ok(text.includes(row), `${row} in\n${text}`);
  assert.doesNotMatch(text, /Rivers \|/);
});

test("KAN-52 AC6: the windows of the frame times and the repeated changes are listed", () => {
  assert.doesNotMatch(formatBenchmark(result), /Windows|Longest frame/);
  const text = formatBenchmark({
    ...result,
    windows: [
      {
        ...{ level: "4k", water: true, count: 11, slow: 0, fast: 10 },
        ...{ medianMs: [16.6, 17.5], p95Ms: [16.7, 21], longestMs: 67 },
      },
      {
        ...{ level: "4k", water: false, count: 11, slow: 0, fast: 11 },
        ...{ medianMs: [16.6, 16.7], p95Ms: [16.7, 16.8], longestMs: 17 },
      },
    ],
    changes: {
      ...{ before: counts, after: { ...counts, textures: 21 } },
      list: [
        { from: "1k", to: "2k", ms: 91, longestMs: 16.7, settledMs: 0 },
        { from: "1k", to: "2k", ms: 147, longestMs: 33.4, settledMs: 120 },
        { from: "2k", to: "1k", ms: 68, longestMs: 16.6, settledMs: 0 },
      ],
    },
  });
  for (const row of [
    "| Level | Water | Windows | Median ms | P95 ms | Longest frame ms | Slow | Fast |",
    "| 4K | on | 11 | 16.6–17.5 | 16.7–21.0 | 67 | 0 | 10 |",
    "| 4K | off | 11 | 16.6–16.7 | 16.7–16.8 | 17 | 0 | 11 |",
    "| 1K → 2K | 2 | 119 | 147 | 33 | 120 |",
    "| 2K → 1K | 1 | 68 | 68 | 17 | 0 |",
    "| 3 | 20 / 50 | 21 / 50 | NO |",
  ])
    assert.ok(text.includes(row), `${row} in\n${text}`);
});

test("KAN-48: control characters and table borders of a page are removed", () => {
  const text = formatBenchmark({
    ...result,
    device: { ...result.device, graphics: "a\u001b[2J|b\nc" },
  });
  assert.doesNotMatch(text.replaceAll("\n", ""), /\p{Cc}/u);
  assert.equal(
    text.split("\n").length,
    formatBenchmark(result).split("\n").length,
  );
});
