// The screen between the opening of the page and the first playable frame. It shows
// the current operation and the number of ready files, also for screen readers. Its
// elements are in index.html. Details: docs/loading-screen.md.
import {
  STALL_LIMIT,
  type EarthAssetError,
  type EarthResolution,
} from "./earth/assets.ts";

/** The text of every operation of the startup, in order. */
const STAGES = {
  /** The page and WebGL are starting. index.html shows this text from the beginning. */
  prepare: "Preparing the game…",
  /** The pictures and the heights are downloaded and decoded. */
  load: "Loading the Earth…",
  /** The texture of the globe is made. */
  surface: "Preparing the surface…",
  /** The mesh of the globe is made. */
  terrain: "Shaping the terrain…",
  /** The plane, the clouds, the shaders and the first frame are made. */
  takeoff: "Getting ready for takeoff…",
} as const;

/** An operation of the startup. */
export type LoadingStage = keyof typeof STAGES;

/** Number of files that a start needs: four maps and the terrain. */
const STARTUP_FILES = 5;

/**
 * Describes a failed download for the player.
 * Input: the error of the file.
 * Returns the name of the file with the reason, if it is known.
 */
function describeFailure({
  file,
  status,
  timedOut,
  retryAfter,
}: EarthAssetError): string {
  if (retryAfter !== undefined) {
    const time = `${retryAfter} second${retryAfter === 1 ? "" : "s"}`;
    return `The server is busy: ${file} (HTTP ${status}). Please wait ${time}, then retry.`;
  }
  if (timedOut)
    return `Could not load ${file} (no data for ${STALL_LIMIT} seconds).`;
  // With a good status the content was wrong, so the number would not help.
  return status === undefined || status < 400
    ? `Could not load ${file}.`
    : `Could not load ${file} (HTTP ${status}).`;
}

/**
 * Creates the controller of the screen. It adds no delay: every call changes the page at
 * once, so the caller has to call it when the operation really starts.
 * Input: the #loading element of index.html; throws if its status is incomplete.
 * Returns the functions that change the screen.
 */
export function createLoadingScreen(element: HTMLElement) {
  const stage = element.querySelector("#loading-stage");
  const files = element.querySelector("#loading-files");
  const retry = element.querySelector<HTMLButtonElement>("#loading-retry");
  if (!stage || !files || !retry)
    throw new Error("The status of the loading screen is missing.");

  return {
    /** Shows the screen with an operation. Input: the operation that starts now. */
    show(name: LoadingStage) {
      element.hidden = false;
      stage.textContent = STAGES[name];
    },
    /**
     * Shows the progress of the files; it stays visible in the later operations.
     * Input: the chosen detail level and the number of ready files, 0 to 5.
     */
    showFiles(resolution: EarthResolution, ready: number) {
      files.textContent = `${resolution.toUpperCase()} · ${ready} of ${STARTUP_FILES} files ready`;
    },
    /**
     * Shows a failed download with the retry button. After a 429 the button is disabled
     * until the waiting time is over. Nothing is ever repeated without the player.
     * Input: the error of the file.
     * Returns a promise that is fulfilled when the player presses the button.
     */
    showFailure(error: EarthAssetError): Promise<void> {
      const { retryAfter } = error;
      element.classList.add("failed");
      stage.textContent = "Loading failed";
      files.textContent = describeFailure(error);
      retry.hidden = false;
      retry.disabled = retryAfter !== undefined;
      if (retryAfter !== undefined)
        window.setTimeout(() => {
          retry.disabled = false;
          files.textContent = "You can retry now.";
        }, retryAfter * 1000);
      return new Promise((resolve) => {
        retry.addEventListener(
          "click",
          () => {
            element.classList.remove("failed");
            retry.hidden = true;
            files.textContent = "";
            resolve();
          },
          { once: true },
        );
      });
    },
    /** Hides the screen at once, without a transition. */
    hide() {
      element.hidden = true;
    },
  };
}
