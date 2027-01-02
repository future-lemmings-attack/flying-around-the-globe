// Material of the globe made of the Earth maps. It sets up the textures and connects them
// to the shaders. The mixing is described in docs/earth-surface.md.
import {
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  MathUtils,
  RepeatWrapping,
  ShaderMaterial,
  Vector2,
  Vector3,
  type Texture,
} from "three";
import { SHADOW_CONFIG } from "../shadows.ts";
import { SUN_SHADER } from "./dayNight.ts";
import { FOAM_SIZE, WAVES } from "./ocean.ts";
import earthShader from "./shaders/earth.frag.glsl?raw";
import vertexShader from "./shaders/earth.vert.glsl?raw";
import foamShader from "./shaders/foam.glsl?raw";
import nightShader from "./shaders/night.glsl?raw";
import pictureShader from "./shaders/picture.frag.glsl?raw";
import oceanShader from "./shaders/ocean.glsl?raw";

/** Colour of every lake, in sRGB. The maps contain no usable colour for them. */
export const LAKE_COLOR = 0x2f7fb5;

/**
 * How strongly a slope gets lighter or darker; 0 draws only the colours of the maps. From
 * about 3 the steepest slopes of the Himalaya are black.
 */
export const RELIEF_STRENGTH = 1.8;

/**
 * The same for the normal map of the 4K terrain. Its slopes are far steeper than those of
 * the coarse mesh, so it needs less.
 */
export const DETAIL_RELIEF_STRENGTH = 0.9;

/** Steepness of the waves; 1 keeps the slopes of the textures, which is a rough sea. */
export const WAVE_STEEPNESS = 0.2;

/** How strongly the waves lighten and darken the ocean; 0 leaves only the glint. */
export const RIPPLE_STRENGTH = 3;

/** Brightness of the glint where the water mirrors the light, in linear light. */
export const GLINT_STRENGTH = 0.22;

/** Size of the glint: a larger number gives a smaller spot. */
export const GLINT_SHARPNESS = 140;

/** Brightness of the glint of the lakes, in linear light; much less than on the ocean. */
export const LAKE_GLINT_STRENGTH = 0.12;

/** Size of the glint of the lakes. It is wide, so that a small lake catches it too. */
export const LAKE_GLINT_SHARPNESS = 90;

/** Opacity of the densest foam. */
export const FOAM_STRENGTH = 0.7;

/** Colour of the brightest city lights, in sRGB. It is added to the ground. */
export const CITY_LIGHT_COLOR = 0xffd9a0;

/**
 * The twilight of the city lights: the height of the Sun where they are full and where they end,
 * as the sine of the angle above the horizon. They start around the sunset.
 */
export const CITY_LIGHT_TWILIGHT = { full: -0.15, none: 0.05 } as const;

/** Returns a normal map of flat water, used until the real ones arrive. */
function createFlatWater(): Texture {
  const texture = new DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  texture.needsUpdate = true;
  return texture;
}

/** The one-pixel textures that the materials hold until the real maps arrive. */
const placeholders = new WeakMap<ShaderMaterial, Texture>();

/**
 * Switches the light of the slopes between the mesh and a normal map.
 * Input: the material of createEarthMaterial(), and the normal map of the detail terrain,
 * or undefined to use the normals of the mesh again. The old map is not freed here.
 */
export function setTerrainNormals(
  material: ShaderMaterial,
  normals: Texture | undefined,
): void {
  const { uniforms } = material;
  if (normals) {
    // The map goes around the Earth, like the other maps.
    normals.wrapS = RepeatWrapping;
    normals.anisotropy = (uniforms.landMap.value as Texture).anisotropy;
  }
  uniforms.terrainNormalMap.value = normals ?? placeholders.get(material);
  uniforms.terrainNormalStrength.value = normals ? 1 : 0;
}

/**
 * The maps of one detail level, as the loader returns them. At 16K land, surface and lakes
 * are the western halves, and the eastern ones are set too.
 */
export interface EarthMaps {
  /** Daytime colours of the land, sRGB. */
  land: Texture;
  /** Daytime colours of the ocean, sRGB. */
  ocean: Texture;
  /**
   * Data, not colour: the red channel is the share of the land, the green one the distance
   * from the shore on the ocean.
   */
  surface: Texture;
  /** Data, not colour: the share of the lakes. */
  lakes: Texture;
  /** The eastern halves of a split level; west of longitude 0 are the maps above. */
  landEast?: Texture;
  surfaceEast?: Texture;
  lakesEast?: Texture;
}

/**
 * Lists the textures of a level, so that they can be set up and copied to the graphics card.
 * Input: the maps. Returns those that the level has.
 */
export function mapList({
  land,
  ocean,
  surface,
  lakes,
  landEast,
  surfaceEast,
  lakesEast,
}: EarthMaps): Texture[] {
  return [land, ocean, surface, lakes, landEast, surfaceEast, lakesEast].filter(
    (map) => map !== undefined,
  );
}

/**
 * Sets up the maps of a level for the globe.
 * Input: the maps, which must not have been drawn yet, and the anisotropy, at most what the
 * renderer supports. A shared ocean may have been drawn already; its settings do not change.
 */
export function prepareMaps(maps: EarthMaps, anisotropy: number): void {
  const split = maps.landEast !== undefined;
  for (const map of mapList(maps)) {
    // The two edges of the maps meet at the date line; without this a seam is visible. A
    // half of a split map ends at longitude 0, where its other edge must not appear.
    map.wrapS =
      split && map !== maps.ocean ? ClampToEdgeWrapping : RepeatWrapping;
    map.anisotropy = anisotropy;
  }
}

