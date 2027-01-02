// Downloads the terrain tiles of 8K and 16K around the aircraft, blends them in and out and
// frees the distant ones. It needs no DOM and no WebGL, so Vitest can test it. See
// docs/terrain.md.
import {
  Group,
  Mesh,
  type ShaderMaterial,
  type Texture,
  type Vector3,
  type Vector4,
} from "three";
import type { EarthLoadOptions, EarthResolution } from "./assets.ts";
import type { Overlay } from "./surface.ts";
import type { SurfaceRadius } from "./terrain.ts";
import {
  createTile,
  createTileMaterial,
  tileRadius,
  type TerrainTile,
} from "./tileMesh.ts";
import {
  MAX_TILES,
  neighbourBlends,
  selectTiles,
  TILE_COLUMNS,
  TILE_KEEP_ANGLE,
  TILE_LOAD_ANGLE,
  tileKey,
  tileKeyAt,
  type TileLevel,
} from "./tiles.ts";

/** Time in which a tile moves from the High ground to its own heights, in seconds. */
export const TILE_BLEND_SECONDS = 1.5;
/** Most downloads at a time, so that the other files of the game get their turn. */
const MAX_LOADING = 2;
/** Wait before a failed tile is tried again, and the longest one, in seconds. */
const FIRST_RETRY = 30;
const LONGEST_RETRY = 300;

/** The two files of a tile with the function that frees them. */
export interface TileData {
  samples: Uint16Array;
  normals: Texture;
  dispose: () => void;
}

export interface TerrainTilesOptions {
  /** Downloads the height grid and the normal map of a tile: both or none. */
  load: (
    level: TileLevel,
    row: number,
    column: number,
    options: EarthLoadOptions,
  ) => Promise<TileData>;
  /** Copies a normal map to the graphics card before its tile is shown. */
  upload: (map: Texture) => Promise<void>;
  /** The High ground without tiles, on which they are built. */
  ground: SurfaceRadius;
  /** The material of the globe, whose uniforms the tiles share. */
  material: ShaderMaterial;
  /** Aborted when the game stops: the downloads stop too. */
  signal: AbortSignal;
}

/**
 * Tells which tiles the game should show.
 * Input: the visible level of the maps, whether the High terrain is drawn, and the levels
 * whose tiles the package has.
 * Returns the level of the tiles, or undefined for none.
 */
export function tileLevelFor(
  level: EarthResolution,
  highReady: boolean,
  available: ReadonlySet<TileLevel>,
): TileLevel | undefined {
  if (level !== "8k" && level !== "16k") return undefined;
  return highReady && available.has(level) ? level : undefined;
}

/** A tile in the scene. */
interface Resident {
  tile: TerrainTile;
  mesh: Mesh;
  material: ShaderMaterial;
  data: TileData;
  /** The blend the tile moves to: 1 while it is wanted. */
  target: 0 | 1;
}

/** A download, and its files after they have arrived. */
interface Pending {
  level: TileLevel;
  own: AbortController;
  data?: TileData;
  uploading?: boolean;
}

/**
 * Creates the controller of the tiles.
 * Input: see TerrainTilesOptions.
 * Returns the group of the meshes, update() for every frame, the ground with the tiles,
 * reset() and the numbers for the tests.
 */
