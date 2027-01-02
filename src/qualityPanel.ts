// The panel that changes the detail level during the flight. The screen before the flight is
// in qualityScreen.ts. See docs/graphics-quality.md.
import { EarthAssetError, type EarthResolution } from "./earth/assets.ts";
import { levelFiles, type Availability } from "./earth/availability.ts";
import {
  formatSize,
  isHighResolution,
  mapBytes,
  supportedResolutions,
  textureWidth,
} from "./earth/quality.ts";
import type { createQualitySwitch } from "./earth/qualitySwitch.ts";
import { readQualityMode, saveQualityMode } from "./qualityStorage.ts";

/** Returns an element of index.html; throws if it is missing. */
function element<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
}

/**
 * Connects the panel with the "Change quality" button. The flight goes on under the panel,
 * and the keys of the plane work too, because nothing can be typed here.
 * Input: the switch of the maps; MAX_TEXTURE_SIZE in pixels; the function that reloads
 * the page with the quality screen; and the function to call before a choice of the player,
 * which ends the automatic mode.
 * Returns the function that closes the panel without moving the focus; the one that marks
 * the visible level again after a change from outside; offer(), which shows the optional
 * levels of the package; and choose(), which changes the level as a button does. The
 * listeners stay for the lifetime of the page.
 */
export function createQualityPanel(
  quality: ReturnType<typeof createQualitySwitch>,
  maxTextureSize: number,
  restart: () => void,
  onChoice: () => void,
): {
  close: () => void;
  markCurrent: () => void;
  offer: (levels: Availability["levels"]) => void;
  choose: (level: EarthResolution) => void;
} {
  const openButton = element<HTMLButtonElement>("#change-quality");
  const panel = element("#quality-panel");
  const status = element("#quality-panel-status");
  const buttons = [
    ...panel.querySelectorAll<HTMLButtonElement>("[data-level]"),
  ];
  const levelOf = (button: HTMLButtonElement) =>
    button.dataset.level as EarthResolution;

  /** Opens or closes the panel. */
  const show = (open: boolean) => {
    panel.hidden = !open;
    openButton.setAttribute("aria-expanded", String(open));
  };
  /** Closes the panel; the focus may not stay in it. */
  const close = () => {
    const focused = panel.contains(document.activeElement);
    show(false);
    if (focused) openButton.focus();
  };
  /** Marks the visible level. */
  const markCurrent = () => {
    for (const button of buttons)
      button.setAttribute(
        "aria-current",
        String(levelOf(button) === quality.resolution),
      );
  };

  /**
   * Changes the level and tells about it. Never rejects.
   * Input: the chosen level.
   */
  const change = async (level: EarthResolution) => {
    onChoice();
    const name = level.toUpperCase();
    // 8K and 16K share the ocean, which is then not downloaded again.
    const total =
      levelFiles(level).length -
      (isHighResolution(level) && isHighResolution(quality.resolution) ? 1 : 0);
    const showFiles = (completed: number) => {
      status.textContent = `Loading ${name}… ${completed} of ${total} files ready`;
    };
    // The visible level only stops a running change.
    if (level === quality.resolution) status.textContent = "";
    else showFiles(0);
    try {
      const result = await quality.change(level, ({ completed }) =>
        showFiles(completed),
      );
      // A stopped change must not touch the text of the next one.
      if (result === "cancelled") return;
      status.textContent = "";
      // Only a player who asked for it gets the same level at the next start.
      if (readQualityMode()) saveQualityMode(level);
      markCurrent();
      close();
    } catch (cause) {
      console.error("The quality could not be changed.", cause);
      const wait =
        cause instanceof EarthAssetError && cause.retryAfter
          ? ` Try again in ${cause.retryAfter} seconds.`
          : "";
      status.textContent = `${name} could not be loaded. The flight goes on in ${quality.resolution.toUpperCase()}.${wait}`;
      // The player may have closed the panel during the download.
      show(true);
    }
  };

  const supported = supportedResolutions(maxTextureSize);
  /** Writes the size, or why it cannot be chosen, below the name of a level. */
  const describe = (button: HTMLButtonElement, text: string) => {
    const detail = document.createElement("small");
    detail.textContent = text;
    button.append(" ", detail);
  };
  for (const button of buttons) {
    const level = levelOf(button);
    button.disabled = !supported.includes(level);
    button.addEventListener("click", () => void change(level));
    // The optional levels get their text when the package is known.
    if (isHighResolution(level)) continue;
    describe(
      button,
      button.disabled ? "not supported" : formatSize(mapBytes(level)),
    );
  }

  /** Shows the buttons of the optional levels that the package has. */
  const offer = (levels: Availability["levels"]) => {
    for (const button of buttons) {
      const level = levelOf(button);
      if (!isHighResolution(level)) continue;
      const bytes = levels[level];
      if (bytes === undefined) continue;
      button.hidden = false;
      const warning =
        level === "16k" ? " · needs very much graphics memory" : "";
      describe(
        button,
        button.disabled
          ? `not supported: needs ${textureWidth(level)}-pixel textures`
          : formatSize(bytes) + warning,
      );
    }
  };
  markCurrent();
  element("#quality-restart").addEventListener("click", restart);
  openButton.setAttribute("aria-controls", panel.id);
  openButton.setAttribute("aria-expanded", "false");
  openButton.addEventListener("click", () => show(Boolean(panel.hidden)));
  for (const target of [openButton, panel])
    target.addEventListener("keydown", ({ key }) => {
      if (key === "Escape" && !panel.hidden) {
        close();
        openButton.focus();
      }
    });
  const choose = (level: EarthResolution) => void change(level);
  return { close, markCurrent, offer, choose };
}
