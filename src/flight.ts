import { Vector3 } from "three";
import { CLOUD_PUSH_SPEED } from "./scale.ts";

/** Sebességszintek (rad/s): S alatt, gomb nélkül és W alatt. */
export const MIN_SPEED = 0.026;
export const CRUISE_SPEED = 0.039;
export const MAX_SPEED = 0.065;
/**
 * Angular speed of a full turn (rad/s). Together with CRUISE_SPEED it gives the radius of
 * a turn on the globe, so change them in proportion.
 */
const TURN_SPEED = 0.61;
/** The bank of a full turn (rad); it does not depend on TURN_SPEED. */
const MAX_BANK = 0.448;
/** A sebesség és a fordulás beállásának gyorsasága (1/s). */
const SPEED_RESPONSE = 1.5;
const TURN_RESPONSE = 6;
/** Ennél kisebb eltérésnél az érték pontosan a célra áll. */
const SETTLED = 1e-4;

/** Az éppen nyomva tartott vezérlők. */
export interface Controls {
  accelerate: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
}

/** Vezérlés lenyomott gomb nélkül. */
export const NO_CONTROLS: Readonly<Controls> = {
  accelerate: false,
  brake: false,
  left: false,
  right: false,
};

/**
 * A repülés állapota: egységgömbi helyzet, érintő irány, haladási sebesség és
 * a fordulás pillanatnyi szögsebessége (rad/s, balra pozitív).
 */
export interface Flight {
  position: Vector3;
  heading: Vector3;
  speed: number;
  turn: number;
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
  return { position: normal, heading: forward, speed: CRUISE_SPEED, turn: 0 };
}

/**
 * A fordulás célzott szögsebessége; gomb nélkül nulla, a gép egyenesen repül.
 *
 * @param turnSpeed teljes fordulás szögsebessége (rad/s)
 * @returns rad/s, balra pozitív
 */
export function turnRate(
  controls: Readonly<Controls>,
  turnSpeed = TURN_SPEED,
): number {
  return (Number(controls.left) - Number(controls.right)) * turnSpeed;
}

export function updateBank(
  bank: number,
  controls: Readonly<Controls>,
  delta: number,
): number {
  const target = turnRate(controls, MAX_BANK);
  return bank + (target - bank) * (1 - Math.exp(-5 * delta));
}

/**
 * Lágy közelítés a célhoz: eleinte gyorsabb, a végén lassul. Az exponenciális
 * alak miatt az eredmény nem függ a képkockák hosszától.
 *
 * @param rate a beállás gyorsasága (1/s)
 * @param delta eltelt idő másodpercben
 * @returns az új érték
 */
function approach(
  current: number,
  target: number,
  rate: number,
  delta: number,
): number {
  const next = target + (current - target) * Math.exp(-rate * delta);
  return Math.abs(next - target) < SETTLED ? target : next;
}

/**
 * A sebesség léptetése: W a gyors, S a lassú, egyébként (vagy együtt
 * lenyomva) a közepes szint felé.
 *
 * @param flight a `speed` mezője módosul
 * @param delta eltelt idő másodpercben
 */
export function updateSpeed(
  flight: Flight,
  controls: Readonly<Controls>,
  delta: number,
): void {
  let target = CRUISE_SPEED;
  if (controls.accelerate !== controls.brake)
    target = controls.accelerate ? MAX_SPEED : MIN_SPEED;
  flight.speed = approach(flight.speed, target, SPEED_RESPONSE, delta);
}

// Újrahasznált munkavektor, hogy a képkockánkénti lépés ne foglaljon memóriát.
const travelAxis = new Vector3();

/**
 * A gép léptetése a gömbön a `flight.speed` sebességével.
 *
 * @param flight a helyzete, az iránya és a fordulása módosul
 * @param delta eltelt idő másodpercben
 * @param turnSpeed teljes fordulás szögsebessége (rad/s)
 */
export function advanceFlight(
  flight: Flight,
  controls: Readonly<Controls>,
  delta: number,
  turnSpeed = TURN_SPEED,
): void {
  flight.turn = approach(
    flight.turn,
    turnRate(controls, turnSpeed),
    TURN_RESPONSE,
    delta,
  );
  flight.heading.applyAxisAngle(flight.position, flight.turn * delta);
  travelAxis.crossVectors(flight.position, flight.heading).normalize();
  const angle = flight.speed * delta;
  flight.position.applyAxisAngle(travelAxis, angle).normalize();
  flight.heading.applyAxisAngle(travelAxis, angle).normalize();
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

      .addScaledVector(cloud.position, heading.dot(cloud.position))
      .normalize();

    // A felhő hátrafelé és oldalra sodródik.
    cloud.velocity
      .copy(backward)
      .addScaledVector(away, 0.5)
      .normalize()
      .multiplyScalar(CLOUD_PUSH_SPEED);

    cloud.drifting = true;
    changed = true;
  }

  return changed;
}