/**
 * Replaces the maps together. The water keeps its state.
 * Input: the material of createEarthMaterial() and the maps after prepareMaps(). The old
 * maps are not freed here.
 */
export function setMaps(material: ShaderMaterial, maps: EarthMaps): void {
  const { uniforms } = material;
  const empty = placeholders.get(material);
  uniforms.landMap.value = maps.land;
  uniforms.oceanMap.value = maps.ocean;
  uniforms.surfaceMap.value = maps.surface;
  uniforms.lakesMap.value = maps.lakes;
  uniforms.landMapEast.value = maps.landEast ?? empty;
  uniforms.surfaceMapEast.value = maps.surfaceEast ?? empty;
  uniforms.lakesMapEast.value = maps.lakesEast ?? empty;
  uniforms.splitMaps.value = maps.landEast !== undefined;
}

/**
 * Creates the material. It does not react to the lamps of the scene: it calculates the light of
 * the Sun itself, see docs/day-night.md.
 * Input: the maps, whose wrapping and anisotropy are changed, so they must not have been
 * drawn yet; the anisotropy, at most what the renderer supports; and the direction of the
 * Sun, which is shared and not copied. Without it, it is day everywhere, and the light comes
 * from the side opposite to SHADOW_CONFIG.
 * Returns the material. It does not own the maps. Its water is static and has no foam until
 * createOcean() of ocean.ts starts them, and no city lights until createCityLights() of
 * cityLights.ts switches them on.
 */
export function createEarthMaterial(
  maps: EarthMaps,
  anisotropy: number,
  sunDirection: Readonly<Vector3> = new Vector3(),
): ShaderMaterial {
  prepareMaps(maps, anisotropy);
  const { land, ocean, surface, lakes } = maps;
  const azimuth = MathUtils.degToRad(SHADOW_CONFIG.azimuthDegrees);
  const zenith = MathUtils.degToRad(SHADOW_CONFIG.zenithDegrees);
  const flatWater = createFlatWater();
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader:
      SUN_SHADER + oceanShader + foamShader + nightShader + earthShader,
    uniforms: {
      sunDirection: { value: sunDirection },
      landMap: { value: land },
      oceanMap: { value: ocean },
      surfaceMap: { value: surface },
      lakesMap: { value: lakes },
      // Changed by setMaps(); the eastern halves are not read while splitMaps is false.
      landMapEast: { value: flatWater },
      surfaceMapEast: { value: flatWater },
      lakesMapEast: { value: flatWater },
      splitMaps: { value: false },
      // Color converts the sRGB value to linear.
      lakeColor: { value: new Color(LAKE_COLOR) },
      // The parts of the direction of the shadows, as in calculateShadowOffset().
      shadowDirection: {
        value: new Vector2(Math.cos(azimuth), Math.sin(azimuth)),
      },
      reliefStrength: { value: RELIEF_STRENGTH },
      // Changed by setTerrainNormals(); the map is not read at strength 0.
      terrainNormalMap: { value: flatWater },
      terrainNormalStrength: { value: 0 },
      detailReliefStrength: { value: DETAIL_RELIEF_STRENGTH },
      // Changed by createOcean(); the shader reads no wave texture at strength 0.
      waveMapA: { value: flatWater },
      waveMapB: { value: flatWater },
      waveOffsetA: { value: new Vector2() },
      waveOffsetB: { value: new Vector2() },
      waveStrength: { value: 0 },
      waveScale: { value: new Vector2(1 / WAVES.a.size, 1 / WAVES.b.size) },
      lightAngle: { value: new Vector2(Math.sin(zenith), Math.cos(zenith)) },
      waveSteepness: { value: WAVE_STEEPNESS },
      rippleStrength: { value: RIPPLE_STRENGTH },
      glintStrength: { value: GLINT_STRENGTH },
      glintSharpness: { value: GLINT_SHARPNESS },
      lakeGlintStrength: { value: LAKE_GLINT_STRENGTH },
      lakeGlintSharpness: { value: LAKE_GLINT_SHARPNESS },
      // Changed by createOcean() too; no noise is read at strength 0.
      noiseMap: { value: flatWater },
      foamOffset: { value: new Vector2() },
      foamStrength: { value: 0 },
      foamOpacity: { value: FOAM_STRENGTH },
      foamScale: { value: 1 / FOAM_SIZE },
      // Changed by createCityLights(); the map is not read at strength 0.
      cityLightMap: { value: flatWater },
      cityLightStrength: { value: 0 },
      cityLightColor: { value: new Color(CITY_LIGHT_COLOR) },
      cityLightTwilight: {
        value: new Vector2(CITY_LIGHT_TWILIGHT.full, CITY_LIGHT_TWILIGHT.none),
      },
    },
  });
  placeholders.set(material, flatWater);
  return material;
}

/**
 * Creates the material of the globe in the builds without the Earth package.
 * Input: the picture of the whole Earth in sRGB, and the direction of the Sun, as in
 * createEarthMaterial().
 * Returns the material. It does not own the picture.
 */
export function createPictureMaterial(
  map: Texture,
  sunDirection: Readonly<Vector3> = new Vector3(),
): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader,
    fragmentShader: SUN_SHADER + pictureShader,
    uniforms: { map: { value: map }, sunDirection: { value: sunDirection } },
  });
}
