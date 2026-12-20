import { CRUISE_SPEED } from "./flight.ts";

/** A közepes sebességnél kijelzett érték; a többi ezzel arányos. */
const CRUISE_KMH = 240;

/**
 * Játékbeli sebesség a kijelzőhöz, nem a Föld valós méretéből számolva.
 *
 * @param speed szögsebesség (rad/s)
 * @returns egészre kerekített km/h
 */
export function toKmh(speed: number): number {
  return Math.round((speed / CRUISE_SPEED) * CRUISE_KMH);
}

/**
 * A sebességmutató HUD.
 *
 * @param element a feliratot megjelenítő elem
 * @returns `update(speed)`: képkockánként hívható, de a DOM-ba csak akkor ír,
 *   ha a kijelzett szám változott
 */
export function createSpeedometer(element: { textContent: string | null }) {
  let shown: number | undefined;
  return {
    update(speed: number): void {
      const kmh = toKmh(speed);
      if (kmh === shown) return;
      shown = kmh;
      element.textContent = `${kmh} km/h`;
    },
  };
}
