// The arrow to the destination at the top of the screen, and the message of the arrival. See
// docs/destination.md.
import { MathUtils, type Vector3 } from "three";
import {
  ARRIVAL_DISTANCE,
  routeTo,
  type Destination,
} from "./earth/destination.ts";

/** How long the message of the arrival stays, in seconds of the game. */
const MESSAGE_SECONDS = 4;

/** Returns an element of index.html; throws if it is missing. */
function element<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
}

/**
 * Connects the arrow, its label and its remove button to the destination. They are visible
 * only while there is a destination.
 * Input: the destination; the arrival and the remove button clear it.
 * Returns the controller. The listeners stay for the lifetime of the page.
 */
export function createDestinationGuide(destination: Destination) {
  const guide = element("#guide");
  const arrow = element("#guide-arrow");
  const name = element("#guide-name");
  const distanceText = element("#guide-distance");
  const arrival = element("#arrival");
  /** The drawn direction in radians, clockwise from up. */
  let angle = 0;
  /** The written distance in kilometres, or undefined while the arrow is hidden. */
  let shownDistance: number | undefined;
  let messageLeft = 0;

  destination.onChange(() => {
    // The next update() shows the arrow, when its direction is known too.
    guide.hidden = true;
    shownDistance = undefined;
    arrival.textContent = "";
    messageLeft = 0;
  });
  element("#guide-remove").addEventListener("click", () => {
    destination.select(undefined);
    // The button disappears, so the focus goes to the place of a new choice.
    element("#destination-open").focus();
  });

  return {
    /** The angle of the arrow in degrees and the written kilometres, or null. */
    get shown() {
      return shownDistance === undefined
        ? null
        : { angle: MathUtils.radToDeg(angle), distance: shownDistance };
    },

    /**
     * Turns the arrow, writes the distance and handles the arrival. Call it in every frame.
     * Input: the position and the heading of the flight, and the seconds since the last call.
     */
    update(position: Vector3, heading: Vector3, delta: number) {
      if (messageLeft > 0) {
        messageLeft -= delta;
        if (messageLeft <= 0) arrival.textContent = "";
      }
      const { city, position: target } = destination;
      if (!city || !target) return;
      const route = routeTo(position, heading, target.normalize(), angle);
      if (route.distance <= ARRIVAL_DISTANCE) {
        destination.select(undefined);
        arrival.textContent = `Arrived in ${city.name}`;
        messageLeft = MESSAGE_SECONDS;
        return;
      }
      angle = route.angle;
      arrow.style.transform = `rotate(${angle}rad)`;
      const rounded = Math.round(route.distance / 10) * 10;
      // The text changes only a few times a second, the arrow in every frame.
      if (rounded === shownDistance) return;
      shownDistance = rounded;
      name.textContent = city.name;
      distanceText.textContent = `${rounded.toLocaleString("en")} km`;
      guide.hidden = false;
    },
  };
}
