// The light of the Sun: its direction, the twilight, the lights of the scene and the shadows.
// The picture is checked by e2e/day-night.e2e.ts. See docs/day-night.md.
import assert from "node:assert/strict";
import {
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  Scene,
  ShaderMaterial,
  Vector3,
} from "three";
import { test } from "vitest";
import { createCloudShadows } from "../src/cloudShadow.ts";
import { createClouds } from "../src/clouds.ts";
import {
  createDayNight,
  NEAR_NIGHT,
  NIGHT_LIGHT,
  sunDirection,
  sunlight,
} from "../src/earth/dayNight.ts";
import { createRiverMesh } from "../src/earth/riverMesh.ts";
import { createFlight, NO_CONTROLS } from "../src/flight.ts";
import { createManeuvers, stepFlight } from "../src/maneuvers.ts";
import { createPlane } from "../src/plane.ts";
import { ALTITUDE, RADIUS } from "../src/scale.ts";
import { createAircraftShadow } from "../src/shadows.ts";
import { createSmoke } from "../src/smoke.ts";
import { createTrails } from "../src/trail.ts";

const near = (a: number, b: number, limit = 1e-6) =>
  assert.ok(Math.abs(a - b) <= limit, `${a} and ${b}`);
/** Returns the light at a height of the Sun, given as a sine. */
const at = (height: number) => sunlight(height, new Color()).toArray();

test("AC1: the direction of the Sun is that of the geographic place", () => {
  assert.ok(sunDirection(0, 0).distanceTo(new Vector3(1, 0, 0)) < 1e-9);
  assert.ok(sunDirection(90, 0).distanceTo(new Vector3(0, 1, 0)) < 1e-9);
  assert.ok(sunDirection(0, 90).distanceTo(new Vector3(0, 0, -1)) < 1e-9);
  near(sunDirection(-15, 60).length(), 1);
});

test("AC1: the shared direction changes in place, and a wrong place is refused", () => {
  const { direction, setSun } = createDayNight(new Scene());
  setSun(10, 20);
  assert.ok(direction.distanceTo(sunDirection(10, 20)) < 1e-9);
  const before = direction.clone();
  for (const place of [
    [Number.NaN, 0],
    [0, Infinity],
  ])
    assert.throws(() => setSun(place[0], place[1]), /finite/);
  assert.deepEqual(direction, before);
});

test("AC2: a flight over the border changes the light gradually and only downwards", () => {
  const day = createDayNight(new Scene());
  day.setSun(0, 0);
  // From the noon to the north, over the pole, to the other side.
  const flight = createFlight(new Vector3(1, 0, 0), new Vector3(0, 1, 0));
  const maneuvers = createManeuvers();
  day.update(flight.position);
  let before = day.light.toArray();
  assert.deepEqual(before, [1, 1, 1]);
  let twilightFrames = 0;
  while (flight.position.x > -0.9) {
    stepFlight(flight, maneuvers, NO_CONTROLS, 0.05);
    day.update(flight.position);
    const light = day.light.toArray();
    light.forEach((value, i) => {
      assert.ok(value <= before[i] + 1e-12, `channel ${i} gets lighter`);
      assert.ok(before[i] - value <= 0.01, `channel ${i} jumps`);
    });
    if (light.some((value, i) => value !== before[i])) twilightFrames++;
    before = light;
  }
  before.forEach((value, i) => near(value, NIGHT_LIGHT[i]));
  // It lasts for at least ten seconds.
  assert.ok(twilightFrames * 0.05 > 10, `${twilightFrames} frames`);
});

test("AC2: the light is warm at the sunset and blue at night", () => {
  const [red, green, blue] = at(0);
  assert.ok(red > green && green > blue, `${[red, green, blue]}`);
  const night = at(-1);
  assert.ok(night[2] > night[1] && night[1] > night[0]);
  assert.ok(Math.min(...night) > 0);
});

test("AC3: the sky, the plane, the trails and the smoke follow the same Sun", () => {
  const scene = new Scene();
  const day = createDayNight(scene);
  const plane = createPlane();
  const trails = createTrails(scene, day.nearLight);
  const smoke = createSmoke(scene, day.nearLight);
  const place = new Vector3(1, 0, 0);
  const lamps = scene.children.filter((child) => "isLight" in child);
  assert.equal(lamps.length, 2);
  const sun = lamps.find((lamp) => lamp instanceof DirectionalLight)!;
  const sky = lamps.find((lamp) => lamp instanceof HemisphereLight)!;

  /** The brightness of everything with the Sun above the given longitude. */
  const measure = (longitude: number) => {
    day.setSun(0, longitude);
    day.update(place);
    plane.setLight(day.nearLight);
    // The lamp shines from the direction that the shaders use.
    assert.ok(
      sun.position.clone().normalize().distanceTo(day.direction) < 1e-9,
    );
    // The light of the sky comes from above the plane.
    assert.ok(sky.position.clone().normalize().distanceTo(place) < 1e-9);
    const bright = (color: Color) => color.r + color.g + color.b;
    const trail = trails.mesh.material as MeshBasicMaterial;
    const puff = smoke.mesh.material as ShaderMaterial;
    return {
      sky: bright(scene.background as Color),
      sun: bright(sun.color) * sun.intensity,
      ambient: bright(sky.color) * sky.intensity,
      paint: plane.body.material.envMapIntensity,
      canopy: plane.canopy.material.envMapIntensity,
      trail: bright(trail.color),
      smoke: bright(puff.uniforms.uLight.value),
    };
  };
  const [noon, dusk, night] = [measure(0), measure(90), measure(180)];
  for (const name of Object.keys(noon) as (keyof typeof noon)[]) {
    assert.ok(noon[name] > dusk[name], `${name} at dusk`);
    assert.ok(dusk[name] > night[name], `${name} at night`);
  }
  assert.equal(night.sun, 0);
  assert.deepEqual(measure(0), noon);
});

