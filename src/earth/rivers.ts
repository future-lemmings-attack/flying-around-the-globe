// The rivers: the check of their data, their lines on the terrain, and the layer that is
// downloaded only when it is switched on. The drawing is in riverMesh.ts. See docs/rivers.md.
import { Group, MathUtils, Vector3, type Material, type Mesh } from "three";
import { latLonToVector } from "../flight.ts";
import { isWithin } from "./cities.ts";
import { createRiverFollower, createRiverMesh } from "./riverMesh.ts";
import { tileKeyAt, type TileLevel } from "./tiles.ts";
import type { SurfaceRadius } from "./terrain.ts";

/**
 * Longest distance between two neighbouring points of a line, in radians: a quarter of a cell
 * of the terrain. Longer steps would cut through the mountains.
 */
const LONGEST_STEP = (2 * Math.PI) / 512 / 4;
/** The same for the detail terrain, whose cells are half as wide. */
const DETAIL_STEP = LONGEST_STEP / 2;
/** Above 16K tiles, whose cells are as long as DETAIL_STEP. */
const TILE_STEP = DETAIL_STEP / 2;
/** Shortest time between two moves of the points while tiles blend, in seconds. */
const FOLLOW_INTERVAL = 0.1;

/** A river of rivers/global.geojson. A long river consists of several of them. */
export interface River {
  /** Unique; the parts of a river have the same name. */
  id: string;
  /** Null for a few small rivers. */
  name: string | null;
  /** Relative width for a map, not a length in metres. */
  width: number;
  /** Longitude and latitude in degrees; east and north are positive. */
  coordinates: [lon: number, lat: number][];
}

/** A river as a line on the surface of the globe. */
export interface RiverLine extends Pick<River, "id" | "name" | "width"> {
  /** The x, y and z of every point after each other, in scene units. */
  points: Float32Array;
}

/** Tells whether a value is a list of at least two [longitude, latitude] pairs. */
const isLine = (value: unknown): value is River["coordinates"] =>
  Array.isArray(value) &&
  value.length >= 2 &&
  value.every(
    (point) =>
      Array.isArray(point) && isWithin(point[0], 180) && isWithin(point[1], 90),
  );

/**
 * Checks the content of rivers/global.geojson.
 * Input: the parsed JSON, a FeatureCollection of LineStrings.
 * Returns the rivers in the same order; throws an Error that names the first wrong entry.
 */
export function parseRivers(data: unknown): River[] {
  const features = (data as { features?: unknown } | null)?.features;
  if (!Array.isArray(features))
    throw new Error("the data is not a list of rivers");
  const ids = new Set<string>();
  return features.map((feature, i) => {
    const { id, name, width } = feature?.properties ?? {};
    const { type, coordinates } = feature?.geometry ?? {};
    const valid =
      typeof id === "string" &&
      !ids.has(id) &&
      (name === null || typeof name === "string") &&
      typeof width === "number" &&
      width > 0 &&
      type === "LineString" &&
      isLine(coordinates);
    if (!valid) throw new Error(`wrong river at index ${i}`);
    ids.add(id);
    return { id, name, width, coordinates };
  });
}

/**
 * Puts the rivers on the ground.
 * Input: the rivers, the surface as raiseTerrain() returns it, and the longest distance
 * between two points of a line.
 * Returns one line for every river, in the same order. A line contains every point of the
 * source, and more points between them along the great circle, so that it follows the terrain.
 */
export function projectRivers(
  rivers: readonly River[],
  surfaceRadius: SurfaceRadius,
  longestStep = LONGEST_STEP,
): RiverLine[] {
  const direction = new Vector3();
  return rivers.map(({ id, name, width, coordinates }) => {
    const points: number[] = [];
    /** Adds the point of the ground in the direction, which is a unit vector. */
    const add = () => {
      const radius = surfaceRadius(direction);
      points.push(...direction.toArray().map((value) => value * radius));
    };
    const corners = coordinates.map(([lon, lat]) =>
      latLonToVector(MathUtils.degToRad(lat), MathUtils.degToRad(lon)),
    );
    direction.copy(corners[0]);
    add();
    for (let i = 1; i < corners.length; i++) {
      const [from, to] = [corners[i - 1], corners[i]];
      // Two equal points still need one step.
      const steps = Math.max(Math.ceil(from.angleTo(to) / longestStep), 1);
      for (let step = 1; step <= steps; step++) {
        direction.lerpVectors(from, to, step / steps).normalize();
        add();
      }
    }
    return { id, name, width, points: new Float32Array(points) };
  });
}

