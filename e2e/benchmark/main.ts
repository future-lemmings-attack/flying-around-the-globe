// The benchmark page of "npm run benchmark". It opens the real game in a frame again and
// again, and measures it from outside, so the measurement is the same with and without the
// diagnostics. The results appear in the terminal. Details: docs/performance.md.
import { Vector2, WebGLRenderer } from "three";
import { version } from "../../earth-assets.lock.json";
import { percentile95 } from "../../src/diagnostics/flightReport.ts";
import { summarizeRequests } from "../../src/diagnostics/startupReport.ts";
import {
  LONGEST_FRAME_MS,
  rateWindow,
  WINDOW_MS,
} from "../../src/earth/adaptiveQuality.ts";
import type { EarthResolution } from "../../src/earth/assets.ts";
import { measureFrameTimes } from "../../src/earth/graphicsProbe.ts";
import {
  frameStatistics,
  recommendResolution,
} from "../../src/earth/quality.ts";
import { countResources } from "./resources.ts";
import {
  BENCHMARK_EVENT,
  median,
  type BenchmarkResult,
  type Resources,
} from "./results.ts";

const LEVELS: EarthResolution[] = ["1k", "2k", "4k"];
/** The five files of a start. */
const STARTUP_FILES = 5;
/** Longest waiting time for a state of the game, in milliseconds. */
const PATIENCE = 60_000;
/**
 * Start of the flights that compare a layer. After the usual warm-up the plane passes the
 * Danube at Budapest and then many other rivers.
 */
const COMPARED_START = "36,19";
/** The key of qualityStorage.ts. */
const QUALITY_KEY = "earth-quality";

const parameters = new URLSearchParams(location.search);
/** Reads a number from the address. Input: its name and the usual value. */
const setting = (name: string, usual: number) =>
  Number(parameters.get(name) ?? usual);
const repeats = setting("repeats", 3);
const warmupMs = setting("warmup", 3) * 1000;
const flightMs = setting("seconds", 10) * 1000;
const probeCount = setting("probes", 5);

const progress = document.querySelector("#progress") as HTMLElement;
/** A frame like a phone held upright, or the whole window. */
const size =
  parameters.get("view") === "phone"
    ? { width: 390, height: 844 }
    : { width: innerWidth, height: innerHeight };

let interrupted = document.hidden;
document.addEventListener("visibilitychange", () => (interrupted = true));

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits until the function returns a value. Input: what it waits for, for the error. */
async function until<Value>(name: string, read: () => Value | undefined) {
  const deadline = performance.now() + PATIENCE;
  for (;;) {
    const value = read();
    if (value !== undefined && value !== false) return value;
    if (performance.now() > deadline) throw new Error(`no ${name}`);
    await sleep(5);
  }
}

type GameWindow = Window &
  typeof globalThis & {
    __earthRenderer?: WebGLRenderer;
    __waterSettled?: Promise<unknown>;
  };

/** The Earth requests of the game in the frame, with their paths in the package. */
const earthRequests = (game: GameWindow) =>
  (
    game.performance.getEntriesByType("resource") as PerformanceResourceTiming[]
  ).filter(({ name }) => name.includes(`/earth/${version}/`));

let frame: HTMLIFrameElement | undefined;

/** Closes the game, so that its graphics memory is free for the next one. */
function closeGame() {
  frame?.remove();
  frame = undefined;
}

/**
 * Opens the game with a saved level, so it starts without a question.
 * Input: the level and the parameters for scripts/benchmark-server.ts.
 * Returns the window of the game, and the promise of the time when its HUD appears.
 */
async function openGame(
  level: EarthResolution,
  options: Record<string, string>,
) {
  closeGame();
  localStorage.setItem(QUALITY_KEY, level);
  frame = document.createElement("iframe");
  frame.width = String(size.width);
  frame.height = String(size.height);
  // No click or key of the user may reach the game, because it would change the route.
  frame.inert = true;
  frame.src = `/?${new URLSearchParams(options)}`;
  document.body.prepend(frame);
  await new Promise((resolve) => frame!.addEventListener("load", resolve));
  const game = frame.contentWindow as GameWindow;
  const hud = await until("game", () =>
    game.document.querySelector<HTMLElement>("#hud"),
  );
  const controllable = new Promise<number>((resolve, reject) => {
    const check = () => {
      if (!hud!.hidden) resolve(game.performance.now());
    };
    // The callback runs right after the task that shows the HUD.
    new MutationObserver(check).observe(hud!, { attributeFilter: ["hidden"] });
    check();
    // The error says where the game stopped.
    setTimeout(() => {
      const text = game.document.body?.innerText.replace(/\s+/g, " ").trim();
      reject(new Error(`${level} did not start, the game shows: ${text}`));
    }, PATIENCE);
  });
  return { game, controllable };
}

