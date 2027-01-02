// The replacement of the four maps during the flight, without a browser. The panel and the
// picture are checked by e2e/quality-switch.e2e.ts. See docs/graphics-quality.md.
import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { ClampToEdgeWrapping, RepeatWrapping, Texture } from "three";
import type { EarthLoadOptions, EarthResolution } from "../src/earth/assets.ts";
import { createEarthMaterial } from "../src/earth/material.ts";
import { createQualitySwitch } from "../src/earth/qualitySwitch.ts";

const names = ["land", "ocean", "surface", "lakes"] as const;

/** Returns four maps named after their level, whose dispose() can be watched. */
const newMaps = (level: string) => {
  const [land, ocean, surface, lakes] = names.map((name) =>
    Object.assign(new Texture(), { name: `${level}/${name}` }),
  );
  return { land, ocean, surface, lakes, dispose: vi.fn() };
};
type Maps = ReturnType<typeof newMaps>;

/** A download that the test finishes; it stops when its signal is aborted. */
interface FakeLoad {
  level: EarthResolution;
  options: EarthLoadOptions;
  maps: Maps;
  succeed: () => void;
  fail: (cause: Error) => void;
}

/** Creates a switch that starts at 1K. The uploads wait only if the test wants it. */
function setUp(
  upload: (map: Texture) => Promise<void> = async () => {},
  onChanged?: (level: EarthResolution) => void,
) {
  const first = newMaps("1k");
  const material = createEarthMaterial(first, 4);
  const loads: FakeLoad[] = [];
  const failure = new AbortController();
  const quality = createQualitySwitch({
    ...{
      material,
      maps: first,
      resolution: "1k",
      anisotropy: 4,
      upload,
      onChanged,
    },
    signal: failure.signal,
    load: (level, options) =>
      new Promise((resolve, reject) => {
        const maps = newMaps(level);
        options.signal?.addEventListener("abort", () =>
          reject(options.signal?.reason),
        );
        loads.push({
          ...{ level, options, maps, fail: reject },
          succeed: () => resolve(maps),
        });
      }),
  });
  /** The names of the maps that the globe is drawn from. */
  const drawn = () =>
    names.map(
      (name) => (material.uniforms[`${name}Map`].value as Texture).name,
    );
  return { quality, material, first, loads, failure, drawn };
}
const all = (level: string) => names.map((name) => `${level}/${name}`);

test("AC3, AC5: the four maps change in one step, then the old ones are freed", async () => {
  const seen: string[][] = [];
  const freed: number[] = [];
  const uploaded: Texture[] = [];
  const game = setUp(async (map) => {
    uploaded.push(map);
    seen.push(game.drawn());
    freed.push(game.first.dispose.mock.calls.length);
  });
  const change = game.quality.change("4k");
  assert.deepEqual(game.drawn(), all("1k"));
  game.loads[0].succeed();
  assert.equal(await change, "changed");

  // The old set was complete and in the memory during every upload.
  assert.deepEqual(freed, [0, 0, 0, 0]);
  assert.deepEqual(seen, Array(4).fill(all("1k")));
  assert.deepEqual(game.drawn(), all("4k"));
  assert.equal(game.quality.resolution, "4k");
  assert.equal(game.first.dispose.mock.calls.length, 1);
  assert.equal(game.loads[0].maps.dispose.mock.calls.length, 0);
  // The new maps have the same settings as those of the start.
  assert.equal(uploaded.length, 4);
  for (const map of uploaded) {
    assert.equal(map.wrapS, RepeatWrapping);
    assert.equal(map.anisotropy, 4);
  }

  // The next change frees this set too, but the first one not again.
  const back = game.quality.change("1k");
  game.loads[1].succeed();
  await back;
  assert.equal(game.loads[0].maps.dispose.mock.calls.length, 1);
  assert.equal(game.first.dispose.mock.calls.length, 1);
});

test("AC4: the uniforms of the water are not touched", async () => {
  const { quality, material, loads } = setUp();
  const water = Object.entries(material.uniforms).filter(
    ([name]) => !names.some((map) => name === `${map}Map`),
  );
  const before = water.map(([, { value }]) => value);
  const change = quality.change("2k");
  loads[0].succeed();
  await change;
  water.forEach(([name, { value }], i) => assert.equal(value, before[i], name));
});

test("AC6: a failed download keeps the old maps, and it can be repeated", async () => {
  const { quality, first, loads, drawn } = setUp();
  const failed = quality.change("2k");
  const cause = new Error("lakes.png");
  loads[0].fail(cause);
  await assert.rejects(failed, cause);
  assert.deepEqual(drawn(), all("1k"));
  assert.equal(quality.resolution, "1k");
  assert.equal(first.dispose.mock.calls.length, 0);

  const again = quality.change("2k");
  loads[1].succeed();
  assert.equal(await again, "changed");
  assert.deepEqual(drawn(), all("2k"));
});

test("AC7: a failure of the graphics card frees the new set", async () => {
  let uploads = 0;
  const { quality, first, loads, drawn } = setUp(async () => {
    if (++uploads === 3) throw new Error("out of memory");
  });
  const change = quality.change("4k");
  loads[0].succeed();
  await assert.rejects(change, /out of memory/);
  assert.equal(loads[0].maps.dispose.mock.calls.length, 1);
  assert.equal(first.dispose.mock.calls.length, 0);
  assert.deepEqual(drawn(), all("1k"));
});

