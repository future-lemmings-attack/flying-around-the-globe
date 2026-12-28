// The waves of the ocean: their speed, the start of the effect and the static water. The
// picture is checked by e2e/ocean.e2e.ts. See docs/ocean.md.
import assert from "node:assert/strict";
import { test } from "vitest";
import { RepeatWrapping, Texture, type Vector2 } from "three";
import { createEarthMaterial } from "../src/earth/material.ts";
import { FADE_IN, WAVES, createOcean } from "../src/earth/ocean.ts";

const newMaterial = () => {
  const [land, ocean, surface, lakes] = Array.from(
    { length: 4 },
    () => new Texture(),
  );
  return createEarthMaterial({ land, ocean, surface, lakes }, 1);
};
const newWaves = () => ({ waveA: new Texture(), waveB: new Texture() });

test("AC2: the two layers move with different speeds and directions", () => {
  const material = newMaterial();
  const ocean = createOcean(material);
  ocean.setWaves(newWaves());
  const offsets = ["waveOffsetA", "waveOffsetB"].map(
    (name) => material.uniforms[name].value as Vector2,
  );
  const before = offsets.map((offset) => offset.clone());
  ocean.update(0.5);
  /** The way of each layer in scene units per second. */
  const [a, b] = offsets.map((offset, i) =>
    offset
      .clone()
      .sub(before[i])
      .multiplyScalar([WAVES.a, WAVES.b][i].size / 0.5),
  );
  const [slow, fast] = [a.length(), b.length()].sort((x, y) => x - y);
  assert.ok(slow > 0);
  assert.ok(fast >= slow * 1.2, `${slow} ${fast}`);
  assert.ok(Math.abs(a.clone().normalize().dot(b.clone().normalize())) < 0.95);
});

test("AC2: the offsets stay small in a long flight and do not jump", () => {
  const material = newMaterial();
  const ocean = createOcean(material);
  ocean.setWaves(newWaves());
  const offset = material.uniforms.waveOffsetA.value as Vector2;
  for (let i = 0; i < 3000; i++) {
    const before = offset.clone();
    ocean.update(0.5);
    for (const axis of ["x", "y"] as const) {
      assert.ok(Math.abs(offset[axis]) < 1);
      // A whole tile is not visible, because the texture repeats.
      const step = Math.abs(offset[axis] - before[axis]);
      assert.ok(Math.min(step, 1 - step) < 0.1, `${step}`);
    }
  }
  assert.equal(ocean.time, 1500);
});

test("AC4, AC5: without the textures the water is static", () => {
  const material = newMaterial();
  const ocean = createOcean(material);
  for (let i = 0; i < 100; i++) ocean.update(0.05);
  assert.equal(ocean.time, 0);
  assert.equal(material.uniforms.waveStrength.value, 0);
  // The shader always has a texture to read.
  assert.ok(material.uniforms.waveMapA.value instanceof Texture);
  assert.ok(material.uniforms.waveMapB.value instanceof Texture);
});

test("AC5: the waves appear gradually in two seconds", () => {
  const material = newMaterial();
  const ocean = createOcean(material);
  const waves = newWaves();
  ocean.setWaves(waves);
  assert.equal(FADE_IN, 2);
  assert.equal(material.uniforms.waveMapA.value, waves.waveA);
  assert.equal(material.uniforms.waveMapB.value, waves.waveB);
  for (const { wrapS, wrapT } of Object.values(waves))
    assert.deepEqual([wrapS, wrapT], [RepeatWrapping, RepeatWrapping]);
  const strength = () => material.uniforms.waveStrength.value as number;
  assert.equal(strength(), 0);
  let previous = 0;
  for (let i = 0; i < 20; i++) {
    ocean.update(0.1);
    assert.ok(strength() > previous && strength() - previous < 0.1);
    previous = strength();
  }
  assert.ok(Math.abs(strength() - 1) < 1e-9);
  ocean.update(5);
  assert.equal(strength(), 1);
});

// --- KAN-41: the foam ---

test("KAN-41 AC3: the foam appears gradually in two seconds and moves", () => {
  const material = newMaterial();
  const ocean = createOcean(material);
  const noise = new Texture();
  ocean.update(5);
  assert.equal(ocean.foamTime, 0);
  assert.equal(material.uniforms.foamStrength.value, 0);
  ocean.setNoise(noise);
  assert.equal(material.uniforms.noiseMap.value, noise);
  assert.deepEqual(
    [noise.wrapS, noise.wrapT],
    [RepeatWrapping, RepeatWrapping],
  );
  assert.equal(material.uniforms.foamStrength.value, 0);
  ocean.update(1);
  assert.equal(material.uniforms.foamStrength.value, 0.5);
  const offset = material.uniforms.foamOffset.value as Vector2;
  assert.ok(offset.length() > 0);
  ocean.update(1);
  assert.equal(material.uniforms.foamStrength.value, 1);
  ocean.update(5000);
  assert.equal(material.uniforms.foamStrength.value, 1);
  assert.ok(Math.abs(offset.x) < 1 && Math.abs(offset.y) < 1);
});

test("KAN-41 AC4: the foam and the waves do not need each other", () => {
  const foamOnly = createOcean(newMaterial());
  foamOnly.setNoise(new Texture());
  foamOnly.update(1);
  assert.deepEqual([foamOnly.time, foamOnly.foamTime], [0, 1]);
  const wavesOnly = createOcean(newMaterial());
  wavesOnly.setWaves(newWaves());
  wavesOnly.update(1);
  assert.deepEqual([wavesOnly.time, wavesOnly.foamTime], [1, 0]);
});
