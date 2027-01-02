// Decides which detail level of the Earth maps suits the device. It works only with
// numbers and settings, without DOM or WebGL. The frame times come from
// graphicsProbe.ts. The rules are described in docs/graphics-quality.md.
import type {
  BaseResolution,
  EarthResolution,
  HighResolution,
} from "./assets.ts";

// The limits below agree with the measurements of a computer and a phone in
// docs/performance-baseline.md. The limits of 1K are not proven yet by a slow device.

/** Frame intervals at the start of the probe that are not samples. */
export const PROBE_WARMUP_FRAMES = 5;
/** Number of samples in a complete measurement. */
export const PROBE_SAMPLES = 60;
/** Longest time of the probe, in milliseconds. */
export const PROBE_TIME_LIMIT = 2000;

// The automatic mode of the flight uses the medians and SMOOTH_PERCENTILE too, see
// adaptiveQuality.ts.
/** 4K needs a median and a 95th percentile up to these values, in milliseconds. */
export const SMOOTH_MEDIAN = 20;
export const SMOOTH_PERCENTILE = 34;
/** Above either of these values the device is slow, in milliseconds. */
export const SLOW_MEDIAN = 40;
const SLOW_PERCENTILE = 80;
/** Fewest samples that can prove that the median or the percentile is slow. */
const SLOW_MEDIAN_SAMPLES = 5;
const SLOW_PERCENTILE_SAMPLES = 20;

/** 4K needs at least these values; a missing signal does not count. */
const MIN_SHORTER_SIDE = 600;
const MIN_CORES = 3;
const MIN_MEMORY = 4;

/**
 * The detail levels in ascending order, with the texture size they need in pixels. 16K is
 * loaded as two halves, so it needs no larger textures than 8K.
 */
const LEVELS: readonly [level: EarthResolution, width: number][] = [
  ["1k", 1024],
  ["2k", 2048],
  ["4k", 4096],
  ["8k", 8192],
  ["16k", 8192],
];

/**
 * The levels that the game may choose by itself. The higher ones are large downloads, so
 * only the player selects them.
 */
const AUTOMATIC: readonly BaseResolution[] = ["1k", "2k", "4k"];

/**
 * Download size of each level in bytes: land.webp, ocean.webp, surface.png and
 * lakes.png of the level, and the shared terrain.bin. The sizes come from the
 * manifest.json of the package named by the version. The manifest is not in Git and
 * must not be downloaded before the start, so update both values with the version in
 * earth-assets.lock.json.
 */
export const EARTH_SIZES: {
  version: string;
  bytes: Record<BaseResolution, number>;
} = {
  version: "v1.3.0",
  bytes: { "1k": 662_042, "2k": 1_519_264, "4k": 4_300_449 },
};

/** Size of terrain.bin in bytes, which every level shares. */
const TERRAIN_BYTES = 263_682;

/**
 * Tells how much a change of the level downloads during the flight.
 * Input: the new level. The sizes of 8K and 16K come from availability.ts instead.
 * Returns the size of its four maps in bytes.
 */
export function mapBytes(level: BaseResolution): number {
  return EARTH_SIZES.bytes[level] - TERRAIN_BYTES;
}

/**
 * Tells the optional levels apart: they are not part of the start, and their files and
 * sizes depend on the package.
 * Input: a detail level.
 * Returns true for 8K and 16K.
 */
export function isHighResolution(
  level: EarthResolution,
): level is HighResolution {
  return level === "8k" || level === "16k";
}

/** What the player can select: the recommended level or a fixed one. */
export type QualityMode = "auto" | EarthResolution;

/**
 * Checks a saved mode, which the player or an older version may have changed.
 * Input: the saved text, or null if there is none.
 * Returns the mode, or undefined if the text is not exactly one of them.
 */
export function parseQualityMode(
  value: string | null,
): QualityMode | undefined {
  const modes: QualityMode[] = ["auto", ...LEVELS.map(([level]) => level)];
  return modes.find((mode) => mode === value);
}

/** What is known about the device. Browsers do not provide every optional value. */
export interface GraphicsSignals {
  /** MAX_TEXTURE_SIZE of WebGL, in pixels. */
  maxTextureSize: number;
  /** Shorter side of the window, in CSS pixels. */
  shorterSide: number;
  /** VITE_EARTH_RESOLUTION: upper limit of the recommendation; empty means 4K. */
  configured?: string;
  /** navigator.hardwareConcurrency: number of logical processors. */
  cores?: number;
  /** navigator.deviceMemory, in gigabytes. */
  memory?: number;
  /** navigator.connection.saveData: the player asked for less data traffic. */
  saveData?: boolean;
  /** navigator.connection.effectiveType, for example "4g". */
  effectiveType?: string;
}

