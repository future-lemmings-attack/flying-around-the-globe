import * as THREE from "three";
import {
  createFlight,
  dissipateClouds,
  latLonToVector,
  NO_CONTROLS,
  updateBank,
  type Controls,
} from "./flight.ts";
import { cameraPlace, verticalFov } from "./camera.ts";
import { createCompass } from "./compass.ts";
import {
  detectControlScheme,
  readInputSignals,
  type ControlScheme,
} from "./controls/deviceDetection.ts";
import { createActionButtons } from "./controls/actionButtons.ts";
import { createJoystick } from "./controls/virtualJoystick.ts";
import { createFrameClock } from "./frameClock.ts";
import { createInput } from "./input.ts";
import { createManeuvers, stepFlight } from "./maneuvers.ts";
import { createPlane } from "./plane.ts";
import { ALTITUDE, DISSIPATE_ANGLE, FLIGHT_ALTITUDE, RADIUS } from "./scale.ts";
import { createSmoke } from "./smoke.ts";
import { createSpeedometer } from "./speed.ts";
import { createTrails } from "./trail.ts";
import "./style.css";
import { startAutomaticQuality } from "./automaticQuality.ts";
import { createClouds } from "./clouds.ts";
import { createCloudShadows } from "./cloudShadow.ts";
import {
  createEarthLoader,
  EarthAssetError,
  type BaseResolution,
} from "./earth/assets.ts";
import { createCityNameLayer } from "./cityNameLayer.ts";
import { createDestinationGuide } from "./destinationGuide.ts";
import { createDestinationPanel } from "./destinationPanel.ts";
import { createDayNightPanel } from "./dayNightPanel.ts";
import type { Availability } from "./earth/availability.ts";
import { createContextRecovery } from "./earth/contextRecovery.ts";
import { nightFile } from "./earth/nightLevel.ts";
import { createUpload } from "./earth/textureUpload.ts";
import { createCityLightSwitch } from "./cityLightSwitch.ts";
import { createCityLights } from "./earth/cityLights.ts";
import { createEarth } from "./earth/createEarth.ts";
import { createDayNight, createSolarTime } from "./earth/dayNight.ts";
import { createDestination, PIN_HEAD } from "./earth/destination.ts";
import { measureFrameTimes } from "./earth/graphicsProbe.ts";
import { createPictureMaterial, setTerrainNormals } from "./earth/material.ts";
import { createOcean } from "./earth/ocean.ts";
import {
  highestRecommended,
  isHighResolution,
  recommendResolution,
  supportedResolutions,
  type GraphicsSignals,
} from "./earth/quality.ts";
import { createQualitySwitch } from "./earth/qualitySwitch.ts";
import { createRiverLayer } from "./earth/rivers.ts";
import { createSwappableSurface } from "./earth/surface.ts";
import {
  createGlobeGeometry,
  DETAIL_GRID,
  raiseTerrain,
  type SurfaceRadius,
} from "./earth/terrain.ts";
import { createTerrainDetail } from "./earth/terrainDetail.ts";
import { createTerrainTiles, tileLevelFor } from "./earth/terrainTiles.ts";
import { groupByTile, showTiles, type TileRange } from "./earth/tileMesh.ts";
import type { TileLevel } from "./earth/tiles.ts";
import { createRiverSwitch } from "./riverSwitch.ts";
import { createLoadingScreen } from "./loadingScreen.ts";
import { createQualityPanel } from "./qualityPanel.ts";
import { chooseResolution, type ChosenQuality } from "./qualityScreen.ts";
import { readQualityMode, saveQualityMode } from "./qualityStorage.ts";
import { createAircraftShadow } from "./shadows.ts";

function requiredElement(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element)
    throw new Error(`Az alkalmazás eleme nem található: ${selector}`);
  return element;
}
const app = requiredElement("#app");
const error = requiredElement("#error");
const hud = requiredElement("#hud");
const loading = createLoadingScreen(requiredElement("#loading"));

/**
 * Whether the server of this build has the Earth package. The deployed builds get it
 * only with the release switch (docs/ci.md); until then they draw earth.png.
 */
const hasEarthPackage =
  import.meta.env.DEV || import.meta.env.VITE_EARTH_ASSET_SOURCE === "remote";

/**
 * Measures the startup for the developer, only on the dev server with
 * VITE_EARTH_DEBUG=true. import.meta.hot does not exist in any build, so the module and
 * the calls are left out of it. See docs/startup-performance.md.
 */
