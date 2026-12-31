// The switch of the rivers in the panel of the destination. See docs/rivers.md.
import type { createRiverLayer } from "./earth/rivers.ts";

/** Returns an element of index.html; throws if it is missing. */
function element<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
}

/**
 * Connects the "Show rivers" switch with the layer, switches the rivers on, and tells about
 * the download. After a failure the switch turns off, so the player can try it once more.
 * Call it after the first frame, because the download must not delay the start.
 * Input: the layer, which is off. The listener stays for the lifetime of the page.
 */
export function createRiverSwitch(
  layer: ReturnType<typeof createRiverLayer>,
): void {
  const toggle = element<HTMLInputElement>("#rivers-toggle");
  const status = element("#rivers-status");

  /** Follows the switch: loads and shows the rivers, or hides them. */
  async function follow() {
    const ready = layer.setEnabled(toggle.checked);
    status.textContent =
      toggle.checked && layer.lines.length === 0 ? "Loading the rivers…" : "";
    await ready;
    // Switched off during the download, or already handled by another change.
    if (!toggle.checked) return;
    const failed = layer.lines.length === 0;
    status.textContent = failed ? "The rivers could not be loaded." : "";
    if (!failed) return;
    toggle.checked = false;
    void layer.setEnabled(false);
  }
  toggle.addEventListener("change", () => void follow());
  // On at every start, even if the browser restores the switch when the page is reloaded.
  toggle.checked = true;
  void follow();
}
