// Decides during the flight when the automatic mode lowers the detail level and when it
// offers a higher one. It gets only frame times: it has no clock, DOM or WebGL, and the maps
// are replaced by qualitySwitch.ts. The screen is in src/automaticQuality.ts, the rules are in
// docs/graphics-quality.md.
import { EarthAssetError, type EarthResolution } from "./assets.ts";
import {
  frameStatistics,
  neighbourLevel,
  SLOW_MEDIAN,
  SMOOTH_MEDIAN,
  SMOOTH_PERCENTILE,
  textureWidth,
} from "./quality.ts";
import type { createQualitySwitch } from "./qualitySwitch.ts";

// The measurements behind these values are in docs/performance-baseline.md, "Adaptive
// quality". A test compares the two lists. Every time is active flight in milliseconds.

/** Length of a window, which is rated as a whole. */
export const WINDOW_MS = 5000;
/** Slow windows in a row that lower the level. */
export const SLOW_WINDOWS = 2;
/** Fast windows in a row that make the game offer a higher level. */
export const FAST_WINDOWS = 6;
/** Time after the start that is not measured. */
export const SETTLE_MS = 5000;
/** Time after every change, or failed change, that is not measured. */
export const COOLDOWN_MS = 30_000;
/** A longer frame counts only this much, so a single one cannot fill a window. */
export const LONGEST_FRAME_MS = 250;

/**
 * Rates the frame times of a window.
 * Input: the times in milliseconds, at least one.
 * Returns "slow" if the level should be lower, "fast" if a higher one is possible.
 */
export function rateWindow(
  samples: readonly number[],
): "slow" | "normal" | "fast" {
  const { median, percentile } = frameStatistics(samples);
  if (median > SLOW_MEDIAN) return "slow";
  return median <= SMOOTH_MEDIAN && percentile <= SMOOTH_PERCENTILE
    ? "fast"
    : "normal";
}

/**
 * Watches the frame times. The waiting time is counted from the frames too, so the time in
 * the background never shortens it.
 */
function createFrameJudge() {
  let samples: number[] = [];
  let windowMs = 0;
  let waitMs = SETTLE_MS;
  let last = "normal";
  let streak = 0;

  /** Forgets the windows, but not the waiting time. */
  const restart = () => {
    samples = [];
    windowMs = 0;
    last = "normal";
    streak = 0;
  };
  return {
    restart,
    /** Measures nothing for a time. Input: the time in milliseconds. */
    wait(ms: number) {
      restart();
      waitMs = ms;
    },
    /**
     * Adds a frame. Input: its time in milliseconds.
     * Returns "slow" or "fast" when enough such windows followed each other. Then the
     * observation starts again.
     */
    add(frameMs: number): "slow" | "fast" | undefined {
      const weight = Math.min(frameMs, LONGEST_FRAME_MS);
      if (waitMs > 0) {
        waitMs -= weight;
        return undefined;
      }
      samples.push(frameMs);
      windowMs += weight;
      if (windowMs < WINDOW_MS) return undefined;
      const rating = rateWindow(samples);
      streak = rating === last ? streak + 1 : 1;
      last = rating;
      samples = [];
      windowMs = 0;
      if (rating === "normal") return undefined;
      if (streak < (rating === "slow" ? SLOW_WINDOWS : FAST_WINDOWS))
        return undefined;
      restart();
      return rating;
    },
  };
}

/** What the player has to know; see src/automaticQuality.ts for the texts. */
export type QualityNotice =
  /** The flight is fast enough for this level. The player may accept it. */
  | { kind: "offer"; level: EarthResolution }
  /** The accepted level is being downloaded. */
  | { kind: "loading"; level: EarthResolution }
  /** The level was lowered to this one. */
  | { kind: "lowered"; level: EarthResolution }
  /** This level could not be loaded; accepted tells whether the player asked for it. */
  | {
      kind: "failed";
      level: EarthResolution;
      accepted: boolean;
      cause: unknown;
    };

export interface AdaptiveQualityOptions {
  /** The switch of the maps. */
  quality: Pick<
    ReturnType<typeof createQualitySwitch>,
    "resolution" | "change"
  >;
  /** Returns the highest level that may be offered now; undefined if there is none. */
  highest: () => EarthResolution | undefined;
  /** Shows a notice; undefined removes the visible one. */
  onNotice: (notice: QualityNotice | undefined) => void;
}

/**
 * Starts the automatic mode of a flight. Long slowness lowers the level by one, a long fast
 * flight only offers the next one.
 * Input: the switch, the limit and the display, see AdaptiveQualityOptions.
 * Returns the functions that the game and the player call.
 */
export function createAdaptiveQuality({
  quality,
  highest,
  onNotice,
}: AdaptiveQualityOptions) {
  const judge = createFrameJudge();
  const refused = new Set<EarthResolution>();
  let offered: EarthResolution | undefined;
  let changing = false;
  let active = true;

  /** Removes the offer, if there is one. */
  const withdraw = () => {
    if (!offered) return;
    offered = undefined;
    onNotice(undefined);
  };

  /**
   * Changes the level and starts the waiting time, also after a failure. Never rejects.
   * Input: the new level, and whether the player asked for it.
   */
  const change = async (level: EarthResolution, accepted: boolean) => {
    changing = true;
    let waitMs = COOLDOWN_MS;
    let notice: QualityNotice | undefined;
    try {
      const result = await quality.change(level);
      if (result === "changed" && !accepted)
        notice = { kind: "lowered", level };
    } catch (cause) {
      notice = { kind: "failed", level, accepted, cause };
      if (cause instanceof EarthAssetError && cause.retryAfter)
        waitMs = Math.max(waitMs, cause.retryAfter * 1000);
    }
    changing = false;
    judge.wait(waitMs);
    // The player or the end of the game may have stopped it meanwhile.
    if (active) onNotice(notice);
  };

  return {
    /** Whether the automatic mode is still on. */
    get active() {
      return active;
    },
    /** Adds a frame of the visible page. Input: its time in milliseconds. */
    addFrame(frameMs: number) {
      if (!active || changing) return;
      const verdict = judge.add(frameMs);
      if (verdict === "slow") {
        withdraw();
        const lower = neighbourLevel(quality.resolution, -1);
        if (lower) void change(lower, false);
      } else if (verdict === "fast" && !offered) {
        const higher = neighbourLevel(quality.resolution, 1);
        const limit = highest();
        if (!higher || !limit || refused.has(higher)) return;
        if (textureWidth(higher) > textureWidth(limit)) return;
        offered = higher;
        onNotice({ kind: "offer", level: higher });
      }
    },
    /** The page was in the background: the observation starts again. */
    interrupt: judge.restart,
    /** The player accepts the offer. Resolves when the change has ended, well or badly. */
    async accept() {
      if (!offered) return;
      const level = offered;
      offered = undefined;
      onNotice({ kind: "loading", level });
      await change(level, true);
    },
    /** The player refuses the offer. The level is not offered again in this flight. */
    decline() {
      if (offered) refused.add(offered);
      withdraw();
    },
    /** Ends the automatic mode, because the player chose a level. */
    stop() {
      if (!active) return;
      active = false;
      offered = undefined;
      onNotice(undefined);
    },
  };
}
