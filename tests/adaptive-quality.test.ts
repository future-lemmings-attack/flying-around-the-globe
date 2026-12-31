// The decisions of the automatic mode during the flight, with simulated frame times. The
// screen and the real download are checked by e2e/adaptive-quality.e2e.ts.
// See docs/graphics-quality.md.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, vi } from "vitest";
import { Texture } from "three";
import {
  COOLDOWN_MS,
  createAdaptiveQuality,
  FAST_WINDOWS,
  LONGEST_FRAME_MS,
  rateWindow,
  SETTLE_MS,
  SLOW_WINDOWS,
  WINDOW_MS,
  type QualityNotice,
} from "../src/earth/adaptiveQuality.ts";
import { EarthAssetError, type EarthResolution } from "../src/earth/assets.ts";
import { createEarthMaterial } from "../src/earth/material.ts";
import {
  highestRecommended,
  SLOW_MEDIAN,
  SMOOTH_MEDIAN,
  SMOOTH_PERCENTILE,
} from "../src/earth/quality.ts";
import { createQualitySwitch } from "../src/earth/qualitySwitch.ts";

const SLOW = 100;
const FAST = 16.7;

/** Creates an automatic flight. Every download succeeds at once unless `load` says otherwise. */
function fly(
  resolution: EarthResolution,
  highest: EarthResolution = "4k",
  load: (level: EarthResolution) => Promise<void> = async () => {},
) {
  const sets: { dispose: ReturnType<typeof vi.fn> }[] = [];
  const newMaps = () => {
    const [land, ocean, surface, lakes] = Array.from(
      { length: 4 },
      () => new Texture(),
    );
    const maps = { land, ocean, surface, lakes, dispose: vi.fn() };
    sets.push(maps);
    return maps;
  };
  const maps = newMaps();
  const downloads: EarthResolution[] = [];
  const quality = createQualitySwitch({
    ...{ material: createEarthMaterial(maps, 1), maps, resolution },
    anisotropy: 1,
    upload: async () => {},
    signal: new AbortController().signal,
    load: async (level) => {
      downloads.push(level);
      await load(level);
      return newMaps();
    },
  });
  const notices: (QualityNotice | undefined)[] = [];
  const automatic = createAdaptiveQuality({
    quality,
    highest: () => highest,
    onNotice: (notice) => notices.push(notice),
  });
  /** Adds equal frames for the given time. A pause between them lets a download finish. */
  const run = async (frameMs: number, ms: number) => {
    for (let time = 0; time < ms; time += frameMs) {
      automatic.addFrame(frameMs);
      await Promise.resolve();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return { automatic, quality, downloads, notices, run, sets };
}
type Flight = ReturnType<typeof fly>;
const slowdown = SLOW_WINDOWS * WINDOW_MS;
const stable = FAST_WINDOWS * WINDOW_MS + 100;
/** Passes the time after the start in which nothing is measured. */
const settle = ({ run }: Flight) => run(SLOW, SETTLE_MS);

test("AC1: the documented values are those of the code", () => {
  const baseline = readFileSync("docs/performance-baseline.md", "utf8");
  const section = baseline.split("## Adaptive quality\n")[1].split("\n## ")[0];
  for (const [name, value] of Object.entries({
    ...{ SLOW_MEDIAN, SMOOTH_MEDIAN, SMOOTH_PERCENTILE, WINDOW_MS },
    ...{ SLOW_WINDOWS, FAST_WINDOWS, SETTLE_MS, COOLDOWN_MS, LONGEST_FRAME_MS },
  }))
    assert.match(section, new RegExp(`\\| \`${name}\` +\\| ${value} `), name);
  // The results that the values come from, with and without the water.
  assert.match(section, /\| on +\|/);
  assert.match(section, /\| off +\|/);
});

test("AC1: a window is rated by its median and its 95th percentile", () => {
  const frames = (count: number, ms: number) => Array<number>(count).fill(ms);
  assert.equal(rateWindow(frames(100, 40.1)), "slow");
  assert.equal(rateWindow(frames(100, 40)), "normal");
  assert.equal(rateWindow([...frames(95, 20), ...frames(5, 34)]), "fast");
  assert.equal(rateWindow(frames(100, 20.1)), "normal");
  assert.equal(rateWindow([...frames(94, 16.7), ...frames(6, 35)]), "normal");
});

test("AC2: a long slowdown lowers the quality by one level", async () => {
  const flight = fly("4k");
  await settle(flight);
  await flight.run(SLOW, slowdown - SLOW);
  assert.deepEqual(flight.downloads, []);
  await flight.run(SLOW, SLOW);
  assert.deepEqual(flight.downloads, ["2k"]);
  assert.equal(flight.quality.resolution, "2k");
  assert.deepEqual(flight.notices.at(-1), { kind: "lowered", level: "2k" });
});

test("AC2: 1K is not lowered", async () => {
  const flight = fly("1k");
  await flight.run(SLOW, 5 * 60_000);
  assert.deepEqual(flight.downloads, []);
  assert.deepEqual(flight.notices, []);
});

test("AC3: a stable flight offers the next level, and only the player starts it", async () => {
  const flight = fly("1k");
  await settle(flight);
  await flight.run(FAST, stable - WINDOW_MS);
  assert.deepEqual(flight.notices, []);
  await flight.run(FAST, WINDOW_MS);
  assert.deepEqual(flight.notices, [{ kind: "offer", level: "2k" }]);
  await flight.run(FAST, 2 * stable);
  assert.equal(flight.notices.length, 1);
  assert.deepEqual(flight.downloads, []);

  await flight.automatic.accept();
  assert.deepEqual(flight.downloads, ["2k"]);
  assert.equal(flight.quality.resolution, "2k");
  assert.equal(flight.notices.at(-1), undefined);
  await flight.run(FAST, COOLDOWN_MS + stable);
  assert.deepEqual(flight.notices.at(-1), { kind: "offer", level: "4k" });
});

test("AC3: nothing is offered above the limit of the device or after a refusal", async () => {
  const phone = fly("2k", "2k");
  await phone.run(FAST, SETTLE_MS + 3 * stable);
  assert.deepEqual(phone.notices, []);

  const flight = fly("1k");
  await flight.run(FAST, SETTLE_MS + stable);
  flight.automatic.decline();
  assert.equal(flight.notices.at(-1), undefined);
  const { length } = flight.notices;
  await flight.run(FAST, 3 * stable);
  assert.equal(flight.notices.length, length);
  // Without an offer there is nothing to accept.
  await flight.automatic.accept();
  assert.deepEqual(flight.downloads, []);
});

test("AC3: the limit of the automatic mode follows the signals of the device", () => {
  const desktop = { maxTextureSize: 8192, shorterSide: 1080 };
  assert.equal(highestRecommended(desktop), "4k");
  assert.equal(highestRecommended({ ...desktop, saveData: true }), "2k");
  assert.equal(highestRecommended({ ...desktop, shorterSide: 390 }), "2k");
  assert.equal(highestRecommended({ ...desktop, maxTextureSize: 1024 }), "1k");
  assert.equal(
    highestRecommended({ ...desktop, maxTextureSize: 512 }),
    undefined,
  );
});

test("AC3: an offer disappears when the flight becomes slow", async () => {
  const flight = fly("1k");
  await flight.run(FAST, SETTLE_MS + stable);
  await flight.run(SLOW, slowdown + WINDOW_MS);
  assert.deepEqual(flight.notices, [{ kind: "offer", level: "2k" }, undefined]);
  assert.deepEqual(flight.downloads, []);
});

test("AC4: short stops change nothing", async () => {
  const flight = fly("4k");
  await settle(flight);
  // One very long frame again and again, then a slow part shorter than the limit.
  for (let i = 0; i < 20; i++) {
    flight.automatic.addFrame(60_000);
    await flight.run(FAST, WINDOW_MS);
  }
  await flight.run(SLOW, slowdown - WINDOW_MS);
  await flight.run(FAST, 2 * WINDOW_MS);
  await flight.run(SLOW, slowdown - WINDOW_MS);
  await flight.run(FAST, 2 * WINDOW_MS);
  assert.deepEqual(flight.downloads, []);
});

test("AC4: the background starts the observation again", async () => {
  const flight = fly("4k");
  await settle(flight);
  for (let i = 0; i < 10; i++) {
    await flight.run(SLOW, slowdown - SLOW);
    flight.automatic.interrupt();
  }
  assert.deepEqual(flight.downloads, []);
});

test("AC4: a new signal waits until the end of the cooldown", async () => {
  const flight = fly("4k");
  await settle(flight);
  await flight.run(SLOW, slowdown);
  assert.deepEqual(flight.downloads, ["2k"]);
  // The background does not make the cooldown shorter.
  await flight.run(SLOW, COOLDOWN_MS / 2);
  flight.automatic.interrupt();
  await flight.run(SLOW, COOLDOWN_MS / 2 + slowdown - SLOW);
  assert.deepEqual(flight.downloads, ["2k"]);
  await flight.run(SLOW, 2 * SLOW);
  assert.deepEqual(flight.downloads, ["2k", "1k"]);
});

test("AC4: frames during a download are not samples", async () => {
  let finish = () => {};
  const flight = fly(
    "4k",
    "4k",
    () => new Promise((resolve) => (finish = resolve)),
  );
  await settle(flight);
  await flight.run(SLOW, 10 * slowdown + COOLDOWN_MS);
  assert.deepEqual(flight.downloads, ["2k"]);
  finish();
  await flight.run(SLOW, COOLDOWN_MS);
  assert.deepEqual(flight.downloads, ["2k"]);
});

test("AC5: the manual mode ends every decision", async () => {
  const flight = fly("2k");
  await flight.run(FAST, SETTLE_MS + stable);
  flight.automatic.stop();
  assert.equal(flight.automatic.active, false);
  assert.equal(flight.notices.at(-1), undefined);
  const { length } = flight.notices;
  await flight.run(SLOW, 10 * slowdown + COOLDOWN_MS);
  await flight.run(FAST, 3 * stable);
  await flight.automatic.accept();
  assert.deepEqual(flight.downloads, []);
  assert.equal(flight.notices.length, length);
});

test("AC5: a level chosen by hand stops the automatic download", async () => {
  const flight = fly("4k", "4k", (level) =>
    level === "2k" ? new Promise(() => {}) : Promise.resolve(),
  );
  await settle(flight);
  await flight.run(SLOW, slowdown);
  flight.automatic.stop();
  const { length } = flight.notices;
  assert.equal(await flight.quality.change("1k"), "changed");
  assert.equal(flight.quality.resolution, "1k");
  assert.equal(flight.notices.length, length);
});

test("AC6: every replaced set is freed after repeated changes", async () => {
  const flight = fly("1k");
  await settle(flight);
  for (let i = 0; i < 5; i++) {
    await flight.run(FAST, COOLDOWN_MS + stable);
    await flight.automatic.accept();
    assert.equal(flight.quality.resolution, "2k");
    await flight.run(SLOW, COOLDOWN_MS + slowdown);
    assert.equal(flight.quality.resolution, "1k");
  }
  assert.equal(flight.sets.length, 11);
  const freed = flight.sets.map(({ dispose }) => dispose.mock.calls.length);
  assert.deepEqual(freed, [...Array<number>(10).fill(1), 0]);
});

test("AC8: after a failure the old level stays until the end of the cooldown", async () => {
  const flight = fly("4k", "4k", async () => {
    throw new Error("lakes.png");
  });
  await settle(flight);
  await flight.run(SLOW, slowdown);
  assert.equal(flight.quality.resolution, "4k");
  const failure = flight.notices.at(-1);
  assert.ok(failure?.kind === "failed" && !failure.accepted);
  assert.match(String(failure.cause), /lakes\.png/);
  await flight.run(SLOW, COOLDOWN_MS + slowdown - SLOW);
  assert.deepEqual(flight.downloads, ["2k"]);
  await flight.run(SLOW, 2 * SLOW);
  assert.deepEqual(flight.downloads, ["2k", "2k"]);
});

test("AC8: the wait asked by the server is kept", async () => {
  const busy = new EarthAssetError("lakes.png", 429, "busy", {
    retryAfter: 90,
  });
  const flight = fly("1k", "4k", async () => {
    throw busy;
  });
  await flight.run(FAST, SETTLE_MS + stable);
  await flight.automatic.accept();
  const failure = flight.notices.at(-1);
  assert.ok(failure?.kind === "failed" && failure.accepted);
  await flight.run(FAST, 90_000 + stable - WINDOW_MS);
  assert.equal(flight.notices.at(-1), failure);
  await flight.run(FAST, WINDOW_MS);
  assert.deepEqual(flight.notices.at(-1), { kind: "offer", level: "2k" });
});