const recorder =
  import.meta.hot && import.meta.env.VITE_EARTH_DEBUG === "true"
    ? (await import("./diagnostics/startupRecorder.ts")).createStartupRecorder()
    : undefined;

/**
 * Whether the benchmark page runs the game, only with "npm run benchmark". Like the
 * recorder, it does not exist in any build. See docs/performance.md.
 */
const benchmarking =
  import.meta.hot && import.meta.env.VITE_EARTH_BENCHMARK === "true";

/** Aborted by showError(): the start cannot go on, and its downloads have to stop. */
const failure = new AbortController();

function showError(message: string, cause: unknown) {
  console.error(message, cause);
  failure.abort(cause);
  loading.hide();
  error.textContent = message;
  error.hidden = false;
}

/** Signals that not every browser provides, so the DOM types do not contain them. */
interface OptionalSignals {
  deviceMemory?: number;
  connection?: { saveData?: boolean; effectiveType?: string };
}

/**
 * Reads what is known about the device now; the size of the window may change.
 * Input: MAX_TEXTURE_SIZE in pixels.
 */
function readGraphicsSignals(maxTextureSize: number): GraphicsSignals {
  const { deviceMemory, connection } = navigator as OptionalSignals;
  return {
    maxTextureSize,
    shorterSide: Math.min(window.innerWidth, window.innerHeight),
    configured: import.meta.env.VITE_EARTH_RESOLUTION,
    cores: navigator.hardwareConcurrency,
    memory: deviceMemory,
    saveData: connection?.saveData,
    effectiveType: connection?.effectiveType,
  };
}

/** Shown when the graphics stop and the flight cannot continue. */
const CONTEXT_LOST = "A grafikus megjelenítés megszakadt. Frissítsd az oldalt.";

/** At the end of the address it asks for the quality screen, whatever is saved. */
const CHOOSE_QUALITY = "#choose-quality";

/**
 * Opens the quality screen again. It reloads the page, so nothing of the running game has
 * to be stopped. The request is in the address, because the storage may be blocked and the
 * saved mode must not change yet.
 */
function restartWithChooser() {
  history.replaceState(null, "", CHOOSE_QUALITY);
  location.reload();
}

/**
 * Tells whether the player asked for the quality screen, and removes the request from
 * the address, so that the next reload follows the saved mode again.
 */
function takeChooseRequest(): boolean {
  if (location.hash !== CHOOSE_QUALITY) return false;
  history.replaceState(null, "", location.pathname + location.search);
  return true;
}

/**
 * Decides the detail level of the Earth: a saved mode starts at once, otherwise the
 * player chooses. The device is measured unless a fixed level is saved. No picture of
 * the Earth may be requested before this ends.
 * Input: the renderer of the game, already sized, and the control scheme, whose guide
 * the screen shows.
 * Returns the level and whether the game may change it, or undefined after showing an error if the device does not support
 * even 1K or its graphics stopped during the measurement; rejects if
 * VITE_EARTH_RESOLUTION has a wrong value.
 */
async function selectResolution(
  renderer: THREE.WebGLRenderer,
  controlScheme: ControlScheme,
): Promise<ChosenQuality | undefined> {
  const { maxTextureSize } = renderer.capabilities;
  /** Input: the measured frame times. Returns the level for this device. */
  const recommend = (samples: number[]) =>
    recommendResolution(samples, readGraphicsSignals(maxTextureSize));
  // Without samples it already shows whether the device and the setting are usable.
  const fallback = recommend([]);
  if (!fallback) {
    showError(
      "Az eszköz grafikája nem támogatja a játékhoz szükséges legkisebb (1K) felbontást.",
      `MAX_TEXTURE_SIZE: ${maxTextureSize}`,
    );
    return undefined;
  }

  const saved = readQualityMode();
  const skipChooser =
    !takeChooseRequest() &&
    saved !== undefined &&
    (saved === "auto" || supportedResolutions(maxTextureSize).includes(saved));
  const changeButton = requiredElement("#change-quality");
  // During the flight it opens a panel instead, see start().
  changeButton.addEventListener("click", restartWithChooser);
  changeButton.hidden = !skipChooser;
  if (skipChooser && saved !== "auto")
    // 8K and 16K start at 4K and are loaded during the flight.
    return isHighResolution(saved)
      ? { resolution: "4k", automatic: false, upgrade: saved }
      : { resolution: saved, automatic: false };

  const probe = new AbortController();
  const stop = () => probe.abort();
  renderer.domElement.addEventListener("webglcontextlost", stop);
  recorder?.probeStarted();
  const recommendation = measureFrameTimes(renderer, probe.signal).then(
    (samples) => {
      recorder?.probeEnded("completed");
      return recommend(samples) ?? fallback;
    },
    (cause) => {
      recorder?.probeEnded(probe.signal.aborted ? "cancelled" : "failed");
      if (!probe.signal.aborted)
        console.error("The graphics probe failed.", cause);
      return fallback;
    },
  );
  let chosen: ChosenQuality | undefined;
  if (skipChooser) {
    const measuring = requiredElement("#measuring");
    measuring.hidden = false;
    chosen = { resolution: await recommendation, automatic: true };
    measuring.hidden = true;
    // Only a lost WebGL context stops the probe here, and its message is visible.
    if (probe.signal.aborted) chosen = undefined;
  } else {
    chosen = await chooseResolution(
      requiredElement("#quality") as HTMLFormElement,
      maxTextureSize,
      controlScheme,
      recommendation,
      saved,
    );
    changeButton.hidden = false;
  }
  stop();
  renderer.domElement.removeEventListener("webglcontextlost", stop);
  return chosen;
}

