// Material of the globe made of the Earth maps. It sets up the textures and connects them
// to the shaders. The mixing is described in docs/earth-surface.md.
import {
  Color,
  MathUtils,
  RepeatWrapping,
  ShaderMaterial,
  Vector2,
  type Texture,
} from "three";
import { SHADOW_CONFIG } from "../shadows.ts";
import fragmentShader from "./shaders/earth.frag.glsl?raw";
import vertexShader from "./shaders/earth.vert.glsl?raw";

/** Colour of every lake, in sRGB. The maps contain no usable colour for them. */
export const LAKE_COLOR = 0x2f7fb5;

/**
 * How strongly a slope gets lighter or darker; 0 draws only the colours of the maps. From
 * about 3 the steepest slopes of the Himalaya are black.
 */
export const RELIEF_STRENGTH = 1.8;

/** The four maps of one detail level, as the loader returns them. */
export interface EarthMaps {
  /** Daytime colours of the land, sRGB. */
  land: Texture;
  /** Daytime colours of the ocean, sRGB. */
  ocean: Texture;
  /** Data, not colour: the red channel is the share of the land. */
  surface: Texture;
  /** Data, not colour: the share of the lakes. */
  lakes: Texture;
}

/**
 * Creates the material. It does not react to the lights of the scene: it shades the slopes
 * itself, from the side opposite to the shadows, in the same way everywhere on the Earth.
 * Input: the maps, whose wrapping and anisotropy are changed, so they must not have been
 * drawn yet; and the anisotropy, at most what the renderer supports.
 * Returns the material. It does not own the maps.
 */
export function createEarthMaterial(
  { land, ocean, surface, lakes }: EarthMaps,
  anisotropy: number,
): ShaderMaterial {
  for (const map of [land, ocean, surface, lakes]) {
    // The two edges of the maps meet at the date line; without this a seam is visible.
    map.wrapS = RepeatWrapping;
    map.anisotropy = anisotropy;
  }
  const azimuth = MathUtils.degToRad(SHADOW_CONFIG.azimuthDegrees);
  return new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      landMap: { value: land },
      oceanMap: { value: ocean },
      surfaceMap: { value: surface },
      lakesMap: { value: lakes },
      // Color converts the sRGB value to linear.
      lakeColor: { value: new Color(LAKE_COLOR) },
      // The parts of the direction of the shadows, as in calculateShadowOffset().
      shadowDirection: {
        value: new Vector2(Math.cos(azimuth), Math.sin(azimuth)),
      },
      reliefStrength: { value: RELIEF_STRENGTH },
    },
  });
}
