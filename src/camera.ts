// The place and the field of view of the camera. They are separate from main.ts, because the
// graphics probe has to see the globe exactly as the game does. Details: docs/scale.md.
import type { Vector3 } from "three";
import {
  CAMERA_ALTITUDE,
  CAMERA_TILT,
  FLIGHT_ALTITUDE,
  RADIUS,
} from "./scale.ts";

/** Height of the view in degrees, on every screen up to WIDEST_ASPECT. */
const VERTICAL_FOV = 42;
/** The view does not get wider than on a screen of this shape. */
const WIDEST_ASPECT = 16 / 9;

/**
 * Calculates the vertical field of view. On a screen wider than 16:9 the horizontal
 * angle stays the same and the picture gets lower instead. Otherwise the view would
 * reach far beyond the region of the clouds, and much more space would show beside the globe.
 * Input: width divided by height of the drawing surface.
 * Returns the angle in degrees, for THREE.PerspectiveCamera.
 */
export function verticalFov(aspect: number): number {
  if (aspect <= WIDEST_ASPECT) return VERTICAL_FOV;
  const halfHeight = Math.tan((VERTICAL_FOV * Math.PI) / 360);
  return (Math.atan((halfHeight * WIDEST_ASPECT) / aspect) * 360) / Math.PI;
}

/** Distance of the camera from a plane at its normal altitude, in scene units. */
const DISTANCE = CAMERA_ALTITUDE - FLIGHT_ALTITUDE;

/**
 * Calculates the place of the camera: behind the plane, CAMERA_TILT away from the vertical.
 * It belongs to the normal altitude of the plane, so mountains do not lift the camera.
 * Input: the position and the heading of the flight as perpendicular unit vectors, and the
 * vector that receives the result.
 * Returns that vector, in scene units.
 */
export function cameraPlace(
  position: Vector3,
  heading: Vector3,
  target: Vector3,
): Vector3 {
  return target
    .copy(position)
    .multiplyScalar(RADIUS + FLIGHT_ALTITUDE + DISTANCE * Math.cos(CAMERA_TILT))
    .addScaledVector(heading, -DISTANCE * Math.sin(CAMERA_TILT));
}
