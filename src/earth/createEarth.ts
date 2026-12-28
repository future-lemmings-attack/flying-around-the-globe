// The globe made of the Earth maps. See docs/earth-surface.md.
import { Mesh, SphereGeometry } from "three";
import { RADIUS } from "../scale.ts";
import { createEarthMaterial, type EarthMaps } from "./material.ts";

/**
 * Creates the daytime globe: a smooth sphere around the origin, with north at +Y.
 * Input: the four maps, which must stay in the memory while the globe is drawn, and the
 * anisotropy of the textures.
 * Returns the mesh, which can be added to the scene.
 */
export function createEarth(maps: EarthMaps, anisotropy: number): Mesh {
  // The shadows lie on this sphere, so a change of the segments can affect them.
  return new Mesh(
    new SphereGeometry(RADIUS, 96, 64),
    createEarthMaterial(maps, anisotropy),
  );
}
