// Remembers the graphics mode between two starts, in the localStorage of the browser.
// The browser may refuse the storage at any time. That must never stop the game, so the
// errors end here as warnings. Details: docs/graphics-quality.md.
import { parseQualityMode, type QualityMode } from "./earth/quality.ts";

/** The only entry of the game in the storage; its value is the mode itself. */
const KEY = "earth-quality";

/**
 * Runs an operation of the storage. Even reading the localStorage property can throw, so
 * the whole operation has to be in the function.
 * Input: the operation.
 * Returns its result, or undefined after a warning if it failed.
 */
function attempt<T>(operation: () => T): T | undefined {
  try {
    return operation();
  } catch (cause) {
    console.warn("The saved graphics mode is not available.", cause);
    return undefined;
  }
}

/** Returns the saved mode; undefined if it is missing, wrong or cannot be read. */
export function readQualityMode(): QualityMode | undefined {
  return attempt(() => parseQualityMode(localStorage.getItem(KEY)));
}

/** Saves the mode for the next start. Input: the mode that the player selected. */
export function saveQualityMode(mode: QualityMode): void {
  attempt(() => localStorage.setItem(KEY, mode));
}

/** Removes the saved mode, a wrong value too. */
export function clearQualityMode(): void {
  attempt(() => localStorage.removeItem(KEY));
}
