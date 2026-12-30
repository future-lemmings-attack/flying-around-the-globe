// The game time between two frames. It is separate from main.ts, so a test clock can drive
// it. See docs/day-night.md.

/** The longest game time of one frame, in seconds. */
const LONGEST_FRAME = 0.05;

/**
 * Creates the clock of the frames.
 * Returns next(), which takes the time of a frame in milliseconds and returns the game time
 * since the previous one in seconds, at most 0.05; and reset(), after which the next frame
 * passes no time. Call reset() when the page goes to the background or returns.
 */
export function createFrameClock() {
  let last: number | undefined;
  return {
    next(time: number): number {
      const delta =
        last === undefined ? 0 : Math.min((time - last) / 1000, LONGEST_FRAME);
      last = time;
      return delta;
    },
    reset(): void {
      last = undefined;
    },
  };
}
