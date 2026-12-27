// The screen before the flight, where the player accepts the recommended detail level
// or picks another one. Its elements are in index.html. Details:
// docs/graphics-quality.md.
import type { EarthResolution } from "./earth/assets.ts";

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
 * Shows the screen and waits for the start button. The automatic mode is selected
 * first, and the button waits for the recommendation in that mode. The arriving
 * recommendation never changes the selected mode.
 * Input: the form in index.html, the levels that the device supports, and the
 * recommendation, which must not reject.
 * Returns the chosen level; in automatic mode that is the recommended one.
 */
export function chooseResolution(
  form: HTMLFormElement,
  supported: readonly EarthResolution[],
  recommendation: Promise<EarthResolution>,
): Promise<EarthResolution> {
  const status = part(form, "[role=status]");
  const autoLabel = part(form, "#quality-auto");
  const button = part<HTMLButtonElement>(form, "button");
  let recommended: EarthResolution | undefined;

  /** Returns the level of the selected option; undefined while it is not known. */
  const selected = () => {
    const mode = new FormData(form).get("quality");
    return mode === "auto" ? recommended : (mode as EarthResolution);
  };
  /** Enables the button only if there is a level to start with. */
  const updateButton = () => {
    button.disabled = !selected();
  };

  for (const input of form.querySelectorAll<HTMLInputElement>("input")) {
    if (input.value === "auto") continue;
    if (supported.includes(input.value as EarthResolution)) continue;
    input.disabled = true;
    input.labels?.[0].append(" (ezen az eszközön nem támogatott)");
  }
  form.addEventListener("change", updateButton);
  updateButton();
  form.hidden = false;

  void recommendation.then((level) => {
    recommended = level;
    autoLabel.textContent = `Automatikus – ajánlott ${level.toUpperCase()}`;
    status.textContent = "";
    updateButton();
  });

  return new Promise((resolve) => {
    form.addEventListener("submit", (event) => {
      // The form must not reload the page.
      event.preventDefault();
      const level = selected();
      if (!level) return;
      form.hidden = true;
      resolve(level);
    });
  });
}
