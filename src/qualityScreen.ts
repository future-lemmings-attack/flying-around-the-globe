// The screen before the flight, where the player accepts the recommended detail level
// or picks another one, and sees how much data it needs and how to control the
// plane. Its elements are in index.html. Details: docs/graphics-quality.md and
// docs/controls.md.
import type { ControlScheme } from "./controls/deviceDetection.ts";
import type { BaseResolution, HighResolution } from "./earth/assets.ts";
import {
  EARTH_SIZES,
  formatSize,
  isHighResolution,
  supportedResolutions,
  textureWidth,
  type QualityMode,
} from "./earth/quality.ts";
import { clearQualityMode, saveQualityMode } from "./qualityStorage.ts";

/** What the flight starts with. */
export interface ChosenQuality {
  resolution: BaseResolution;
  /** A saved 8K or 16K, which is loaded after the start. */
  upgrade?: HighResolution;
  /** Whether the game may change the level during the flight. */
  automatic: boolean;
}

/**
 * Finds an element of the screen.
 * Input: the form and a selector.
 * Returns the element; throws if index.html does not contain it.
 */
function part<T extends HTMLElement>(form: HTMLFormElement, selector: string) {
  const element = form.querySelector<T>(selector);
  if (!element)
    throw new Error(`Az alkalmazás eleme nem található: ${selector}`);
  return element;
}

/**
 * Completes the options of the levels: adds the data size to every label, and disables
 * the levels whose maps do not fit into a texture, with the reason.
 * Input: the form and MAX_TEXTURE_SIZE in pixels.
 */
function describeLevels(form: HTMLFormElement, maxTextureSize: number) {
  const supported = supportedResolutions(maxTextureSize);
  for (const level of ["1k", "2k", "4k"] as const) {
    const input = part<HTMLInputElement>(form, `input[value="${level}"]`);
    const label = part(form, `input[value="${level}"] + span`);
    label.append(` · ${formatSize(EARTH_SIZES.bytes[level])}`);
    if (supported.includes(level)) continue;
    input.disabled = true;
    label.append(
      ` (not supported on this device: it needs ${textureWidth(level)}-pixel textures, the device limit is ${maxTextureSize})`,
    );
  }
}

/**
 * Shows the screen and waits for the start button. The automatic mode is selected
 * first, and the button waits for the recommendation in that mode. The arriving
 * recommendation never changes the selected mode. The size of the valid level is always
 * shown, and so is the guide of the detected controls. The start button saves the
 * selected mode or removes the saved one, as the checkbox tells.
 * Input: the form in index.html, MAX_TEXTURE_SIZE in pixels, the control scheme, the
 * recommendation, which must not reject, and the saved mode, if there is a valid one. A
 * saved level that the device does not support is replaced by the automatic mode.
 * Returns the chosen level and whether it was the automatic mode, whose level is the
 * recommended one.
 */
export function chooseResolution(
  form: HTMLFormElement,
  maxTextureSize: number,
  controlScheme: ControlScheme,
  recommendation: Promise<BaseResolution>,
  saved: QualityMode | undefined,
): Promise<ChosenQuality> {
  const status = part(form, "[role=status]");
  const autoLabel = part(form, "#quality-auto");
  const size = part(form, "#quality-size");
  const remember = part<HTMLInputElement>(form, "#quality-remember");
  const button = part<HTMLButtonElement>(form, "button");
  let recommended: BaseResolution | undefined;

  /** Returns the selected option; one of them is always selected. */
  const selectedMode = () => new FormData(form).get("quality") as QualityMode;
  /** Returns the level of the selected option; undefined while it is not known. */
  const selected = () => {
    const mode = selectedMode();
    // The screen has no option for 8K and 16K.
    return mode === "auto" ? recommended : (mode as BaseResolution);
  };
  /** Shows the size, and enables the button only if there is a level to start with. */
  const update = () => {
    const level = selected();
    button.disabled = !level;
    const value = level
      ? formatSize(EARTH_SIZES.bytes[level])
      : "known after the measurement";
    size.textContent = `Data package size: ${value}`;
  };

  describeLevels(form, maxTextureSize);
  part(form, `[data-scheme="${controlScheme}"]`).hidden = false;
  remember.checked = saved !== undefined;
  // 8K and 16K have no option here, so Automatic stays selected for them.
  if (saved && (saved === "auto" || !isHighResolution(saved))) {
    const option = part<HTMLInputElement>(form, `input[value="${saved}"]`);
    option.checked = !option.disabled;
  }
  // The player must not have to start the flight to get rid of the saved mode.
  remember.addEventListener("change", () => {
    if (!remember.checked) clearQualityMode();
  });
  form.addEventListener("change", update);
  update();
  form.hidden = false;

  void recommendation.then((level) => {
    recommended = level;
    autoLabel.textContent = `Automatic – recommended: ${level.toUpperCase()}`;
    status.textContent = "";
    update();
  });

  return new Promise((resolve) => {
    form.addEventListener("submit", (event) => {
      // The form must not reload the page.
      event.preventDefault();
      const level = selected();
      if (!level) return;
      if (remember.checked) saveQualityMode(selectedMode());
      else clearQualityMode();
      form.hidden = true;
      resolve({ resolution: level, automatic: selectedMode() === "auto" });
    });
  });
}
