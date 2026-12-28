// Material of the globe made of the Earth maps. It sets up the textures and connects them
// to the shaders. The mixing is described in docs/earth-surface.md.
import { Color, RepeatWrapping, ShaderMaterial, type Texture } from "three";
import fragmentShader from "./shaders/earth.frag.glsl?raw";
import vertexShader from "./shaders/earth.vert.glsl?raw";

/** Colour of every lake, in sRGB. The maps contain no usable colour for them. */
export const LAKE_COLOR = 0x2f7fb5;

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
 * Creates the material, which does not react to lights.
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
    },
  });
}
