// Measures how smoothly the device draws, before anything of the Earth is downloaded.
// It draws a temporary globe with the renderer of the game and only collects frame
// times; quality.ts evaluates them. Details: docs/graphics-quality.md.
import {
  DataTexture,
  HemisphereLight,
  Mesh,
  MeshPhongMaterial,
  PerspectiveCamera,
  RepeatWrapping,
  Scene,
  Vector2,
  Vector3,
  type WebGLRenderer,
} from "three";
import { cameraPlace, verticalFov } from "../camera.ts";
import { FLIGHT_ALTITUDE, RADIUS } from "../scale.ts";
import {
  PROBE_SAMPLES,
  PROBE_TIME_LIMIT,
  PROBE_WARMUP_FRAMES,
} from "./quality.ts";
import { createGlobeGeometry } from "./terrain.ts";

/** Width and height of the generated textures, in pixels. */
const TEXTURE_SIZE = 256;

/**
 * Generates a texture of random pixels, so nothing has to be downloaded.
 * Returns the texture; the caller has to dispose of it.
 */
function noiseTexture(): DataTexture {
  const pixels = new Uint8Array(TEXTURE_SIZE * TEXTURE_SIZE * 4);
  for (let i = 0; i < pixels.length; i++) pixels[i] = Math.random() * 256;
  const texture = new DataTexture(pixels, TEXTURE_SIZE, TEXTURE_SIZE);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(16, 8);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Creates the test scene: a textured globe seen from the place and with
 * the field of view of the camera of the game, with as many triangles as the globe of the game.
 * Input: width divided by height of the drawing surface.
 * Returns the scene, the camera and dispose(), which frees the graphics memory.
 */
function createProbeScene(aspect: number) {
  const color = noiseTexture();
  const detail = noiseTexture();
  const geometry = createGlobeGeometry();
  // Not MeshStandardMaterial: for that one Three.js creates an internal texture that
  // stays in the renderer after the material is freed.
  const material = new MeshPhongMaterial({
    map: color,
    specularMap: detail,
    bumpMap: detail,
  });
  const scene = new Scene();
  scene.add(new Mesh(geometry, material), new HemisphereLight());
  const camera = new PerspectiveCamera(verticalFov(aspect), aspect, 0.05, 100);
  // As if the plane flew above the +Z point of the globe towards +Y.
  cameraPlace(new Vector3(0, 0, 1), camera.up, camera.position);
  camera.lookAt(0, 0, RADIUS + FLIGHT_ALTITUDE);
  return {
    scene,
    camera,
    dispose() {
      geometry.dispose();
      material.dispose();
      color.dispose();
      detail.dispose();
    },
  };
}

/**
 * Measures the time between drawn frames. It ends after PROBE_SAMPLES samples or
 * PROBE_TIME_LIMIT, even if the browser draws no frame at all. The test scene is freed
 * in every case.
 * Input: the renderer of the game, already sized, and the signal that cancels the probe.
 * Returns the frame times in milliseconds, fewer than PROBE_SAMPLES after a timeout;
 * rejects with the reason of the signal, or with the error of the drawing.
 */
export async function measureFrameTimes(
  renderer: WebGLRenderer,
  signal: AbortSignal,
): Promise<number[]> {
  signal.throwIfAborted();
  const size = renderer.getSize(new Vector2());
  const { scene, camera, dispose } = createProbeScene(size.x / size.y);
  const samples: number[] = [];
  let warmupLeft = PROBE_WARMUP_FRAMES;
  let previous: number | undefined;
  /** True if the page was in the background since the last drawn frame. */
  let interrupted = document.hidden;
  let frame = 0;
  let timer = 0;
  // Aborting this removes the listeners of the probe.
  const listeners = new AbortController();

  /**
   * Stores the interval that ends with the given frame, unless it has to be left out.
   * Input: the time of the frame in milliseconds.
   */
  const record = (time: number) => {
    if (interrupted) {
      // The first interval after the return is not typical either, so the next frame
      // has nothing to be compared with.
      interrupted = false;
      previous = undefined;
      return;
    }
    if (previous !== undefined) {
      if (warmupLeft > 0) warmupLeft--;
      else samples.push(time - previous);
    }
    previous = time;
  };

  try {
    return await new Promise<number[]>((resolve, reject) => {
      const draw = (time: number) => {
        try {
          renderer.render(scene, camera);
        } catch (cause) {
          reject(cause);
          return;
        }
        // The drawing itself may have led to a cancellation.
        if (signal.aborted) return;
        record(time);
        if (samples.length >= PROBE_SAMPLES) resolve(samples);
        else frame = window.requestAnimationFrame(draw);
      };
      signal.addEventListener("abort", () => reject(signal.reason), {
        signal: listeners.signal,
      });
      document.addEventListener(
        "visibilitychange",
        () => {
          interrupted = true;
        },
        { signal: listeners.signal },
      );
      timer = window.setTimeout(() => resolve(samples), PROBE_TIME_LIMIT);
      frame = window.requestAnimationFrame(draw);
    });
  } finally {
    window.clearTimeout(timer);
    window.cancelAnimationFrame(frame);
    listeners.abort();
    dispose();
  }
}
