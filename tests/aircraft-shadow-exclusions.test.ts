import { test } from "vitest";
import assert from "node:assert/strict";
import { Scene } from "three";
import { createPlane } from "../src/plane.ts";
import { createAircraftShadow } from "../src/shadows.ts";

test("explicitly excluded parts remain visible on the aircraft", () => {
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 10, [
    plane.canopy,
    plane.propeller,
  ]);
  assert.equal(plane.canopy.visible, true);
  assert.equal(plane.propeller.visible, true);
  assert.equal(shadow.excludedObjects.length, 2);
  shadow.update();
  assert.ok(shadow.excludedObjects.every((object) => !object.visible));
});
