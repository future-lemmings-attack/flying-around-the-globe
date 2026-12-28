// The globe made of the Earth maps. See docs/earth-surface.md.
import { Mesh } from "three";
import { createEarthMaterial, type EarthMaps } from "./material.ts";
import { createGlobeGeometry } from "./terrain.ts";

/**
 * Creates the daytime globe: a smooth sphere around the origin, with north at +Y. Its
 * mountains are raised by raiseTerrain() of terrain.ts.
 * Input: the four maps, which must stay in the memory while the globe is drawn, and the
 * anisotropy of the textures.
 * Returns the mesh, which can be added to the scene.
 */
export function createEarth(maps: EarthMaps, anisotropy: number): Mesh {
  return new Mesh(createGlobeGeometry(), createEarthMaterial(maps, anisotropy));
}