test("AC3: every shader reads the same vector as the lamp", () => {
  const scene = new Scene();
  const { direction } = createDayNight(scene);
  const system = createClouds(
    scene,
    RADIUS,
    ALTITUDE,
    new Vector3(1, 0, 0),
    direction,
  );
  const river = createRiverMesh(
    [
      {
        ...{ id: "1", name: "A", width: 1 },
        points: new Float32Array([10, 0, 0, 10, 1, 0]),
      },
    ],
    direction,
  );
  for (const mesh of [...system.meshes, river]) {
    const { uniforms } = mesh.material as ShaderMaterial;
    assert.equal(uniforms.sunDirection.value, direction);
  }
});

test("AC4: the plane and the trails keep a part of the light at night", () => {
  const day = createDayNight(new Scene());
  day.setSun(0, 180);
  day.update(new Vector3(1, 0, 0));
  const ground = day.light.toArray();
  day.nearLight.toArray().forEach((value, i) => {
    assert.ok(value >= NEAR_NIGHT);
    assert.ok(value > 3 * ground[i], `channel ${i}: ${value} | ${ground[i]}`);
  });
});

test("AC5: the shadows fall away from the Sun and disappear after the sunset", () => {
  const day = createDayNight(new Scene());
  const up = new Vector3(1, 0, 0);
  const position = up.clone().multiplyScalar(RADIUS + 0.5);
  const offset = new Vector3();
  day.setSun(0, 30);
  assert.equal(day.castShadow(position, 0.5, offset), 1);
  // The Sun is 30 degrees to the east, so the shadow falls to the west.
  near(offset.length(), 0.5 * Math.tan(Math.PI / 6));
  near(offset.dot(up), 0);
  near(offset.clone().normalize().dot(sunDirection(0, -90)), 1);

  // No direction and no length under the Sun, and never endless at the horizon.
  day.setSun(0, 0);
  assert.equal(day.castShadow(position, 0.5, offset), 1);
  near(offset.length(), 0);
  let before = 1;
  for (let longitude = 30; longitude <= 180; longitude++) {
    day.setSun(0, longitude);
    const strength = day.castShadow(position, 0.5, offset);
    assert.ok(offset.length() <= 0.5 * Math.tan(Math.PI / 3) + 1e-9);
    assert.ok(offset.toArray().every(Number.isFinite));
    assert.ok(strength <= before && before - strength < 0.15, `${longitude}`);
    if (longitude >= 90) assert.equal(strength, 0);
    before = strength;
  }
});

test("AC5: the shadows of the plane and of the clouds use the Sun", () => {
  const scene = new Scene();
  const day = createDayNight(scene);
  const up = new Vector3(1, 0, 0);
  const aircraft = new Group();
  aircraft.position.copy(up).multiplyScalar(RADIUS + 0.5);
  const plane = createAircraftShadow(
    scene,
    aircraft,
    () => RADIUS,
    [],
    day.castShadow,
  );
  const system = createClouds(scene, RADIUS, ALTITUDE, up, day.direction);
  system.update(0, 0);
  const shadows = createCloudShadows(
    scene,
    system.clouds,
    system.meshes,
    () => RADIUS,
    day.castShadow,
  );
  const group = scene.children.at(-1)!;
  const update = () => {
    plane.update();
    shadows.update();
    return group.children as Mesh[];
  };
  const opacity = (mesh: Mesh) =>
    (mesh.material as ShaderMaterial).uniforms.uOpacity.value as number;

  day.setSun(0, 40);
  // East is -Z here, so the shadows move towards +Z.
  assert.ok(update()[0].visible);
  assert.ok(plane.group.visible && plane.group.position.z > 0.1);
  const cloudPlace = system.meshes[0].getWorldPosition(new Vector3());
  assert.ok(group.children[0].position.z > cloudPlace.z * 0.95);
  const middle = system.clouds.findIndex(
    ({ position }) => position.angleTo(up) < 0.3,
  );
  near(opacity(update()[middle]), opacity(system.meshes[middle] as Mesh), 1e-9);

  day.setSun(0, 180);
  assert.ok(update().every(({ visible }) => !visible));
  assert.equal(plane.group.visible, false);
  day.setSun(0, 0);
  assert.ok(update().some(({ visible }) => visible));
  assert.equal(plane.group.visible, true);
});

test("AC6: the light of the day changes no colour, and the game starts by day", () => {
  for (const height of [0.35, 0.6, 1]) assert.deepEqual(at(height), [1, 1, 1]);
  const scene = new Scene();
  const day = createDayNight(scene);
  day.update(sunDirection(-30, 26));
  assert.deepEqual(day.light.toArray(), [1, 1, 1]);
  assert.deepEqual(day.nearLight.toArray(), [1, 1, 1]);
  assert.equal((scene.background as Color).getHex(), 0x071e31);
});