/**
 * Creates the layer of the rivers. It is off, and it requests nothing until it is switched on.
 * Input: the download of the rivers, which may reject, the surface of raiseTerrain(), and
 * the direction of the Sun, see createRiverMesh().
 * Returns the switch, the lines, and the group with their mesh, which belongs in the scene.
 */
export function createRiverLayer(
  load: () => Promise<River[]>,
  surfaceRadius: SurfaceRadius,
  sunDirection?: Readonly<Vector3>,
) {
  let enabled = false;
  const group = new Group();
  group.visible = false;
  /** Kept after switching off, so the file is downloaded only once. */
  let lines: RiverLine[] = [];
  /** The running or finished download; undefined before the first one and after a failure. */
  let loading: Promise<void> | undefined;

  /** The downloaded rivers, from which the lines can be made again. */
  let rivers: River[] = [];
  let onDetail = false;
  let tileLevel: TileLevel | undefined;
  /** The distance of the points for the ground that is drawn. */
  const step = () =>
    tileLevel === "16k" ? TILE_STEP : onDetail ? DETAIL_STEP : LONGEST_STEP;
  /** Moves the points of some tiles of the present mesh. */
  let follower: ReturnType<typeof createRiverFollower> | undefined;
  /** The tiles whose points wait for the next move, and the time since the last one. */
  const waiting = new Set<number>();
  let since = 0;

  /** Makes the lines and their mesh on the present ground, and removes the old mesh. */
  const draw = () => {
    const projected = projectRivers(rivers, surfaceRadius, step());
    const mesh = createRiverMesh(projected, sunDirection);
    for (const old of [...group.children] as Mesh[]) {
      group.remove(old);
      old.geometry.dispose();
      (old.material as Material).dispose();
    }
    group.add(mesh);
    lines = projected;
    follower = createRiverFollower(mesh, tileKeyAt);
  };

  /** Downloads and projects the rivers. Never rejects: the flight goes on without them. */
  const prepare = async () => {
    try {
      rivers = await load();
      draw();
    } catch (cause) {
      console.warn("The rivers are missing.", cause);
      loading = undefined;
    }
  };

  return {
    /** Contains the mesh after the download; visible while the layer is on. */
    group,

    /** The lines on the ground; empty while the layer is off or its data is not ready. */
    get lines(): readonly RiverLine[] {
      return enabled ? lines : [];
    },

    /**
     * Puts the downloaded rivers on a changed ground; before the download it only notes
     * which ground it is.
     * Input: whether the ground is the detail terrain, which needs more points.
     */
    refresh(detail: boolean) {
      onDetail = detail;
      if (rivers.length > 0) draw();
    },

    /**
     * Notes which terrain tiles are shown; the rivers are made again only if their points
     * need another distance.
     * Input: the level of the tiles, or undefined without tiles.
     */
    setTileLevel(level: TileLevel | undefined) {
      const before = step();
      tileLevel = level;
      if (step() !== before && rivers.length > 0) draw();
    },

    /**
     * Moves the points of changed terrain tiles onto the ground, at most every
     * FOLLOW_INTERVAL while the changes go on. The points of `lines` are not changed.
     * Input: the numbers of the tiles that have changed in this frame, which may be none,
     * and the seconds of the frame.
     */
    follow(places: ReadonlySet<number>, delta: number) {
      for (const place of places) waiting.add(place);
      since += delta;
      if (waiting.size === 0) return;
      if (places.size > 0 && since < FOLLOW_INTERVAL) return;
      follower?.(waiting, surfaceRadius);
      waiting.clear();
      since = 0;
    },

    /**
     * Switches the layer. The first switching on downloads the rivers; after a failure the
     * next one tries it again.
     * Input: whether the layer is on.
     * Resolves when the lines are ready or the download has failed; never rejects.
     */
    async setEnabled(on: boolean) {
      enabled = on;
      group.visible = on;
      if (on) await (loading ??= prepare());
    },
  };
}
