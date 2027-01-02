// Which map of the city lights belongs to a level. See docs/day-night.md.
import assert from "node:assert/strict";
import { test } from "vitest";
import { NIGHT_FILES } from "../src/earth/availability.ts";
import { nightFile } from "../src/earth/nightLevel.ts";

const all = new Set(NIGHT_FILES);
const [small, middle, large] = NIGHT_FILES;

test("G-23: every level has its night map", () => {
  assert.deepEqual(
    (["1k", "2k", "4k", "8k", "16k"] as const).map((level) =>
      nightFile(level, all, 16384),
    ),
    [small, small, middle, large, large],
  );
});

test("G-23: a missing or too large map falls back to a smaller one", () => {
  assert.equal(nightFile("16k", all, 8192), middle);
  assert.equal(nightFile("8k", all, 4096), small);
  assert.equal(nightFile("8k", new Set([small, middle]), 16384), middle);
  assert.equal(nightFile("4k", new Set(), 16384), small);
});
