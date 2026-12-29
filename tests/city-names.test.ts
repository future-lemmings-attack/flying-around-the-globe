// Which names of cities are visible, and where they are on the screen. The labels in the page
// are checked by e2e/city-names.e2e.ts. See docs/destination.md.
import assert from "node:assert/strict";
import { test } from "vitest";
import { MathUtils, PerspectiveCamera, Scene, Vector3 } from "three";
import { cameraPlace, verticalFov } from "../src/camera.ts";
import { createDestination } from "../src/earth/destination.ts";
import {
  layoutNames,
  placeOnScreen,
  type NameBox,
} from "../src/earth/cityNames.ts";
import { FLIGHT_ALTITUDE, RADIUS } from "../src/scale.ts";

const [WIDTH, HEIGHT] = [1280, 720];
const camera = new PerspectiveCamera(verticalFov(16 / 9), 16 / 9, 0.05, 100);
/** Moves the camera of the game above the equator, flying east. Input: the longitude. */
function flyTo(lon: number) {
  const angle = MathUtils.degToRad(lon);
  const position = new Vector3(Math.cos(angle), 0, -Math.sin(angle));
  const heading = new Vector3(-Math.sin(angle), 0, -Math.cos(angle));
  cameraPlace(position, heading, camera.position);
  camera.up.copy(heading);
  camera.lookAt(position.multiplyScalar(RADIUS + FLIGHT_ALTITUDE));
  camera.updateMatrixWorld();
}
/** A place on the ground at the equator. */
const ground = (lon: number) =>
  new Vector3(RADIUS, 0, 0).applyAxisAngle(
    new Vector3(0, 1, 0),
    MathUtils.degToRad(lon),
  );
const place = (point: Vector3) => placeOnScreen(point, camera, WIDTH, HEIGHT);

test("AC1: the place on the screen follows the camera", () => {
  flyTo(0);
  // The camera looks at this point.
  const middle = place(new Vector3(RADIUS + FLIGHT_ALTITUDE, 0, 0))!;
  assert.ok(Math.abs(middle.x - WIDTH / 2) < 1e-6);
  assert.ok(Math.abs(middle.y - HEIGHT / 2) < 1e-6);
  // Flying east, the south is on the right and the way ahead is up.
  const south = place(new Vector3(RADIUS, -1, 0).setLength(RADIUS))!;
  assert.ok(south.x > WIDTH / 2 + 50);
  // The city comes closer and passes below the plane without a jump.
  let previous = place(ground(10))!;
  for (let lon = 0.1; lon < 15; lon += 0.1) {
    flyTo(lon);
    const now = place(ground(10))!;
    assert.ok(now.y > previous.y && now.y - previous.y < 10);
    assert.ok(Math.abs(now.x - WIDTH / 2) < 1e-6);
    previous = now;
  }
  assert.ok(previous.y > HEIGHT / 2);
});

test("AC2: a city beyond the horizon is hidden and comes back", () => {
  // Without the edge of the picture only the horizon hides a city.
  const wide = new PerspectiveCamera(150, 1, 0.05, 100);
  wide.position.set(RADIUS * 1.5, 0, 0);
  wide.lookAt(0, 0, 0);
  wide.updateMatrixWorld();
  const horizon = MathUtils.radToDeg(Math.acos(1 / 1.5));
  const visible = (point: Vector3) =>
    placeOnScreen(point, wide, 500, 500) !== undefined;
  assert.equal(visible(ground(horizon - 0.1)), true);
  assert.equal(visible(ground(horizon + 0.1)), false);
  assert.equal(visible(ground(180)), false);
  // The top of a mountain or a pin is still visible when its foot is not.
  assert.equal(visible(ground(horizon + 3).setLength(RADIUS + 0.2)), true);

  // A whole round with the camera of the game: visible, hidden, and visible again.
  const seen: boolean[] = [];
  for (let lon = 0; lon <= 360; lon++) {
    flyTo(lon);
    const now = place(ground(5)) !== undefined;
    if (now !== seen.at(-1)) seen.push(now);
  }
  assert.deepEqual(seen, [true, false, true]);
});

test("a point outside of the picture has no place", () => {
  flyTo(0);
  assert.equal(place(ground(-25)), undefined);
});

const box = (id: string, x: number, y: number, more = {}): NameBox => ({
  ...{ id, x, y, gap: 8, width: 100, height: 20, selected: false },
  ...more,
});
const layout = (names: NameBox[], shown: string[] = []) =>
  layoutNames(names, WIDTH, HEIGHT, new Set(shown));
const ids = (names: NameBox[], shown?: string[]) =>
  layout(names, shown).map(({ id }) => id);

test("AC3: the destination wins when two names overlap", () => {
  const near = [box("a", 300, 200), box("b", 305, 205)];
  assert.deepEqual(ids(near), ["a"]);
  assert.deepEqual(ids([near[0], { ...near[1], selected: true }]), ["b"]);
  // Even if the other one is already on the screen.
  assert.deepEqual(ids([near[0], { ...near[1], selected: true }], ["a"]), [
    "b",
  ]);
  assert.deepEqual(ids([near[0], box("c", 300, 240)]), ["a", "c"]);
});

test("AC6: a name at the edge moves to the other side or is left out", () => {
  const [name] = layout([box("a", 1200, 300)]);
  assert.deepEqual([name.left, name.top], [1092, 290]);
  assert.deepEqual(ids([box("a", 300, 5)]), []);
  // The destination stays readable: it is moved into the picture.
  const [target] = layout([box("a", 300, 5, { selected: true })]);
  assert.deepEqual([target.left, target.top], [308, 0]);
  const wide = { selected: true, width: 1000 };
  const [long] = layout([box("a", 640, 300, wide)]);
  assert.deepEqual([long.left, long.top], [280, 290]);
});

test("the plane is not covered, except by the name of the destination", () => {
  const middle = box("a", WIDTH / 2, HEIGHT / 2);
  assert.deepEqual(ids([middle]), []);
  assert.deepEqual(ids([{ ...middle, selected: true }]), ["a"]);
});

test("AC7: a name that is already shown is not replaced by a new one", () => {
  const names = [box("a", 300, 200), box("b", 305, 205)];
  assert.deepEqual(ids(names, ["b"]), ["b"]);
  assert.deepEqual(ids(names, ["a", "b"]), ["a"]);
});

test("AC5: the destination gives the list of the cities", () => {
  const destination = createDestination(new Scene(), () => RADIUS);
  assert.deepEqual(destination.cities, []);
  const list = [{ id: "1", name: "Oslo", country: "NO", lat: 60, lon: 11 }];
  destination.setCities(list);
  assert.deepEqual(destination.cities, list);
});
