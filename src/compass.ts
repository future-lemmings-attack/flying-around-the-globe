/**
 * Iránytű-HUD (KAN-25): a repülő földrajzi haladási irányát mutató,
 * forgó számlap vezérlése. A középső repülő a számlap része, a tok áll; ez a
 * modul csak a számlap (#compass-rose) forgatását számolja és írja.
 */
import { computeBearing, type Flight } from "./flight.ts";

/** Elem, amelynek inline transform stílusát az iránytű írja (HTML vagy SVG). */
export interface CompassDial {
  style: { transform: string };
}

/** Az iránytű vezérlője, amelyet az animációs ciklus képkockánként hív. */
export interface Compass {
  /**
   * Frissíti a számlap forgatását a repülő aktuális irányához.
   *
   * @param flight a repülő pozíciója és haladási iránya
   * @param delta az előző képkocka óta eltelt idő másodpercben
   */
  update(flight: Flight, delta: number): void;
}

const DEGREES_PER_RADIAN = 180 / Math.PI;

/**
 * A current szöget exponenciálisan közelíti a target felé a rövidebb úton,
 * így a 0°/360° határ és a pólusátlépéskori 180°-os váltás sem okoz ugrást.
 * Az eredmény folytonos (nem normalizált), hogy a kijelzés ne ugorjon.
 *
 * @param current az aktuális kijelzett szög radiánban
 * @param target a célszög radiánban (bármilyen tartományban)
 * @param delta az eltelt idő másodpercben (0 → nincs elmozdulás)
 * @param rate a közelítés sebessége 1/s-ban; nagyobb érték gyorsabb
 * @returns az új kijelzett szög radiánban
 */
export function smoothAngle(
  current: number,
  target: number,
  delta: number,
  rate = 10,
): number {
  const difference = Math.atan2(
    Math.sin(target - current),
    Math.cos(target - current),
  );
  return current + difference * (1 - Math.exp(-rate * delta));
}

/**
 * Létrehozza az iránytű vezérlőjét. Az update() a bearinget a
 * computeBearing()-gel számolja (a pólusokon az előző értéket tartja),
 * simítja, és a számlapot `rotate(−bearing)`-gel forgatja: felül így mindig a
 * haladási irány áll, a középső repülő orra pedig északra mutat. Az első
 * update() simítás nélkül áll be.
 *
 * @param dial a forgatandó számlap eleme
 * @returns a képkockánként hívandó vezérlő
 */
export function createCompass(dial: CompassDial): Compass {
  let bearing = 0;
  let displayed = 0;
  let first = true;
  return {
    update(flight, delta) {
      bearing = computeBearing(flight.position, flight.heading, bearing);
      displayed = first ? -bearing : smoothAngle(displayed, -bearing, delta);
      first = false;
      dial.style.transform = `rotate(${(displayed * DEGREES_PER_RADIAN).toFixed(4)}deg)`;
    },
  };
}
