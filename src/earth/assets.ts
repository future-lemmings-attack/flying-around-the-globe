// Browser loader of the Earth asset package. It downloads and decodes the files the
// game needs, always from the game's own origin and from the version in the lock.
// Usage, errors and cleanup are described in docs/earth-assets.md.
import {
  NoColorSpace,
  RedFormat,
  SRGBColorSpace,
  Texture,
  type ColorSpace,
} from "three";
import {
  levelFiles,
  NIGHT_FILES,
  NO_AVAILABILITY,
  parseAvailability,
  tileFiles,
  type Availability,
  type NightFile,
} from "./availability.ts";
import { parseCities, type City } from "./cities.ts";
import { parseRivers, type River } from "./rivers.ts";
import { BASE_GRID, DETAIL_GRID, sampleCount } from "./terrain.ts";
import { TILE_CELLS, type TileLevel } from "./tiles.ts";
import { version } from "../../earth-assets.lock.json";

/** Number of height samples in terrain.bin: 513 columns and 257 rows. */
const TERRAIN_SAMPLES = sampleCount(BASE_GRID);
/** The optional height grid and normal map of 4K, downloaded only during the flight. */
const DETAIL_FILE = "terrain-1024x512.bin";
const NORMAL_FILE = "terrain-normal-4096x2048.webp";
/** The height grid of a terrain tile; its first group is the level. */
const TILE_HEIGHT_FILE = /^terrain-tiles\/(8k|16k)\/\d-\d+\.bin$/;

/** Longest time without new data of a file, in seconds. A slow download may go on. */
export const STALL_LIMIT = 20;

/** Waiting time after a 429 without a usable Retry-After header, and the longest one. */
const DEFAULT_WAIT = 30;
const LONGEST_WAIT = 300;

/** The levels of every package: the flight can start with them. */
export type BaseResolution = "1k" | "2k" | "4k";
/** The optional levels, which are only loaded during the flight when the player asks. */
export type HighResolution = "8k" | "16k";
/** The detail level of the four maps. */
export type EarthResolution = BaseResolution | HighResolution;

/** Sent once for every file that is downloaded and decoded. */
export interface EarthProgress {
  /** Path inside the package, for example "4k/lakes.png". */
  file: string;
  /** Number of files ready so far, including this one. */
  completed: number;
  /** Number of files in the operation. */
  total: number;
}

export interface EarthLoadOptions {
  onProgress?: (progress: EarthProgress) => void;
  /** Cancels the operation; it then fails with the reason of the signal. */
  signal?: AbortSignal;
}

/** Where the package is; a missing value comes from the build variables. */
export interface EarthLoaderSettings {
  /** VITE_EARTH_ASSET_SOURCE: empty, "local" or "remote". */
  source?: string;
  /** VITE_EARTH_ASSET_BASE_URL: same-origin path, used only by "remote". */
  baseUrl?: string;
  /** Base path of the application, used only by "local". */
  appBase?: string;
}

/**
 * A prepared file: a texture, the height samples of the terrain, the cities, the rivers or
 * the content of the manifest.
 */
type Layer = Texture | Uint16Array | City[] | River[] | Availability;

/** The path of the optional city list in the package. */
const CITIES_FILE = "cities/cities.json";
/** The path of the optional rivers in the package, one file for the whole world. */
const RIVERS_FILE = "rivers/global.geojson";
/** The list of the files of the package, read for the optional levels and night maps. */
const MANIFEST_FILE = "manifest.json";

/**
 * A file, the colour space of its texture, and whether the browser applies the colour
 * profile of the file. The maps of the package need their original values.
 */
type LayerFile = [
  file: string,
  colorSpace: ColorSpace,
  conversion?: ColorSpaceConversion,
];

/**
 * Returns the files of the maps of a level, in the order of levelFiles(). The land and the
 * ocean are colours; the surface and the lakes are data.
 */
const mapFiles = (resolution: EarthResolution): LayerFile[] =>
  levelFiles(resolution).map((file) => [
    file,
    /\/(land|ocean)[^/]*$/.test(file) ? SRGBColorSpace : NoColorSpace,
  ]);

