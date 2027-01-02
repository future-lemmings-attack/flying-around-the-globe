// Returns from a lost WebGL context that 8K or 16K may have caused: the flight pauses, goes
// down to 4K and continues. It has no DOM, so Vitest can test it. See docs/graphics-quality.md.
import { isHighResolution } from "./quality.ts";
import type { createQualitySwitch } from "./qualitySwitch.ts";

/** Longest wait for the browser to give the context back, in milliseconds. */
export const RESTORE_TIME_LIMIT = 10_000;

export interface ContextRecoveryOptions {
  quality: Pick<
    ReturnType<typeof createQualitySwitch>,
    "resolution" | "pending" | "change"
  >;
  /** Stops drawing, so that the large maps are not copied to the card again. */
  pause: () => void;
  /** Draws again. */
  resume: () => void;
  /** Called when the flight cannot continue. */
  giveUp: () => void;
}

/**
 * Creates the recovery.
 * Input: see ContextRecoveryOptions.
 * Returns lost() and restored() for the two events of the canvas.
 */
export function createContextRecovery({
  quality,
  pause,
  resume,
  giveUp,
}: ContextRecoveryOptions) {
  /** Runs while a restored context is awaited. */
  let timer: ReturnType<typeof setTimeout> | undefined;

  return {
    /**
     * Handles a lost context.
     * Returns false if no high level was involved; then the caller shows its error.
     */
    lost(): boolean {
      const { resolution, pending } = quality;
      if (
        !isHighResolution(resolution) &&
        !(pending && isHighResolution(pending))
      )
        return false;
      pause();
      // The visible level only stops a running change.
      void quality.change(resolution);
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = undefined;
        giveUp();
      }, RESTORE_TIME_LIMIT);
      return true;
    },

    /** Goes down to 4K if needed, then draws again. Never rejects. */
    async restored(): Promise<void> {
      // Nothing was paused, or it is too late.
      if (timer === undefined) return;
      clearTimeout(timer);
      timer = undefined;
      try {
        if (isHighResolution(quality.resolution)) await quality.change("4k");
        resume();
      } catch (cause) {
        console.error("The flight cannot continue in 4K.", cause);
        giveUp();
      }
    },
  };
}