/** Measures one start. Input: the level and the wanted state of the cache. */
async function measureStart(level: EarthResolution, cache: "cold" | "warm") {
  const { game, controllable } = await openGame(level, { cache });
  const end = await controllable;
  const requests = earthRequests(game);
  const start = Math.min(...requests.map(({ startTime }) => startTime));
  return {
    level,
    cache: summarizeRequests(requests, version, level, start).cache,
    loadMs: end - start,
  };
}

/**
 * Collects the frame times of the game.
 * Input: its window, the length in ms, and optionally a function that tells whether the times
 * are enough; until then the measurement goes on after the length too.
 */
const collectFrames = (
  game: GameWindow,
  length: number,
  enough: (times: number[]) => boolean = () => true,
) =>
  new Promise<number[]>((resolve) => {
    const times: number[] = [];
    let first: number | undefined;
    let previous = 0;
    const next = (time: number) => {
      if (first === undefined) first = time;
      else times.push(time - previous);
      previous = time;
      if (time - first >= length && enough(times)) resolve(times);
      else game.requestAnimationFrame(next);
    };
    game.requestAnimationFrame(next);
  });

/** Reads the numbers of the renderer. Input: the window of the game. */
function readRenderer(game: GameWindow) {
  const { render, memory } = game.__earthRenderer!.info;
  return {
    drawCalls: render.calls,
    triangles: render.triangles,
    textures: memory.textures,
    geometries: memory.geometries,
  };
}

/**
 * Waits until the late textures of the water are in the scene, or have failed. The end of
 * their requests is not enough, because a slow computer decodes them much later.
 */
const waterSettled = async (game: GameWindow) => {
  await until("water", () => game.__waterSettled);
};

/** Waits for the file of the rivers, which the game loads after its first frame. */
async function riversLoaded(game: GameWindow) {
  await until("rivers", () =>
    earthRequests(game).some(
      ({ name, responseEnd }) =>
        name.endsWith("/rivers/global.geojson") && responseEnd > 0,
    ),
  );
}

/**
 * Measures the flight after the warm-up. Every flight of a suite has the same route.
 * Input: the level, whether the water moves, and in the suite of a layer, which one it is and
 * whether it is on. The other suites measure the game as it starts: with the rivers and without
 * the city lights.
 */
async function measureFlight(
  level: EarthResolution,
  water: boolean,
  compared?: { rivers: boolean } | { cityLights: boolean },
) {
  const { game, controllable } = await openGame(level, {
    water: water ? "on" : "off",
    ...(compared ? { from: COMPARED_START } : {}),
  });
  await controllable;
  // Both flights of a pair load the file, so only the drawing differs.
  await riversLoaded(game);
  const click = (selector: string) =>
    game.document.querySelector<HTMLElement>(selector)!.click();
  if (compared && "rivers" in compared && !compared.rivers)
    click("#rivers-toggle");
  if (compared && "cityLights" in compared && compared.cityLights) {
    click("#city-lights-toggle");
    const status = game.document.querySelector("#city-lights-status")!;
    await until("city lights", () => status.textContent === "" || undefined);
    if (!game.document.querySelector("#city-lights-toggle:checked"))
      throw new Error("the city lights are missing");
  }
  await Promise.all([sleep(warmupMs), waterSettled(game)]);
  const times = await collectFrames(game, flightMs);
  const total = times.reduce((sum, time) => sum + time, 0);
  const { memory } = game.performance as unknown as {
    memory?: { usedJSHeapSize: number };
  };
  return {
    ...{ level, water, ...compared },
    fps: (times.length * 1000) / total,
    averageMs: total / times.length,
    p95Ms: percentile95(times),
    heapBytes: memory?.usedJSHeapSize ?? null,
    ...readRenderer(game),
  };
}

/**
 * Compares a straight start with a start whose first attempt fails, and lists the requests
 * of the second one, with the city list.
 */
async function measureRetry(level: EarthResolution) {
  /** Counts the resources when the water and the rivers have started too. */
  const settle = async (game: GameWindow): Promise<Resources> => {
    await riversLoaded(game);
    await Promise.all([sleep(warmupMs), waterSettled(game)]);
    return countResources(game.__earthRenderer!);
  };
  const first = await openGame(level, {});
  await first.controllable;
  const straight = await settle(first.game);

  const { game, controllable } = await openGame(level, {
    fail: String(performance.now()),
  });
  const button = game.document.querySelector<HTMLElement>("#loading-retry");
  await until("retry button", () => (button!.hidden ? undefined : true));
  button!.click();
  await controllable;
  const retried = await settle(game);
  const expected = 2 * STARTUP_FILES + 5;
  await until("city list", () => earthRequests(game).length >= expected);
  const requests = earthRequests(game).sort(
    (a, b) => a.startTime - b.startTime,
  );
  return {
    retry: { level, straight, retried },
    requests: requests.map(({ name, startTime }) => ({
      file: name.split(`/earth/${version}/`)[1],
      atMs: startTime - requests[0].startTime,
    })),
  };
}

