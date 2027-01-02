// Chooses the map of the city lights of a level. See docs/day-night.md.
import type { EarthResolution } from "./assets.ts";
import { NIGHT_FILES, type NightFile } from "./availability.ts";

/** The widths of the night maps, in the order of NIGHT_FILES. */
const WIDTHS = [4096, 8192, 16384];
/** The index of the map that each level should show. */
const WANTED: Record<EarthResolution, number> = {
  ...{ "1k": 0, "2k": 0, "4k": 1 },
  ...{ "8k": 2, "16k": 2 },
};

/**
 * Finds the best night map: the one of the level, or the largest smaller one that the
 * package has and the device can hold.
 * Input: the level, the night maps of the package and MAX_TEXTURE_SIZE.
 * Returns the file; the smallest one is in every package, so it needs no listing.
 */
export function nightFile(
  level: EarthResolution,
  nights: ReadonlySet<NightFile>,
  maxTextureSize: number,
): NightFile {
  for (let i = WANTED[level]; i > 0; i--)
    if (nights.has(NIGHT_FILES[i]) && WIDTHS[i] <= maxTextureSize)
      return NIGHT_FILES[i];
  return NIGHT_FILES[0];
}
