// What the Earth package holds beyond the start: the optional levels and the night maps.
// See docs/earth-assets.md.
import assert from "node:assert/strict";
import { test } from "vitest";
import {
  levelFiles,
  NIGHT_FILES,
  parseAvailability,
  tileFiles,
} from "../src/earth/availability.ts";

const halves = ["land", "surface", "lakes"].flatMap((name) => {
  const type = name === "land" ? "webp" : "png";
  return [`16k/${name}-west.${type}`, `16k/${name}-east.${type}`];
});
const eight = ["8k/land.webp", "8k/surface.png", "8k/lakes.png"];
const ocean = "8k/ocean.webp";

/** A manifest that lists the given files, each one 10 bytes long. */
const manifest = (paths: string[], version = "v1.3.0") => ({
  version,
  schemaVersion: 1,
  files: paths.map((path) => ({ path, bytes: 10, sha256: "0" })),
});
const parse = (value: unknown) => parseAvailability(value, "v1.3.0");

test("G-23: the files of every level", () => {
  assert.deepEqual(levelFiles("2k"), [
    ...["2k/land.webp", "2k/ocean.webp", "2k/surface.png", "2k/lakes.png"],
  ]);
  assert.deepEqual(levelFiles("8k"), [
    ...["8k/land.webp", ocean, "8k/surface.png", "8k/lakes.png"],
  ]);
  // West first, in the order of the 8K maps, then the eastern halves.
  assert.deepEqual(levelFiles("16k"), [
    ...["16k/land-west.webp", ocean, "16k/surface-west.png"],
    ...["16k/lakes-west.png", "16k/land-east.webp"],
    ...["16k/surface-east.png", "16k/lakes-east.png"],
  ]);
});

test("G-23: a complete package offers both levels with their sizes", () => {
  const result = parse(
    manifest([...eight, ...halves, ocean, ...NIGHT_FILES, "4k/land.webp"]),
  );
  assert.deepEqual(result.levels, { "8k": 40, "16k": 70 });
  assert.deepEqual([...result.nights], NIGHT_FILES);
});

test("G-23: a level is offered only with all of its files", () => {
  assert.deepEqual(parse(manifest([...eight, ...halves])).levels, {});
  assert.deepEqual(parse(manifest([...halves.slice(1), ocean])).levels, {});
  assert.deepEqual(parse(manifest([...halves, ocean])).levels, { "16k": 70 });
  assert.deepEqual(parse(manifest([...eight, ocean])).levels, { "8k": 40 });
});

test("G-23: an old or wrong manifest offers nothing", () => {
  const old = parse(manifest(["4k/land.webp", "night/lights.jpg"]));
  assert.deepEqual(old.levels, {});
  assert.deepEqual([...old.nights], ["night/lights.jpg"]);
  for (const value of [
    null,
    "text",
    {},
    { version: "v1.3.0", files: "no" },
    { version: "v1.3.0", files: [null, { path: 5 }] },
    manifest([...eight, ocean, ...NIGHT_FILES], "v9.9.9"),
  ]) {
    const result = parse(value);
    assert.deepEqual(result.levels, {}, JSON.stringify(value));
    assert.equal(result.nights.size, 0);
  }
});

/** Every tile file of a level, as the package lists them. */
const tiles = (level: "8k" | "16k") =>
  [0, 1, 2, 3, 4, 5, 6, 7].flatMap((row) =>
    Array.from({ length: 16 }, (_, column) =>
      tileFiles(level, row, column),
    ).flat(),
  );

test("G-24: the files of a tile", () => {
  assert.deepEqual(tileFiles("8k", 0, 15), [
    "terrain-tiles/8k/0-15.bin",
    "terrain-tiles/8k/0-15.webp",
  ]);
});

test("G-24: a level has tiles only if all of them are listed", () => {
  assert.equal(parse(manifest([])).tiles.size, 0);
  assert.equal(parse(null).tiles.size, 0);
  assert.deepEqual(
    [...parse(manifest([...tiles("8k"), ...tiles("16k").slice(1)])).tiles],
    ["8k"],
  );
});
