// The controller of the terrain tiles: which ones it downloads, how they appear and leave,
// and what happens on failures. See docs/terrain.md.
import assert from "node:assert/strict";
import { ShaderMaterial, Texture, Vector3 } from "three";
import { test, vi } from "vitest";
import { RADIUS } from "../src/scale.ts";
import {
  createTerrainTiles,
  TILE_BLEND_SECONDS,
  tileLevelFor,
} from "../src/earth/terrainTiles.ts";
import {
  MAX_TILES,
  TILE_CELLS,
  tileKey,
  type TileLevel,
} from "../src/earth/tiles.ts";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A loader whose downloads the test finishes, and the controller over it. */
function setup() {
  const requests: {
    level: TileLevel;
    key: number;
    signal: AbortSignal;
    finish: () => void;
    fail: () => void;
  }[] = [];
  const disposed: number[] = [];
  const uploads: Texture[] = [];
  const stop = new AbortController();
  const tiles = createTerrainTiles({
    load: (level, row, column, { signal }) =>
      new Promise((resolve, reject) => {
        const key = tileKey({ row, column });
        const side = TILE_CELLS[level] + 1;
        const finish = () =>
          resolve({
            samples: new Uint16Array(side * side),
            normals: new Texture(),
            dispose: () => disposed.push(key),
          });
        const fail = () => reject(new Error("missing"));
        signal!.addEventListener("abort", () => reject(signal!.reason));
        requests.push({ level, key, signal: signal!, finish, fail });
      }),
    upload: async (map) => void uploads.push(map),
    ground: () => RADIUS,
    material: new ShaderMaterial(),
    signal: stop.signal,
  });
  // Over the equator, heading north.
  const flight = {
    position: new Vector3(1, 0, 0),
    heading: new Vector3(0, 1, 0),
  };
  const update = (level: TileLevel | undefined, delta = 0.1) =>
    tiles.update(level, flight, delta);
  /** Finishes every download and upload until nothing is waiting. */
  const loadAll = async (level: TileLevel) => {
    let finished = 0;
    for (let i = 0; i < 40; i++) {
      // Every download is finished once: its arrays are large.
      for (; finished < requests.length; finished++)
        requests[finished].finish();
      await settle();
      update(level, 0);
      await settle();
    }
  };
  const open = () => requests.filter(({ signal }) => !signal.aborted);
  return { tiles, requests, disposed, uploads, update, loadAll, open, flight };
}

test("G-24: tiles need 8K or 16K, the High terrain and a complete package", () => {
  const both = new Set<TileLevel>(["8k", "16k"]);
  assert.equal(tileLevelFor("8k", true, both), "8k");
  assert.equal(tileLevelFor("16k", true, both), "16k");
  assert.equal(tileLevelFor("4k", true, both), undefined);
  assert.equal(tileLevelFor("16k", false, both), undefined);
  assert.equal(tileLevelFor("16k", true, new Set(["8k"])), undefined);
});

test("G-24: no tile is requested without a level", async () => {
  const { update, requests } = setup();
  for (let i = 0; i < 5; i++) update(undefined);
  await settle();
  assert.equal(requests.length, 0);
});

test("G-24: at most two downloads and one upload at a time", async () => {
  const { update, requests, uploads, tiles } = setup();
  update("8k");
  update("8k");
  assert.equal(requests.length, 2);
  assert.equal(tiles.state.loading, 2);
  requests.forEach((request) => request.finish());
  await settle();
  update("8k");
  assert.equal(uploads.length, 1);
});