/**
 * Repeats the probe of the game with a renderer like that of the game.
 * Input: the number of the repetitions. Returns the probes, the device and the view.
 */
async function measureProbes(count: number) {
  closeGame();
  const renderer = new WebGLRenderer({
    antialias: true,
    powerPreference: "low-power",
    stencil: true,
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(size.width, size.height);
  document.body.prepend(renderer.domElement);
  const { deviceMemory, connection } = navigator as {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  const { x, y } = renderer.getSize(new Vector2());
  const probes: BenchmarkResult["probes"] = [];
  for (let i = 0; i < count; i++) {
    const start = performance.now();
    const samples = await measureFrameTimes(
      renderer,
      new AbortController().signal,
    );
    probes.push({
      samples: samples.length,
      medianMs: samples.length ? median(samples) : 0,
      p95Ms: samples.length ? percentile95(samples) : 0,
      durationMs: performance.now() - start,
      level:
        recommendResolution(samples, {
          maxTextureSize: renderer.capabilities.maxTextureSize,
          shorterSide: Math.min(x, y),
          cores: navigator.hardwareConcurrency,
          memory: deviceMemory,
          saveData: connection?.saveData,
          effectiveType: connection?.effectiveType,
        }) ?? "none",
    });
  }
  const gl = renderer.getContext();
  const details = gl.getExtension("WEBGL_debug_renderer_info");
  const graphics = String(
    gl.getParameter(details?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
  );
  const pixelRatio = renderer.getPixelRatio();
  renderer.domElement.remove();
  renderer.dispose();
  return {
    probes,
    view: { ...size, pixelRatio },
    device: {
      browser: navigator.userAgent,
      graphics,
      cores: navigator.hardwareConcurrency,
      memory: deviceMemory,
    },
  };
}

/**
 * Flies the same route in 2K again and again, alternately without and with a layer, so
 * that a change of the temperature affects both. The time of the day does not matter for the
 * lights: the shader does the same work by day.
 * Input: the layer. Returns only the flights and the device.
 */
async function compareLayer(
  layer: "rivers" | "cityLights",
): Promise<BenchmarkResult> {
  const flights: BenchmarkResult["flights"] = [];
  for (let i = 0; i < repeats; i++)
    for (const on of [false, true]) {
      const name = layer === "rivers" ? "Rivers" : "City lights";
      progress.textContent = `${name} ${on ? "on" : "off"}, ${i + 1} of ${repeats}`;
      const compared = layer === "rivers" ? { rivers: on } : { cityLights: on };
      flights.push(await measureFlight("2k", true, compared));
    }
  return {
    ...(await measureProbes(0)),
    diagnostics: import.meta.env.VITE_EARTH_DEBUG === "true",
    ...{ interrupted, starts: [], requests: [], flights },
  };
}

/**
 * Divides frame times into the windows of the automatic mode.
 * Input: the frame times in milliseconds, in order. Returns the complete windows.
 */
function splitWindows(times: number[]): number[][] {
  const windows: number[][] = [];
  let current: number[] = [];
  let length = 0;
  for (const time of times) {
    current.push(time);
    length += Math.min(time, LONGEST_FRAME_MS);
    if (length < WINDOW_MS) continue;
    windows.push(current);
    current = [];
    length = 0;
  }
  return windows;
}

/**
 * Measures what the rules of the automatic mode depend on: how even the windows of a long
 * flight are, with and without the water, how long a change of the level disturbs the
 * flight, and whether repeated changes keep anything on the graphics card. The game runs with
 * a fixed level, so it changes nothing by itself.
 */
async function measureAdaptive(): Promise<BenchmarkResult> {
  const windows: NonNullable<BenchmarkResult["windows"]> = [];
  for (const level of ["1k", "4k"] as const)
    for (const water of [true, false]) {
      progress.textContent = `Windows ${level}, water ${water ? "on" : "off"}`;
      const { game, controllable } = await openGame(level, {
        water: water ? "on" : "off",
      });
      await controllable;
      await riversLoaded(game);
      await Promise.all([sleep(warmupMs), waterSettled(game)]);
      // Long frames count less than their time, so a slow computer needs longer for a window.
      const times = await collectFrames(
        game,
        setting("seconds", 60) * 1000,
        (collected) => splitWindows(collected).length > 0,
      );
      const split = splitWindows(times);
      const ratings = split.map(rateWindow);
      const statistics = split.map(frameStatistics);
      const range = (field: "median" | "percentile"): [number, number] => {
        const values = statistics.map((window) => window[field]);
        return [Math.min(...values), Math.max(...values)];
      };
      windows.push({
        ...{ level, water, count: split.length },
        ...{ medianMs: range("median"), p95Ms: range("percentile") },
        longestMs: Math.max(...times),
        slow: ratings.filter((rating) => rating === "slow").length,
        fast: ratings.filter((rating) => rating === "fast").length,
      });
    }

  const { game, controllable } = await openGame("1k", {});
  await controllable;
  await riversLoaded(game);
  await Promise.all([sleep(warmupMs), waterSettled(game)]);
  const restMs = setting("rest", 6) * 1000;
  const panel = game.document.querySelector<HTMLElement>("#quality-panel")!;
  const before = await countResources(game.__earthRenderer!);
  const list: NonNullable<BenchmarkResult["changes"]>["list"] = [];
  const route = ["1k", "2k", "4k", "2k", "1k"] as const;
  for (let i = 0; i < repeats; i++)
    for (const [step, to] of route.slice(1).entries()) {
      progress.textContent = `Change to ${to}, ${i + 1} of ${repeats}`;
      const usual = frameStatistics(await collectFrames(game, 1000)).percentile;
      const frames: { end: number; ms: number }[] = [];
      let previous = game.performance.now();
      let watching = true;
      const watch = (time: number) => {
        frames.push({ end: time, ms: time - previous });
        previous = time;
        if (watching) game.requestAnimationFrame(watch);
      };
      game.requestAnimationFrame(watch);
      const start = game.performance.now();
      panel.querySelector<HTMLElement>(`[data-level="${to}"]`)!.click();
      await until(`change to ${to}`, () =>
        panel.querySelector(`[data-level="${to}"][aria-current="true"]`)
          ? true
          : undefined,
      );
      const end = game.performance.now();
      await sleep(restMs);
      watching = false;
      const during = frames.filter((frame) => frame.end - frame.ms < end);
      const disturbed = frames.filter(
        (frame) => frame.end > end && frame.ms > 1.5 * usual,
      );
      list.push({
        ...{ from: route[step], to, ms: end - start },
        longestMs: Math.max(0, ...during.map(({ ms }) => ms)),
        settledMs: Math.max(0, ...disturbed.map((frame) => frame.end - end)),
      });
    }
  const after = await countResources(game.__earthRenderer!);
  return {
    ...(await measureProbes(0)),
    diagnostics: import.meta.env.VITE_EARTH_DEBUG === "true",
    ...{ interrupted, starts: [], requests: [], flights: [] },
    ...{ windows, changes: { before, after, list } },
  };
}

/** Runs the chosen suite. Returns everything that was measured. */
async function run(): Promise<BenchmarkResult> {
  const suite = parameters.get("suite");
  if (suite === "rivers") return compareLayer("rivers");
  if (suite === "lights") return compareLayer("cityLights");
  if (suite === "adaptive") return measureAdaptive();
  const overhead = suite === "overhead";
  const levels = overhead ? (["2k"] as const) : LEVELS;
  const starts: BenchmarkResult["starts"] = [];
  const flights: BenchmarkResult["flights"] = [];

  for (const level of levels)
    for (const cache of overhead
      ? (["cold"] as const)
      : (["cold", "warm"] as const))
      for (let i = 0; i < repeats; i++) {
        progress.textContent = `Start ${level}, ${cache}, ${i + 1} of ${repeats}`;
        starts.push(await measureStart(level, cache));
      }
  for (const level of levels)
    for (const water of overhead
      ? Array.from({ length: repeats }, () => true)
      : [true, false]) {
      progress.textContent = `Flight ${level}, water ${water ? "on" : "off"}`;
      flights.push(await measureFlight(level, water));
    }
  progress.textContent = "Retry";
  const retry = overhead ? { requests: [] } : await measureRetry("2k");
  progress.textContent = "Probe";
  return {
    ...(await measureProbes(probeCount)),
    ...retry,
    diagnostics: import.meta.env.VITE_EARTH_DEBUG === "true",
    ...{ interrupted, starts, flights },
  };
}

if (import.meta.env.VITE_EARTH_BENCHMARK !== "true")
  progress.textContent = "Start the server with: npm run benchmark";
else {
  const saved = localStorage.getItem(QUALITY_KEY);
  let result: BenchmarkResult | { error: string };
  try {
    result = await run();
  } catch (cause) {
    // A page in the background gets no frames, so the game cannot start there.
    const hint = interrupted ? " (the page was in the background)" : "";
    result = { error: `${cause}${hint}` };
  }
  closeGame();
  // The developer's own choice is as before.
  if (saved === null) localStorage.removeItem(QUALITY_KEY);
  else localStorage.setItem(QUALITY_KEY, saved);
  import.meta.hot?.send(BENCHMARK_EVENT, result);
  progress.textContent = "Finished. The results are in the terminal.";
}
