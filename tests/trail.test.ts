import { test } from "vitest";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { MAX_SAMPLES, createTrails } from "../src/trail.ts";

const RIGHT = new Vector3(0, 1, 0);
/** Csíkok és egy léptető, amely mindkét kezdőpontot `x`-re teszi. */
function setup() {
  const trails = createTrails(new Scene());
  const origins = Array.from({ length: 2 }, () => new Vector3());
  return {
    geometry: trails.mesh.geometry,
    step(x: number, delta: number) {
      for (const origin of origins) origin.x = x;
      trails.update(origins, RIGHT, delta);
    },
  };
}
/** Egy szakasz: csíkonként négy háromszög. */
const SEGMENT = 2 * 4 * 3;
/** Az utoljára rajzolt sor, vagyis a csíkok eleje. */
const headX = (geometry: ReturnType<typeof setup>["geometry"]) => {
  const { count } = geometry.drawRange;
  return geometry
    .getAttribute("position")
    .getX(geometry.index!.getX(count - 1));
};

test("két mintavétel közötti képkocka csak a csíkok elejét mozgatja", () => {
  const { geometry, step } = setup();
  step(1, 0.01);
  assert.equal(geometry.drawRange.count, SEGMENT);
  step(2, 0.01);
  assert.equal(geometry.drawRange.count, SEGMENT);
  assert.equal(geometry.getAttribute("position").getX(0), 1);
  assert.equal(headX(geometry), 2);
});

test("a mintavételi idő letelte után új szakasz keletkezik", () => {
  const { geometry, step } = setup();
  step(1, 0.01);
  step(2, 0.045);
  assert.equal(geometry.drawRange.count, SEGMENT * 2);
  step(3, 0.01);
  assert.equal(geometry.drawRange.count, SEGMENT * 2);
});

test("a minták száma akkor is korlátos, ha az óra nem tud előrelépni", () => {
  const { geometry, step } = setup();
  // Ekkora időnél a 0,05 s elvész a kerekítésben, a minták sosem öregszenek ki.
  step(0, 1e17);
  for (let i = 1; i <= 500; i++) step(i, 0.05);
  assert.equal(geometry.drawRange.count, SEGMENT * MAX_SAMPLES);
  assert.equal(headX(geometry), 500);
  assert.ok(geometry.getAttribute("position").getX(0) > 400);
});

test("a csík a megadott oldalirányban szélesedik, a széle átlátszó", () => {
  const { geometry, step } = setup();
  for (let i = 0; i < 10; i++) step(i, 0.05);
  const position = geometry.getAttribute("position");
  const color = geometry.getAttribute("color");
  // Egy sor három csúcsa: bal szél, közép, jobb szél.
  assert.ok(position.getY(0) < 0 && position.getY(2) > 0);
  assert.equal(position.getY(1), 0);
  assert.equal(color.getW(0), 0);
  assert.equal(color.getW(2), 0);
  assert.ok(color.getW(1) > 0);
});
