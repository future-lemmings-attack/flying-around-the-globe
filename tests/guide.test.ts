// The way to the destination and the arrival. The arrow on the screen is checked by
// e2e/guide.e2e.ts. See docs/destination.md.
import assert from "node:assert/strict";
import { test } from "vitest";
import { MathUtils, Scene, Vector3 } from "three";
import {
  ARRIVAL_DISTANCE,
  createDestination,
  routeTo,
} from "../src/earth/destination.ts";
import {
  NO_CONTROLS,
  advanceFlight,
  createFlight,
  latLonToVector,
} from "../src/flight.ts";

const at = (lat: number, lon: number) =>
  latLonToVector(MathUtils.degToRad(lat), MathUtils.degToRad(lon));
/** Direction along the surface. Input: the place and the clockwise angle from north. */
const heading = (place: Vector3, bearing: number) => {
  const north = new Vector3(0, 1, 0).addScaledVector(place, -place.y);
  return north.normalize().applyAxisAngle(place, -MathUtils.degToRad(bearing));
};
const degrees = (from: Vector3, bearing: number, to: Vector3) =>
  MathUtils.radToDeg(routeTo(from, heading(from, bearing), to).angle);
const close = (actual: number, expected: number, tolerance = 1e-6) =>
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${actual} instead of ${expected}`,
  );

test("AC2: the arrow points up, right, down or left like the way on the screen", () => {
  const from = at(0, 20);
  close(degrees(from, 0, at(30, 20)), 0);
  close(degrees(from, 0, at(0, 50)), 90);
  close(Math.abs(degrees(from, 0, at(-30, 20))), 180);
  close(degrees(from, 0, at(0, -10)), -90);
  // The same city, after a turn to the right.
  close(degrees(from, 90, at(30, 20)), -90);
});

test("AC2: the shorter way is used across the date line and a pole", () => {
  close(degrees(at(0, 170), 0, at(0, -170)), 90);
  close(degrees(at(0, -170), 0, at(0, 170)), -90);
  // From Alaska to the other side of the north pole.
  close(degrees(at(70, -150), 0, at(70, 30)), 0);
});

test("AC2: on the opposite side of the Earth the arrow keeps its direction", () => {
  const from = at(10, 20);
  const { angle, distance } = routeTo(
    from,
    heading(from, 0),
    from.clone().negate(),
    1.25,
  );
  assert.equal(angle, 1.25);
  close(distance, Math.PI * 6371, 0.001);
});

test("AC3: the distance is the way on a globe with a radius of 6371 km", () => {
  const { distance } = routeTo(at(0, 0), heading(at(0, 0), 0), at(0, 90));
  close(distance, 10_007.5, 0.1);
  // Haversine formula, from the start to Budapest.
  const [a, b] = [-30, 47.501952].map(MathUtils.degToRad);
  const lon = MathUtils.degToRad(26 - 19.081375);
  const h =
    Math.sin((b - a) / 2) ** 2 +
    Math.cos(a) * Math.cos(b) * Math.sin(lon / 2) ** 2;
  const start = at(-30, 26);
  const route = routeTo(start, heading(start, 0), at(47.501952, 19.081375));
  close(route.distance, 2 * 6371 * Math.asin(Math.sqrt(h)), 0.01);
});

test("AC2, AC5: following the arrow leads to the arrival", () => {
  assert.equal(ARRIVAL_DISTANCE, 250);
  // Behind the plane, to the right and to the left, outside of its turning circle.
  for (const target of [at(-45, 26), at(-30, 40), at(-25, 12)]) {
    const flight = createFlight(at(-30, 26), new Vector3(0, 1, 0));
    let frames = 0;
    for (; frames < 60 * 60; frames++) {
      const { angle, distance } = routeTo(
        flight.position,
        flight.heading,
        target,
      );
      if (distance <= ARRIVAL_DISTANCE) break;
      const controls = {
        ...NO_CONTROLS,
        right: angle > 0.05,
        left: angle < -0.05,
      };
      advanceFlight(flight, controls, 1 / 60);
    }
    assert.ok(frames < 60 * 60, "the plane circles around the city");
  }
});

test("AC4: everybody is told when the destination changes", () => {
  const destination = createDestination(new Scene(), () => 10);
  destination.setCities([
    { id: "1", name: "Budapest", country: "HU", lat: 47.5, lon: 19 },
  ]);
  const seen: (string | undefined)[] = [];
  destination.onChange(() => seen.push(destination.city?.id));
  destination.select("1");
  destination.select(undefined);
  assert.deepEqual(seen, ["1", undefined]);
});
