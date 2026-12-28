// The field of view of the game (src/camera.ts) and what it shows of the globe.
import { expect, test } from "vitest";
import { MathUtils, PerspectiveCamera, Ray, Sphere, Vector3 } from "three";
import { verticalFov } from "../src/camera.ts";
import { CAMERA_ALTITUDE, RADIUS } from "../src/scale.ts";

/** The horizontal angle in degrees that belongs to a vertical one. */
const horizontal = (fov: number, aspect: number) =>
  MathUtils.radToDeg(
    2 * Math.atan(Math.tan(MathUtils.degToRad(fov) / 2) * aspect),
  );

test("AC3: the view is 42 degrees high up to 16:9, then its width stays", () => {
  for (const aspect of [9 / 19.5, 4 / 3, 16 / 9])
    expect(verticalFov(aspect)).toBeCloseTo(42, 9);
  // 2 * atan(tan(21°) * 16 / 9)
  expect(horizontal(42, 16 / 9)).toBeCloseTo(68.62, 1);
  for (const aspect of [21 / 9, 32 / 9])
    expect(horizontal(verticalFov(aspect), aspect)).toBeCloseTo(
      horizontal(42, 16 / 9),
      9,
    );
});

test("AC4: every corner shows the globe, even when the camera lags", () => {
  const globe = new Sphere(new Vector3(), RADIUS);
  for (const aspect of [9 / 19.5, 4 / 3, 16 / 9, 21 / 9, 32 / 9])
    // The camera follows with 5/s, so at 0.05 rad/s it is about 0.01 rad behind.
    for (const lag of [0, 0.02]) {
      const camera = new PerspectiveCamera(verticalFov(aspect), aspect);
      camera.position
        .set(0, Math.sin(-lag), Math.cos(lag))
        .multiplyScalar(RADIUS + CAMERA_ALTITUDE);
      camera.lookAt(0, 0, RADIUS);
      camera.updateMatrixWorld();
      for (const x of [-1, 1])
        for (const y of [-1, 1]) {
          const direction = new Vector3(x, y, 0.5)
            .unproject(camera)
            .sub(camera.position)
            .normalize();
          const ray = new Ray(camera.position, direction);
          expect(ray.intersectsSphere(globe), `${aspect} ${x} ${y}`).toBe(true);
        }
    }
});

test("the view is continuous at 16:9", () => {
  const fov = verticalFov(16 / 9 + 0.001);
  expect(fov).toBeLessThan(42);
  expect(fov).toBeGreaterThan(41.9);
});
