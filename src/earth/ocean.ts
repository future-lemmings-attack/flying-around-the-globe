// The moving waves of the ocean. The picture is made by shaders/ocean.glsl; this module
// moves the two wave layers and starts them when their textures arrive. See docs/ocean.md.
import {
  RepeatWrapping,
  Vector2,
  type ShaderMaterial,
  type Texture,
} from "three";

/** One layer of the waves. */
interface WaveLayer {
  /** Width of one copy of the texture in scene units. */
  size: number;
  /** Movement on the projected texture in scene units per second. */
  velocity: Vector2;
}

/**
 * The two layers. Neither their sizes nor their speeds have a simple ratio, so the
 * repetition of the pattern is hard to see.
 */
export const WAVES: Readonly<Record<"a" | "b", WaveLayer>> = {
  a: { size: 0.83, velocity: new Vector2(0.05, 0.022) },
  b: { size: 1.37, velocity: new Vector2(-0.018, 0.032) },
};

/** Seconds until the waves reach their full strength after the textures arrive. */
export const FADE_IN = 2;

/** The two normal maps of the waves, as loadWater() returns them. */
export interface WaveMaps {
  waveA: Texture;
  waveB: Texture;
}

/**
 * Creates the controller of the waves. The water is static until setWaves() is called.
 * Input: the material of createEarthMaterial(), whose wave uniforms are written here.
 * Returns the controller.
 */
export function createOcean({ uniforms }: ShaderMaterial) {
  let moving = false;
  let time = 0;

  return {
    /** Seconds since the water moves; 0 while it is static. */
    get time() {
      return time;
    },

    /**
     * Starts the waves; they appear during the next FADE_IN seconds.
     * Input: the two textures, not drawn yet. They must stay in the memory while the
     * globe is drawn, and they are made repeatable here.
     */
    setWaves({ waveA, waveB }: WaveMaps) {
      for (const map of [waveA, waveB]) map.wrapS = map.wrapT = RepeatWrapping;
      uniforms.waveMapA.value = waveA;
      uniforms.waveMapB.value = waveB;
      moving = true;
    },

    /**
     * Moves the waves. It does nothing while the water is static.
     * Input: the seconds passed since the last call.
     */
    update(delta: number) {
      if (!moving) return;
      time += delta;
      for (const [offset, { size, velocity }] of [
        [uniforms.waveOffsetA.value as Vector2, WAVES.a],
        [uniforms.waveOffsetB.value as Vector2, WAVES.b],
      ] as const)
        // The texture repeats, so whole copies are dropped. The GPU would lose the small
        // steps of a large number.
        offset.set(
          ((velocity.x * time) / size) % 1,
          ((velocity.y * time) / size) % 1,
        );
      uniforms.waveStrength.value = Math.min(time / FADE_IN, 1);
    },
  };
}