/** Tells which file could not be loaded, and the HTTP status if there was one. */
export class EarthAssetError extends Error {
  readonly file: string;
  readonly status: number | undefined;
  /** True if the download stopped because no data arrived for STALL_LIMIT seconds. */
  readonly timedOut: boolean;
  /** Seconds to wait before the next attempt; only after a 429. */
  readonly retryAfter: number | undefined;

  /**
   * Input: the path inside the package, the HTTP status or undefined if no
   * response arrived, the original error, and the optional details above.
   */
  constructor(
    file: string,
    status: number | undefined,
    cause: unknown,
    details: { timedOut?: boolean; retryAfter?: number } = {},
  ) {
    const answer = status === undefined ? "" : ` (HTTP ${status})`;
    super(`Cannot load ${file}${answer}: ${cause}`, { cause });
    this.name = "EarthAssetError";
    this.file = file;
    this.status = status;
    this.timedOut = details.timedOut ?? false;
    this.retryAfter = details.retryAfter;
  }
}

/**
 * Reads how long the server asks to wait.
 * Input: the Retry-After header, in seconds or as an HTTP date, or null.
 * Returns whole seconds between 1 and LONGEST_WAIT; DEFAULT_WAIT if it is unusable.
 */
function waitingTime(header: string | null): number {
  const text = header?.trim() ?? "";
  let seconds = NaN;
  if (/^\d+$/.test(text)) seconds = Number(text);
  // Date.parse() alone would also accept texts such as "-5".
  else if (text.endsWith("GMT"))
    seconds = Math.ceil((Date.parse(text) - Date.now()) / 1000);
  if (Number.isNaN(seconds)) return DEFAULT_WAIT;
  return Math.min(Math.max(seconds, 1), LONGEST_WAIT);
}

/**
 * Reads the body of a response part by part, so that a stalled download is noticed.
 * Input: the response and the function to call when a part arrives.
 * Returns the whole body.
 */
async function readBody(response: Response, onData: () => void): Promise<Blob> {
  const parts: BlobPart[] = [];
  const reader = response.body?.getReader();
  for (;;) {
    const part = await reader?.read();
    if (!part || part.done) return new Blob(parts);
    onData();
    parts.push(part.value);
  }
}

/**
 * Finds the folder of the locked package version.
 * Input: the settings. The variables are read one by one, because passing the whole
 * import.meta.env object would put every VITE_ value into the build.
 * Returns the address of the folder with a closing slash; throws an error naming the
 * variable that has a wrong value.
 */
function resolveFolder({
  source = import.meta.env.VITE_EARTH_ASSET_SOURCE,
  baseUrl = import.meta.env.VITE_EARTH_ASSET_BASE_URL,
  appBase = import.meta.env.BASE_URL,
}: EarthLoaderSettings): string {
  if (!source || source === "local") return `${appBase}earth/${version}/`;
  if (source !== "remote")
    throw new Error(
      `Invalid VITE_EARTH_ASSET_SOURCE: expected "local" or "remote", received ${JSON.stringify(source)}.`,
    );
  // Browsers read both "//host" and "/\host" as the address of another server.
  if (!baseUrl || !/^\/(?![/\\])/.test(baseUrl))
    throw new Error(
      `Invalid VITE_EARTH_ASSET_BASE_URL: expected a path such as "/earth", received ${JSON.stringify(baseUrl)}.`,
    );
  return `${baseUrl.replace(/\/+$/, "")}/${version}/`;
}

/**
 * Reads the height samples.
 * Input: the content of a height file and the number of its samples.
 * Returns the unsigned 16-bit samples, row by row from north to south; throws if the
 * size is wrong.
 */
function decodeTerrain(data: ArrayBuffer, count: number): Uint16Array {
  const bytes = count * Uint16Array.BYTES_PER_ELEMENT;
  if (data.byteLength !== bytes)
    throw new Error(`expected ${bytes} bytes, received ${data.byteLength}`);
  const view = new DataView(data);
  const samples = new Uint16Array(count);
  for (let i = 0; i < samples.length; i++)
    samples[i] = view.getUint16(i * Uint16Array.BYTES_PER_ELEMENT, true);
  return samples;
}

/**
 * Decodes a map.
 * Input: the image file, the colour space of its texture, and the use of its profile.
 * Returns a texture that owns the decoded bitmap.
 */