test("AC8: a new choice stops the previous one, also during the upload", async () => {
  let release = () => {};
  const { quality, first, loads, drawn } = setUp(
    () => new Promise((resolve) => (release = resolve)),
  );
  // Stopped during the download.
  const one = quality.change("4k");
  const two = quality.change("2k");
  assert.equal(await one, "cancelled");
  assert.equal(loads[0].options.signal?.aborted, true);
  // Stopped after the download, by choosing the current level.
  loads[1].succeed();
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(await quality.change("1k"), "cancelled");
  release();
  assert.equal(await two, "cancelled");
  assert.equal(loads[1].maps.dispose.mock.calls.length, 1);
  assert.equal(first.dispose.mock.calls.length, 0);
  assert.deepEqual(drawn(), all("1k"));
  assert.equal(loads.length, 2);
});

test("a stopped game starts no download and stops the running one", async () => {
  const { quality, loads, failure } = setUp();
  const change = quality.change("2k");
  failure.abort();
  assert.equal(await change, "cancelled");
  assert.equal(await quality.change("4k"), "cancelled");
  assert.equal(loads.length, 1);
});

test("G-21: every finished change is reported, a failed one is not", async () => {
  const levels: EarthResolution[] = [];
  const { quality, loads } = setUp(undefined, (level) => levels.push(level));
  const up = quality.change("4k");
  loads[0].succeed();
  await up;
  const down = quality.change("2k");
  loads[1].fail(new Error("offline"));
  await assert.rejects(down);
  assert.deepEqual(levels, ["4k"]);
});

/** A switch whose maps follow the real loader: 16K has halves, and an ocean can be held. */
function setUpHigh() {
  const disposed: string[] = [];
  const requests: { level: string; ocean?: Texture }[] = [];
  const uploads: string[] = [];
  let fail = false;
  const create = (level: EarthResolution, held?: Texture) => {
    const map = (name: string) => {
      const texture = Object.assign(new Texture(), {
        name: `${level}/${name}`,
      });
      texture.addEventListener("dispose", () => disposed.push(texture.name));
      return texture;
    };
    const maps = {
      ...{ land: map("land"), ocean: held ?? map("ocean") },
      ...{ surface: map("surface"), lakes: map("lakes") },
      ...(level === "16k" && {
        landEast: map("landEast"),
        surfaceEast: map("surfaceEast"),
        lakesEast: map("lakesEast"),
      }),
    };
    return {
      ...maps,
      dispose: (keep?: Texture) =>
        Object.values(maps)
          .filter((texture) => texture !== keep)
          .forEach((texture) => texture.dispose()),
    };
  };
  const first = create("4k");
  const material = createEarthMaterial(first, 4);
  const quality = createQualitySwitch({
    ...{ material, maps: first, resolution: "4k", anisotropy: 4 },
    signal: new AbortController().signal,
    upload: async (map) => {
      if (fail) throw new Error("out of memory");
      uploads.push(map.name);
    },
    load: async (level, { ocean }) => {
      requests.push({ level, ocean });
      return create(level, ocean);
    },
  });
  return {
    ...{ material, quality, disposed, requests, uploads },
    failUploads: () => (fail = true),
    texture: (name: string) => material.uniforms[name].value as Texture,
  };
}

test("G-23: 8K and 16K share the ocean, and every other old map is freed once", async () => {
  const game = setUpHigh();
  await game.quality.change("8k");
  assert.equal(game.requests[0].ocean, undefined);
  const ocean = game.texture("oceanMap");
  game.disposed.length = 0;

  await game.quality.change("16k");
  assert.equal(game.requests[1].ocean, ocean);
  assert.equal(game.texture("oceanMap"), ocean);
  assert.deepEqual(game.disposed, ["8k/land", "8k/surface", "8k/lakes"]);

  game.disposed.length = 0;
  await game.quality.change("4k");
  assert.equal(game.requests[2].ocean, undefined);
  assert.equal(game.disposed.length, 7);
  assert.ok(game.disposed.includes("8k/ocean"));
});

test("G-23: 16K uploads all halves and switches the shader to them", async () => {
  const game = setUpHigh();
  const { uniforms } = game.material;
  assert.equal(uniforms.splitMaps.value, false);
  await game.quality.change("16k");
  assert.equal(game.uploads.length, 7);
  assert.equal(uniforms.splitMaps.value, true);
  for (const name of ["land", "surface", "lakes"]) {
    const west = game.texture(`${name}Map`);
    const east = game.texture(`${name}MapEast`);
    assert.equal(east.name, `16k/${name}East`);
    // A half must not repeat into its own other edge.
    assert.equal(west.wrapS, ClampToEdgeWrapping);
    assert.equal(east.wrapS, ClampToEdgeWrapping);
    assert.equal(east.anisotropy, 4);
  }
  assert.equal(game.texture("oceanMap").wrapS, RepeatWrapping);

  await game.quality.change("4k");
  assert.equal(uniforms.splitMaps.value, false);
  assert.equal(game.texture("landMap").wrapS, RepeatWrapping);
  assert.doesNotMatch(game.texture("landMapEast").name, /16k/);
});

test("G-23: a failed change keeps the old maps and the shared ocean", async () => {
  const game = setUpHigh();
  await game.quality.change("8k");
  game.disposed.length = 0;
  game.failUploads();
  await assert.rejects(game.quality.change("16k"), /out of memory/);
  assert.equal(game.quality.resolution, "8k");
  assert.ok(game.disposed.length === 6, String(game.disposed));
  assert.ok(game.disposed.every((name) => name.startsWith("16k/")));
});

test("G-23: the level that is being loaded is known until it ends", async () => {
  const game = setUp();
  assert.equal(game.quality.pending, undefined);
  const change = game.quality.change("4k");
  assert.equal(game.quality.pending, "4k");
  game.loads[0].succeed();
  await change;
  assert.equal(game.quality.pending, undefined);
});
