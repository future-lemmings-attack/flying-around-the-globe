import { advanceFlight, updateSpeed } from "./flight.ts";
import type { Controls, Flight } from "./flight.ts";

// Átfordulás és műrepülő manőverek. Csak a látvány szögeit és eltolását
// számolja: a repülés helyzetét, irányát és a kamerát nem módosítja.

/** Az átfordulás hossza másodpercben. */
const FLIP_DURATION = 0.5;
/** A hurok és az orsó hossza másodpercben. */
const MANEUVER_DURATION = { loop: 2.2, roll: 1.4 };
/** A hurok sugara a jelenet egységében. */
const LOOP_RADIUS = 0.3;

export type ManeuverName = keyof typeof MANEUVER_DURATION;

/** 0 és 1 között lágyan induló és lágyan megálló átmenet. */
const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * Az átfordulás és a manőverek állapota.
 *
 * @returns `flip`, `pitch`, `roll`: elfordulás radiánban; `lift`, `forward`:
 *   eltolás felfelé és előre, a jelenet egységében; `active`: a futó manőver
 */
export function createManeuvers() {
  let inverted = false;
  let flipProgress = 0;
  let next: ManeuverName = "loop";
  let elapsed = 0;

  const state = {
    active: null as ManeuverName | null,
    flip: 0,
    pitch: 0,
    roll: 0,
    lift: 0,
    forward: 0,

    /** Átfordít vagy visszafordít; menet közben irányt vált. */
    toggleFlip(): void {
      inverted = !inverted;
    },

    /**
     * Elindítja a soron következő manővert (hurok, orsó, hurok…).
     *
     * @returns `false`, ha már fut manőver, ezért nem történt semmi
     */
    start(): boolean {
      if (state.active) return false;
      state.active = next;
      next = next === "loop" ? "roll" : "loop";
      elapsed = 0;
      return true;
    },

    /** Az animációk léptetése `delta` másodperccel. */
    update(delta: number): void {
      const step = delta / FLIP_DURATION;
      flipProgress = inverted
        ? Math.min(1, flipProgress + step)
        : Math.max(0, flipProgress - step);
      state.flip = Math.PI * smooth(flipProgress);

      if (!state.active) return;
      elapsed += delta;
      const progress = elapsed / MANEUVER_DURATION[state.active];
      if (progress >= 1) {
        state.active = null;
        state.pitch = state.roll = state.lift = state.forward = 0;
        return;
      }
      const angle = Math.PI * 2 * smooth(progress);
      if (state.active === "roll") {
        state.roll = angle;
        return;
      }
      // Az orr emelkedik, a gép a pályája fölötti körön megy végig.
      state.pitch = -angle;
      state.lift = LOOP_RADIUS * (1 - Math.cos(angle));
      state.forward = LOOP_RADIUS * Math.sin(angle);
    },
  };
  return state;
}

export type Maneuvers = ReturnType<typeof createManeuvers>;

/**
 * Egy képkocka: lépteti a manővert és a repülést. A kettő független, ezért a
 * gép manőver közben is irányítható.
 *
 * @param controls a nyomva tartott vezérlők
 * @param delta eltelt idő másodpercben
 */
export function stepFlight(
  flight: Flight,
  maneuvers: Maneuvers,
  controls: Readonly<Controls>,
  delta: number,
): void {
  maneuvers.update(delta);
  updateSpeed(flight, controls, delta);
  advanceFlight(flight, controls, delta);
}
