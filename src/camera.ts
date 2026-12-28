// The field of view of the game. It is separate from main.ts, because the graphics probe
// has to see the globe exactly as the game does. Details: docs/scale.md.

/** Height of the view in degrees, on every screen up to WIDEST_ASPECT. */
const VERTICAL_FOV = 42;
/** The view does not get wider than on a screen of this shape. */
const WIDEST_ASPECT = 16 / 9;

/**
 * Calculates the vertical field of view. On a screen wider than 16:9 the horizontal
 * angle stays the same and the picture gets lower instead. Otherwise the space around the
 * globe would show in the corners, and clouds would appear and disappear on the screen.
 * Input: width divided by height of the drawing surface.
 * Returns the angle in degrees, for THREE.PerspectiveCamera.
 */
export function verticalFov(aspect: number): number {
  if (aspect <= WIDEST_ASPECT) return VERTICAL_FOV;
  const halfHeight = Math.tan((VERTICAL_FOV * Math.PI) / 360);
  return (Math.atan((halfHeight * WIDEST_ASPECT) / aspect) * 360) / Math.PI;
}
