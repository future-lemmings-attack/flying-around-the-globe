// Counts everything that a running game keeps on the graphics card. Used by the benchmark
// page and by e2e/flight-report.e2e.ts. See docs/performance.md.
import type { Camera, Object3D, WebGLRenderer } from "three";
import type { Resources } from "./results.ts";

/**
 * Counts the textures and the geometries of the game. An object gets to the graphics card
 * only when it is first visible, which depends on the moment. So the next frame is drawn
 * once more with every object visible, and then the scene is as before.
 * Input: the renderer of the game, whose loop is running.
 * Returns the numbers.
 */
export function countResources(renderer: WebGLRenderer): Promise<Resources> {
  const { render } = renderer;
  return new Promise((resolve) => {
    renderer.render = (scene: Object3D, camera: Camera) => {
      renderer.render = render;
      const changed: [Object3D, visible: boolean, culled: boolean][] = [];
      scene.traverse((object) => {
        changed.push([object, object.visible, object.frustumCulled]);
        object.visible = true;
        object.frustumCulled = false;
      });
      render.call(renderer, scene, camera);
      for (const [object, visible, culled] of changed) {
        object.visible = visible;
        object.frustumCulled = culled;
      }
      render.call(renderer, scene, camera);
      const { textures, geometries } = renderer.info.memory;
      resolve({ textures, geometries });
    };
  });
}
