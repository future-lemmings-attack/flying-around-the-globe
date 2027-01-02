// The denser terrain of 4K: the swappable surface, the material switch, the moving of what
// stands on the ground, and the controller that downloads and swaps it. See docs/terrain.md.
import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { Scene, Texture, Vector3, type ShaderMaterial } from "three";
import {
  createEarthMaterial,
  setTerrainNormals,
} from "../src/earth/material.ts";
import { createDestination } from "../src/earth/destination.ts";
import { createRiverLayer } from "../src/earth/rivers.ts";
import {
  createSwappableSurface,
  TERRAIN_BLEND_SECONDS,
} from "../src/earth/surface.ts";
import { createTerrainDetail } from "../src/earth/terrainDetail.ts";

const direction = new Vector3(1, 0, 0);
const level10 = () => 10;
const level11 = () => 11;

test("the ground switches at once and the flight moves to it gradually", () => {
  const surface = createSwappableSurface(level10);
  const { surfaceRadius, flightRadius } = surface;
  assert.equal(flightRadius(direction), 10);
  surface.use(level11);
  assert.equal(surfaceRadius(direction), 11);
  assert.ok(Math.abs(flightRadius(direction) - 10) < 1e-9);
  let previous = flightRadius(direction);
  for (let time = 0; time < TERRAIN_BLEND_SECONDS; time += 0.1) {
    surface.update(0.1);
    const now = flightRadius(direction);
    assert.ok(now >= previous && now - previous < 0.06, `${previous} ${now}`);
    previous = now;
  }
  assert.ok(Math.abs(previous - 11) < 1e-9);
});

test("a swap back in the middle of the change does not jump", () => {
  const surface = createSwappableSurface(level10);
  surface.use(level11);
  surface.update(TERRAIN_BLEND_SECONDS / 2);
  const middle = surface.flightRadius(direction);
  surface.use(undefined);
  assert.equal(surface.surfaceRadius(direction), 10);
  assert.ok(Math.abs(surface.flightRadius(direction) - middle) < 1e-9);
  surface.update(TERRAIN_BLEND_SECONDS);
  assert.ok(Math.abs(surface.flightRadius(direction) - 10) < 1e-9);
});

test("the material lights with the mesh until it gets a normal map", () => {
  const map = () => new Texture();
  const material: ShaderMaterial = createEarthMaterial(
    { land: map(), ocean: map(), surface: map(), lakes: map() },
    1,
  );
  const { uniforms } = material;
  assert.equal(uniforms.terrainNormalStrength.value, 0);
  const normals = new Texture();
  setTerrainNormals(material, normals);
  assert.equal(uniforms.terrainNormalMap.value, normals);
  assert.equal(uniforms.terrainNormalStrength.value, 1);
  setTerrainNormals(material, undefined);
  assert.equal(uniforms.terrainNormalStrength.value, 0);
  assert.notEqual(uniforms.terrainNormalMap.value, normals);
});

test("the pin and the rivers move to a new ground", async () => {
  let ground = 10;
  const surfaceRadius = () => ground;
  const destination = createDestination(new Scene(), surfaceRadius);
  destination.setCities([{ id: "a", name: "A", lat: 0, lon: 0 } as never]);
  destination.select("a");
  const rivers = createRiverLayer(
    async () => [
      {
        id: "r",
        name: null,
        width: 1,
        coordinates: [
          [0, 0],
          [1, 0],
        ],
      },
    ],
    surfaceRadius,
  );
  await rivers.setEnabled(true);
  const points = rivers.lines[0].points.length;
  const mesh = rivers.group.children[0];

  ground = 11;
  destination.refresh();
  rivers.refresh(true);
  assert.ok(Math.abs(destination.pin.position.length() - 11) < 1e-9);
  const [line] = rivers.lines;
  assert.ok(
    Math.abs(new Vector3().fromArray(line.points).length() - 11) < 1e-5,
  );
  // The detail mesh has half as wide cells, so the line needs more points.
  assert.ok(line.points.length > points);
  assert.equal(rivers.group.children.length, 1);
  assert.notEqual(rivers.group.children[0], mesh);
});

/** A controller with downloads that the test finishes by hand. */
function controller() {
  const downloads: {
    signal: AbortSignal;
    finish: () => void;
    fail: () => void;
    disposed: () => boolean;
  }[] = [];
  const events: string[] = [];
  const owner = new AbortController();
  const detail = createTerrainDetail({
    load: ({ signal }) =>
      new Promise((resolve, reject) => {
        let disposed = false;
        downloads.push({
          signal: signal!,
          fail: () => reject(new Error("404")),
          finish: () =>
            resolve({
              samples: new Uint16Array(1),
              normals: new Texture(),
              dispose: () => (disposed = true),
            }),
          disposed: () => disposed,
        });
        signal!.addEventListener("abort", () => reject(signal!.reason));
      }),
    upload: async () => {},
    apply: () => events.push("apply"),
    restore: () => events.push("restore"),
    signal: owner.signal,
  });
  return { detail, downloads, events, owner };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("G-23: 8K and 16K keep the detail of 4K without loading it again", async () => {
  const { detail, downloads, events } = controller();
  detail.setLevel("8k");
  downloads[0].finish();
  await settle();
  detail.setLevel("16k");
  detail.setLevel("4k");
  assert.equal(downloads.length, 1);
  assert.deepEqual(events, ["apply"]);
  detail.setLevel("2k");
  assert.deepEqual(events, ["apply", "restore"]);
});

test("only 4K downloads the detail, and leaving it restores the base", async () => {
  const { detail, downloads, events } = controller();
  detail.setLevel("1k");
  detail.setLevel("2k");
  assert.equal(downloads.length, 0);
  detail.setLevel("4k");
  detail.setLevel("4k");
  assert.equal(downloads.length, 1);
  downloads[0].finish();
  await settle();
  assert.deepEqual(events, ["apply"]);
  assert.equal(detail.state, "on");
  detail.setLevel("2k");
  assert.deepEqual(events, ["apply", "restore"]);
  assert.ok(downloads[0].disposed());
  detail.setLevel("4k");
  assert.equal(downloads.length, 2);
});

test("leaving 4K cancels the download and a late result is discarded", async () => {
  const { detail, downloads, events } = controller();
  detail.setLevel("4k");
  downloads[0].finish();
  detail.setLevel("2k");
  await settle();
  assert.ok(downloads[0].signal.aborted);
  assert.ok(downloads[0].disposed());
  assert.deepEqual(events, []);
  assert.equal(detail.state, "off");
});

test("a failed download keeps the base and is retried on the next 4K", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const { detail, downloads, events, owner } = controller();
  detail.setLevel("4k");
  downloads[0].fail();
  await settle();
  assert.equal(detail.state, "failed");
  assert.deepEqual(events, []);
  detail.setLevel("2k");
  detail.setLevel("4k");
  assert.equal(downloads.length, 2);
  owner.abort();
  assert.ok(downloads[1].signal.aborted);
  vi.restoreAllMocks();
});
