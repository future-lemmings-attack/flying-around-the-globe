import { Vector3 } from "three";

export interface Controls {
  forward: boolean;
  left: boolean;
  right: boolean;
}

export interface Flight {
  position: Vector3;
  heading: Vector3;
}

export interface Cloud {
  position: Vector3;
  velocity: Vector3;
  visible: boolean;
  drifting: boolean;
  opacity: number;
}

export function createFlight(position: Vector3, heading: Vector3): Flight {
  const normal = position.clone().normalize();
  const forward = heading
    .clone()
    .addScaledVector(normal, -heading.dot(normal))
    .normalize();
  return { position: normal, heading: forward };
}

export function turnRate(controls: Controls, turnSpeed = 1.4): number {
  if (!controls.forward && !controls.left && !controls.right) return 0.4;
  return (Number(controls.left) - Number(controls.right)) * turnSpeed;
}

export function updateBank(
  bank: number,
  controls: Controls,
  delta: number,
): number {
  const target = turnRate(controls) * 0.32;
  return bank + (target - bank) * (1 - Math.exp(-5 * delta));
}

export function advanceFlight(
  flight: Flight,
  controls: Controls,
  delta: number,
  speed = 0.12,
  turnSpeed = 1.4,
): void {
  flight.heading.applyAxisAngle(
    flight.position,
    turnRate(controls, turnSpeed) * delta,
  );
  const axis = new Vector3()
    .crossVectors(flight.position, flight.heading)
    .normalize();
  const angle = speed * delta;
  flight.position.applyAxisAngle(axis, angle).normalize();
  flight.heading.applyAxisAngle(axis, angle).normalize();
}

/**
 * Az északi irány vetületének legkisebb hossza, amely alatt a pozíció
 * pólusnak számít, és az észak nem értelmezhető.
 */
export const POLE_EPSILON = 1e-9;

const TAU = Math.PI * 2;
const NORTH_POLE = new Vector3(0, 1, 0);
// Újrahasznosított segédvektorok, hogy a computeBearing() képkockánként ne
// foglaljon memóriát.
const north = new Vector3();
const east = new Vector3();

/**
 * Földrajzi koordinátából a gömb felszíni pontjának egységvektorát adja.
 * A tájolás a Three.js SphereGeometry UV-kiosztásához és a public/earth.png
 * equirectangular képéhez igazodik: +Y az északi pólus, lon 0 a +X irány,
 * lon +90° (kelet) a −Z irány.
 *
 * @param lat földrajzi szélesség radiánban (−π/2 … π/2, észak pozitív)
 * @param lon földrajzi hosszúság radiánban (kelet pozitív)
 * @returns új, egységnyi hosszú Vector3
 */
export function latLonToVector(lat: number, lon: number): Vector3 {
  return new Vector3(
    Math.cos(lat) * Math.cos(lon),
    Math.sin(lat),
    -Math.cos(lat) * Math.sin(lon),
  );
}

/**
 * A haladási irány (bearing) a földrajzi északhoz képest, északtól
 * óramutató szerint mérve: 0 = É, π/2 = K, π = D, 3π/2 = Ny.
 *
 * Az észak a +Y tengely vetülete a pozíció érintősíkjára, a kelet
 * `észak × pozíció`. A bemeneteket nem módosítja, és nem foglal memóriát.
 *
 * @param position a repülő egységvektor-pozíciója a gömbön
 * @param heading a haladási irány (érintőleges vektor; a normál irányú
 *   összetevőt figyelmen kívül hagyja)
 * @param fallback ezt adja vissza a pólusokon, ahol az észak nem értelmezhető
 * @returns a bearing radiánban, [0, 2π) tartományban; soha nem NaN
 */
export function computeBearing(
  position: Vector3,
  heading: Vector3,
  fallback = 0,
): number {
  north.copy(NORTH_POLE).addScaledVector(position, -NORTH_POLE.dot(position));
  const length = north.length();
  if (!(length >= POLE_EPSILON)) return fallback;
  north.divideScalar(length);
  east.crossVectors(north, position);
  let bearing = Math.atan2(heading.dot(east), heading.dot(north));
  if (bearing < 0) bearing += TAU;
  // A −ε + 2π lebegőpontosan 2π-re kerekedhet.
  return bearing >= TAU ? 0 : bearing;
}

export function dissipateClouds(
  clouds: Cloud[],
  position: Vector3,
  radius: number,
  heading: Vector3,
): boolean {
  const threshold = Math.cos(radius);
  let changed = false;

  for (const cloud of clouds) {
    if (
      !cloud.visible ||
      cloud.drifting ||
      cloud.position.dot(position) < threshold
    ) {
      continue;
    }

    // A felhő és a repülő közötti irány.
    const away = cloud.position
      .clone()
      .addScaledVector(position, -cloud.position.dot(position));

    if (away.lengthSq() > 0.000001) {
      away.normalize();
    }

    // A repülő haladási irányával ellentétes lökés.
    const backward = heading
      .clone()
      .negate()
      .addScaledVector(cloud.position, heading.dot(cloud.position))
      .normalize();

    // A felhő hátrafelé és oldalra sodródik.
    cloud.velocity
      .copy(backward)
      .addScaledVector(away, 0.5)
      .normalize()
      .multiplyScalar(0.5);

    cloud.drifting = true;
    changed = true;
  }

  return changed;
}
