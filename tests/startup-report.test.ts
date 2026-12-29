// The summary and the text of the startup report, without a browser.
import assert from "node:assert/strict";
import { test } from "vitest";
import {
  formatReport,
  summarizeRequests,
  type StartupReport,
} from "../src/diagnostics/startupReport.ts";
import { EARTH_SIZES } from "../src/earth/quality.ts";

const base = "http://localhost:5173/earth/v1.3.0/";
const names = ["land.webp", "ocean.webp", "surface.png", "lakes.png"];

/** Creates the browser's entry of a file. Input: path, network and file size, start. */
const entry = (
  path: string,
  transferSize: number,
  encodedBodySize: number,
  startTime = 1010,
) => ({
  name: base + path,
  startTime,
  duration: 25.4,
  transferSize,
  encodedBodySize,
});
/** Creates the five entries of a 2K start. Input: network size from the file size. */
const start = (transfer: (size: number, index: number) => number) =>
  [...names.map((name) => `2k/${name}`), "terrain.bin"].map((path, i) =>
    entry(path, transfer((i + 1) * 1000, i), (i + 1) * 1000),
  );
const summarize = (entries: ReturnType<typeof start>) =>
  summarizeRequests(entries, "v1.3.0", "2k", 1000);

const report: StartupReport = {
  version: "v1.3.0",
  resolution: "2k",
  probe: "completed",
  probeMs: 1084.26,
  loadToControllableMs: 2345.67,
  attempts: 2,
  ...summarize(start((size) => size + 300)),
  device: {
    browser: "Test/1.0",
    graphics: "Test GPU",
    cores: 8,
    memory: undefined,
    maxTextureSize: 4096,
  },
  view: { width: 1280, height: 720, pixelRatio: 1.5 },
};

test("KAN-47 AC3: the network traffic is separate from the size of the files", () => {
  const cold = summarize(start((size) => size + 300));
  assert.equal(cold.cache, "cold");
  assert.equal(cold.fileBytes, 15_000);
  assert.equal(cold.networkBytes, 16_500);
  // 304 answers count as 300 bytes, files used without a question as 0.
  const warm = summarize(start((_, i) => (i ? 300 : 0)));
  assert.equal(warm.cache, "warm");
  assert.equal(warm.fileBytes, 15_000);
  assert.equal(warm.networkBytes, 1200);
  // A 304 answer is larger than a very small file, but nothing was downloaded.
  const tiny = start(() => 300).map((item) => ({
    ...item,
    encodedBodySize: 40,
  }));
  assert.equal(summarize(tiny).cache, "warm");
});

test("KAN-47 AC4: the reference sizes of v1.3.0", () => {
  assert.deepEqual(EARTH_SIZES, {
    version: "v1.3.0",
    bytes: { "1k": 662_042, "2k": 1_519_264, "4k": 4_300_449 },
  });
});

test("KAN-47 AC5: the five files of 2K fit into 2 MiB", () => {
  assert.ok(EARTH_SIZES.bytes["2k"] <= 2 * 1024 ** 2);
});

test("KAN-47 AC8: a partly cached and an unknown start are recognised", () => {
  const mixed = summarize(start((size, i) => (i ? size + 300 : 300)));
  assert.equal(mixed.cache, "mixed");
  const all = start((size) => size + 300);
  const hidden = all.map((item, i) =>
    i ? item : { ...item, transferSize: 0, encodedBodySize: 0 },
  );
  for (const entries of [[], all.slice(1), hidden]) {
    const { cache, networkBytes, fileBytes } = summarize(entries);
    assert.deepEqual([cache, networkBytes, fileBytes], ["unknown", null, null]);
  }
});

test("KAN-47 AC6: only the requests of this attempt and level are listed", () => {
  const { requests } = summarize([
    entry("2k/lakes.png", 900, 600, 400),
    entry("1k/lakes.png", 900, 600),
    entry("wave-a.png", 900, 600),
    ...start((size) => size + 300),
  ]);
  assert.equal(requests.length, 5);
  assert.deepEqual(requests[0], {
    ...{ file: "2k/land.webp", startMs: 10, durationMs: 25.4 },
    ...{ networkBytes: 1300, fileBytes: 1000, source: "network" },
  });
});

test("KAN-47 AC1, AC6, AC8: the text has every field with its unit", () => {
  const text = formatReport(report);
  assert.match(text, /^Earth startup report/);
  for (const part of [
    ...["v1.3.0", "2K", "1084 ms", "2346 ms", "attempt 2", "cold"],
    ...["16500 bytes", "15000 bytes", "2k/land.webp", "terrain.bin"],
    ...["Test/1.0", "Test GPU", "8 cores", "unknown memory", "4096"],
    "1280 × 720 at 1.5",
  ])
    assert.ok(text.includes(part), `${part} in ${text}`);
  const skipped = formatReport({
    ...{ ...report, probe: "skipped", probeMs: null },
    ...{ cache: "unknown", networkBytes: null, fileBytes: null },
  });
  assert.match(skipped, /graphics probe +skipped\n/);
  assert.match(skipped, /network traffic +unknown\n/);
});

test("KAN-47: control characters do not reach the terminal", () => {
  const text = formatReport({
    ...report,
    device: { ...report.device, browser: "a\u001b[2Jb\nc" },
  });
  assert.doesNotMatch(text.replaceAll("\n", ""), /\p{Cc}/u);
  assert.equal(
    text.split("\n").length,
    formatReport(report).split("\n").length,
  );
});