async function decodeTexture(
  image: Blob,
  colorSpace: ColorSpace,
  conversion: ColorSpaceConversion = "none",
): Promise<Texture> {
  const bitmap = await createImageBitmap(image, {
    // The masks and waves store data, so the browser must not change their values.
    colorSpaceConversion: conversion,
    premultiplyAlpha: "none",
    // Three.js ignores Texture.flipY for bitmaps. North must be at v = 1.
    imageOrientation: "flipY",
  });
  const texture = new Texture(bitmap);
  texture.flipY = false;
  texture.colorSpace = colorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Frees the memory of a layer.
 * Input: the layer; the terrain, the cities and the rivers need no cleanup.
 * Returns nothing.
 */
function freeLayer(layer: Layer) {
  if (!(layer instanceof Texture)) return;
  layer.dispose();
  // Texture.dispose() frees the GPU copy only.
  (layer.image as ImageBitmap).close();
}

/**
 * Loads files in parallel as one operation: all of them or none.
 * Input: the folder address, the files and the caller's options.
 * Returns the layers in the order of the files and a function that frees them. The
 * first failure, or the caller's signal, stops the other requests and frees the
 * finished layers. Rejects with an EarthAssetError or with the reason of the signal.
 */
async function loadFiles(
  folder: string,
  files: LayerFile[],
  { onProgress, signal }: EarthLoadOptions,
) {
  signal?.throwIfAborted();
  const operation = new AbortController();
  const cancel = () => operation.abort(signal?.reason);
  signal?.addEventListener("abort", cancel);
  const stopped = new Promise<never>((_, reject) =>
    operation.signal.addEventListener("abort", () =>
      reject(operation.signal.reason),
    ),
  );

  const ready = new Map<string, Layer>();
  const dispose = () => {
    ready.forEach(freeLayer);
    ready.clear();
  };

  /** Loads one file; stops the whole operation if it fails. */
  const loadFile = async ([file, colorSpace, conversion]: LayerFile) => {
    let status: number | undefined;
    let retryAfter: number | undefined;
    let layer: Layer;
    let timer: ReturnType<typeof setTimeout> | undefined;
    /** Starts the time limit again; its end stops the whole operation. */
    const expectData = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const cause = `no data for ${STALL_LIMIT} seconds`;
        operation.abort(
          new EarthAssetError(file, status, cause, { timedOut: true }),
        );
      }, STALL_LIMIT * 1000);
    };
    // A stopped operation needs no time limit.
    operation.signal.addEventListener("abort", () => clearTimeout(timer));
    try {
      expectData();
      const response = await fetch(folder + file, {
        // Neither a wrong address nor a redirect may lead to another server.
        mode: "same-origin",
        redirect: "error",
        signal: operation.signal,
      });
      status = response.status;
      if (status === 429)
        retryAfter = waitingTime(response.headers.get("Retry-After"));
      if (!response.ok) throw new Error("the server refused the request");
      expectData();
      const body = await readBody(response, expectData);
      // The decoding has no time limit.
      clearTimeout(timer);
      if (file === "terrain.bin")
        layer = decodeTerrain(await body.arrayBuffer(), TERRAIN_SAMPLES);
      else if (file === DETAIL_FILE)
        layer = decodeTerrain(
          await body.arrayBuffer(),
          sampleCount(DETAIL_GRID),
        );
      else if (TILE_HEIGHT_FILE.test(file)) {
        const level = TILE_HEIGHT_FILE.exec(file)![1] as TileLevel;
        const side = TILE_CELLS[level] + 1;
        layer = decodeTerrain(await body.arrayBuffer(), side * side);
      } else if (file === CITIES_FILE)
        layer = parseCities(JSON.parse(await body.text()));
      else if (file === RIVERS_FILE)
        layer = parseRivers(JSON.parse(await body.text()));
      else if (file === MANIFEST_FILE)
        layer = parseAvailability(JSON.parse(await body.text()), version);
      else layer = await decodeTexture(body, colorSpace, conversion);
    } catch (cause) {
      // After the first failure this has no effect: the first reason is kept.
      operation.abort(new EarthAssetError(file, status, cause, { retryAfter }));
      return;
    }
    // Decoding cannot be cancelled, so a late result is freed here.
    if (operation.signal.aborted) return freeLayer(layer);
    ready.set(file, layer);
    onProgress?.({ file, completed: ready.size, total: files.length });
  };

  try {
    await Promise.race([Promise.all(files.map(loadFile)), stopped]);
    operation.signal.throwIfAborted();
    return { layers: files.map(([file]) => ready.get(file)), dispose };
  } catch (cause) {
    operation.abort(cause);
    dispose();
    throw cause;
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}

