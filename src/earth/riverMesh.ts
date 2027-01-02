// The picture of the rivers: one mesh with a strip for every river. The strips are widened in
// the shader, so the geometry never changes with the camera. See docs/rivers.md.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
} from "three";
import { RIVER_DEPTH_LEAD, RIVER_WIDTH } from "../scale.ts";
import { SUN_SHADER } from "./dayNight.ts";
import { LAKE_COLOR } from "./material.ts";
import type { RiverLine } from "./rivers.ts";
import type { SurfaceRadius } from "./terrain.ts";
import fragmentShader from "./shaders/river.frag.glsl?raw";
import vertexShader from "./shaders/river.vert.glsl?raw";

/** The smallest width of a river is this plus its width in the data, in CSS pixels. */
export const MIN_PIXELS = 1;
/** Longest side at a sharp bend, in half widths; without a limit it would be a spike. */
const LONGEST_SIDE = 2;

/**
 * Prepares moving single points of the rivers with the ground, so that a change of one
 * terrain tile does not rebuild the whole mesh.
 * Input: a mesh of createRiverMesh(), and the numbers of the tiles of a direction.
 * Returns a function that puts the points of the given tiles on the ground again. A point
 * is the pair of vertices of both sides of a strip.
 */
export function createRiverFollower(
  mesh: Mesh,
  tileOf: (direction: Vector3) => number,
) {
  const positions = mesh.geometry.getAttribute("position") as BufferAttribute;
  /** The first vertex of every point, by the tile of the point. */
  const byTile = new Map<number, number[]>();
  const direction = new Vector3();
  for (let i = 0; i < positions.count; i += 2) {
    const tile = tileOf(direction.fromBufferAttribute(positions, i));
    const points = byTile.get(tile);
    if (points) points.push(i);
    else byTile.set(tile, [i]);
  }

  return (tiles: Iterable<number>, surfaceRadius: SurfaceRadius) => {
    positions.clearUpdateRanges();
    for (const tile of tiles) {
      const points = byTile.get(tile);
      if (!points) continue;
      for (const i of points) {
        direction.fromBufferAttribute(positions, i).normalize();
        const radius = surfaceRadius(direction);
        direction.multiplyScalar(radius);
        positions.setXYZ(i, direction.x, direction.y, direction.z);
        positions.setXYZ(i + 1, direction.x, direction.y, direction.z);
      }
      // The points of a tile lie close together in the buffer.
      const first = points[0] * 3;
      positions.addUpdateRange(first, (points.at(-1)! + 2) * 3 - first);
      positions.needsUpdate = true;
    }
  };
}

/** Returns the points of a line without the ones that repeat the previous one. */
function distinctPoints({ points }: RiverLine): Vector3[] {
  const result: Vector3[] = [];
  for (let i = 0; i < points.length; i += 3) {
    const point = new Vector3().fromArray(points, i);
    if (!result.at(-1)?.equals(point)) result.push(point);
  }
  return result;
}

/**
 * Calculates how a side of the strip leaves the line at each point.
 * Input: at least two different neighbouring points on the ground.
 * Returns the left and the right offset of every point, for half a width of 1. They are
 * level. At a bend they are longer, so that the width stays the same; at the two ends they
 * also reach outwards, so that two parts of a river meet without a gap.
 */
function sideOffsets(points: Vector3[]): [Vector3, Vector3][] {
  /** The level direction to the right of every segment, a unit vector. */
  const rights = points
    .slice(1)
    .map((point, i) =>
      point.clone().sub(points[i]).cross(points[i]).normalize(),
    );
  return points.map((point, i) => {
    const before = rights[Math.max(i - 1, 0)];
    const after = rights[Math.min(i, rights.length - 1)];
    const up = point.clone().normalize();
    const right = before.clone().add(after).projectOnPlane(up);
    // A line that turns back has no middle direction.
    if (right.length() < 1e-3) right.copy(after);
    right.normalize();
    right.divideScalar(Math.max(right.dot(after), 1 / LONGEST_SIDE));
    const outwards = new Vector3();
    if (i === 0) outwards.crossVectors(right, up);
    else if (i === points.length - 1) outwards.crossVectors(up, right);
    return [right.clone().negate().add(outwards), right.add(outwards)];
  });
}

/**
 * Creates the mesh of the rivers.
 * Input: the lines of projectRivers(), and the direction of the Sun, which is shared and not
 * copied; without it, it is day everywhere.
 * Returns one mesh for all of them, which is drawn in one step above the globe and below the
 * shadows. It reads the size of the picture itself. It is not moved or turned.
 */
export function createRiverMesh(
  lines: readonly RiverLine[],
  sunDirection: Readonly<Vector3> = new Vector3(),
) {
  const positions: number[] = [];
  const offsets: number[] = [];
  const widths: number[] = [];
  const indices: number[] = [];
  for (const line of lines) {
    const points = distinctPoints(line);
    if (points.length < 2) continue;
    sideOffsets(points).forEach((sides, i) => {
      const vertex = widths.length;
      for (const side of sides) {
        positions.push(...points[i].toArray());
        offsets.push(...side.toArray());
        widths.push(line.width);
      }
      if (i > 0)
        indices.push(
          ...[vertex - 2, vertex - 1, vertex],
          ...[vertex, vertex - 1, vertex + 1],
        );
    });
  }
  const geometry = new BufferGeometry();
  const add = (name: string, values: number[], size: number) =>
    geometry.setAttribute(
      name,
      new BufferAttribute(new Float32Array(values), size),
    );
  add("position", positions, 3);
  add("offset", offsets, 3);
  add("width", widths, 1);
  geometry.setIndex(indices);

  const viewHeight = { value: 1 };
  const material = new ShaderMaterial({
    vertexShader: SUN_SHADER + vertexShader,
    fragmentShader,
    uniforms: {
      sunDirection: { value: sunDirection },
      // The same colour as the lakes. Color converts the sRGB value to linear.
      color: { value: new Color(LAKE_COLOR) },
      riverWidth: { value: RIVER_WIDTH },
      minPixels: { value: MIN_PIXELS },
      depthLead: { value: RIVER_DEPTH_LEAD },
      viewHeight,
    },
    // Transparent, so it is drawn after the globe; it must not hide the shadows above it.
    transparent: true,
    depthWrite: false,
    // At a sharp bend a triangle may turn over.
    side: DoubleSide,
  });
  const mesh = new Mesh(geometry, material);
  // The rivers are all around the Earth, so some of them are always in the picture.
  mesh.frustumCulled = false;
  const size = new Vector2();
  mesh.onBeforeRender = (renderer) => {
    viewHeight.value = renderer.getSize(size).y;
  };
  return mesh;
}
