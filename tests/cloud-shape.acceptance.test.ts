import { test } from "vitest";
import assert from "node:assert/strict";
import { Mesh, Scene, ShaderMaterial, Vector3 } from "three";
import { createClouds } from "../src/clouds.ts";
import { dissipateClouds } from "../src/flight.ts";

test("a felhők a bolygó körül jelennek meg, a logikai és renderelt pozíció egyezik", () => {
  const scene = new Scene();
  const system = createClouds(scene, 10, 0.14);

  assert.ok(scene.children.includes(system.mesh));
  assert.ok(system.clouds.length > 0);
  assert.equal(system.mesh.children.length, system.clouds.length);
  system.clouds.forEach((cloud, index) => {
    const mesh = system.mesh.children[index];
    assert.ok(mesh instanceof Mesh);
    assert.ok(mesh.material instanceof ShaderMaterial);
    assert.ok(Math.abs(cloud.position.length() - 1) < 1e-10);
    assert.ok(
      mesh.position.distanceTo(cloud.position.clone().multiplyScalar(10.14)) <
        1e-10,
    );
    assert.equal(cloud.visible, true);
    assert.equal(cloud.drifting, false);
    assert.equal(cloud.opacity, 1);
  });
});

test("a repülő érintése után a felhő sodródik, elhalványul és eltűnik", () => {
  const system = createClouds(new Scene(), 10, 0.14);
  const cloud = system.clouds[0];
  const mesh = system.mesh.children[0];
  assert.ok(mesh instanceof Mesh);
  assert.ok(mesh.material instanceof ShaderMaterial);

  const start = cloud.position.clone();
  const heading = new Vector3(0, 1, 0)
    .addScaledVector(start, -start.y)
    .normalize();
  assert.equal(dissipateClouds(system.clouds, start, 0.000001, heading), true);
  const initialSpeed = cloud.velocity.length();
  assert.ok(initialSpeed > 0);
  assert.equal(cloud.visible, true);
  assert.equal(mesh.visible, true);

  system.update(1, 1);
  assert.ok(cloud.position.distanceTo(start) > 0);
  assert.ok(cloud.velocity.length() < initialSpeed);
  assert.ok(Math.abs(cloud.position.dot(cloud.velocity)) < 1e-10);
  assert.ok(cloud.opacity > 0 && cloud.opacity < 1);
  assert.equal(mesh.material.uniforms.uOpacity.value, cloud.opacity);
  assert.ok(
    mesh.position.distanceTo(cloud.position.clone().multiplyScalar(10.14)) <
      1e-10,
  );
  assert.equal(mesh.visible, true);

  system.update(5, 4);
  assert.equal(cloud.opacity, 0);
  assert.equal(cloud.visible, false);
  assert.equal(mesh.visible, false);
});
