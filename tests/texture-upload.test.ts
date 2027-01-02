// The copy of a map to the graphics card, which has to notice a full or lost card.
import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { Texture, type WebGLRenderer } from "three";
import { createUpload } from "../src/earth/textureUpload.ts";

afterEach(() => vi.unstubAllGlobals());

/** A renderer whose graphics card answers with the given error and state. */
function setUp({ error = 0, lost = false } = {}) {
  vi.stubGlobal("window", {
    requestAnimationFrame: (callback: () => void) => queueMicrotask(callback),
  });
  const errors = [1281, error];
  const context = {
    OUT_OF_MEMORY: 1285,
    getError: () => errors.shift() ?? 0,
    isContextLost: () => lost,
  };
  const initTexture = vi.fn();
  const renderer = { getContext: () => context, initTexture };
  return {
    upload: createUpload(renderer as unknown as WebGLRenderer),
    initTexture,
  };
}

test("G-23: a map is copied, and an older error does not count", async () => {
  const { upload, initTexture } = setUp();
  const map = new Texture();
  await upload(map);
  assert.deepEqual(initTexture.mock.calls, [[map]]);
});

test("G-23: a full or lost graphics card rejects the upload", async () => {
  await assert.rejects(
    setUp({ error: 1285 }).upload(new Texture()),
    /graphics memory/,
  );
  await assert.rejects(
    setUp({ lost: true }).upload(new Texture()),
    /context is lost/,
  );
});
