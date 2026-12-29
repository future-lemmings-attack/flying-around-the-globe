// The windows, the statistics and the text of the flight report, without a browser.
import assert from "node:assert/strict";
import { test } from "vitest";
import {
  createFrameWindows,
  formatFlightReport,
  percentile95,
  SAMPLE_CAPACITY,
  WINDOW_MS,
  type FlightReport,
  type FrameSummary,
} from "../src/diagnostics/flightReport.ts";

/** Adds the frame times and returns the finished windows. */
function run(times: Iterable<number>) {
  const windows = createFrameWindows();
  return [...times]
    .map((time) => windows.add(time))
    .filter((summary): summary is FrameSummary => summary !== undefined);
}
const steady = (count: number, time: number) =>
  Array.from({ length: count }, () => time);

const report: FlightReport = {
  resolution: "2k",
  activeSeconds: 15,
  ...run([...steady(94, 50), ...steady(3, 100)])[0],
  ...{ drawCalls: 41, triangles: 312_345, textures: 23, geometries: 57 },
  memory: { method: "performance.memory.usedJSHeapSize", bytes: 73_400_320 },
};

test("KAN-48 AC6: 15 seconds of frames give exactly three windows", () => {
  const windows = run(steady(300, 50));
  assert.equal(windows.length, 3);
  assert.deepEqual(
    windows.map(({ frames }) => frames),
    [100, 100, 100],
  );
  // The windows follow the whole time, so uneven frames do not shift them.
  assert.equal(run(steady(Math.ceil(15_000 / 16.7), 16.7)).length, 3);
  assert.equal(run(steady(Math.ceil(60_000 / 33.4), 33.4)).length, 12);
});

test("KAN-48 AC6: a long stop gives one window, not several", () => {
  assert.equal(run([100, 17_000]).length, 1);
  assert.equal(run([100, 17_000, 2000]).length, 1);
  assert.equal(run([100, 17_000, 3000]).length, 2);
});

test("KAN-48 AC6: the active time goes on across the windows", () => {
  const windows = createFrameWindows();
  assert.equal(windows.activeMs, 0);
  for (const time of steady(150, 50)) windows.add(time);
  // One window has ended at 5000 ms, and the time was not started again.
  assert.equal(windows.activeMs, 7500);
});

test("KAN-48 AC7: FPS, average and 95th percentile", () => {
  assert.equal(WINDOW_MS, 5000);
  const [{ fps, averageMs, p95Ms, frames }] = run([
    ...steady(94, 50),
    ...steady(3, 100),
  ]);
  assert.equal(frames, 97);
  assert.ok(Math.abs(fps - 97 / 5) < 1e-9);
  assert.ok(Math.abs(averageMs - 5000 / 97) < 1e-9);
  assert.equal(p95Ms, 50);
  assert.equal(percentile95([5, 1, 3]), 5);
  assert.equal(percentile95(steady(19, 1).concat(9)), 1);
  assert.equal(percentile95(steady(18, 1).concat(9, 9)), 9);
});

test("KAN-48 AC8: the number of stored samples stays within the capacity", () => {
  const windows = run(steady(3 * 5000 * 2, 0.5));
  assert.equal(windows.length, 3);
  for (const { frames, samples, averageMs } of windows) {
    assert.equal(frames, 10_000);
    assert.equal(samples, SAMPLE_CAPACITY);
    assert.equal(averageMs, 0.5);
  }
  // The newest samples are kept.
  const slow = steady(1000, 1);
  assert.equal(run([...slow, ...steady(2000, 2)])[0].p95Ms, 2);
  assert.ok(run(steady(300, 50)).every(({ samples }) => samples === 100));
});

test("KAN-48 AC7: the text has every field with its unit", () => {
  const text = formatFlightReport(report);
  assert.match(text, /^Earth flight report: 2K, 15 s/);
  for (const part of [
    ...["19.4 FPS", "97 frames", "51.5 ms average", "50.0 ms P95"],
    ...[`97 of ${SAMPLE_CAPACITY} samples`, "41 draw calls"],
    ...["312345 triangles", "23 textures", "57 geometries"],
    "70.0 MiB (performance.memory.usedJSHeapSize)",
  ])
    assert.ok(text.includes(part), `${part} in ${text}`);
  assert.match(
    formatFlightReport({ ...report, memory: null }),
    /memory +not available in this browser/,
  );
});
