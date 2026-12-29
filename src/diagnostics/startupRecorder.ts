// Measures the startup in the browser and sends the report to the dev server. main.ts
// loads it only on the dev server with VITE_EARTH_DEBUG=true, so without the switch there
// is no mark, timer or message. Details: docs/startup-performance.md.
import type { WebGLRenderer } from "three";
import { version } from "../../earth-assets.lock.json";
import type { EarthResolution } from "../earth/assets.ts";
import { startFlightRecorder } from "./flightRecorder.ts";
import {
  REPORT_EVENT,
  summarizeRequests,
  type ProbeState,
  type StartupReport,
} from "./startupReport.ts";

/**
 * Reads what is known about the device.
 * Input: the renderer of the game.
 * Returns the device of the report.
 */
function describeDevice(renderer: WebGLRenderer): StartupReport["device"] {
  const gl = renderer.getContext();
  const details = gl.getExtension("WEBGL_debug_renderer_info");
  const name = details?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER;
  return {
    browser: navigator.userAgent,
    graphics: String(gl.getParameter(name)),
    cores: navigator.hardwareConcurrency,
    memory: (navigator as { deviceMemory?: number }).deviceMemory,
    maxTextureSize: renderer.capabilities.maxTextureSize,
  };
}

/**
 * Creates the recorder of one start. Each function marks a border of a measured section,
 * so the caller has to call it exactly there. The time between the two sections belongs
 * to the player and is not measured.
 */
export function createStartupRecorder() {
  let probe: ProbeState = "skipped";
  let probeStart = 0;
  let probeMs: number | null = null;
  let loadStart = 0;
  let attempts = 0;
  const mark = (name: string) => performance.mark(`earth:${name}`).startTime;

  return {
    /** The graphics probe starts. */
    probeStarted() {
      probeStart = mark("probe-start");
    },
    /** The probe ended. Input: how; only a completed one has a length. */
    probeEnded(state: ProbeState) {
      const end = mark("probe-end");
      probe = state;
      if (state === "completed") probeMs = end - probeStart;
    },
    /** An attempt to download starts. Only the last one, the successful one, counts. */
    loadStarted() {
      performance.clearMarks("earth:load-start");
      loadStart = mark("load-start");
      attempts++;
    },
    /**
     * The first frame is drawn and the player has the plane. The report is made and sent
     * later, when the browser has shown that frame. The measurement of the flight starts.
     * Input: the level of the start and the renderer of the game.
     */
    controllable(resolution: EarthResolution, renderer: WebGLRenderer) {
      const loadToControllableMs = mark("controllable") - loadStart;
      const send = () => {
        const entries = performance.getEntriesByType(
          "resource",
        ) as PerformanceResourceTiming[];
        const report: StartupReport = {
          ...{ version, resolution, probe, probeMs },
          ...{ loadToControllableMs, attempts },
          ...summarizeRequests(entries, version, resolution, loadStart),
          device: describeDevice(renderer),
          view: {
            width: window.innerWidth,
            height: window.innerHeight,
            pixelRatio: renderer.getPixelRatio(),
          },
        };
        // The mark keeps the report for "npm run test:perf".
        performance.mark(REPORT_EVENT, { detail: report });
        import.meta.hot?.send(REPORT_EVENT, report);
      };
      // The callback of a frame runs before it is shown, the timer after that.
      window.requestAnimationFrame(() => window.setTimeout(send));
      startFlightRecorder(resolution, renderer);
    },
  };
}
