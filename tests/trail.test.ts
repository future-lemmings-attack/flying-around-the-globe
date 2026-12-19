import { test } from "vitest";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { createTrail } from "../src/trail.ts";

test("a kondenzcsík a megtett utat követi és régebbi vége halványabb", () => {
  const trail = createTrail(new Scene());
  for (let i = 0; i < 20; i++) trail.update(new Vector3(i, 0, 0), 0.1);
  const geometry = trail.line.geometry;
  assert.ok(geometry.drawRange.count > 2);
  const positions = geometry.getAttribute("position");
  const colors = geometry.getAttribute("color");
  assert.ok(positions.getX(0) < positions.getX(geometry.drawRange.count - 1));
  assert.equal(positions.getX(geometry.drawRange.count - 1), 19);
  assert.ok(colors.getW(0) < colors.getW(geometry.drawRange.count - 1));
});

test("a csík pontszáma korlátos és a régi pontok tíz másodpercen belül eltűnnek", () => {
  const trail = createTrail(new Scene());
  for (let i = 0; i < 2000; i++) trail.update(new Vector3(i, 0, 0), 0.1);
  const geometry = trail.line.geometry;
  assert.ok(geometry.drawRange.count <= 160);
  assert.ok(geometry.getAttribute("position").getX(0) > 1899);
});

test("a csík nem fut túl a pufferén, ha az óra már nem tud előrelépni", () => {
  const trail = createTrail(new Scene());
  // Ekkora időnél a 0.1 s elvész a lebegőpontos kerekítésben, ezért a pontok
  // sosem öregszenek ki: csak a darabszámkorlát védi a fix méretű puffert.
  trail.update(new Vector3(0, 0, 0), 1e17);
  for (let i = 1; i <= 500; i++) trail.update(new Vector3(i, 0, 0), 0.1);
  const { drawRange } = trail.line.geometry;
  const positions = trail.line.geometry.getAttribute("position");
  assert.equal(drawRange.count, 160);
  assert.equal(positions.getX(159), 500);
  assert.ok(positions.getX(0) > 300, "a legrégebbi pontoknak kell kiesniük");
});

test("két mintavétel közötti képkocka nem ad új pontot, csak a csík végét mozgatja", () => {
  const trail = createTrail(new Scene());
  const geometry = trail.line.geometry;
  trail.update(new Vector3(1, 0, 0), 0.01);
  assert.equal(geometry.drawRange.count, 2);
  trail.update(new Vector3(2, 0, 0), 0.01);
  assert.equal(geometry.drawRange.count, 2);
  assert.equal(geometry.getAttribute("position").getX(0), 1);
  assert.equal(geometry.getAttribute("position").getX(1), 2);
});

test("kis delta lépésekig nem mintavételez, majd szabályosan folytatja", () => {
  const trail = createTrail(new Scene());
  trail.update(new Vector3(1, 0, 0), 0.01);
  assert.equal(trail.line.geometry.drawRange.count, 2);

  trail.update(new Vector3(2, 0, 0), 0.08);
  assert.equal(trail.line.geometry.drawRange.count, 3);

  trail.update(new Vector3(3, 0, 0), 0.01);
  assert.equal(trail.line.geometry.drawRange.count, 3);
});