/**
 * Lists the levels whose maps fit into a texture.
 * Input: MAX_TEXTURE_SIZE in pixels.
 * Returns the supported levels in ascending order; empty if not even 1K fits.
 */
export function supportedResolutions(
  maxTextureSize: number,
): EarthResolution[] {
  return LEVELS.filter(([, width]) => width <= maxTextureSize).map(
    ([level]) => level,
  );
}

/**
 * Tells how large a texture a level needs.
 * Input: a detail level.
 * Returns the width of its maps in pixels.
 */
export function textureWidth(level: EarthResolution): number {
  return LEVELS.find(([name]) => name === level)![1];
}

/**
 * Formats a size for the quality screen.
 * Input: the size in bytes.
 * Returns the size with two decimals, for example "1.45 MiB".
 */
export function formatSize(bytes: number): string {
  return `${(bytes / 1024 ** 2).toFixed(2)} MiB`;
}

/**
 * Finds the next level of the automatic mode.
 * Input: a level, and 1 for the higher or -1 for the lower one.
 * Returns the level, or undefined if there is none in that direction or the level is one
 * that only the player selects.
 */
export function neighbourLevel(
  level: EarthResolution,
  step: 1 | -1,
): BaseResolution | undefined {
  const index = (AUTOMATIC as readonly EarthResolution[]).indexOf(level);
  return index < 0 ? undefined : AUTOMATIC[index + step];
}

/**
 * Calculates the two numbers that every rule uses.
 * Input: the frame times in milliseconds, in any order; they are not changed.
 * Returns the median and the 95th percentile; undefined or NaN without samples.
 */
export function frameStatistics(samples: readonly number[]) {
  const count = samples.length;
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    // The two middle elements are the same one if the count is odd.
    median:
      (sorted[Math.floor((count - 1) / 2)] + sorted[Math.floor(count / 2)]) / 2,
    // Nearest rank: with few samples this is the largest one.
    percentile: sorted[Math.ceil(0.95 * count) - 1],
  };
}

/**
 * Rates the measured speed alone.
 * Input: the frame times in milliseconds, in any order; may be empty.
 * Returns the level that the speed allows; 2K if there are too few samples.
 */
function rateFrameTimes(samples: readonly number[]): BaseResolution {
  const count = samples.length;
  const { median, percentile } = frameStatistics(samples);
  if (count >= SLOW_MEDIAN_SAMPLES && median > SLOW_MEDIAN) return "1k";
  if (count >= SLOW_PERCENTILE_SAMPLES && percentile > SLOW_PERCENTILE)
    return "1k";
  if (
    count >= PROBE_SAMPLES &&
    median <= SMOOTH_MEDIAN &&
    percentile <= SMOOTH_PERCENTILE
  )
    return "4k";
  return "2k";
}

/**
 * Caps automatic startup and in-flight upgrades. A capable device can use 4K on
 * 3G and 4G, while data saving and slower reported connections still limit traffic.
 * Input: the signals of the device.
 * Returns the level, or undefined if the device does not support even 1K; throws an
 * error naming VITE_EARTH_RESOLUTION if its value is wrong.
 */
export function highestRecommended(
  signals: GraphicsSignals,
): BaseResolution | undefined {
  const { configured, cores, memory, saveData, effectiveType } = signals;
  const order: readonly string[] = AUTOMATIC;
  const configuredIndex = order.indexOf(configured || "4k");
  if (configuredIndex < 0)
    throw new Error(
      `Invalid VITE_EARTH_RESOLUTION: expected "1k", "2k" or "4k", received ${JSON.stringify(configured)}.`,
    );
  const limited =
    signals.shorterSide < MIN_SHORTER_SIDE ||
    (cores !== undefined && cores < MIN_CORES) ||
    (memory !== undefined && memory < MIN_MEMORY) ||
    saveData === true ||
    (effectiveType !== undefined &&
      effectiveType !== "3g" &&
      effectiveType !== "4g");
  const index = Math.min(
    configuredIndex,
    order.indexOf(limited ? "2k" : "4k"),
    supportedResolutions(signals.maxTextureSize).length - 1,
  );
  return AUTOMATIC[index];
}

/**
 * Recommends a detail level: the measured level, lowered by the limits of the device
 * and of the build.
 * Input: the frame times in milliseconds and the signals of the device.
 * Returns the level, or undefined if the device does not support even 1K; throws an
 * error naming VITE_EARTH_RESOLUTION if its value is wrong.
 */
export function recommendResolution(
  samples: readonly number[],
  signals: GraphicsSignals,
): BaseResolution | undefined {
  const highest = highestRecommended(signals);
  const measured = rateFrameTimes(samples);
  return highest && textureWidth(measured) < textureWidth(highest)
    ? measured
    : highest;
}
