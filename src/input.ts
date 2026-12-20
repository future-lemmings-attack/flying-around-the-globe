import { NO_CONTROLS } from "./flight.ts";
import type { Controls } from "./flight.ts";

/** A nyomva tartva ható billentyűk. */
const HELD_KEYS: Record<string, keyof Controls> = {
  KeyW: "accelerate",
  KeyS: "brake",
  KeyA: "left",
  KeyD: "right",
};

/**
 * Billentyűkezelés. A nyomva tartott gombok állapotát vezeti, az egyszeri
 * gombok műveletét lenyomásonként egyszer hívja meg.
 *
 * @param target az eseményforrás, a böngészőben a `window`
 * @param actions egyszeri műveletek a billentyű kódja (`event.code`) szerint
 * @returns élő objektum, a mezői a billentyűkkel együtt változnak
 */
export function createInput(
  target: Pick<EventTarget, "addEventListener">,
  actions: Record<string, () => void>,
): Controls {
  const controls: Controls = { ...NO_CONTROLS };

  target.addEventListener("keydown", (event) => {
    const { code, repeat, ctrlKey, altKey, metaKey } = event as KeyboardEvent;
    // A módosítós kombinációk (pl. Ctrl+F) a böngészőé maradnak.
    if (ctrlKey || altKey || metaKey) return;
    if (HELD_KEYS[code]) controls[HELD_KEYS[code]] = true;
    else if (!actions[code]) return;
    else if (!repeat) actions[code]();
    event.preventDefault();
  });
  target.addEventListener("keyup", (event) => {
    const held = HELD_KEYS[(event as KeyboardEvent).code];
    if (held) controls[held] = false;
  });
  // Fókusz nélkül nem érkezik keyup, ezért a gombok beragadnának.
  target.addEventListener("blur", () => {
    Object.assign(controls, NO_CONTROLS);
  });
  return controls;
}
