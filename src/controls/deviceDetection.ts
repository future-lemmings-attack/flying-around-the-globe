// Decides at startup whether the player flies with a joystick or with the keyboard.
// The rules, their reasons and the known limits are described in docs/controls.md.

/** How the player controls the plane. */
export type ControlScheme = "joystick" | "keyboard";

/** What the browser reports about the device and its input. */
export interface InputSignals {
  /** navigator.userAgent */
  userAgent: string;
  /** navigator.platform */
  platform: string;
  /** navigator.maxTouchPoints: 0 without a touchscreen. */
  maxTouchPoints: number;
  /** The main pointer is precise, like a mouse or a touchpad. */
  finePointer: boolean;
  /** The main pointer is imprecise, like a finger. */
  coarsePointer: boolean;
  /** The main pointer can hover over an element. */
  hover: boolean;
  /** At least one of the pointers is precise. */
  anyFinePointer: boolean;
}

/**
 * Reads the current signals. Window size and touch events are left out on purpose,
 * because neither of them tells a laptop from a phone.
 * Returns the signals of the browser.
 */
export function readInputSignals(): InputSignals {
  const { userAgent, platform, maxTouchPoints } = navigator;
  /** Input: a media query. Returns whether it is true now. */
  const matches = (query: string) => window.matchMedia(query).matches;
  return {
    userAgent,
    platform,
    maxTouchPoints,
    finePointer: matches("(pointer: fine)"),
    coarsePointer: matches("(pointer: coarse)"),
    hover: matches("(hover: hover)"),
    anyFinePointer: matches("(any-pointer: fine)"),
  };
}

/**
 * Chooses the control scheme. The first rule that applies decides; contradictory or
 * unknown signals give the keyboard.
 * Input: the signals of the browser.
 * Returns "joystick" for phones and tablets, otherwise "keyboard".
 */
export function detectControlScheme(signals: InputSignals): ControlScheme {
  const { userAgent, platform, maxTouchPoints } = signals;
  // A mouse or a touchpad is the main input, even if there is a touchscreen too.
  if (signals.finePointer && signals.hover) return "keyboard";
  if (maxTouchPoints === 0) return "keyboard";
  if (/iPhone|iPad|iPod|Android/.test(userAgent)) return "joystick";
  // An iPad introduces itself as a Mac, but no Mac has a touchscreen.
  if (platform.startsWith("Mac") && maxTouchPoints > 1) return "joystick";
  // Chrome on large Android tablets asks for desktop pages and reports plain Linux.
  // ChromeOS reports the same platform, so only its user agent tells it apart.
  const touchOnly =
    signals.coarsePointer && !signals.hover && !signals.anyFinePointer;
  if (platform.startsWith("Linux") && !userAgent.includes("CrOS") && touchOnly)
    return "joystick";
  // Windows always ends here: Firefox reports some touchscreen laptops as touch-only.
  return "keyboard";
}
