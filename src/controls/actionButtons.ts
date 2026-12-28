// The action buttons of phones and tablets. Each button does what its key does on the
// keyboard: upside down flight, aerobatics or smoke.

/**
 * Shows the buttons and runs the action of a button once for every finger that is put on
 * it. Each button follows its own pointer, so it works while another finger steers.
 * Input: the element that holds the buttons, every one marked with the key code of its
 * action in `data-key`, and the actions by key code. The listeners stay for the lifetime
 * of the page.
 * Throws an Error if a button has no action, so that a mistyped key code is noticed.
 */
export function createActionButtons(
  container: HTMLElement,
  actions: Readonly<Record<string, () => void>>,
): void {
  const releases = [
    ...container.querySelectorAll<HTMLElement>("[data-key]"),
  ].map((button) => {
    const { key = "" } = button.dataset;
    const action = actions[key];
    if (!action) throw new Error(`No action for the button of the key: ${key}`);
    /** The pointerId of the finger that holds the button. */
    let pointer: number | undefined;
    /** Lets the button go; it never runs the action. */
    const release = () => {
      pointer = undefined;
      button.classList.remove("pressed");
    };

    // Not "click": the browser may not send it while another finger is down.
    button.addEventListener("pointerdown", (event) => {
      if (pointer !== undefined) return;
      action();
      // With the capture the release arrives even if the finger slides away.
      try {
        button.setPointerCapture(event.pointerId);
      } catch {
        return; // The pointer is already gone, so no release would follow.
      }
      pointer = event.pointerId;
      button.classList.add("pressed");
    });
    for (const type of [
      "pointerup",
      "pointercancel",
      "lostpointercapture",
    ] as const)
      button.addEventListener(type, (event) => {
        if (event.pointerId === pointer) release();
      });
    return release;
  });

  const releaseAll = () => releases.forEach((release) => release());
  // In the background the browser may never report that the fingers left.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) releaseAll();
  });
  window.addEventListener("blur", releaseAll);
  container.hidden = false;
}
