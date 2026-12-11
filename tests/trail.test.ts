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
