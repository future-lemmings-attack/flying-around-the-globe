// The ground that the game asks about. It can be replaced during the flight by the denser
// terrain of 4K, while everything that stands on it keeps the same function. See
// docs/terrain.md.
import { MathUtils, type Vector3 } from "three";
import { smoothSurface, type SurfaceRadius } from "./terrain.ts";

/** Time in which the flight height moves from one terrain to the other, in seconds. */
export const TERRAIN_BLEND_SECONDS = 3;

/**
 * Tells the radius where something lies above the ground, and asks the ground elsewhere.
 * Input: the direction and the ground below.
 */
export type Overlay = (direction: Vector3, ground: SurfaceRadius) => number;

/**
 * Wraps the ground of the start so that another one can take its place. The shadows, the
 * rivers and the cities must follow the drawn mesh at once, but the plane must not jump,
 * so only its smoothed height changes gradually.
 * Input: the surface of the base terrain.
 * Returns the stable surfaceRadius and flightRadius, use() to replace the ground,
 * overlay() for the terrain tiles and update() to move the flight height on.
 */
export function createSwappableSurface(base: SurfaceRadius) {
  const smoothBase = smoothSurface(base);
  let current = base;
  /** The smoothed detail ground; kept after leaving it until the height is back. */
  let smoothDetail: SurfaceRadius | undefined;
  /** Share of the detail ground in the flight height, and the value it moves to. */
  let share = 0;
  let target = 0;
  /** The terrain tiles above the ground; they do not move the plane. */
  let tiles: Overlay | undefined;
  const ground: SurfaceRadius = (direction) => current(direction);

  return {
    /** The radius of the drawn ground in a direction, see SurfaceRadius. */
    surfaceRadius: ((direction: Vector3) =>
      tiles ? tiles(direction, ground) : current(direction)) as SurfaceRadius,

    /** The drawn ground without the terrain tiles, on which they are built. */
    ground,

    /** Puts the terrain tiles above the ground, or removes them with undefined. */
    overlay(next: Overlay | undefined) {
      tiles = next;
    },

    /** The smoothed radius that the plane follows. It allocates nothing. */
    flightRadius: ((direction: Vector3) => {
      if (!smoothDetail || share === 0) return smoothBase(direction);
      if (share === 1) return smoothDetail(direction);
      const eased = MathUtils.smoothstep(share, 0, 1);
      return MathUtils.lerp(
        smoothBase(direction),
        smoothDetail(direction),
        eased,
      );
    }) as SurfaceRadius,

    /**
     * Replaces the drawn ground.
     * Input: the surface of the detail terrain, or undefined to return to the base one.
     */
    use(detail: SurfaceRadius | undefined) {
      current = detail ?? base;
      if (detail) smoothDetail = smoothSurface(detail);
      target = detail ? 1 : 0;
    },

    /** Moves the flight height towards the drawn ground. Input: seconds of the frame. */
    update(delta: number) {
      const step = delta / TERRAIN_BLEND_SECONDS;
      share =
        target > share
          ? Math.min(share + step, target)
          : Math.max(share - step, target);
      // The samples of the detail terrain can be freed now.
      if (share === 0 && target === 0) smoothDetail = undefined;
    },
  };
}
