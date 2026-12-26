import { test } from "vitest";
import assert from "node:assert/strict";
import { Group, Scene, Vector3 } from "three";
import { createManeuvers } from "../src/maneuvers.ts";
import { createPlane } from "../src/plane.ts";
import { createAircraftShadow, SHADOW_CONFIG } from "../src/shadows.ts";

test("loop and roll keep the shadow model at the same surface height", () => {
  for (const normal of [
    new Vector3(0, 1, 0),
    new Vector3(0, 0, 1),
    new Vector3(1, 0, 0),
  ]) {
    const plane = createPlane();
    plane.group.position.copy(normal).multiplyScalar(10.3);
    plane.group.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), normal);
    const unrelated = new Group();
    unrelated.position.y = 0.12;
    plane.group.add(unrelated);
    const maneuvers = createManeuvers();
    const shadow = createAircraftShadow(new Scene(), plane.group, () => 10);
    const shadowModel = shadow.group.children[0];
    const shadowUnrelated = shadow.group.children[1];
    const position = new Vector3();

    assert.equal(maneuvers.start(), true);
    for (const delta of [0.3, 0.3, 0.5, 0.5, 0.6]) {
      maneuvers.update(delta);
      plane.update(maneuvers, 0.2, 0);
      shadow.update(maneuvers, 0.2, plane.model);
      shadowModel.getWorldPosition(position);
      assert.ok(
        Math.abs(position.length() - (10 + SHADOW_CONFIG.surfaceOffset)) < 1e-8,
      );
      assert.equal(shadowModel.position.z, plane.model.position.z);
      assert.equal(shadowModel.rotation.x, plane.model.rotation.x);
      assert.equal(shadowUnrelated.position.y, unrelated.position.y);
    }

    assert.equal(maneuvers.start(), true);
    maneuvers.update(0.7);
    plane.update(maneuvers, -0.2, 0);
    shadow.update(maneuvers, -0.2, plane.model);
    shadowModel.getWorldPosition(position);
    assert.ok(
      Math.abs(position.length() - (10 + SHADOW_CONFIG.surfaceOffset)) < 1e-8,
    );
    assert.equal(shadowModel.rotation.z, plane.model.rotation.z);
  }
});
