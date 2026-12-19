import { test } from "vitest";
import assert from "node:assert/strict";
import { SphereGeometry, Vector3 } from "three";
import {
  advanceFlight,
  computeBearing,
  createFlight,
  dissipateClouds,
  latLonToVector,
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

test("csak a repülőhöz közeli felhőrész kezd sodródni", () => {
  const clouds = [new Vector3(1, 0, 0), new Vector3(0, 1, 0)].map(
    (position) => ({
      position,
      velocity: new Vector3(),
      visible: true,
      drifting: false,
      opacity: 1,
    }),
  );
  const position = new Vector3(1, 0, 0);
  const heading = new Vector3(0, 1, 0);
  assert.equal(dissipateClouds(clouds, position, 0.02, heading), true);
  assert.equal(clouds[0].visible, true);
  assert.equal(clouds[0].drifting, true);
  assert.ok(clouds[0].velocity.length() > 0);
  assert.ok(Math.abs(clouds[0].velocity.dot(position)) < 1e-8);
  const initialVelocity = clouds[0].velocity.clone();
  assert.equal(clouds[1].drifting, false);
  assert.equal(dissipateClouds(clouds, position, 0.02, heading), false);
  near(clouds[0].velocity, initialVelocity);
});

test("tíz egymástól különálló felhő érintése helyi marad", () => {
  const clouds = Array.from({ length: 10 }, (_, i) => ({
    position: new Vector3(Math.cos(i * 0.1), Math.sin(i * 0.1), 0),
    velocity: new Vector3(),
    visible: true,
    drifting: false,
    opacity: 1,
  }));
  for (let i = 0; i < clouds.length; i++) {
    const heading = new Vector3(-Math.sin(i * 0.1), Math.cos(i * 0.1), 0);
    assert.equal(
      dissipateClouds(clouds, clouds[i].position, 0.02, heading),
      true,
    );
    assert.equal(clouds.filter((cloud) => cloud.drifting).length, i + 1);
  }
});

test("a repülő útvonala mellett lévő felhők a saját oldaluk felé sodródnak", () => {
  const clouds = [0.01, -0.01].map((z) => ({
    position: new Vector3(1, 0, z).normalize(),
    velocity: new Vector3(),
    visible: true,
    drifting: false,
    opacity: 1,
  }));
  const position = new Vector3(1, 0, 0);
  const heading = new Vector3(0, 1, 0);
  assert.equal(dissipateClouds(clouds, position, 0.02, heading), true);
  for (const { position: cloudPosition, velocity } of clouds) {
    // Az oldalirányú lökés fele akkora, mint a haladási irány menti,
    // függetlenül attól, milyen közel van a felhő az útvonalhoz.
    const sideways = velocity.z * Math.sign(cloudPosition.z);
    assert.ok(Math.abs(sideways / Math.abs(velocity.y) - 0.5) < 1e-8);
    assert.ok(Math.abs(velocity.length() - 0.5) < 1e-8);
  }
});

test("a repülőtől oldalra eső közeli felhő teljesen normált oldali irányt kap", () => {
  const position = new Vector3(1, 0, 0);
  const cloud = {
    position: new Vector3(0.9987502603949663, 0.05, 0),
    velocity: new Vector3(),
    visible: true,
    drifting: false,
    opacity: 1,
  };

  assert.equal(
    dissipateClouds([cloud], position, rad(5), new Vector3(0, 1, 0)),
    true,
  );
  assert.equal(cloud.drifting, true);
  assert.ok(Math.abs(cloud.velocity.length() - 0.5) < 1e-12);
});

// --- KAN-25: haladási irány (bearing) ---

const rad = (deg: number) => (deg * Math.PI) / 180;
const TAU = Math.PI * 2;
const angleDiff = (a: number, b: number) =>
  Math.atan2(Math.sin(a - b), Math.cos(a - b));
const closeAngle = (actual: number, expected: number, epsilon = 1e-9) =>
  assert.ok(
    Math.abs(angleDiff(actual, expected)) < epsilon,
    `${actual} != ${expected}`,
  );
// A latLonToVector() deriváltjai: helyi északi és keleti érintő egységvektor.
const tangents = (lat: number, lon: number) => ({
  north: new Vector3(
    -Math.sin(lat) * Math.cos(lon),
    Math.cos(lat),
    Math.sin(lat) * Math.sin(lon),
  ),
  east: new Vector3(-Math.sin(lon), 0, -Math.cos(lon)),
});
const cardinals = (lat: number, lon: number): [Vector3, number][] => {
  const { north, east } = tangents(lat, lon);
  return [
    [north, 0],
    [east, Math.PI / 2],
    [north.clone().negate(), Math.PI],
    [east.clone().negate(), (3 * Math.PI) / 2],
  ];
};
const expectCardinals = (lat: number, lon: number, epsilon = 1e-9) => {
  const position = latLonToVector(lat, lon);
  for (const [heading, expected] of cardinals(lat, lon)) {
    const bearing = computeBearing(position, heading);
    assert.ok(bearing >= 0 && bearing < TAU, `range ${bearing}`);
    closeAngle(bearing, expected, epsilon);
  }
};

test("AC7: +Y a textúra északja, lon +90° a −Z irány", () => {
  near(latLonToVector(rad(90), 0), new Vector3(0, 1, 0), 1e-12);
  near(latLonToVector(0, 0), new Vector3(1, 0, 0), 1e-12);
  near(latLonToVector(0, rad(90)), new Vector3(0, 0, -1), 1e-12);
  const sphere = new SphereGeometry(1, 64, 32);
  const uv = sphere.getAttribute("uv");
  const position = sphere.getAttribute("position");
  const vertexWhere = (match: (u: number, v: number) => boolean) => {
    for (let i = 0; i < uv.count; i++)
      if (match(uv.getX(i), uv.getY(i)))
        return new Vector3().fromBufferAttribute(position, i);
    throw new Error("nincs ilyen csúcs");
  };
  const at = (u: number, v: number) =>
    vertexWhere((x, y) => Math.abs(x - u) < 1e-9 && Math.abs(y - v) < 1e-9);
  near(at(0.5, 0.5), latLonToVector(0, 0), 1e-9);
  near(at(0.75, 0.5), latLonToVector(0, rad(90)), 1e-9);
  near(
    vertexWhere((_, v) => v === 1),
    latLonToVector(rad(90), 0),
    1e-9,
  );
});

test("AC8: az Egyenlítőn a négy égtáj bearingje 0, π/2, π, 3π/2", () => {
  expectCardinals(0, 0);
  expectCardinals(0, rad(26));
});

test("AC9: mindkét féltekén, több hosszúságon helyes", () => {
  for (const [lat, lon] of [
    [60, 26],
    [60, -120],
    [-45, 26],
    [-45, -120],
  ])
    expectCardinals(rad(lat), rad(lon));
});

test("AC10: pontosan a pólusokon a fallback-et adja, NaN nélkül", () => {
  for (const pole of [new Vector3(0, 1, 0), new Vector3(0, -1, 0)]) {
    const heading = new Vector3(1, 0, 0);
    assert.equal(computeBearing(pole, heading, 1.23), 1.23);
    assert.equal(computeBearing(pole, heading), 0);
    assert.ok(Number.isFinite(computeBearing(pole, heading)));
  }
});

test("AC11: 89,9999°-on a bearing véges és helyes", () => {
  expectCardinals(rad(89.9999), rad(26), 1e-6);
  expectCardinals(rad(-89.9999), rad(-120), 1e-6);
});

test("AC12: a computeBearing() nem módosítja a bemenetet", () => {
  const position = latLonToVector(rad(30), rad(40));
  const heading = tangents(rad(30), rad(40)).east;
  const [p, h] = [position.clone(), heading.clone()];
  computeBearing(position, heading, 2);
  assert.ok(position.equals(p));
  assert.ok(heading.equals(h));
});

test("AC13: jobbra fordulás növeli, balra csökkenti a bearinget", () => {
  for (const [input, sign] of [
    [controls(false, false, true), 1],
    [controls(false, true, false), -1],
  ] as const) {
    const flight = createFlight(latLonToVector(0, 0), new Vector3(0, 1, 0));
    const before = computeBearing(flight.position, flight.heading);
    advanceFlight(flight, input, 0.05);
    const after = computeBearing(flight.position, flight.heading);
    assert.ok(angleDiff(after, before) * sign > 0, `${before} -> ${after}`);
  }
});

test("latLonToVector egységvektort ad", () => {
  assert.ok(Math.abs(latLonToVector(rad(33), rad(-71)).length() - 1) < 1e-12);
});

test("computeBearing nem érintősíkbeli headinget is kezel", () => {
  const position = latLonToVector(0, 0);
  const heading = new Vector3(0, 1, 0).addScaledVector(position, 0.01);
  closeAngle(computeBearing(position, heading), 0);
});

test("computeBearing közel 2π-nél is [0, 2π) tartományban marad", () => {
  const position = latLonToVector(0, 0);
  const heading = new Vector3(0, 1, 0).applyAxisAngle(position, 1e-17);
  const bearing = computeBearing(position, heading);
  assert.ok(bearing >= 0 && bearing < TAU, `${bearing}`);
});
