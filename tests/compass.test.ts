import { test } from "vitest";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Vector3 } from "three";
import { advanceFlight, createFlight, latLonToVector } from "../src/flight.ts";
import { createCompass, smoothAngle } from "../src/compass.ts";

const rad = (deg: number) => (deg * Math.PI) / 180;
const controls = (forward: boolean, left = false, right = false) => ({
  forward,
  left,
  right,
});
const fakeDial = () => ({ style: { transform: "" } });
const cssAngle = (dial: { style: { transform: string } }) => {
  const match = /rotate\((-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)deg\)/.exec(
    dial.style.transform,
  );
  assert.ok(match, `nem rotate(): ${dial.style.transform}`);
  return Number(match[1]);
};
const mod360 = (deg: number) => ((deg % 360) + 360) % 360;
const closeDeg = (actual: number, expected: number, epsilon = 1e-6) => {
  const d = mod360(actual - expected);
  assert.ok(Math.min(d, 360 - d) < epsilon, `${actual}° != ${expected}°`);
};
const equatorFlight = (heading: Vector3) =>
  createFlight(latLonToVector(0, 0), heading);

test("AC14: a számlap a rövidebb úton lépi át a 0°/360° határt", () => {
  const up = smoothAngle(rad(350), rad(10), 1 / 60);
  assert.ok(up > rad(350) && up < rad(370), `${up}`);
  const down = smoothAngle(rad(10), rad(350), 1 / 60);
  assert.ok(down < rad(10) && down > rad(-10), `${down}`);
});

test("AC15: delta=0 helyben marad, 1 s alatt beér, egy képkocka nem lő túl", () => {
  assert.equal(smoothAngle(1, 2, 0), 1);
  assert.ok(Math.abs(smoothAngle(0, rad(90), 1) - rad(90)) < rad(1));
  for (const target of [rad(30), rad(-170), rad(179)]) {
    const next = smoothAngle(0, target, 0.05);
    assert.ok(Math.abs(next) <= Math.abs(target) + 1e-12);
    assert.equal(Math.sign(next), Math.sign(target));
  }
});

test("AC16: a számlap tetején a haladási irány égtája áll, a tű északra mutat", () => {
  // Egyenlítő, lon 0: észak +Y, kelet −Z.
  for (const [heading, expected] of [
    [new Vector3(0, 1, 0), 0], // N felül
    [new Vector3(0, 0, -1), 270], // E felül: rotate(−90deg), észak balra
    [new Vector3(0, -1, 0), 180], // S felül
    [new Vector3(0, 0, 1), 90], // W felül: rotate(−270deg)
  ] as const) {
    const dial = fakeDial();
    createCompass(dial).update(equatorFlight(heading.clone()), 0);
    closeDeg(cssAngle(dial), expected);
  }
});

test("AC17: pólusátlépéskor nincs ugrás és nincs NaN", () => {
  const flight = createFlight(latLonToVector(rad(80), 0), new Vector3(0, 1, 0));
  const dial = fakeDial();
  const compass = createCompass(dial);
  compass.update(flight, 0);
  let previous = cssAngle(dial);
  for (let i = 0; i < 600; i++) {
    advanceFlight(flight, controls(true), 1 / 60);
    compass.update(flight, 1 / 60);
    const angle = cssAngle(dial);
    assert.ok(Number.isFinite(angle), `frame ${i}`);
    assert.ok(Math.abs(angle - previous) < 30, `${i}: ${previous}→${angle}`);
    previous = angle;
  }
  assert.ok(flight.position.x < 0, "átrepült a póluson");
  closeDeg(previous, 180, 1); // a túloldalon délre halad
});

test("AC18: D-re óramutatóval ellentétesen, A-ra megegyezően forog", () => {
  for (const [input, sign] of [
    [controls(false, false, true), -1],
    [controls(false, true, false), 1],
  ] as const) {
    const flight = equatorFlight(new Vector3(0, 1, 0));
    const dial = fakeDial();
    const compass = createCompass(dial);
    compass.update(flight, 0);
    let previous = cssAngle(dial);
    for (let i = 0; i < 60; i++) {
      advanceFlight(flight, input, 1 / 60);
      compass.update(flight, 1 / 60);
      const angle = cssAngle(dial);
      assert.ok((angle - previous) * sign > 0, `${i}: ${previous}→${angle}`);
      previous = angle;
    }
  }
});

test("AC21: az update() képkockánként egyetlen style-írást végez", () => {
  let writes = 0;
  const style = {
    get transform() {
      return "";
    },
    set transform(_value: string) {
      writes++;
    },
  };
  const compass = createCompass({ style });
  writes = 0;
  const flight = equatorFlight(new Vector3(0, 1, 0));
  for (let i = 0; i < 10; i++) compass.update(flight, 1 / 60);
  assert.equal(writes, 10);
});

test("AC22: a fejlesztői dokumentáció leírja az iránytűt", () => {
  const doc = readFileSync(
    new URL("../docs/compass.md", import.meta.url),
    "utf8",
  );
  for (const term of [
    "computeBearing",
    "latLonToVector",
    "smoothAngle",
    "+Y",
    "pole",
    "pointer-events",
    "18vmin",
    "5.5vmin",
  ])
    assert.ok(doc.includes(term), `hiányzik: ${term}`);
});

test("smoothAngle pontos célnál stabil", () => {
  assert.equal(smoothAngle(1, 1, 0.05), 1);
});

test("smoothAngle ±π különbségnél véges", () => {
  const next = smoothAngle(0, Math.PI, 0.05);
  assert.ok(Number.isFinite(next) && Math.abs(next) <= Math.PI);
});

test("createCompass pólus fölött megtartja az előző bearinget", () => {
  const dial = fakeDial();
  const compass = createCompass(dial);
  compass.update(equatorFlight(new Vector3(0, 0, -1)), 0);
  compass.update(
    { position: new Vector3(0, 1, 0), heading: new Vector3(1, 0, 0) },
    1 / 60,
  );
  closeDeg(cssAngle(dial), -90);
});
