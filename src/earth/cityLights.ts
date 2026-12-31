// The layer of the lights of the cities: downloads their map when it is switched on for the first
// time, and switches them in the material of the globe. It has no DOM, so Vitest can test it. The
// picture is made by shaders/night.glsl. See docs/day-night.md.
import { RepeatWrapping, type ShaderMaterial, type Texture } from "three";

/**
 * Creates the layer. It is off, and it requests nothing until it is switched on.
 * Input: the material of createEarthMaterial(), whose uniforms of the lights are written here;
 * the anisotropy, at most what the renderer supports; and the download of the map, which may
 * reject. The map must not have been drawn yet, and must stay in the memory.
 * Returns the switch and the state of the layer.
 */
export function createCityLights(
  { uniforms }: ShaderMaterial,
  anisotropy: number,
  load: () => Promise<{ lights: Texture }>,
) {
  let enabled = false;
  let ready = false;
  /** The running or finished download; undefined before the first one and after a failure. */
  let loading: Promise<void> | undefined;

  /** Writes the state into the material. */
  const apply = () => {
    uniforms.cityLightStrength.value = enabled && ready ? 1 : 0;
  };
  /** Downloads the map. Never rejects: the flight goes on without the lights. */
  const prepare = async () => {
    try {
      const { lights } = await load();
      // The two edges of the map meet at the date line.
      lights.wrapS = RepeatWrapping;
      lights.anisotropy = anisotropy;
      uniforms.cityLightMap.value = lights;
      ready = true;
    } catch (cause) {
      console.warn("The city lights are missing.", cause);
      loading = undefined;
    }
  };

  return {
    /** Whether the lights are on and their map has arrived. By day they add nothing. */
    get visible() {
      return enabled && ready;
    },

    /**
     * Switches the lights. The first switching on downloads the map; after a failure the next
     * one tries it again.
     * Input: whether the lights are on.
     * Returns whether the map is ready, after the download has ended; never rejects.
     */
    async setEnabled(on: boolean): Promise<boolean> {
      enabled = on;
      apply();
      if (on) await (loading ??= prepare());
      apply();
      return ready;
    },
  };
}
