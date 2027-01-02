// The files of the levels, and what a package holds beyond the start. The game reads the
// manifest after the first frame, so that one build works with old packages too. This file
// has no DOM and no network. See docs/earth-assets.md.
import type { EarthResolution, HighResolution } from "./assets.ts";
import { TILE_COLUMNS, TILE_ROWS, type TileLevel } from "./tiles.ts";

/** The maps of the city lights, from the smallest to the largest. */
export const NIGHT_FILES = [
  "night/lights.jpg",
  "night/lights-8k.jpg",
  "night/lights-16k.jpg",
] as const;
export type NightFile = (typeof NIGHT_FILES)[number];

/** What the package offers besides the levels up to 4K. */
export interface Availability {
  /** The download size in bytes of every optional level that is complete. */
  levels: Partial<Record<HighResolution, number>>;
  /** The night maps that the package lists. */
  nights: ReadonlySet<NightFile>;
  /** The levels whose terrain tiles are all listed. */
  tiles: ReadonlySet<TileLevel>;
}

/** Used until the manifest arrives, and when it cannot be read. */
export const NO_AVAILABILITY: Availability = {
  levels: {},
  nights: new Set(),
  tiles: new Set(),
};

/**
 * Lists the maps of a level, so that the loader and the availability agree. 8K and 16K
 * share one ocean; 16K is split at longitude 0, because WebP cannot be 16384 wide.
 * Input: a detail level.
 * Returns the paths in the order land, ocean, surface, lakes, and for 16K the eastern
 * halves of land, surface and lakes after them.
 */
export function levelFiles(level: EarthResolution): string[] {
  const [west, east] = level === "16k" ? ["-west", "-east"] : ["", ""];
  const files = [
    `${level}/land${west}.webp`,
    `${level === "16k" ? "8k" : level}/ocean.webp`,
    `${level}/surface${west}.png`,
    `${level}/lakes${west}.png`,
  ];
  if (level !== "16k") return files;
  return [
    ...files,
    `${level}/land${east}.webp`,
    `${level}/surface${east}.png`,
    `${level}/lakes${east}.png`,
  ];
}

/**
 * Lists the two files of a terrain tile, so that the loader, the availability and the
 * package check agree.
 * Input: the level, and the row and column of the tile.
 * Returns the height grid and the normal map.
 */
export function tileFiles(
  level: TileLevel,
  row: number,
  column: number,
): [height: string, normal: string] {
  const name = `terrain-tiles/${level}/${row}-${column}`;
  return [`${name}.bin`, `${name}.webp`];
}

/** Lists the files of all tiles of a level, which the game needs together. */
export function levelTileFiles(level: TileLevel): string[] {
  return Array.from({ length: TILE_ROWS * TILE_COLUMNS }, (_, i) =>
    tileFiles(level, Math.floor(i / TILE_COLUMNS), i % TILE_COLUMNS),
  ).flat();
}

/**
 * Finds the optional levels and night maps of a manifest. A level counts only if all of
 * its files are listed, so a half finished package cannot be offered.
 * Input: the parsed manifest.json of any content, and the version of the lock.
 * Returns what can be offered; nothing for a wrong or foreign manifest.
 */
export function parseAvailability(
  manifest: unknown,
  version: string,
): Availability {
  const { version: own, files } = (manifest ?? {}) as Record<string, unknown>;
  if (own !== version || !Array.isArray(files)) return NO_AVAILABILITY;
  const sizes = new Map<unknown, number>();
  for (const entry of files as ({ path?: unknown; bytes?: unknown } | null)[])
    if (typeof entry?.bytes === "number") sizes.set(entry.path, entry.bytes);

  const levels: Availability["levels"] = {};
  for (const level of ["8k", "16k"] as const) {
    const paths = levelFiles(level);
    if (paths.every((path) => sizes.has(path)))
      levels[level] = paths.reduce((sum, path) => sum + sizes.get(path)!, 0);
  }
  return {
    levels,
    nights: new Set(NIGHT_FILES.filter((path) => sizes.has(path))),
    tiles: new Set(
      (["8k", "16k"] as const).filter((level) =>
        levelTileFiles(level).every((path) => sizes.has(path)),
      ),
    ),
  };
}
