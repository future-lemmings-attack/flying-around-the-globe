// The screen between the opening of the page and the first playable frame. It shows
// the current operation and the number of ready files, also for screen readers. Its
// elements are in index.html. Details: docs/loading-screen.md.
import type { EarthResolution } from "./earth/assets.ts";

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
 * Creates the controller of the screen. It never waits: every call changes the page at
 * once, so the caller has to call it when the operation really starts.
 * Input: the #loading element of index.html; throws if its status is incomplete.
 * Returns the functions that change the screen.
 */
export function createLoadingScreen(element: HTMLElement) {
  const stage = element.querySelector("#loading-stage");
  const files = element.querySelector("#loading-files");
  if (!stage || !files)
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
    /** Hides the screen at once, without a transition. */
    hide() {
      element.hidden = true;
    },
  };
}