test("G-24: a tile blends in, and out before it is freed", async () => {
  const { update, loadAll, tiles, disposed } = setup();
  update("8k");
  await loadAll("8k");
  const resident = tiles.state.resident;
  assert.ok(resident >= 6 && resident <= 16, `${resident}`);
  assert.equal(tiles.covered.size, resident);
  assert.equal(tiles.group.children.length, resident);
  assert.ok(tiles.blends().every((blend) => blend === 0));
  update("8k", TILE_BLEND_SECONDS / 2);
  assert.ok(tiles.blends().every((blend) => blend === 0.5));
  const changed = update("8k", TILE_BLEND_SECONDS);
  assert.equal(changed.size, resident);
  assert.equal(update("8k").size, 0);
  // Leaving: the tiles fade out first.
  update(undefined, TILE_BLEND_SECONDS / 2);
  assert.deepEqual(disposed, []);
  update(undefined, TILE_BLEND_SECONDS);
  assert.equal(disposed.length, resident);
  assert.equal(tiles.state.resident, 0);
  assert.equal(tiles.covered.size, 0);
  assert.equal(tiles.group.children.length, 0);
});

test("G-24: leaving cancels the downloads", () => {
  const { update, requests } = setup();
  update("16k");
  update(undefined);
  assert.ok(requests.every(({ signal }) => signal.aborted));
});

test("G-24: a failed tile is tried again later, less and less often", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const { update, requests, tiles } = setup();
  update("8k");
  const { key, fail } = requests[0];
  fail();
  await settle();
  const tries = () => requests.filter((request) => request.key === key).length;
  /** Lets time pass while the other downloads go on waiting. */
  const wait = async (seconds: number) => {
    for (const request of requests) if (request.key !== key) request.finish();
    await settle();
    update("8k", seconds);
    await settle();
  };
  let expected = 1;
  for (const delay of [30, 60, 120, 240, 300, 300]) {
    await wait(delay - 1);
    for (let i = 0; i < 30; i++) await wait(0);
    assert.equal(tries(), expected, `before ${delay}`);
    await wait(1.01);
    for (let i = 0; i < 30; i++) await wait(0);
    assert.equal(tries(), ++expected, `after ${delay}`);
    requests
      .filter((request) => request.key === key)
      .at(-1)!
      .fail();
    await settle();
  }
  assert.equal(tiles.covered.has(key), false);
  vi.restoreAllMocks();
});

test("G-24: a change of level keeps the old tiles until the new ones are there", async () => {
  const { update, loadAll, tiles, disposed, requests } = setup();
  update("8k");
  await loadAll("8k");
  update("8k", TILE_BLEND_SECONDS);
  const resident = tiles.state.resident;
  requests.splice(0);
  update("16k");
  update("16k", TILE_BLEND_SECONDS);
  assert.equal(tiles.state.resident, resident);
  assert.deepEqual(disposed, []);
  assert.ok(tiles.blends().every((blend) => blend === 1));
  for (let i = 0; i < 20; i++) {
    await loadAll("16k");
    update("16k", TILE_BLEND_SECONDS);
  }
  assert.equal(disposed.length, resident);
  assert.equal(tiles.state.resident, resident);
  assert.ok(requests.every(({ level }) => level === "16k"));
});

test("G-24: reset frees everything at once", async () => {
  const { update, loadAll, tiles, disposed } = setup();
  update("8k");
  await loadAll("8k");
  const resident = tiles.state.resident;
  tiles.reset();
  assert.equal(disposed.length, resident);
  assert.equal(tiles.state.resident, 0);
  assert.equal(tiles.covered.size, 0);
});

test("G-24: never more tiles than the limit, also while others fade out", async () => {
  const { update, loadAll, tiles, flight } = setup();
  let most = 0;
  // North from the equator over the pole, where many tiles come and go.
  for (let lat = 0; lat <= 110; lat += 10) {
    const angle = (lat * Math.PI) / 180;
    flight.position.set(Math.cos(angle), Math.sin(angle), 0);
    flight.heading.set(-Math.sin(angle), Math.cos(angle), 0);
    update("8k", 0.1);
    await loadAll("8k");
    most = Math.max(most, tiles.state.resident);
  }
  assert.ok(most <= MAX_TILES, `${most}`);
  // The limit does not stop the new tiles for good.
  for (let i = 0; i < 5; i++) {
    update("8k", TILE_BLEND_SECONDS);
    await loadAll("8k");
  }
  assert.ok(tiles.state.resident > 8, `${tiles.state.resident}`);
});
