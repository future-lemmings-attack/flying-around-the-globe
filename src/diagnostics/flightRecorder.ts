// Measures the frames of the running flight and sends a report after every 5 seconds. Only
// startupRecorder.ts loads it, so it exists only on the dev server with
// VITE_EARTH_DEBUG=true. Details: docs/performance.md.
import type { WebGLRenderer } from "three";
import type { EarthResolution } from "../earth/assets.ts";
import {
  createFrameWindows,
  FLIGHT_EVENT,
  type FlightReport,
} from "./flightReport.ts";

/** Reads the memory of the page; only browsers based on Chromium tell it. */
function readMemory(): FlightReport["memory"] {
  const { memory } = performance as {
    memory?: { usedJSHeapSize: number };
  };
  if (!memory) return null;
  const method = "performance.memory.usedJSHeapSize";
  return { method, bytes: memory.usedJSHeapSize };
}

/**
 * Starts the measurement. It has its own frame callback, so the loop of the game does not
 * change. The time in the background is not active flight. It stops when the graphics
 * context is lost, because the flight ends then too.
 * Input: the level of the start and the renderer of the game.
 */
export function startFlightRecorder(
  resolution: EarthResolution,
  renderer: WebGLRenderer,
) {
  const windows = createFrameWindows();
  let previous: number | undefined;
  let stopped = false;

  const measure = (time: number) => {
    if (stopped) return;
    window.requestAnimationFrame(measure);
    const summary =
      previous === undefined ? undefined : windows.add(time - previous);
    previous = time;
    if (!summary) return;
    const { render, memory } = renderer.info;
    const report: FlightReport = {
      ...summary,
      resolution,
      activeSeconds: windows.activeMs / 1000,
      drawCalls: render.calls,
      triangles: render.triangles,
      textures: memory.textures,
      geometries: memory.geometries,
      memory: readMemory(),
    };
    import.meta.hot?.send(FLIGHT_EVENT, report);
  };

  document.addEventListener("visibilitychange", () => {
    previous = undefined;
  });
  renderer.domElement.addEventListener("webglcontextlost", () => {
    stopped = true;
  });
  window.requestAnimationFrame(measure);
}
