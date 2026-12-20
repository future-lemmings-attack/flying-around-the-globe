import { test, vi } from "vitest";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { CRUISE_SPEED, MAX_SPEED, createFlight } from "../src/flight.ts";
import { createManeuvers, stepFlight } from "../src/maneuvers.ts";
import { createPlane } from "../src/plane.ts";
import { createSmoke } from "../src/smoke.ts";
import { createSpeedometer } from "../src/speed.ts";
import { createTrails } from "../src/trail.ts";

// Minden "three"-ből importált matematikai objektum létrehozását megszámolja.
const counter = vi.hoisted(() => ({ objects: 0 }));
vi.mock("three", async (importOriginal) => {
  const three = await importOriginal<typeof import("three")>();
  const counted = <T extends new (...args: never[]) => object>(type: T) =>
    new Proxy(type, {
      construct(target, args, newTarget) {
        counter.objects++;
        return Reflect.construct(target, args, newTarget);
      },
    });
  return {
    ...three,
    Vector3: counted(three.Vector3),
    Quaternion: counted(three.Quaternion),
    Matrix4: counted(three.Matrix4),
    Color: counted(three.Color),
  };
});

test("AC30: a képkockánkénti frissítés nem foglal, a HUD csak változáskor ír", () => {
  const flight = createFlight(new Vector3(1, 0, 0), new Vector3(0, 1, 0));
  const maneuvers = createManeuvers();
  const plane = createPlane();
  const smoke = createSmoke(new Scene());
  const trails = createTrails(new Scene());
  const right = new Vector3(0, 0, 1);
  const controls = {
    accelerate: false,
    brake: false,
    left: true,
    right: false,
  };
  let writes = 0;
  const speedometer = createSpeedometer({
    set textContent(_: string) {
      writes++;
    },
  });
  smoke.toggle();
  maneuvers.start();
  counter.objects = 0;
  for (let i = 0; i < 300; i++) {
    stepFlight(flight, maneuvers, controls, 1 / 60);
    plane.group.position.copy(flight.position).multiplyScalar(10);
    plane.update(maneuvers, 0.1, i / 60);
    smoke.update(plane.tail, plane.center, 1 / 60);
    trails.update(plane.trailOrigins, right, 1 / 60);
    speedometer.update(CRUISE_SPEED);
  }
  assert.equal(counter.objects, 0);
  assert.ok(smoke.mesh.count > 0);
  assert.equal(writes, 1);
  speedometer.update(MAX_SPEED);
  assert.equal(writes, 2);
});
