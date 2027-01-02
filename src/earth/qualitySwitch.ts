// Replaces the four maps of the globe during the flight. It has no DOM and no WebGL, so
// Vitest can test it. The panel is in src/qualityPanel.ts. See docs/graphics-quality.md.
import type { ShaderMaterial, Texture } from "three";
import type { EarthLoadOptions, EarthResolution } from "./assets.ts";
import { mapList, prepareMaps, setMaps, type EarthMaps } from "./material.ts";
import { isHighResolution } from "./quality.ts";

/**
 * The maps of a level with the function that frees them, as loadMaps() returns them. The
 * map given to dispose() stays, because another set uses it too.
 */
type LoadedMaps = EarthMaps & { dispose: (keep?: Texture) => void };

export interface QualitySwitchOptions {
  /** The material of createEarthMaterial(), whose maps are replaced. */
  material: ShaderMaterial;
  /** The maps of the material. The switch frees them after the first change. */
  maps: LoadedMaps;
  /** The level of these maps. */
  resolution: EarthResolution;
  /** The anisotropy of the maps, as at the start. */
  anisotropy: number;
  /** Downloads the maps of a level: all of them or none. It reuses the given ocean. */
  load: (
    level: EarthResolution,
    options: EarthLoadOptions & { ocean?: Texture },
  ) => Promise<LoadedMaps>;
  /** Copies a map to the graphics card, so that the change itself is fast. */
  upload: (map: Texture) => Promise<void>;
  /** Aborted when the game stops: the running change stops too. */
  signal: AbortSignal;
  /** Called after every finished change, by the player or by the automatic mode. */
  onChanged?: (level: EarthResolution) => void;
}

/** Creates the switch. Returns the visible level and the function that changes it. */
export function createQualitySwitch({
  material,
  anisotropy,
  load,
  upload,
  signal,
  onChanged,
  ...start
}: QualitySwitchOptions) {
  let { maps, resolution } = start;
  let running: AbortController | undefined;
  let target = resolution;
  signal.addEventListener("abort", () => running?.abort());

  return {
    /** The level of the visible maps. */
    get resolution() {
      return resolution;
    },

    /** The level that is being loaded; undefined while nothing is. */
    get pending() {
      return running ? target : undefined;
    },

    /**
     * Changes the level. A running change stops, because only the last choice counts.
     * Input: the new level, or the visible one to only stop the running change; and the
     * progress callback of the download.
     * Returns "changed" when all new maps are used and the old ones are freed, or
     * "cancelled". Rejects if a map cannot be loaded: then the old maps are still used, and
     * nothing of the new set stays in the memory.
     */
    async change(
      level: EarthResolution,
      onProgress?: EarthLoadOptions["onProgress"],
    ): Promise<"changed" | "cancelled"> {
      running?.abort();
      running = undefined;
      if (level === resolution || signal.aborted) return "cancelled";
      const own = new AbortController();
      running = own;
      target = level;
      let next: LoadedMaps | undefined;
      // 8K and 16K have the same ocean, which is not downloaded twice.
      const ocean =
        isHighResolution(level) && isHighResolution(resolution)
          ? maps.ocean
          : undefined;
      try {
        next = await load(level, { signal: own.signal, onProgress, ocean });
        prepareMaps(next, anisotropy);
        for (const map of mapList(next)) {
          own.signal.throwIfAborted();
          await upload(map);
        }
        own.signal.throwIfAborted();
      } catch (cause) {
        next?.dispose(ocean);
        if (own.signal.aborted) return "cancelled";
        running = undefined;
        throw cause;
      }
      // No frame can be drawn between these lines, so the levels never mix.
      setMaps(material, next);
      maps.dispose(ocean);
      maps = next;
      resolution = level;
      running = undefined;
      onChanged?.(level);
      return "changed";
    },
  };
}
