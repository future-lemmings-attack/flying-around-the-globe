import { test, vi } from "vitest";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { createFlight, latLonToVector } from "../src/flight.ts";
import { createCompass } from "../src/compass.ts";

// Minden "three"-ből importált Vector3 példányosítást megszámol.
const counter = vi.hoisted(() => ({ vectors: 0 }));
vi.mock("three", async (importOriginal) => {
  const three = await importOriginal<typeof import("three")>();
  class CountingVector3 extends three.Vector3 {
    constructor(x?: number, y?: number, z?: number) {
      super(x, y, z);
      counter.vectors++;
    }
  }
  return { ...three, Vector3: CountingVector3 };
});

test("AC21: a compass.update() nem foglal új Vector3-at", () => {
  const flight = createFlight(latLonToVector(0.3, 0.4), new Vector3(0, 1, 0));
  const compass = createCompass({ style: { transform: "" } });
  compass.update(flight, 0);
  counter.vectors = 0;
  for (let i = 0; i < 100; i++) compass.update(flight, 1 / 60);
  assert.equal(counter.vectors, 0);
});
