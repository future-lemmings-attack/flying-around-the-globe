// Copies maps to the graphics card during the flight, so that a change of level is fast and a
// full graphics card is noticed before the old maps are freed. See docs/graphics-quality.md.
import type { Texture, WebGLRenderer } from "three";

/**
 * Creates the upload function of the game.
 * Input: the renderer.
 * Returns a function that copies one map in its own frame, so the flight does not stop for
 * all of them together. WebGL does not throw when its memory is full, so the function asks
 * for the error and rejects; the caller then keeps the old maps.
 */
export function createUpload(renderer: WebGLRenderer) {
  return async (map: Texture): Promise<void> => {
    await new Promise((resolve) => window.requestAnimationFrame(resolve));
    const context = renderer.getContext();
    // An older error must not be taken for the one of this map.
    context.getError();
    renderer.initTexture(map);
    if (context.isContextLost()) throw new Error("The WebGL context is lost.");
    if (context.getError() === context.OUT_OF_MEMORY)
      throw new Error("There is not enough graphics memory.");
  };
}