type EarthLoader = ReturnType<typeof createEarthLoader>;

/**
 * Makes one attempt to download everything the globe needs: the five files of the chosen
 * level, whose number is shown, or earth.png if the build has no package.
 * Input: the loader and the chosen level.
 * Returns the maps or the picture, with dispose(). Rejects with the first failure; the
 * loader then stops the other downloads and frees everything of the attempt.
 */
async function loadStartupFiles(
  loader: EarthLoader,
  resolution: BaseResolution,
) {
  const { signal } = failure;
  if (!hasEarthPackage) return loader.loadPicture({ signal });
  loading.showFiles(resolution, 0);
  return loader.load(resolution, {
    signal,
    onProgress: ({ completed }) => loading.showFiles(resolution, completed),
  });
}

/**
 * Downloads the files of the start, and after every failed attempt waits until the
 * player asks for a new one. The attempts share the loader, so they use the same
 * addresses.
 * Input: the loader and the chosen level.
 * Returns the maps or the picture, or undefined if showError() stopped the start.
 * Rejects if anything else fails, because a new attempt would not help.
 */
async function loadUntilReady(loader: EarthLoader, resolution: BaseResolution) {
  while (!hasFailed()) {
    loading.show("load");
    recorder?.loadStarted();
    try {
      return await loadStartupFiles(loader, resolution);
    } catch (cause) {
      if (hasFailed()) return undefined;
      if (!(cause instanceof EarthAssetError)) throw cause;
      console.error("The download failed.", cause);
      await loading.showFailure(cause);
    }
  }
  return undefined;
}

/**
 * Downloads the waves during the flight and starts them. Without them the water stays
 * static, so a failure is only logged.
 * Input: the loader, after its markFirstFrame(), and the ocean to move.
 * Never rejects.
 */
async function loadWaves(
  loader: EarthLoader,
  ocean: ReturnType<typeof createOcean>,
) {
  try {
    ocean.setWaves(await loader.loadWater({ signal: failure.signal }));
  } catch (cause) {
    if (!hasFailed()) console.warn("The water stays static.", cause);
  }
}

/**
 * Downloads the noise during the flight and starts the foam. Without it the shores have no
 * foam, so a failure is only logged.
 * Input: the loader, after its markFirstFrame(), and the ocean that gets the foam.
 * Never rejects.
 */
async function loadFoam(
  loader: EarthLoader,
  ocean: ReturnType<typeof createOcean>,
) {
  try {
    const { noise } = await loader.loadNoise({ signal: failure.signal });
    ocean.setNoise(noise);
  } catch (cause) {
    if (!hasFailed()) console.warn("The shores have no foam.", cause);
  }
}

/**
 * Creates the globe of the builds without the Earth package, with a brighter ocean.
 * Input: earth.png as a texture, which is only read here, the anisotropy, and the direction of
 * the Sun.
 * Returns the mesh; it has its own copy of the picture.
 */
