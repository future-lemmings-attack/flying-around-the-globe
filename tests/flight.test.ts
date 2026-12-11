import { test } from "vitest";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import {
  advanceFlight,
  createFlight,
  dissipateClouds,
  turnRate,
  updateBank,
} from "../src/flight.ts";

const near = (a: Vector3, b: Vector3, epsilon = 1e-8) =>
  assert.ok(a.distanceTo(b) < epsilon, `${a.toArray()} != ${b.toArray()}`);
const controls = (forward: boolean, left = false, right = false) => ({
  forward,
  left,
  right,
});

test("a teljes kör és a pólus átlépése folyamatosan megőrzi a helyzetet és az irányt", () => {
  const flight = createFlight(new Vector3(1, 0, 0), new Vector3(0, 1, 0));
  for (let i = 0; i < 1000; i++)
    advanceFlight(flight, controls(true), (Math.PI * 2) / 1000, 1);
  near(flight.position, new Vector3(1, 0, 0));
  near(flight.heading, new Vector3(0, 1, 0));
  assert.ok(Math.abs(flight.position.dot(flight.heading)) < 1e-8);
});

test("az ellentétes fordulók kioltják egymást, de a repülő halad", () => {
  const flight = createFlight(new Vector3(1, 0, 0), new Vector3(0, 1, 0));
  advanceFlight(flight, controls(false, true, true), 1);
  assert.ok(flight.position.distanceTo(new Vector3(1, 0, 0)) > 0.1);
  assert.ok(Math.abs(flight.position.z) < 1e-8);
});

test("irányítás nélkül folyamatosan repül és 60 másodpercen belül visszatér", () => {
  const start = new Vector3(1, 0, 0);
  const flight = createFlight(start, new Vector3(0, 1, 0));
  let maxDistance = 0;
  let returned = false;
  for (let i = 0; i < 6000; i++) {
    advanceFlight(flight, controls(false), 0.01);
    const distance = flight.position.distanceTo(start);
    maxDistance = Math.max(maxDistance, distance);
    if (i > 100 && maxDistance > 0.3 && distance < 0.002) {
      returned = true;
      break;
    }
  }
  assert.ok(returned, "nem tért vissza a kezdőpont közelébe");
});

test("a kézi irányítás felülírja, majd felengedése visszaállítja a körözést", () => {
  assert.ok(turnRate(controls(false)) > 0);
  assert.equal(turnRate(controls(true)), 0);
  assert.ok(turnRate(controls(false, true)) > 0);
  assert.ok(turnRate(controls(false, false, true)) < 0);
  assert.equal(turnRate(controls(false, true, true)), 0);
  assert.ok(turnRate(controls(false)) > 0);
});

test("a bedőlés a fordulás irányába változik és egyenesben kisimul", () => {
  const left = updateBank(0, controls(false, true), 1);
  const right = updateBank(0, controls(false, false, true), 1);
  assert.ok(left > 0 && right < 0);
  assert.ok(Math.abs(updateBank(left, controls(true), 1)) < Math.abs(left));
});

test("az A és D ellentétes irányba fordít", () => {
  const left = createFlight(new Vector3(1, 0, 0), new Vector3(0, 1, 0));
  const right = createFlight(left.position, left.heading);
  advanceFlight(left, controls(false, true), 0.5);
  advanceFlight(right, controls(false, false, true), 0.5);
  assert.ok(left.heading.z > 0);
  assert.ok(right.heading.z < 0);
});

test("csak a repülőhöz közeli felhőrész oszlik fel", () => {
  const clouds = [
    { position: new Vector3(1, 0, 0), visible: true },
    { position: new Vector3(0, 1, 0), visible: true },
  ];
  assert.equal(dissipateClouds(clouds, new Vector3(1, 0, 0), 0.02), true);
  assert.equal(clouds[0].visible, false);
  assert.equal(clouds[1].visible, true);
  assert.equal(dissipateClouds(clouds, new Vector3(1, 0, 0), 0.02), false);
});

test("tíz egymástól különálló felhő érintése helyi marad", () => {
  const clouds = Array.from({ length: 10 }, (_, i) => ({
    position: new Vector3(Math.cos(i * 0.1), Math.sin(i * 0.1), 0),
    visible: true,
  }));
  for (let i = 0; i < clouds.length; i++) {
    assert.equal(dissipateClouds(clouds, clouds[i].position, 0.02), true);
    assert.equal(clouds.filter((cloud) => !cloud.visible).length, i + 1);
  }
});
