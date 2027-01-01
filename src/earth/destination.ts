// The destination of the flight: the selected city and its pin on the ground. See
// docs/destination.md.
import {
  ConeGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  Vector3,
  type Scene,
} from "three";
import { latLonToVector } from "../flight.ts";
import { PIN_HEIGHT } from "../scale.ts";
import type { City } from "./cities.ts";
import type { SurfaceRadius } from "./terrain.ts";

const UP = new Vector3(0, 1, 0);
/** The head of the pin: its radius, and the height of its middle above the ground. */
export const PIN_HEAD = {
  radius: PIN_HEIGHT * 0.35,
  height: PIN_HEIGHT * 0.65,
};
/** Mean radius of the Earth in kilometres. */
const EARTH_RADIUS = 6371;
/**
 * The plane arrives this near to the city, in kilometres. The turning circle is larger, about
 * 400 km at cruising speed, so a full turn can still lead around a city beside the plane.
 */
export const ARRIVAL_DISTANCE = 250;

/**
 * Calculates the shortest way to a place on the globe.
 * Input: the position and the heading of the flight as perpendicular unit vectors, the
 * direction of the place as a unit vector, and the angle to keep where there is no single
 * shortest way: on the opposite side of the Earth and above the place itself.
 * Returns the direction of the way relative to the heading, in radians clockwise between −π
 * and π, and its length in kilometres.
 */
export function routeTo(
  position: Vector3,
  heading: Vector3,
  target: Vector3,
  previousAngle = 0,
): { angle: number; distance: number } {
  const distance = position.angleTo(target) * EARTH_RADIUS;
  const way = target.clone().addScaledVector(position, -target.dot(position));
  if (way.length() < 1e-6) return { angle: previousAngle, distance };
  const right = new Vector3().crossVectors(heading, position);
  return { angle: Math.atan2(way.dot(right), way.dot(heading)), distance };
}

/**
 * Creates the pin: its point is in the origin and it stands along +Y. Its materials ignore
 * the lights, so it looks the same everywhere and no light has to be added for it.
 */
function createPin(): Group {
  const headRadius = PIN_HEAD.radius;
  const cone = new ConeGeometry(headRadius * 0.7, PIN_HEIGHT - headRadius, 16);
  // The cone gets its point down, in the origin.
  cone.rotateX(Math.PI).translate(0, (PIN_HEIGHT - headRadius) / 2, 0);
  const head = new SphereGeometry(headRadius, 20, 12);
  head.translate(0, PIN_HEAD.height, 0);
  // Seen from above, the white middle separates the pin from the red deserts.
  const middle = new SphereGeometry(headRadius * 0.5, 16, 8);
  middle.translate(0, PIN_HEIGHT - headRadius * 0.4, 0);
  const red = new MeshBasicMaterial({ color: 0xe8203a });
  const white = new MeshBasicMaterial({ color: 0xffffff });
  const pin = new Group();
  pin.add(new Mesh(cone, red), new Mesh(head, red), new Mesh(middle, white));
  return pin;
}

export type Destination = ReturnType<typeof createDestination>;

/**
 * Creates the destination; nothing is selected yet.
 * Input: the scene that gets the pin, and the height of the ground.
 * Returns the controller. There is one pin, so there is never more than one destination.
 */
export function createDestination(scene: Scene, surfaceRadius: SurfaceRadius) {
  const cities = new Map<string, City>();
  const pin = createPin();
  pin.visible = false;
  scene.add(pin);
  let selected: string | undefined;
  const listeners: (() => void)[] = [];

  /** Puts the pin on the ground of the selected city. */
  const place = ({ lat, lon }: City) => {
    const direction = latLonToVector(
      MathUtils.degToRad(lat),
      MathUtils.degToRad(lon),
    );
    pin.quaternion.setFromUnitVectors(UP, direction);
    pin.position.copy(direction).multiplyScalar(surfaceRadius(direction));
  };

  return {
    /** The pin in the scene; visible while there is a destination. */
    pin,

    /** The selected city, or undefined. */
    get city(): City | undefined {
      return selected === undefined ? undefined : cities.get(selected);
    },

    /** What select() can choose from; empty until setCities(). */
    get cities(): City[] {
      return [...cities.values()];
    },

    /** A copy of the place of the city on the ground, in scene units, or undefined. */
    get position(): Vector3 | undefined {
      return selected === undefined ? undefined : pin.position.clone();
    },

    /** Sets what select() can choose from. Input: the cities of loadCities(). */
    setCities(list: readonly City[]) {
      for (const city of list) cities.set(city.id, city);
    },

    /** Calls the listener after every select(), when the new destination is already set. */
    onChange(listener: () => void) {
      listeners.push(listener);
    },

    /** Puts the pin on the ground again after the terrain has changed. */
    refresh() {
      const city = selected === undefined ? undefined : cities.get(selected);
      if (city) place(city);
    },

    /**
     * Moves the destination to a city.
     * Input: the id of the city, or undefined to have no destination. Throws an Error and
     * keeps the destination if there is no such city.
     */
    select(id: string | undefined) {
      if (id !== undefined) {
        const city = cities.get(id);
        if (!city) throw new Error(`No city has this id: ${id}`);
        place(city);
      }
      selected = id;
      pin.visible = id !== undefined;
      for (const listener of listeners) listener();
    },
  };
}
