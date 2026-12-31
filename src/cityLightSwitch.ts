// The switch of the city lights in the panel of the time of the day. See docs/day-night.md.
import type { createCityLights } from "./earth/cityLights.ts";

/** Returns an element of index.html; throws if it is missing. */
function element<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
}

/**
 * Shows the "City lights at night" switch, connects it with the layer, and tells about the
 * download. After a failure the switch turns off, so the player can try it once more.
 * Input: the layer, which is off. The listener stays for the lifetime of the page.
 */
export function createCityLightSwitch(
  layer: ReturnType<typeof createCityLights>,
): void {
  const toggle = element<HTMLInputElement>("#city-lights-toggle");
  const status = element("#city-lights-status");

  /** Follows the switch: loads and shows the lights, or hides them. */
  async function follow() {
    const switched = layer.setEnabled(toggle.checked);
    status.textContent =
      toggle.checked && !layer.visible ? "Loading the city lights…" : "";
    const ready = await switched;
    // Switched off during the download, or already handled by another change.
    if (!toggle.checked) return;
    status.textContent = ready ? "" : "The city lights could not be loaded.";
    if (ready) return;
    toggle.checked = false;
    void layer.setEnabled(false);
  }
  toggle.addEventListener("change", () => void follow());
  // Off at every start, even if the browser restores the switch when the page is reloaded.
  toggle.checked = false;
  element("#city-lights-label").hidden = false;
}
