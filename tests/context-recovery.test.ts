// The return from a lost WebGL context at 8K or 16K. The events themselves are checked by
// e2e/high-levels.e2e.ts. See docs/graphics-quality.md.
import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import type { EarthResolution } from "../src/earth/assets.ts";
import {
  createContextRecovery,
  RESTORE_TIME_LIMIT,
} from "../src/earth/contextRecovery.ts";

afterEach(() => vi.useRealTimers());

/** Creates the recovery on a switch that records its changes. */
function setUp(resolution: EarthResolution, pending?: EarthResolution) {
  const calls: string[] = [];
  const quality = {
    resolution,
    pending,
    change: async (level: EarthResolution) => {
      calls.push(level);
      return "changed" as const;
    },
  };
  const recovery = createContextRecovery({
    quality,
    pause: () => calls.push("pause"),
    resume: () => calls.push("resume"),
    giveUp: () => calls.push("giveUp"),
  });
  return { recovery, calls, quality };
}

test("G-23: up to 4K a lost context is left to the game", () => {
  const { recovery, calls } = setUp("4k", "2k");
  assert.equal(recovery.lost(), false);
  assert.deepEqual(calls, []);
});

test("G-23: at 16K the flight pauses and returns in 4K", async () => {
  vi.useFakeTimers();
  const { recovery, calls } = setUp("16k");
  assert.equal(recovery.lost(), true);
  // The change to the visible level only stops a running one.
  assert.deepEqual(calls, ["pause", "16k"]);
  await recovery.restored();
  assert.deepEqual(calls, ["pause", "16k", "4k", "resume"]);
  vi.advanceTimersByTime(RESTORE_TIME_LIMIT);
  assert.equal(calls.length, 4);
});

test("G-23: a loss while 8K loads keeps the visible level", async () => {
  const { recovery, calls } = setUp("4k", "8k");
  assert.equal(recovery.lost(), true);
  await recovery.restored();
  assert.deepEqual(calls, ["pause", "4k", "resume"]);
});

test("G-23: without a restored context or 4K maps it gives up", async () => {
  vi.useFakeTimers();
  const late = setUp("8k");
  late.recovery.lost();
  vi.advanceTimersByTime(RESTORE_TIME_LIMIT);
  await late.recovery.restored();
  assert.deepEqual(late.calls, ["pause", "8k", "giveUp"]);

  const broken = setUp("8k");
  broken.recovery.lost();
  broken.quality.change = async () => {
    throw new Error("offline");
  };
  await broken.recovery.restored();
  assert.deepEqual(broken.calls, ["pause", "8k", "giveUp"]);
});
