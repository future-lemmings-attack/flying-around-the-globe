// The state of the lights of the cities (KAN-55), without a browser: the only download, the
// failures, and the uniforms of the globe. The picture and the switch are tested by
// e2e/city-lights.e2e.ts. See docs/day-night.md.
import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { RepeatWrapping, Texture } from "three";
import { createCityLights } from "../src/earth/cityLights.ts";
import { createEarthMaterial, setMaps } from "../src/earth/material.ts";

afterEach(() => vi.restoreAllMocks());

const newMaps = () => ({
  ...{ land: new Texture(), ocean: new Texture() },
  ...{ surface: new Texture(), lakes: new Texture() },
});

/** Creates the layer on a globe. Input: the download. */
function setUp(load: () => Promise<{ lights: Texture }>) {
  const material = createEarthMaterial(newMaps(), 1);
  const { cityLightMap, cityLightStrength } = material.uniforms;
  return {
    ...{ material, layer: createCityLights(material, 4, load) },
    map: () => cityLightMap.value as Texture,
    strength: () => cityLightStrength.value as number,
  };
}

test("AC1: nothing is loaded until the lights are switched on", async () => {
  const lights = new Texture();
  const load = vi.fn(async () => ({ lights }));
  const { layer, map, strength } = setUp(load);
  assert.equal(await layer.setEnabled(false), false);
  assert.equal(load.mock.calls.length, 0);
  assert.equal(strength(), 0);
  assert.equal(layer.visible, false);

  const both = [layer.setEnabled(true), layer.setEnabled(true)];
  assert.deepEqual(await Promise.all(both), [true, true]);
  assert.equal(load.mock.calls.length, 1);
  assert.equal(map(), lights);
  assert.equal(strength(), 1);
  assert.equal(layer.visible, true);
  // No seam at the date line.
  assert.equal(lights.wrapS, RepeatWrapping);
  assert.equal(lights.anisotropy, 4);

  await layer.setEnabled(false);
  assert.equal(strength(), 0);
  await layer.setEnabled(true);
  assert.equal(strength(), 1);
  assert.equal(load.mock.calls.length, 1);
});

test("AC4: a failure is told, and the next attempt works", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const load = vi
    .fn(async () => ({ lights: new Texture() }))
    .mockRejectedValueOnce(new Error("missing"));
  const { layer, strength } = setUp(load);
  assert.equal(await layer.setEnabled(true), false);
  assert.equal(strength(), 0);
  assert.equal(layer.visible, false);
  assert.equal(warn.mock.calls.length, 1);
  assert.equal(await layer.setEnabled(true), true);
  assert.equal(strength(), 1);
});

test("AC1: switching off during the download shows nothing", async () => {
  let finish: (map: { lights: Texture }) => void = () => {};
  const load = vi.fn(
    () => new Promise<{ lights: Texture }>((resolve) => (finish = resolve)),
  );
  const { layer, strength } = setUp(load);
  const loading = layer.setEnabled(true);
  await layer.setEnabled(false);
  finish({ lights: new Texture() });
  await loading;
  assert.equal(strength(), 0);
  assert.equal(layer.visible, false);
  await layer.setEnabled(true);
  assert.equal(strength(), 1);
  assert.equal(load.mock.calls.length, 1);
});

test("a change of the quality keeps the lights", async () => {
  const lights = new Texture();
  const { material, layer, map, strength } = setUp(async () => ({ lights }));
  await layer.setEnabled(true);
  setMaps(material, newMaps());
  assert.equal(map(), lights);
  assert.equal(strength(), 1);
});
