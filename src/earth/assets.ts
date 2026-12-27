// Browser loader of the Earth asset package. It downloads and decodes the files the
// game needs, always from the game's own origin and from the version in the lock.
// Usage, errors and cleanup are described in docs/earth-assets.md.
import { NoColorSpace, SRGBColorSpace, Texture, type ColorSpace } from "three";
import { version } from "../../earth-assets.lock.json";

/** Number of height samples in terrain.bin: 513 columns and 257 rows. */
const TERRAIN_SAMPLES = 513 * 257;

/** The detail level of the four maps. */
export type EarthResolution = "1k" | "2k" | "4k";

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

/** A prepared file: a texture, or the height samples of the terrain. */
type Layer = Texture | Uint16Array;

/** A file of the package and the colour space of its texture. */
type LayerFile = [file: string, colorSpace: ColorSpace];

/** Tells which file could not be loaded, and the HTTP status if there was one. */
export class EarthAssetError extends Error {
  readonly file: string;
  readonly status: number | undefined;

  /**
   * Input: the path inside the package, the HTTP status or undefined if no
   * response arrived, and the original error.
   */
  constructor(file: string, status: number | undefined, cause: unknown) {
    const answer = status === undefined ? "" : ` (HTTP ${status})`;
    super(`Cannot load ${file}${answer}: ${cause}`, { cause });
    this.name = "EarthAssetError";
    this.file = file;
    this.status = status;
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
 * Input: the content of terrain.bin.
 * Returns the unsigned 16-bit samples, row by row from north to south; throws if the
 * size is wrong.
 */
function decodeTerrain(data: ArrayBuffer): Uint16Array {
  const bytes = TERRAIN_SAMPLES * Uint16Array.BYTES_PER_ELEMENT;
  if (data.byteLength !== bytes)
    throw new Error(`expected ${bytes} bytes, received ${data.byteLength}`);
  const view = new DataView(data);
  const samples = new Uint16Array(TERRAIN_SAMPLES);
  for (let i = 0; i < samples.length; i++)
    samples[i] = view.getUint16(i * Uint16Array.BYTES_PER_ELEMENT, true);
  return samples;
}

/**
 * Decodes a map.
 * Input: the image file and the colour space of its texture.
 * Returns a texture that owns the decoded bitmap.
 */
async function decodeTexture(
  image: Blob,
  colorSpace: ColorSpace,
): Promise<Texture> {
  const bitmap = await createImageBitmap(image, {
    // The masks and waves store data, so the browser must not change the values.
    colorSpaceConversion: "none",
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
 * Input: the layer; the terrain needs no cleanup.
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
  const loadFile = async ([file, colorSpace]: LayerFile) => {
    let status: number | undefined;
    let layer: Layer;
    try {
      const response = await fetch(folder + file, {
        // Neither a wrong address nor a redirect may lead to another server.
        mode: "same-origin",
        redirect: "error",
        signal: operation.signal,
      });
      status = response.status;
      if (!response.ok) throw new Error("the server refused the request");
      layer =
        file === "terrain.bin"
          ? decodeTerrain(await response.arrayBuffer())
          : await decodeTexture(await response.blob(), colorSpace);
    } catch (cause) {
      // After the first failure this has no effect: the first reason is kept.
      operation.abort(new EarthAssetError(file, status, cause));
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
  let firstFrame = false;

  return {
    /**
     * Loads the five files needed at startup. Call it again to retry.
     * Input: the detail level, the progress callback and the cancel signal.
     * Returns four textures, the height samples and dispose(), which frees them.
     */
    async load(resolution: EarthResolution, options: EarthLoadOptions = {}) {
      const { layers, dispose } = await loadFiles(
        folder,
        [
          [`${resolution}/land.webp`, SRGBColorSpace],
          [`${resolution}/ocean.webp`, SRGBColorSpace],
          [`${resolution}/surface.png`, NoColorSpace],
          [`${resolution}/lakes.png`, NoColorSpace],
          ["terrain.bin", NoColorSpace],
        ],
        options,
      );
      const [land, ocean, surface, lakes, terrain] = layers as [
        ...[Texture, Texture, Texture, Texture],
        Uint16Array,
      ];
      return { land, ocean, surface, lakes, terrain, dispose };
    },

    /** Allows loadWater(). Call it after the first playable frame is drawn. */
    markFirstFrame() {
      firstFrame = true;
    },

    /**
     * Loads the optional wave and noise textures. A failure does not affect the
     * layers of load().
     * Input: the progress callback and the cancel signal.
     * Returns three textures and dispose(); rejects without a request if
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
          ["noise.png", NoColorSpace],
        ],
        options,
      );
      const [waveA, waveB, noise] = layers as [Texture, Texture, Texture];
      return { waveA, waveB, noise, dispose };
    },
  };
}
