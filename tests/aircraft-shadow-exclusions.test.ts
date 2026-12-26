import { test } from "vitest";
import assert from "node:assert/strict";
import { BufferGeometry, Mesh, Scene } from "three";
import { createPlane } from "../src/plane.ts";
import { createAircraftShadow } from "../src/shadows.ts";

test("the canopy and propeller remain visible but not in the aircraft shadow", () => {
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  assert.ok("shadowExcludedObjects" in plane);
  assert.ok(Array.isArray(plane.shadowExcludedObjects));
  assert.deepEqual(plane.shadowExcludedObjects, [
    plane.canopy,
    plane.propeller,
  ]);
  const shadow = createAircraftShadow(
    new Scene(),
    plane.group,
    () => 10,
    plane.shadowExcludedObjects,
  );
  assert.equal(plane.canopy.visible, true);
  assert.equal(plane.propeller.visible, true);
  assert.equal(shadow.excludedObjects.length, 2);
  shadow.update();
  assert.ok(shadow.excludedObjects.every((object) => !object.visible));
});

test("the aircraft shadow excludes the vertical fin without losing the rest of the body", () => {
  const plane = createPlane();
  assert.ok("shadowBodyGeometry" in plane);
  assert.ok(plane.shadowBodyGeometry instanceof BufferGeometry);
  const shadowGeometry = plane.shadowBodyGeometry;
  const positions = plane.body.geometry.getAttribute("position");
  const indices = plane.body.geometry.getIndex();
  const shadowPositions = shadowGeometry.getAttribute("position");
  const shadowIndices = shadowGeometry.getIndex();
  assert.ok(indices && shadowIndices);

  const triangleKeys = (geometry: BufferGeometry) => {
    const position = geometry.getAttribute("position");
    const index = geometry.getIndex();
    assert.ok(index);
    const keys = new Set<string>();
    for (let i = 0; i < index.count; i += 3) {
      keys.add(
        [0, 1, 2]
          .map((offset) => {
            const vertex = index.getX(i + offset);
            return `${position.getX(vertex)},${position.getY(vertex)},${position.getZ(vertex)}`;
          })
          .join(";"),
      );
    }
    return keys;
  };
  const original = triangleKeys(plane.body.geometry);
  const retained = triangleKeys(shadowGeometry);
  const removed = [...original].filter((key) => !retained.has(key));
  assert.ok(removed.length > 0);
  assert.equal(retained.size + removed.length, original.size);
  assert.ok(
    removed.every((triangle) =>
      triangle.split(";").every((vertex) => {
        const [x, y, z] = vertex.split(",").map(Number);
        return Math.abs(x) < 0.02 && y >= 0.029 && z < -0.24;
      }),
    ),
  );
  assert.ok(positions.count > shadowPositions.count);

  plane.group.position.set(0, 0, 10.14);
  const shadow = createAircraftShadow(
    new Scene(),
    plane.group,
    () => 10,
    [plane.canopy, plane.propeller],
    new Map([[plane.body, shadowGeometry]]),
  );
  shadow.update();
  assert.ok(shadow.mesh instanceof Mesh);
  assert.equal(shadow.mesh.geometry, shadowGeometry);
  assert.notEqual(plane.body.geometry, shadow.mesh.geometry);
});
