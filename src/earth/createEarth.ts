// The globe made of the Earth maps. See docs/earth-surface.md.
import { Mesh, type Vector3 } from "three";
import { createEarthMaterial, type EarthMaps } from "./material.ts";
import { createGlobeGeometry } from "./terrain.ts";

/**
 * Creates the globe: a smooth sphere around the origin, with north at +Y. Its
 * mountains are raised by raiseTerrain() of terrain.ts.
 * Input: the four maps, which must stay in the memory while the globe is drawn, the
 * anisotropy of the textures, and the direction of the Sun; without it, it is day everywhere.
 * Returns the mesh, which can be added to the scene.
 */
export function createEarth(
  maps: EarthMaps,
  anisotropy: number,
  sunDirection?: Readonly<Vector3>,
): Mesh {
  return new Mesh(
    createGlobeGeometry(),
    createEarthMaterial(maps, anisotropy, sunDirection),
  );
}