/**
 * Creates the loader. The source and the version are fixed here, so every retry uses
 * the same addresses. Creating the loader sends no request.
 * Input: settings that replace the build variables; normally none.
 * Returns the loader; throws if a setting is wrong.
 */
export function createEarthLoader(settings: EarthLoaderSettings = {}) {
  const folder = resolveFolder(settings);
  const appBase = settings.appBase ?? import.meta.env.BASE_URL;
  let firstFrame = false;

  return {
    /**
     * Loads the five files needed at startup. Call it again to retry.
     * Input: the detail level, the progress callback and the cancel signal.
     * Returns four textures, the height samples and dispose(), which frees them.
     */
    async load(resolution: BaseResolution, options: EarthLoadOptions = {}) {
      const { layers, dispose } = await loadFiles(
        folder,
        [...mapFiles(resolution), ["terrain.bin", NoColorSpace]],
        options,
      );
      const [land, ocean, surface, lakes, terrain] = layers as [
        ...[Texture, Texture, Texture, Texture],
        Uint16Array,
      ];
      return { land, ocean, surface, lakes, terrain, dispose };
    },

    /**
     * Loads only the maps of a level, for a change during the flight. The terrain is the
     * same on every level.
     * Input: the detail level; the progress callback and the cancel signal; and the ocean
     * that the visible level shares with the new one, which is then not requested.
     * Returns the textures, for 16K with the eastern halves, and dispose(), which frees all
     * of them except the given one.
     */
    async loadMaps(
      resolution: EarthResolution,
      { ocean, ...options }: EarthLoadOptions & { ocean?: Texture } = {},
    ) {
      const all = mapFiles(resolution);
      const oceanFile = all[1][0];
      const files = ocean ? all.filter(([file]) => file !== oceanFile) : all;
      const { layers } = await loadFiles(folder, files, options);
      const textures = layers as Texture[];
      if (ocean) textures.splice(1, 0, ocean);
      const [land, sea, surface, lakes, landEast, surfaceEast, lakesEast] =
        textures;
      return {
        ...{ land, ocean: sea, surface, lakes },
        ...{ landEast, surfaceEast, lakesEast },
        /** Frees the textures. Input: the one that another set goes on using. */
        dispose(keep?: Texture) {
          textures.filter((texture) => texture !== keep).forEach(freeLayer);
        },
      };
    },

    /**
     * Loads the denser terrain of 4K: its height grid and its normal map, both or none.
     * Call it only during the flight, so that the start does not wait for it.
     * Input: the progress callback and the cancel signal.
     * Returns the samples, the normal map, whose pixels are data, and dispose().
     */
    async loadTerrainDetail(options: EarthLoadOptions = {}) {
      const { layers, dispose } = await loadFiles(
        folder,
        [
          [DETAIL_FILE, NoColorSpace],
          [NORMAL_FILE, NoColorSpace],
        ],
        options,
      );
      const [samples, normals] = layers as [Uint16Array, Texture];
      return { samples, normals, dispose };
    },

    /**
     * Loads one terrain tile of 8K or 16K: its height grid and its normal map, both or
     * none. The tiles are loaded only around the aircraft, during the flight.
     * Input: the level, row and column, the progress callback and the cancel signal.
     * Returns the samples, the normal map, whose pixels are data, and dispose().
     */
    async loadTile(
      level: TileLevel,
      row: number,
      column: number,
      options: EarthLoadOptions = {},
    ) {
      const { layers, dispose } = await loadFiles(
        folder,
        tileFiles(level, row, column).map((file) => [file, NoColorSpace]),
        options,
      );
      const [samples, normals] = layers as [Uint16Array, Texture];
      return { samples, normals, dispose };
    },

    /**
     * Loads earth.png, the globe of the builds without the Earth package. It is part of
     * the application, not of the package, but fails in the same way.
     * Input: the progress callback and the cancel signal.
     * Returns the texture, whose first row is the south, and dispose().
     */
    async loadPicture(options: EarthLoadOptions = {}) {
      const { layers, dispose } = await loadFiles(
        appBase,
        [["earth.png", SRGBColorSpace, "default"]],
        options,
      );
      return { picture: layers[0] as Texture, dispose };
    },

    /**
     * Loads the optional list of the cities. Call it only when the player needs it; call
     * it again to retry.
     * Input: the progress callback and the cancel signal.
     * Returns the checked cities. A wrong list is refused like a missing one.
     */
    async loadCities(options: EarthLoadOptions = {}) {
      const { layers } = await loadFiles(
        folder,
        [[CITIES_FILE, NoColorSpace]],
        options,
      );
      return layers[0] as City[];
    },

    /**
     * Loads the optional rivers of the whole world. Call it only when the layer is switched
     * on; call it again to retry.
     * Input: the progress callback and the cancel signal.
     * Returns the checked rivers. A wrong file is refused like a missing one.
     */
    async loadRivers(options: EarthLoadOptions = {}) {
      const { layers } = await loadFiles(
        folder,
        [[RIVERS_FILE, NoColorSpace]],
        options,
      );
      return layers[0] as River[];
    },

    /**
     * Loads the optional map of the city lights. Call it only when the lights are switched on;
     * call it again to retry. It is independent of loadCities().
     * Input: the progress callback and the cancel signal, and the map of the wanted size.
     * Returns the texture and dispose(). Its only channel is the brightness, which is data.
     */
    async loadLights(
      options: EarthLoadOptions = {},
      file: NightFile = NIGHT_FILES[0],
    ) {
      const { layers, dispose } = await loadFiles(
        folder,
        [[file, NoColorSpace]],
        options,
      );
      const lights = layers[0] as Texture;
      // The picture is grey, so one channel takes a quarter of the graphics memory.
      lights.format = RedFormat;
      return { lights, dispose };
    },

    /** Allows loadWater() and loadNoise(). Call it after the first playable frame is drawn. */
    markFirstFrame() {
      firstFrame = true;
    },

    /**
     * Reads which optional levels and night maps the package has. Call it after the first
     * playable frame, so that the start does not wait for it.
     * Input: the cancel signal.
     * Returns what can be offered; nothing if the manifest cannot be read. Rejects only if
     * it was cancelled or called too early.
     */
    async loadAvailability(
      options: EarthLoadOptions = {},
    ): Promise<Availability> {
      if (!firstFrame)
        throw new Error("The manifest must wait for the first frame.");
      try {
        const { layers } = await loadFiles(
          folder,
          [[MANIFEST_FILE, NoColorSpace]],
          options,
        );
        return layers[0] as Availability;
      } catch (cause) {
        options.signal?.throwIfAborted();
        console.warn("Only the levels up to 4K are offered.", cause);
        return NO_AVAILABILITY;
      }
    },

    /**
     * Loads the two optional wave textures. A failure does not affect the
     * layers of load().
     * Input: the progress callback and the cancel signal.
     * Returns two textures and dispose(); rejects without a request if
     * markFirstFrame() was not called yet.
     */
    async loadWater(options: EarthLoadOptions = {}) {
      if (!firstFrame)
        throw new Error("The water layers must wait for the first frame.");
      const { layers, dispose } = await loadFiles(
        folder,
        [
          ["wave-a.png", NoColorSpace],
          ["wave-b.png", NoColorSpace],
        ],
        options,
      );
      const [waveA, waveB] = layers as [Texture, Texture];
      return { waveA, waveB, dispose };
    },

    /**
     * Loads the optional noise of the foam. It is separate from loadWater(), so a failure
     * of one does not stop the other.
     * Input: the progress callback and the cancel signal.
     * Returns the texture and dispose(); rejects without a request if markFirstFrame()
     * was not called yet.
     */
    async loadNoise(options: EarthLoadOptions = {}) {
      if (!firstFrame)
        throw new Error("The noise must wait for the first frame.");
      const { layers, dispose } = await loadFiles(
        folder,
        [["noise.png", NoColorSpace]],
        options,
      );
      return { noise: layers[0] as Texture, dispose };
    },
  };
}
