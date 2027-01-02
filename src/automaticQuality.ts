// The automatic mode on the screen: it measures the frames of the flight, and shows the
// messages and the offer. The decisions are in src/earth/adaptiveQuality.ts.
// See docs/graphics-quality.md.
import {
  createAdaptiveQuality,
  type AdaptiveQualityOptions,
  type QualityNotice,
} from "./earth/adaptiveQuality.ts";
import { EarthAssetError, type BaseResolution } from "./earth/assets.ts";
import { formatSize, mapBytes } from "./earth/quality.ts";

/** How long a message without a question stays, in milliseconds. */
const MESSAGE_TIME = 8000;

/** Returns an element of index.html; throws if it is missing. */
function element<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
}

/**
 * Starts the automatic mode after the first frame. It has its own frame callback, so the
 * loop of the game does not change.
 * Input: the switch of the maps and the highest level to offer, see AdaptiveQualityOptions;
 * onChange is called after the visible level may have changed; and the signal that is
 * aborted when the game stops.
 * Returns the decisions, whose stop() ends the automatic mode.
 */
export function startAutomaticQuality({
  quality,
  highest,
  onChange,
  signal,
}: Pick<AdaptiveQualityOptions, "quality" | "highest"> & {
  onChange: () => void;
  signal: AbortSignal;
}) {
  const box = element("#quality-notice");
  const text = element("#quality-notice-text");
  const buttons = element("#quality-offer");
  const acceptButton = element<HTMLButtonElement>("#quality-accept");
  let timer = 0;

  // The automatic mode offers only the levels up to 4K, so mapBytes() knows them.
  /** Returns the text of a notice; empty if the player does not have to know about it. */
  const describe = (notice: QualityNotice) => {
    const name = notice.level.toUpperCase();
    switch (notice.kind) {
      case "offer":
        return `The flight is smooth. Switch to ${name} (${formatSize(mapBytes(notice.level as BaseResolution))})?`;
      case "loading":
        return `Loading ${name}…`;
      case "lowered":
        return `Quality lowered to ${name} for a smoother flight.`;
      case "failed": {
        console.warn("The quality could not be changed.", notice.cause);
        if (!notice.accepted) return "";
        const { cause } = notice;
        const wait =
          cause instanceof EarthAssetError && cause.retryAfter
            ? ` Try again in ${cause.retryAfter} seconds.`
            : "";
        return `${name} could not be loaded. The flight goes on in ${quality.resolution.toUpperCase()}.${wait}`;
      }
    }
  };
  /** Shows a notice in the place of the previous one, or nothing. */
  const show = (notice: QualityNotice | undefined) => {
    window.clearTimeout(timer);
    // The focus may not stay on a button that disappears.
    if (box.contains(document.activeElement))
      element("#change-quality").focus();
    text.textContent = notice ? describe(notice) : "";
    buttons.hidden = notice?.kind !== "offer";
    if (notice?.kind === "offer")
      acceptButton.textContent = `Switch to ${notice.level.toUpperCase()}`;
    else if (notice && notice.kind !== "loading")
      timer = window.setTimeout(() => show(undefined), MESSAGE_TIME);
    onChange();
  };

  const adaptive = createAdaptiveQuality({ quality, highest, onNotice: show });
  acceptButton.addEventListener("click", () => void adaptive.accept());
  element("#quality-decline").addEventListener("click", adaptive.decline);

  let previous: number | undefined;
  const measure = (time: number) => {
    if (signal.aborted || !adaptive.active) return;
    window.requestAnimationFrame(measure);
    if (previous !== undefined) adaptive.addFrame(time - previous);
    previous = time;
  };
  // The frame that contains the time in the background is not a sample.
  document.addEventListener(
    "visibilitychange",
    () => {
      previous = undefined;
      adaptive.interrupt();
    },
    { signal },
  );
  window.requestAnimationFrame(measure);
  return adaptive;
}
