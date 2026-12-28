// The moving waves and the foam. The picture is made by shaders/ocean.glsl and foam.glsl;
// this module starts them when their textures arrive, and moves them. See docs/ocean.md.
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

/** Width of one copy of the noise of the foam in scene units. */
export const FOAM_SIZE = 0.9;

/** Movement of the noise in scene units per second. */
export const FOAM_VELOCITY = new Vector2(0.02, 0.013);

/** Seconds until the waves or the foam reach their full strength after they start. */
export const FADE_IN = 2;

/** The two normal maps of the waves, as loadWater() returns them. */
export interface WaveMaps {
  waveA: Texture;
  waveB: Texture;
}

/**
 * Moves a texture.
 * Input: the offset to write, in copies of the texture; the movement in scene units per
 * second; the width of a copy; and the seconds since the start.
 */
function moveTexture(
  offset: Vector2,
  velocity: Vector2,
  size: number,
  time: number,
) {
  // The texture repeats, so whole copies are dropped. The GPU would lose the small steps
  // of a large number.
  offset.set(
    ((velocity.x * time) / size) % 1,
    ((velocity.y * time) / size) % 1,
  );
}

/**
 * Creates the controller of the water. It is static until setWaves() is called and has no
 * foam until setNoise() is called; neither needs the other.
 * Input: the material of createEarthMaterial(), whose water uniforms are written here.
 * Returns the controller.
 */
export function createOcean({ uniforms }: ShaderMaterial) {
  let moving = false;
  let time = 0;
  let foaming = false;
  let foamTime = 0;

  return {
    /** Seconds since the water moves; 0 while it is static. */
    get time() {
      return time;
    },

    /** Seconds since the foam is visible; 0 while there is none. */
    get foamTime() {
      return foamTime;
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
     * Starts the foam; it appears during the next FADE_IN seconds.
     * Input: the noise, with the same conditions as the textures of the waves.
     */
    setNoise(noise: Texture) {
      noise.wrapS = noise.wrapT = RepeatWrapping;
      uniforms.noiseMap.value = noise;
      foaming = true;
    },

    /**
     * Moves the waves and the foam, whichever has started.
     * Input: the seconds passed since the last call.
     */
    update(delta: number) {
      if (moving) {
        time += delta;
        const { a, b } = WAVES;
        moveTexture(uniforms.waveOffsetA.value, a.velocity, a.size, time);
        moveTexture(uniforms.waveOffsetB.value, b.velocity, b.size, time);
        uniforms.waveStrength.value = Math.min(time / FADE_IN, 1);
      }
      if (foaming) {
        foamTime += delta;
        moveTexture(
          uniforms.foamOffset.value,
          FOAM_VELOCITY,
          FOAM_SIZE,
          foamTime,
        );
        uniforms.foamStrength.value = Math.min(foamTime / FADE_IN, 1);
      }
    },
  };
}