export function createTerrainTiles({
  load,
  upload,
  ground,
  material,
  signal,
}: TerrainTilesOptions) {
  const group = new Group();
  /** By tileKey(): one drawn tile and one pending download for a place. */
  const residents = new Map<number, Resident>();
  const pending = new Map<number, Pending>();
  /** When a failed tile may be tried again, and how long the wait was. */
  const failed = new Map<
    number,
    { level: TileLevel; at: number; wait: number }
  >();
  /** The numbers of the drawn tiles, below which the globe is hidden. */
  const covered = new Set<number>();
  let clock = 0;

  /** Notes a failure, so that the place stays on the High ground for a while. */
  const fail = (key: number, level: TileLevel, cause: unknown) => {
    const last = failed.get(key);
    const wait =
      last?.level === level
        ? Math.min(last.wait * 2, LONGEST_RETRY)
        : FIRST_RETRY;
    failed.set(key, { level, at: clock + wait, wait });
    console.warn("A terrain tile is missing.", cause);
  };

  /** Stops a download and frees what has arrived. */
  const drop = (key: number) => {
    const entry = pending.get(key);
    if (!entry) return;
    pending.delete(key);
    entry.own.abort();
    entry.data?.dispose();
  };

  /** Takes a tile out of the scene and frees it. */
  const remove = (key: number) => {
    const resident = residents.get(key)!;
    residents.delete(key);
    covered.delete(key);
    group.remove(resident.mesh);
    resident.tile.geometry.dispose();
    resident.material.dispose();
    resident.data.dispose();
  };

  /** Downloads the files of a tile; they wait in `pending` until they are shown. */
  const start = async (key: number, level: TileLevel) => {
    const own = new AbortController();
    const entry: Pending = { level, own };
    pending.set(key, entry);
    try {
      const data = await load(
        level,
        Math.floor(key / TILE_COLUMNS),
        key % TILE_COLUMNS,
        { signal: own.signal },
      );
      if (own.signal.aborted) return data.dispose();
      entry.data = data;
    } catch (cause) {
      if (own.signal.aborted) return;
      pending.delete(key);
      fail(key, level, cause);
    }
  };

  /** Copies the normal map to the card and puts the tile into the scene at blend 0. */
  const show = async (key: number, entry: Pending) => {
    const { data, level, own } = entry;
    entry.uploading = true;
    try {
      await upload(data!.normals);
      if (own.signal.aborted) return;
      const tile = createTile(
        level,
        Math.floor(key / TILE_COLUMNS),
        key % TILE_COLUMNS,
        data!.samples,
        ground,
      );
      const own3d = createTileMaterial(material, data!.normals, level);
      const mesh = new Mesh(tile.geometry, own3d);
      pending.delete(key);
      failed.delete(key);
      residents.set(key, {
        ...{ tile, mesh, material: own3d, data: data! },
        target: 1,
      });
      covered.add(key);
      group.add(mesh);
    } catch (cause) {
      if (own.signal.aborted) return;
      drop(key);
      fail(key, level, cause);
    }
  };

  /** Frees everything at once, for example when the High terrain is removed. */
  const reset = () => {
    for (const key of [...pending.keys()]) drop(key);
    for (const key of [...residents.keys()]) remove(key);
  };
  signal.addEventListener("abort", reset);

  /**
   * Gives every tile the blends of its borders and passes them to its shader. A neighbour
   * of another level has other edge heights, so it counts as missing.
   * Returns the tiles whose look has changed.
   */
  const join = (moved: Set<number>) => {
    for (const [key, { tile, material: own3d }] of residents) {
      const borders = neighbourBlends(tile.row, tile.column, (row, column) => {
        const other = residents.get(tileKey({ row, column }))?.tile;
        return other?.level === tile.level ? other.blend : 0;
      });
      const same = (a: number[], b: number[]) => a.every((v, i) => v === b[i]);
      if (
        !same(borders.edges, tile.borders.edges) ||
        !same(borders.corners, tile.borders.corners)
      )
        moved.add(key);
      tile.borders = borders;
      const { uniforms } = own3d;
      uniforms.tileBlend.value = tile.blend;
      (uniforms.tileEdges.value as Vector4).fromArray(borders.edges);
      (uniforms.tileCorners.value as Vector4).fromArray(borders.corners);
    }
    return moved;
  };

  /** The ground with the tiles above it; see Overlay. It allocates nothing. */
  const surface: Overlay = (direction, under) => {
    const resident = residents.get(tileKeyAt(direction));
    return resident ? tileRadius(resident.tile, direction) : under(direction);
  };

  return {
    /** The meshes of the tiles, which belong into the scene. */
    group,
    /** The numbers of the drawn tiles, for showTiles(). */
    covered: covered as ReadonlySet<number>,
    surface,
    reset,

    /** The drawn tiles and the downloads. */
    get state() {
      return { resident: residents.size, loading: pending.size };
    },

    /** The blend of every drawn tile, for the tests. */
    blends: () => [...residents.values()].map(({ tile }) => tile.blend),

    /**
     * Starts the downloads, shows at most one new tile and moves the blends.
     * Input: the level of tileLevelFor(), the flight and the seconds of the frame.
     * Returns the numbers of the tiles whose ground has changed, also of removed ones.
     */
    update(
      level: TileLevel | undefined,
      { position, heading }: { position: Vector3; heading: Vector3 },
      delta: number,
    ): ReadonlySet<number> {
      clock += delta;
      const wanted = level
        ? selectTiles(position, heading, TILE_LOAD_ANGLE).map(tileKey)
        : [];
      const kept = new Set(
        level
          ? selectTiles(position, heading, TILE_KEEP_ANGLE).map(tileKey)
          : [],
      );

      for (const [key, entry] of [...pending])
        if (entry.level !== level || !kept.has(key)) drop(key);
      let loading = [...pending.values()].filter(({ data }) => !data).length;
      for (const key of wanted) {
        if (loading >= MAX_LOADING) break;
        const wait = failed.get(key);
        if (
          pending.has(key) ||
          residents.get(key)?.tile.level === level ||
          (wait && wait.level === level && clock < wait.at)
        )
          continue;
        void start(key, level!);
        loading++;
      }

      for (const [key, resident] of residents) {
        // A tile of the other level stays until its replacement has arrived.
        const replaced = Boolean(
          resident.tile.level !== level && pending.get(key)?.data,
        );
        resident.target = kept.has(key) && !replaced ? 1 : 0;
      }
      const uploading = [...pending.values()].some((entry) => entry.uploading);
      const next = wanted.find(
        (key) => pending.get(key)?.data && !residents.has(key),
      );
      // The tiles that fade out still use memory, so a new one waits for their place.
      if (!uploading && next !== undefined && residents.size < MAX_TILES)
        void show(next, pending.get(next)!);

      const moved = new Set<number>();
      const step = delta / TILE_BLEND_SECONDS;
      for (const [key, { tile, target }] of [...residents]) {
        const blend =
          target > tile.blend
            ? Math.min(tile.blend + step, target)
            : Math.max(tile.blend - step, target);
        if (blend !== tile.blend) moved.add(key);
        tile.blend = blend;
        if (blend === 0 && target === 0) {
          moved.add(key);
          remove(key);
        }
      }
      return join(moved);
    },
  };
}
