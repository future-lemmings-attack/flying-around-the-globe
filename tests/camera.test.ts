// The field of view of the game (src/camera.ts) and what it shows of the globe.
import { expect, test } from "vitest";
import { MathUtils, PerspectiveCamera, Ray, Sphere, Vector3 } from "three";
import { cameraPlace, verticalFov } from "../src/camera.ts";
import { NO_CONTROLS, advanceFlight, createFlight } from "../src/flight.ts";
import { FLIGHT_ALTITUDE, RADIUS } from "../src/scale.ts";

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

/** The camera of the game above a place. Input: the shape of the window. */
const cameraAt = (position: Vector3, heading: Vector3, aspect = 16 / 9) => {
  const camera = new PerspectiveCamera(verticalFov(aspect), aspect);
  cameraPlace(position, heading, camera.position);
  camera.up.copy(heading);
  camera.lookAt(position.clone().multiplyScalar(RADIUS + FLIGHT_ALTITUDE));
  camera.updateMatrixWorld();
  return camera;
};

test("KAN-56 AC6: the camera is 25 degrees behind, at the old distance", () => {
  for (const [position, heading] of [
    [new Vector3(1, 0, 0), new Vector3(0, 1, 0)],
    [new Vector3(0, 0.6, 0.8), new Vector3(1, 0, 0)],
    [new Vector3(0, 1, 0), new Vector3(0, 0, -1)],
  ]) {
    const camera = cameraAt(position, heading);
    const plane = position.clone().multiplyScalar(RADIUS + FLIGHT_ALTITUDE);
    const toCamera = camera.position.clone().sub(plane);
    expect(toCamera.length()).toBeCloseTo(4.28, 9);
    expect(MathUtils.radToDeg(toCamera.angleTo(position))).toBeCloseTo(25, 6);
    expect(toCamera.dot(heading)).toBeLessThan(0);
    // The way ahead points straight up on the screen.
    const ahead = plane.addScaledVector(heading, 0.5).project(camera);
    expect(ahead.x).toBeCloseTo(0, 9);
    expect(ahead.y).toBeGreaterThan(0.1);
  }
});

test("KAN-56 AC6: the camera does not jump over a pole", () => {
  const flight = createFlight(
    new Vector3(0.1, 0.995, 0).normalize(),
    new Vector3(-0.995, 0.1, 0).normalize(),
  );
  const previous = cameraPlace(flight.position, flight.heading, new Vector3());
  const place = new Vector3();
  for (let i = 0; i < 300; i++) {
    advanceFlight(flight, NO_CONTROLS, 1 / 60);
    cameraPlace(flight.position, flight.heading, place);
    expect(place.distanceTo(previous)).toBeLessThan(0.02);
    previous.copy(place);
  }
  expect(flight.position.x).toBeLessThan(0);
});

test("KAN-56 AC6: the globe fills the picture except the upper corners", () => {
  const globe = new Sphere(new Vector3(), RADIUS);
  for (const aspect of [9 / 19.5, 4 / 3, 16 / 9, 21 / 9, 32 / 9]) {
    const camera = cameraAt(new Vector3(0, 0, 1), new Vector3(0, 1, 0), aspect);
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [-1, 0],
      [1, 0],
      [0, 1],
    ]) {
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
