// Downloads the denser terrain of 4K during the flight and swaps it in and out. It has no
// DOM and no WebGL, so Vitest can test it. See docs/terrain.md.
import type { Texture } from "three";
import type { EarthLoadOptions, EarthResolution } from "./assets.ts";
import { textureWidth } from "./quality.ts";

/** The two layers of the detail terrain with the function that frees them. */
export interface TerrainDetailData {
  samples: Uint16Array;
  normals: Texture;
  dispose: () => void;
}

export interface TerrainDetailOptions {
  /** Downloads the height grid and the normal map: both or none. */
  load: (options: EarthLoadOptions) => Promise<TerrainDetailData>;
  /** Copies the normal map to the graphics card, so that the swap itself is fast. */
  upload: (map: Texture) => Promise<void>;
  /** Draws the detail terrain; the mesh and the normal map change together. */
  apply: (data: TerrainDetailData) => void;
  /** Draws the base terrain again. */
  restore: () => void;
  /** Aborted when the game stops: the running download stops too. */
  signal: AbortSignal;
}

/**
 * Creates the controller of the detail terrain, which belongs to 4K and the higher levels.
 * Input: see TerrainDetailOptions.
 * Returns setLevel(), to be called with the visible level, and the state for the tests.
 */
export function createTerrainDetail({
  load,
  upload,
  apply,
  restore,
  signal,
}: TerrainDetailOptions) {
  let running: AbortController | undefined;
  let applied: TerrainDetailData | undefined;
  let state: "off" | "loading" | "on" | "failed" = "off";
  signal.addEventListener("abort", () => running?.abort());

  /**
   * Downloads and shows the detail. A failure keeps the base terrain, because the flight
   * does not depend on it; the next change to 4K tries again.
   */
  const start = async () => {
    const own = new AbortController();
    running = own;
    state = "loading";
    let data: TerrainDetailData | undefined;
    try {
      data = await load({ signal: own.signal });
      own.signal.throwIfAborted();
      await upload(data.normals);
      own.signal.throwIfAborted();
      apply(data);
      applied = data;
      state = "on";
    } catch (cause) {
      data?.dispose();
      if (own.signal.aborted) return;
      state = "failed";
      console.warn("The detailed terrain is missing.", cause);
    } finally {
      if (running === own) running = undefined;
    }
  };

  return {
    /** "off", "loading", "on", or "failed" after a download that did not succeed. */
    get state() {
      return state;
    },

    /** Loads the detail for 4K and above, and removes it on a lower level. */
    setLevel(level: EarthResolution) {
      if (signal.aborted) return;
      if (textureWidth(level) >= textureWidth("4k")) {
        if (!applied && !running) void start();
        return;
      }
      running?.abort();
      running = undefined;
      if (applied) {
        restore();
        applied.dispose();
        applied = undefined;
      }
      state = "off";
    },
  };
}
