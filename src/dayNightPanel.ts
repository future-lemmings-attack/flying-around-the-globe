// The button and the panel of the time of the day. See docs/day-night.md.
import {
  DAY_SECONDS,
  DAY_SPEED,
  type createSolarTime,
} from "./earth/dayNight.ts";

/** Returns an element of index.html; throws if it is missing. */
function element<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
}

/** Returns the length of a day of the cycle as text. Input: the speed, from 1 to 10. */
function dayLength(speed: number): string {
  const seconds = Math.round(DAY_SECONDS / speed);
  const rest = seconds % 60;
  return `One day: ${Math.floor(seconds / 60)} min${rest ? ` ${rest} s` : ""}`;
}

/**
 * Connects the "Time of day" button and its panel with the time of the day. The flight goes on
 * under the panel.
 * Input: the time of the day to control, and the function that closes the other panels, called
 * before this one opens.
 * Returns the function that closes the panel. The focus moves to the button only if it was in
 * the panel. The listeners stay for the lifetime of the page.
 */
export function createDayNightPanel(
  solarTime: ReturnType<typeof createSolarTime>,
  onOpen: () => void,
): () => void {
  const openButton = element<HTMLButtonElement>("#day-night-open");
  const panel = element("#day-night");
  const slider = element<HTMLInputElement>("#day-speed");
  const length = element("#day-length");
  const modes = [
    ...panel.querySelectorAll<HTMLInputElement>('input[name="day-mode"]'),
  ];

  /** Opens or closes the panel. */
  const show = (open: boolean) => {
    panel.hidden = !open;
    openButton.setAttribute("aria-expanded", String(open));
  };
  const close = () => {
    const focused = panel.contains(document.activeElement);
    show(false);
    if (focused) openButton.focus();
  };
  /** Shows the state of the time of the day; the slider works only in the cycle. */
  const update = () => {
    for (const input of modes) input.checked = input.value === solarTime.mode;
    slider.disabled = solarTime.mode !== "cycle";
    length.textContent = dayLength(solarTime.speed);
  };

  slider.min = String(DAY_SPEED.min);
  slider.max = String(DAY_SPEED.max);
  // The browser may restore the fields when the page is reloaded.
  slider.value = String(solarTime.speed);
  update();
  for (const input of modes)
    input.addEventListener("change", () => {
      solarTime.setMode(input.value as "day" | "cycle");
      update();
    });
  slider.addEventListener("input", () => {
    solarTime.setSpeed(Number(slider.value));
    update();
  });
  openButton.addEventListener("click", () => {
    const open = Boolean(panel.hidden);
    if (open) onOpen();
    show(open);
  });
  for (const target of [openButton, panel])
    target.addEventListener("keydown", ({ key }) => {
      if (key === "Escape" && !panel.hidden) {
        close();
        openButton.focus();
      }
    });
  return close;
}
