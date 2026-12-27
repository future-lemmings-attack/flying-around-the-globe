import { test } from "vitest";
import assert from "node:assert/strict";
import { Group, Mesh, Scene, Vector3 } from "three";
import { createClouds } from "../src/clouds.ts";
import { createPlane } from "../src/plane.ts";
import { createAircraftShadow } from "../src/shadows.ts";

test("all aircraft shadow parts render before clouds without changing the aircraft", () => {
  const scene = new Scene();
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  const clouds = createClouds(scene, 10, 0.14, new Vector3(0, 0, 1));
  const shadow = createAircraftShadow(scene, plane.group, () => 10);
  const cloudOrder = clouds.meshes[0].renderOrder;
  const shadowMeshes: Mesh[] = [];

  shadow.group.traverse((object) => {
    if (object instanceof Mesh) shadowMeshes.push(object);
  });
  assert.equal(shadowMeshes.length, 3);
  for (const mesh of shadowMeshes) assert.ok(mesh.renderOrder < cloudOrder);
  shadow.update();
  for (const mesh of shadowMeshes) assert.ok(mesh.renderOrder < cloudOrder);
  assert.equal(plane.canopy.renderOrder, 3);
  assert.equal(plane.propeller.renderOrder, 4);
});

test("the fallback shadow also renders before clouds", () => {
  const scene = new Scene();
  const clouds = createClouds(scene, 10, 0.14, new Vector3(0, 0, 1));
  const shadow = createAircraftShadow(scene, new Group(), () => 10);
  assert.ok(shadow.mesh.renderOrder < clouds.meshes[0].renderOrder);
});