function createPictureEarth(
  picture: THREE.Texture,
  anisotropy: number,
  sunDirection: Readonly<THREE.Vector3>,
): THREE.Mesh {
  const image = picture.image as ImageBitmap;
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("A Föld képének feldolgozása nem támogatott.");
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const r = pixels.data[i];
    const g = pixels.data[i + 1];
    const b = pixels.data[i + 2];
    if (b > r * 1.5 && b > g * 1.3 && r < 30 && g < 30) {
      pixels.data[i] = 10 + r;
      pixels.data[i + 1] = 64 + g * 2;
      pixels.data[i + 2] = 105 + b;
    }
  }
  context.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  // The loader has already turned the picture, so its first row is the south.
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return new THREE.Mesh(
    new THREE.SphereGeometry(RADIUS, 96, 64),
    createPictureMaterial(texture, sunDirection),
  );
}

/**
 * Returns whether an error message is on the screen. The graphics context can be lost
 * at any time, so start() has to check this after everything it waits for.
 */
const hasFailed = () => failure.signal.aborted;

async function start() {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: "low-power",
    stencil: true,
  });
  if (!renderer.getContext().getContextAttributes()?.stencil) {
    renderer.dispose();
    throw new Error(
      "A repülő árnyékához szükséges stencilpuffer nem érhető el.",
    );
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  app.appendChild(renderer.domElement);
  // Set when the flight starts; it saves a flight that 8K or 16K was too much for.
  let recovery: ReturnType<typeof createContextRecovery> | undefined;
  renderer.domElement.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    if (recovery?.lost()) return;
    showError(CONTEXT_LOST, event);
  });
  renderer.domElement.addEventListener(
    "webglcontextrestored",
    () => void recovery?.restored(),
  );

  const scene = new THREE.Scene();
  // The Sun, the lamps and the colour of the sky.
  const dayNight = createDayNight(scene);
  const aspect = window.innerWidth / window.innerHeight;
  const camera = new THREE.PerspectiveCamera(
    verticalFov(aspect),
    aspect,
    0.05,
    100,
  );

  // Already needed on the quality screen, which can also be resized.
  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.fov = verticalFov(camera.aspect);
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // Decided once per start, before and independently of the graphics quality. It selects
  // the guide and whether the joystick and the action buttons are shown.
  const controlScheme = detectControlScheme(readInputSignals());

  // The quality screen takes the place of the loading screen in the same task.
  loading.hide();
  const chosen = await selectResolution(renderer, controlScheme);
  if (!chosen || hasFailed()) return;
  const { resolution } = chosen;

  const loader = createEarthLoader();
  const loaded = await loadUntilReady(loader, resolution);
  if (!loaded || hasFailed()) return;

  loading.show("surface");
  const upload = createUpload(renderer);
  // What the package has beyond the start is read only after the first frame.
  let announce: (found: Availability) => void = () => {};
  const availability = new Promise<Availability>(
    (resolve) => (announce = resolve),
  );
  const anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
  // The maps stay in the memory while the globe draws them; the quality switch frees them.
  let earth: THREE.Mesh;
  // earth.png has no map of the water, so only the other globe has waves.
  let ocean: ReturnType<typeof createOcean> | undefined;
  // It has no other levels either.
  let quality: ReturnType<typeof createQualitySwitch> | undefined;
  // earth.png has no map of the city lights either.
  let cityLights: ReturnType<typeof createCityLights> | undefined;
  // It starts after the first frame, and only in the automatic mode.
  let automatic: ReturnType<typeof startAutomaticQuality> | undefined;
  // Created after the ground, because it changes the ground.
  let terrainDetail: ReturnType<typeof createTerrainDetail> | undefined;
  /** The terrain tiles of 8K and 16K, and the levels that the package has them for. */
  let terrainTiles: ReturnType<typeof createTerrainTiles> | undefined;
  let tiledLevels: ReadonlySet<TileLevel> = new Set();
  /** The parts of the High globe that can be hidden below the tiles. */
  let tileRanges: TileRange[] = [];
  /** The tiles that are on screen, and whether the pin and the names wait for them. */
  let tileLevel: TileLevel | undefined;
  let groundMoved = false;
  if ("picture" in loaded) {
    earth = createPictureEarth(loaded.picture, anisotropy, dayNight.direction);
    loaded.dispose();
  } else {
    earth = createEarth(loaded, anisotropy, dayNight.direction);
    const material = earth.material as THREE.ShaderMaterial;
    ocean = createOcean(material);
    const { maxTextureSize } = renderer.capabilities;
    cityLights = createCityLights(
      material,
      anisotropy,
      async (file) => {
        const data = await loader.loadLights({ signal: failure.signal }, file);
        // The settings of a texture are fixed when it is copied to the card.
        data.lights.wrapS = THREE.RepeatWrapping;
        data.lights.anisotropy = anisotropy;
        try {
          await upload(data.lights);
        } catch (cause) {
          data.dispose();
          throw cause;
        }
        return data;
      },
      async (level) =>
        nightFile(level, (await availability).nights, maxTextureSize),
      resolution,
    );
    quality = createQualitySwitch({
      ...{ material, maps: loaded, resolution, anisotropy },
      load: loader.loadMaps,
      // One map in a frame, so the flight does not stop for all of them together.
      upload,
      signal: failure.signal,
      onChanged: (level) => {
        terrainDetail?.setLevel(level);
        cityLights?.setLevel(level);
      },
    });
  }

  loading.show("terrain");
  // earth.png has no heights, so that globe stays smooth.
  const baseSurface: SurfaceRadius =
    "picture" in loaded
      ? () => RADIUS
      : raiseTerrain(earth.geometry, loaded.terrain);
  const surface = createSwappableSurface(baseSurface);
  const { surfaceRadius, flightRadius } = surface;
  scene.add(earth);

  loading.show("takeoff");
  // The benchmark chooses its start. Usually it is the Mozambique Channel, where land, shore
  // and ocean are visible.
  const [latitude, longitude] = benchmarking
    ? (new URLSearchParams(location.search).get("from") ?? "-22,44")
        .split(",")
        .map(Number)
    : [-30, 26];
  const position = latLonToVector(
    THREE.MathUtils.degToRad(latitude),
    THREE.MathUtils.degToRad(longitude),
  );
  const heading = new THREE.Vector3(0, 1, 0);
  const flight = createFlight(position, heading);
  // Turns the Sun of the scene; the constant day keeps it near the plane from the start.
  const solarTime = createSolarTime(dayNight.direction as THREE.Vector3);
  solarTime.start(flight.position);
  // Iránytű HUD: a számlap képkockánként a haladási irányhoz forog.
  const compass = createCompass(requiredElement("#compass-rose"));
  const speedometer = createSpeedometer(requiredElement("#speed"));
  const plane = createPlane();
  scene.add(plane.group);
  const trails = createTrails(scene, dayNight.nearLight);
  const smoke = createSmoke(scene, dayNight.nearLight);
  const maneuvers = createManeuvers();
  // The keyboard, the joystick and the buttons are connected only after the first frame.
  let controls: Readonly<Controls> = NO_CONTROLS;
  const cloudSystem = createClouds(
    scene,
    RADIUS,
    ALTITUDE,
    flight.position,
    dayNight.direction,
  );
  const cloudShadows = createCloudShadows(
    scene,
    cloudSystem.clouds,
    cloudSystem.meshes,
    surfaceRadius,
    dayNight.castShadow,
  );
  const aircraftShadow = createAircraftShadow(
    scene,
    plane.group,
    surfaceRadius,
    [],
    dayNight.castShadow,
  );
  const { clouds } = cloudSystem;
  const destination = createDestination(scene, surfaceRadius);
  const guide = createDestinationGuide(destination);
  const cityNames = createCityNameLayer(destination, camera, surfaceRadius);
  // Empty until the player switches it on.
  const rivers = createRiverLayer(
    () => loader.loadRivers({ signal: failure.signal }),
    surfaceRadius,
    dayNight.direction,
  );
  scene.add(rivers.group);
  if (!("picture" in loaded)) {
    const material = earth.material as THREE.ShaderMaterial;
    const baseGeometry = earth.geometry;
    /** Moves everything that stands on the ground to the terrain that is drawn now. */
    const followGround = (detail: boolean) => {
      rivers.refresh(detail);
      destination.refresh();
      cityNames.refresh();
    };
    terrainDetail = createTerrainDetail({
      load: loader.loadTerrainDetail,
      upload,
      apply: ({ samples, normals }) => {
        const geometry = createGlobeGeometry(DETAIL_GRID);
        surface.use(
          raiseTerrain(geometry, samples, DETAIL_GRID, { normals: false }),
        );
        // Only the copy on the graphics card is freed; it returns with the next drawing.
        baseGeometry.dispose();
        tileRanges = groupByTile(geometry, DETAIL_GRID);
        earth.geometry = geometry;
        setTerrainNormals(material, normals);
        followGround(true);
      },
      restore: () => {
        // The tiles are built on the High ground, so they leave with it at once.
        terrainTiles?.reset();
        showTiles(earth, tileRanges, new Set());
        earth.geometry.dispose();
        earth.geometry = baseGeometry;
        setTerrainNormals(material, undefined);
        surface.use(undefined);
        followGround(false);
      },
      signal: failure.signal,
    });
    terrainTiles = createTerrainTiles({
      load: loader.loadTile,
      upload,
      ground: surface.ground,
      material,
      signal: failure.signal,
    });
    scene.add(terrainTiles.group);
    surface.overlay(terrainTiles.surface);
  }

  /**
   * Loads and blends the terrain tiles around the aircraft, and moves what stands on a
   * changed part of the ground.
   * Input: the seconds of the frame.
   */
  const updateTiles = (delta: number) => {
    if (!terrainTiles || !quality) return;
    const level = tileLevelFor(
      quality.resolution,
      terrainDetail?.state === "on",
      tiledLevels,
    );
    const changed = terrainTiles.update(level, flight, delta);
    if (level !== tileLevel) rivers.setTileLevel((tileLevel = level));
    rivers.follow(changed, delta);
    if (changed.size > 0) {
      showTiles(earth, tileRanges, terrainTiles.covered);
      groundMoved = true;
    } else if (groundMoved) {
      groundMoved = false;
      destination.refresh();
      cityNames.refresh();
    }
  };
  const cameraPosition = new THREE.Vector3();
  const right = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  let firstFrame = true;
  const frameClock = createFrameClock();
  // The time in the background does not pass in the game, neither for the Sun.
  document.addEventListener("visibilitychange", frameClock.reset);
  let bank = 0;
  let renderedFrames = 0;
  let gameTime = 0;

  if (import.meta.env.MODE === "smoke") {
    /** Returns the place of the head of the pin, calculated without the labels. */
    const pinOnScreen = () => {
      const { x, y } = destination.pin
        .localToWorld(new THREE.Vector3(0, PIN_HEAD.height, 0))
        .project(camera);
      return [((1 + x) / 2) * innerWidth, ((1 - y) / 2) * innerHeight];
    };
    Object.defineProperty(window, "__flightSmoke", {
      configurable: true,
      value: () => ({
        // The detail level of the start.
        resolution,
        // What the globe is drawn from now: the level of the maps, or "earth.png".
        globe: quality?.resolution ?? "earth.png",
        // Whether the game may change this level by itself.
        automatic: automatic?.active ?? false,
        // "off", "loading", "on" or "failed": the denser terrain of 4K.
        terrainDetail: terrainDetail?.state ?? "off",
        // The terrain tiles of 8K and 16K around the aircraft.
        terrainTiles: terrainTiles?.state ?? { resident: 0, loading: 0 },
        // "joystick" or "keyboard", detected at startup.
        controlScheme,
        controls: { ...controls },
        bank,
        frames: renderedFrames,
        // Simulated seconds since the first frame.
        gameTime,
        // Seconds since the water moves; 0 if it is static.
        waterTime: ocean?.time ?? 0,
        // Seconds since the foam is visible; 0 if there is none.
        foamTime: ocean?.foamTime ?? 0,
        speed: flight.speed,
        // The id of the destination and its place on the ground, or null.
        destination: destination.city
          ? {
              id: destination.city.id,
              position: destination.position?.toArray(),
              // The head of the pin on the screen, in CSS pixels.
              screen: pinOnScreen(),
            }
          : null,
        // The arrow to the destination: degrees clockwise from up, and kilometres.
        guide: guide.shown,
        // The visible names of cities: the ids and the places of the cities in CSS pixels.
        names: cityNames.shown.map(({ id, x, y }) => ({ id, x, y })),
        // The number of the visible parts of rivers; 0 while they are off.
        rivers: rivers.lines.length,
        // Whether the city lights are on and their map has arrived.
        cityLights: cityLights?.visible ?? false,
        // The light at the plane as a share of the daylight, the sine of the height of the
        // Sun there, and the colour of the sky.
        light: dayNight.light.toArray(),
        sunHeight: flight.position.dot(dayNight.direction),
        sky: (scene.background as THREE.Color).getHex(),
        // The time of the day: the mode, the speed and the phase of the cycle, and the
        // direction of the Sun.
        dayMode: solarTime.mode,
        daySpeed: solarTime.speed,
        dayPhase: solarTime.phase,
        sun: dayNight.direction.toArray(),
        // Every light of the scene.
        lights: scene.getObjectsByProperty("isLight", true).map((object) => {
          const { type, intensity, color, position } = object as THREE.Light;
          return [type, intensity, color.getHex(), position.toArray()];
        }),
        flip: maneuvers.flip,
        maneuver: maneuvers.active,
        smoke: smoke.enabled,
        puffs: smoke.mesh.count,
        // Magasságok a felszín felett.
        cameraAltitude: camera.position.length() - RADIUS,
        planeAltitude: plane.group.position.length() - RADIUS,
        // Heights above the sphere: the ground under the plane, and its shadow.
        surfaceHeight: surfaceRadius(flight.position) - RADIUS,
        shadowAltitude: aircraftShadow.group.position.length() - RADIUS,
        // Distance of the plane from the middle of the picture; 1 is the edge.
        planeOffset: Math.hypot(
          ...plane.group.position.clone().project(camera).toArray().slice(0, 2),
        ),
        // Degrees between straight up and the line from the plane to the camera.
        cameraTilt: THREE.MathUtils.radToDeg(
          camera.position
            .clone()
            .sub(plane.group.position)
            .angleTo(flight.position),
        ),
        // The vertical field of view in degrees.
        cameraFov: camera.fov,
      }),
    });
  }

  // Lets a test put the Sun to a place, where it stays until the next choice of a mode.
  if (import.meta.env.MODE === "smoke")
    Object.assign(window, {
      __setSun: (lat: number, lon: number) => {
        dayNight.setSun(lat, lon);
        solarTime.hold();
      },
    });
  // Lets a test fly to a place, heading north, which would take minutes by itself.
  if (import.meta.env.MODE === "smoke")
    Object.assign(window, {
      __setFlight: (lat: number, lon: number) => {
        const [north, east] = [lat, lon].map(THREE.MathUtils.degToRad);
        flight.position.copy(latLonToVector(north, east));
        flight.heading.copy(latLonToVector(north + Math.PI / 2, east));
      },
    });

  /**
   * Moves the game to the given time and draws it. The first call only draws the
   * starting state, because no time has passed yet.
   * Input: the time of the frame in milliseconds.
   */
  const drawFrame = (time: number) => {
    const delta = frameClock.next(time);
    stepFlight(flight, maneuvers, controls, delta);
    surface.update(delta);
    updateTiles(delta);
    compass.update(flight, delta);
    speedometer.update(flight.speed);
    plane.group.position
      .copy(flight.position)
      .multiplyScalar(flightRadius(flight.position) + FLIGHT_ALTITUDE);
    right.crossVectors(flight.position, flight.heading).normalize();
    basis.makeBasis(right, flight.position, flight.heading);
    plane.group.quaternion.setFromRotationMatrix(basis);
    solarTime.advance(delta, flight.position);
    dayNight.update(flight.position);
    plane.setLight(dayNight.nearLight);
    bank = updateBank(bank, controls, delta);
    plane.update(maneuvers, bank, time / 1000);
    aircraftShadow.update(maneuvers, bank, plane.model);
    // A csíkok és a füst a látható géptől indulnak, így a hurkot is kirajzolják.
    trails.update(plane.trailOrigins, right, delta);
    smoke.update(plane.tail, plane.center, delta);
    // Ütközésvizsgálat és a felhők meglökése.
    dissipateClouds(clouds, flight.position, DISSIPATE_ANGLE, flight.heading);

    // A felhők mozgásának és áttetszőségének frissítése.
    cloudSystem.update(time / 1000, delta, flight.position);
    cloudShadows.update();
    ocean?.update(delta);

    guide.update(flight.position, flight.heading, delta);

    cameraPlace(flight.position, flight.heading, cameraPosition);
    const smoothing = firstFrame ? 1 : 1 - Math.exp(-5 * delta);
    camera.position.lerp(cameraPosition, smoothing);
    camera.up.copy(flight.heading);
    // The camera keeps its own height; the plane stays in the middle above a mountain too.
    camera.lookAt(plane.group.position);
    firstFrame = false;
    renderer.render(scene, camera);
    // After the drawing, so the names use the camera of this picture.
    cityNames.update();
    if (import.meta.env.MODE === "smoke") {
      renderedFrames++;
      gameTime += delta;
    }
  };

  // The shaders are compiled without blocking the page, then the first frame is drawn
  // on its own. The player gets the plane only when that frame is ready.
  await renderer.compileAsync(scene, camera);
  const firstTime = await new Promise<number>((resolve) => {
    window.requestAnimationFrame(resolve);
  });
  if (hasFailed()) return;
  drawFrame(firstTime);
  loading.hide();
  hud.hidden = false;
  // Shared by the keyboard and the action buttons, so they cannot differ.
  const actions = {
    KeyF: () => maneuvers.toggleFlip(),
    KeyE: () => maneuvers.start(),
    KeyG: () => smoke.toggle(),
  };
  const input = createInput(window, actions);
  controls = input;
  // The joystick writes the same object as the keyboard, so the last event wins.
  if (controlScheme === "joystick") {
    createJoystick(
      requiredElement("#joystick"),
      requiredElement("#joystick-knob"),
      input,
    );
    createActionButtons(requiredElement("#action-buttons"), actions);
  }
  // Only one panel may be open. The others exist only with the package.
  const otherPanels: (() => void)[] = [];
  const closeDayNight = createDayNightPanel(solarTime, () =>
    otherPanels.forEach((close) => close()),
  );
  if (cityLights) createCityLightSwitch(cityLights);
  // Only the package has other levels, the list of the cities and the rivers.
  if (quality) {
    createRiverSwitch(rivers);
    const closeDestination = createDestinationPanel(
      destination,
      () => loader.loadCities({ signal: failure.signal }),
      controlScheme === "keyboard",
    );
    const changeButton = requiredElement("#change-quality");
    changeButton.removeEventListener("click", restartWithChooser);
    const { maxTextureSize } = renderer.capabilities;
    // After a choice of the player, a saved 8K or 16K is not forced on the flight.
    let chose = false;
    const panel = createQualityPanel(
      quality,
      maxTextureSize,
      restartWithChooser,
      () => {
        chose = true;
        automatic?.stop();
      },
    );
    void availability.then(({ levels, tiles }) => {
      tiledLevels = tiles;
      panel.offer(levels);
      const { upgrade } = chosen;
      if (
        upgrade &&
        !chose &&
        levels[upgrade] !== undefined &&
        supportedResolutions(maxTextureSize).includes(upgrade)
      )
        panel.choose(upgrade);
    });
    const shownQuality = quality;
    recovery = createContextRecovery({
      quality: shownQuality,
      pause: () => renderer.setAnimationLoop(null),
      resume: () => {
        frameClock.reset();
        renderer.setAnimationLoop(drawFrame);
        panel.markCurrent();
      },
      giveUp: () => {
        // The next start must not run into the same wall.
        const saved = readQualityMode();
        if (saved && saved !== "auto" && isHighResolution(saved))
          saveQualityMode("4k");
        showError(CONTEXT_LOST, "The WebGL context was not restored.");
      },
    });
    if (chosen.automatic)
      automatic = startAutomaticQuality({
        quality,
        highest: () => highestRecommended(readGraphicsSignals(maxTextureSize)),
        onChange: panel.markCurrent,
        signal: failure.signal,
      });
    // Lets a test pass minutes of flight without drawing them.
    if (import.meta.env.MODE === "smoke")
      Object.assign(window, {
        __addFrame: (frameMs: number) => automatic?.addFrame(frameMs),
      });
    // The two panels would cover each other on a small screen.
    changeButton.addEventListener("click", closeDestination);
    requiredElement("#destination-open").addEventListener("click", panel.close);
    otherPanels.push(closeDestination, panel.close);
    changeButton.addEventListener("click", closeDayNight);
    requiredElement("#destination-open").addEventListener(
      "click",
      closeDayNight,
    );
  }
  // The benchmark page reads the numbers of the renderer from here.
  if (benchmarking) Object.assign(window, { __earthRenderer: renderer });
  renderer.setAnimationLoop(drawFrame);
  recorder?.controllable(resolution, renderer);
  // The plane can already be controlled, so these delay nothing.
  if (ocean) {
    loader.markFirstFrame();
    // It rejects only if the game stops meanwhile.
    loader
      .loadAvailability({ signal: failure.signal })
      .then(announce)
      .catch(() => {});
    const water = Promise.all([
      loadWaves(loader, ocean),
      loadFoam(loader, ocean),
    ]);
    // The benchmark waits until the textures are in the scene, or have failed.
    if (benchmarking) Object.assign(window, { __waterSettled: water });
    // The denser terrain is the largest of these downloads, so it comes last. The level
    // may have changed meanwhile.
    void water.then(() => {
      if (quality) terrainDetail?.setLevel(quality.resolution);
    });
  }
}

start().catch((cause) =>
  showError(
    "Az alkalmazás nem indítható el: a grafika vagy a Föld képe nem tölthető be.",
    cause,
  ),
);
