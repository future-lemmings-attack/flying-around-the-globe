// The layer of the lights of the cities: downloads their map when it is switched on, takes the
// map of another size after a change of level, and switches the lights in the material of the
// globe. It has no DOM, so Vitest can test it. The picture is made by shaders/night.glsl. See
// docs/day-night.md.
import { RepeatWrapping, type ShaderMaterial, type Texture } from "three";
import type { EarthResolution } from "./assets.ts";
import type { NightFile } from "./availability.ts";

/** A downloaded night map with the function that frees it. */
interface LightsData {
  lights: Texture;
  dispose?: () => void;
}

/**
 * Creates the layer. It is off, and it requests nothing until it is switched on.
 * Input: the material of createEarthMaterial(), whose uniforms of the lights are written here;
 * the anisotropy, at most what the renderer supports; the download of a map, which may reject;
 * the choice of the map of a level; and the level of the start. A map must not have been
 * drawn yet, and must stay in the memory until its dispose() is called here.
 * Returns the switch, the change of level and the state of the layer.
 */
export function createCityLights(
  { uniforms }: ShaderMaterial,
  anisotropy: number,
  load: (file: NightFile) => Promise<LightsData>,
  choose: (level: EarthResolution) => NightFile | Promise<NightFile> = () =>
    "night/lights.jpg",
  startLevel: EarthResolution = "1k",
) {
  /** The texture of the material before any map arrives. */
  const empty = uniforms.cityLightMap.value as Texture;
  let level = startLevel;
  let enabled = false;
  /** The map in the material. */
  let shown: (LightsData & { file: NightFile }) | undefined;
  /** The file of the level, as far as it is known; a late download of another is dropped. */
  let wanted: NightFile | undefined;
  /** The running downloads, so that one file is requested only once. */
  const loading = new Map<NightFile, Promise<void>>();

  /** Writes the state into the material. */
  const apply = () => {
    uniforms.cityLightStrength.value = enabled && shown ? 1 : 0;
  };

  /** Downloads a map and shows it if it is still wanted. Never rejects: the old one stays. */
  const download = async (file: NightFile) => {
    try {
      const data = await load(file);
      if (wanted !== file) return data.dispose?.();
      // The two edges of the map meet at the date line.
      data.lights.wrapS = RepeatWrapping;
      data.lights.anisotropy = anisotropy;
      uniforms.cityLightMap.value = data.lights;
      shown?.dispose?.();
      shown = { ...data, file };
      apply();
    } catch (cause) {
      console.warn("The city lights are missing.", cause);
    } finally {
      loading.delete(file);
    }
  };

  /**
   * Brings the map to the current level: downloads it while the lights are on, and only
   * frees a map of another size while they are off.
   */
  const refresh = async (): Promise<void> => {
    const chosenFor = level;
    const choice = choose(chosenFor);
    // Without a wait the download starts at once, in the same task as the switch.
    const file = typeof choice === "string" ? choice : await choice;
    // The later change of level has its own refresh, which this one joins.
    if (chosenFor !== level) return refresh();
    wanted = file;
    if (shown?.file === file) return;
    if (!enabled) {
      if (!shown) return;
      uniforms.cityLightMap.value = empty;
      shown.dispose?.();
      shown = undefined;
      return;
    }
    let running = loading.get(file);
    if (!running) loading.set(file, (running = download(file)));
    await running;
  };

  return {
    /** Whether the lights are on and a map has arrived. By day they add nothing. */
    get visible() {
      return enabled && shown !== undefined;
    },

    /**
     * Switches the lights. Switching on downloads the map of the level if it is not there;
     * after a failure the next one tries it again.
     * Input: whether the lights are on.
     * Returns whether a map is ready, after the download has ended; never rejects.
     */
    async setEnabled(on: boolean): Promise<boolean> {
      enabled = on;
      apply();
      if (on) await refresh();
      apply();
      return shown !== undefined;
    },

    /** Takes the map of another level, in the background. Input: the visible level. */
    setLevel(next: EarthResolution) {
      level = next;
      void refresh();
    },
  };
}
