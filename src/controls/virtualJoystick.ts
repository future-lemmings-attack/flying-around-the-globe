// The virtual joystick of phones and tablets. It writes the same Controls fields as the
// W, A, S and D keys, so the flight does not know where a command comes from.
import { NO_CONTROLS, type Controls } from "../flight.ts";

/** A movement up to this part of the radius is ignored. */
const DEAD_ZONE = 0.25;
/**
 * The eight directions are 45° wide, so a control is active if the movement is more than
 * half a sector (22.5°) away from the axis that is perpendicular to it.
 */
const HALF_SECTOR = Math.sin(Math.PI / 8);

/**
 * The controls that a finger position means.
 * Input: the offset of the finger from the middle of the joystick in CSS pixels (x to the
 * right, y downwards, as on the screen) and the radius of the joystick.
 * Returns a new Controls object; in the dead zone every field is false.
 */
export function joystickControls(
  x: number,
  y: number,
  radius: number,
): Controls {
  const length = Math.hypot(x, y);
  if (length <= radius * DEAD_ZONE) return { ...NO_CONTROLS };
  const limit = length * HALF_SECTOR;
  return {
    accelerate: y < -limit,
    brake: y > limit,
    left: x < -limit,
    right: x > limit,
  };
}

/**
 * Shows the joystick and lets one finger steer with it. The first pointer that goes down
 * on the circle owns the joystick until it is lifted or interrupted; other pointers are
 * ignored.
 * Input: the circle, the knob inside it, and the Controls object that the game reads,
 * whose fields are changed here. The listeners stay for the lifetime of the page.
 */
export function createJoystick(
  element: HTMLElement,
  knob: HTMLElement,
  controls: Controls,
): void {
  /** The pointerId of the finger that steers. */
  let pointer: number | undefined;

  /**
   * Releases the joystick. Without its own pointer it does nothing, so it never releases
   * keys that the player holds on a keyboard.
   */
  const reset = () => {
    if (pointer === undefined) return;
    pointer = undefined;
    Object.assign(controls, NO_CONTROLS);
    knob.style.transform = "";
  };

  /**
   * Sets the controls and moves the knob to the finger, at most to the edge of the circle.
   * The middle is read every time, because the screen may rotate during a drag.
   * Input: an event of the steering pointer.
   */
  const steer = ({ clientX, clientY }: PointerEvent) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    const radius = width / 2;
    const x = clientX - left - radius;
    const y = clientY - top - height / 2;
    Object.assign(controls, joystickControls(x, y, radius));
    const reach = radius - knob.offsetWidth / 2;
    const scale = Math.min(1, reach / (Math.hypot(x, y) || 1));
    knob.style.transform = `translate(${x * scale}px, ${y * scale}px)`;
  };

  element.addEventListener("pointerdown", (event) => {
    if (pointer !== undefined) return;
    // With the capture the finger keeps steering outside the circle too.
    try {
      element.setPointerCapture(event.pointerId);
    } catch {
      return; // The pointer is already gone, so no release would follow.
    }
    pointer = event.pointerId;
    steer(event);
  });
  element.addEventListener("pointermove", (event) => {
    if (event.pointerId === pointer) steer(event);
  });
  for (const type of [
    "pointerup",
    "pointercancel",
    "lostpointercapture",
  ] as const)
    element.addEventListener(type, (event) => {
      if (event.pointerId === pointer) reset();
    });
  // In the background the browser may never report that the finger left.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) reset();
  });
  window.addEventListener("blur", reset);
  element.hidden = false;
}
