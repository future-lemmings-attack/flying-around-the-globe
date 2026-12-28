// Which names of cities can be written on the screen, and where. It only calculates;
// src/cityNameLayer.ts draws the result. See docs/destination.md.
import { Vector3, type PerspectiveCamera } from "three";
import { RADIUS } from "../scale.ts";

/** Smallest free space around a name, in CSS pixels. */
const MARGIN = 4;
/** Half of the square in the middle that belongs to the plane, relative to the height. */
const PLANE_AREA = 0.07;

/** A name that could be written next to a point of the screen, in CSS pixels. */
export interface NameBox {
  /** The id of the city. */
  id: string;
  /** The point of the city. */
  x: number;
  y: number;
  /** Space between the point and the text. */
  gap: number;
  /** Size of the text. */
  width: number;
  height: number;
  /** Whether it is the destination, which comes first and is always moved into the picture. */
  selected: boolean;
}

/** The place of a visible name: the left upper corner of the text, in CSS pixels. */
export interface PlacedName extends NameBox {
  left: number;
  top: number;
}

/**
 * Finds a point of the scene on the screen.
 * Input: the point, the camera with up-to-date matrices, and the size of the picture in CSS
 * pixels.
 * Returns the pixels from the left upper corner, or undefined if the point is outside of the
 * picture or behind the horizon. A high point is visible from farther away than the ground.
 */
export function placeOnScreen(
  point: Vector3,
  camera: PerspectiveCamera,
  width: number,
  height: number,
): { x: number; y: number } | undefined {
  /** The angle between a place and the horizon that is seen from there. */
  const toHorizon = (place: Vector3) =>
    Math.acos(Math.min(1, RADIUS / place.length()));
  if (
    point.angleTo(camera.position) >
    toHorizon(point) + toHorizon(camera.position)
  )
    return undefined;
  const { x, y, z } = point.clone().project(camera);
  if (Math.abs(x) > 1 || Math.abs(y) > 1 || Math.abs(z) > 1) return undefined;
  return { x: ((x + 1) / 2) * width, y: ((1 - y) / 2) * height };
}

type Area = Record<"left" | "right" | "top" | "bottom", number>;

/** Tells whether two areas have a common part. */
const overlap = (a: Area, b: Area) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * Chooses the names that can be written without covering each other. The destination comes
 * first, then the names of the previous picture, so they do not flicker, then the rest in the
 * order of the list. Only the destination may cover the plane.
 * Input: the names, the size of the picture, and the ids of the previous picture.
 * Returns the chosen names with their places.
 */
export function layoutNames(
  names: readonly NameBox[],
  width: number,
  height: number,
  shown: ReadonlySet<string>,
): PlacedName[] {
  const rank = ({ id, selected }: NameBox) =>
    selected ? 0 : shown.has(id) ? 1 : 2;
  const plane = height * PLANE_AREA;
  const taken: Area[] = [
    {
      left: width / 2 - plane,
      right: width / 2 + plane,
      top: height / 2 - plane,
      bottom: height / 2 + plane,
    },
  ];
  const placed: PlacedName[] = [];
  for (const name of [...names].sort((a, b) => rank(a) - rank(b))) {
    const { x, y, gap, selected } = name;
    let left = x + gap;
    if (left + name.width > width && x - gap >= name.width)
      left = x - gap - name.width;
    let top = y - name.height / 2;
    if (selected) {
      left = Math.max(0, Math.min(left, width - name.width));
      top = Math.max(0, Math.min(top, height - name.height));
    } else if (
      left + name.width > width ||
      top < 0 ||
      top + name.height > height
    )
      continue;
    // The point belongs to the name too, so no other name can hide it.
    const area = {
      left: Math.min(left, x - gap) - MARGIN,
      right: Math.max(left + name.width, x + gap) + MARGIN,
      top: top - MARGIN,
      bottom: top + name.height + MARGIN,
    };
    if (!selected && taken.some((other) => overlap(area, other))) continue;
    taken.push(area);
    placed.push({ ...name, left, top });
  }
  return placed;
}
