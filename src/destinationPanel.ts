// The button and the panel of the destination city. See docs/destination.md.
import { cityLabels, searchCities, type City } from "./earth/cities.ts";
import type { Destination } from "./earth/destination.ts";

/** Returns an element of index.html; throws if it is missing. */
function element<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
}

/**
 * Shows the button of the destination and handles its panel. The cities are downloaded at
 * once, because their names are on by default, and again only after a failure. Call it after the
 * first frame, so the download does not delay the start. The flight goes on under the panel.
 * Input: the destination to change; the download of the cities, which may reject; and
 * whether the search gets the focus. On a phone it would open the keyboard of the screen.
 * Returns the function that closes the panel without moving the focus. The listeners stay
 * for the lifetime of the page.
 */
export function createDestinationPanel(
  destination: Destination,
  load: () => Promise<City[]>,
  focusSearch: boolean,
): () => void {
  const openButton = element<HTMLButtonElement>("#destination-open");
  const panel = element("#destination");
  const search = element<HTMLInputElement>("#destination-search");
  const status = element("#destination-status");
  const retry = element<HTMLButtonElement>("#destination-retry");
  const list = element<HTMLUListElement>("#destination-list");
  const clear = element<HTMLButtonElement>("#destination-clear");
  /** Undefined until the download succeeds. */
  let cities: City[] | undefined;
  let labels = new Map<string, string>();
  let loading = false;

  /** Hides the panel or makes it visible. */
  const setOpen = (open: boolean) => {
    panel.hidden = !open;
    openButton.setAttribute("aria-expanded", String(open));
  };

  /** Opens or closes the panel. Closing gives the focus back to the button. */
  const show = (open: boolean) => {
    setOpen(open);
    if (!open) openButton.focus();
    else if (focusSearch) search.focus();
  };

  /** Changes the destination and closes the panel. Input: the id, or undefined. */
  const select = (id: string | undefined) => {
    destination.select(id);
    show(false);
  };

  /** Marks the destination in the list, and offers to clear it if there is one. */
  const markSelected = () => {
    const selected = destination.city?.id;
    clear.hidden = selected === undefined;
    for (const button of list.querySelectorAll("button"))
      if (button.dataset.id === selected)
        button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
  };

  /** Lists the cities that match the search, and marks the destination. */
  const showResults = () => {
    if (!cities) return;
    const found = searchCities(cities, search.value);
    list.replaceChildren(
      ...found.map(({ id }) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = labels.get(id) ?? id;
        button.dataset.id = id;
        button.addEventListener("click", () => select(id));
        const item = document.createElement("li");
        item.append(button);
        return item;
      }),
    );
    markSelected();
    list.scrollTop = 0;
    status.textContent = found.length ? "" : "No city found.";
  };

  /** Downloads the cities, unless they are ready or on their way. Never rejects. */
  const loadCities = async () => {
    if (cities || loading) return;
    loading = true;
    retry.hidden = true;
    status.textContent = "Loading the cities…";
    try {
      const loaded = await load();
      labels = cityLabels(loaded);
      destination.setCities(loaded);
      cities = loaded;
      showResults();
    } catch (cause) {
      console.error("The city list failed.", cause);
      status.textContent = "The cities could not be loaded.";
      retry.hidden = false;
    } finally {
      loading = false;
    }
  };

  openButton.addEventListener("click", () => {
    const open = Boolean(panel.hidden);
    if (open) {
      search.value = "";
      showResults();
      void loadCities();
    }
    show(open);
  });
  retry.addEventListener("click", () => void loadCities());
  clear.addEventListener("click", () => select(undefined));
  search.addEventListener("input", showResults);
  panel.addEventListener("keydown", (event) => {
    // The keys typed here must not steer the plane. A keyup is let through, so a key that
    // was held when the panel opened does not get stuck.
    event.stopPropagation();
    if (event.key === "Escape") show(false);
  });
  // The arrow and the arrival clear the destination too, even while the panel is open.
  destination.onChange(markSelected);
  openButton.hidden = false;
  void loadCities();
  return () => setOpen(false);
}
