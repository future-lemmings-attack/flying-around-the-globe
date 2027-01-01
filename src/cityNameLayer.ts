// The names of the cities over the picture, and their switch in the panel of the destination.
// It is separate from the scene, so it cannot change the light. See docs/destination.md.
import { MathUtils, type PerspectiveCamera, type Vector3 } from "three";
import type { City } from "./earth/cities.ts";
import {
  layoutNames,
  placeOnScreen,
  type NameBox,
  type PlacedName,
} from "./earth/cityNames.ts";
import { PIN_HEAD, type Destination } from "./earth/destination.ts";
import type { SurfaceRadius } from "./earth/terrain.ts";
import { latLonToVector } from "./flight.ts";

/** Space between the dot of a city and its name, in CSS pixels. */
const DOT_GAP = 8;
/** Space between the head of the pin and the name of the destination, in CSS pixels. */
const PIN_GAP = 6;

/** A text in the page with its size, which is measured only once. */
interface Label {
  element: HTMLElement;
  width: number;
  height: number;
}

/** Returns an element of index.html; throws if it is missing. */
function element<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
}

/**
 * Writes the name of the destination next to its pin, and the names of the other visible cities
 * while the switch is on. It is on at every start.
 * Input: the destination, which also has the list of the cities; the camera of the game; and
 * the height of the ground.
 * Returns the controller. The listener of the switch stays for the lifetime of the page.
 */
export function createCityNameLayer(
  destination: Destination,
  camera: PerspectiveCamera,
  surfaceRadius: SurfaceRadius,
) {
  const layer = element("#city-names");
  const toggle = element<HTMLInputElement>("#city-names-toggle");
  // The browser may restore the switch when the page is reloaded.
  toggle.checked = true;
  /** The dots of the cities on the ground, calculated when they are needed first. */
  const grounds = new Map<string, Vector3>();
  /** The labels by the id of the city. That of the destination is larger, so it has its own. */
  const labels = new Map<string, Label>();
  let target: (Label & { id: string }) | undefined;
  let placed: PlacedName[] = [];

  destination.onChange(() => {
    target?.element.remove();
    target = undefined;
  });

  /** Adds a text to the page and measures it. */
  const createLabel = (text: string, className: string): Label => {
    const label = document.createElement("span");
    label.className = className;
    label.textContent = text;
    layer.append(label);
    const { width, height } = label.getBoundingClientRect();
    return { element: label, width, height };
  };

  /** Returns the place of a city on the ground, in scene units. */
  const groundOf = ({ id, lat, lon }: City): Vector3 => {
    let ground = grounds.get(id);
    if (!ground) {
      ground = latLonToVector(MathUtils.degToRad(lat), MathUtils.degToRad(lon));
      ground.multiplyScalar(surfaceRadius(ground));
      grounds.set(id, ground);
    }
    return ground;
  };

  /** Returns the name next to the head of the pin, if the pin is visible. */
  const targetBox = (width: number, height: number): NameBox | undefined => {
    const { city, position } = destination;
    if (!city || !position) return undefined;
    const head = position.setLength(position.length() + PIN_HEAD.height);
    const place = placeOnScreen(head, camera, width, height);
    if (!place) return undefined;
    target ??= { id: city.id, ...createLabel(city.name, "destination") };
    // The radius of the head on the screen.
    const radius =
      ((PIN_HEAD.radius / head.distanceTo(camera.position)) * height) /
      (2 * Math.tan(MathUtils.degToRad(camera.fov) / 2));
    return { ...target, ...place, gap: radius + PIN_GAP, selected: true };
  };

  return {
    /** The visible names in the order of their priority. */
    get shown(): readonly PlacedName[] {
      return placed;
    },

    /** Forgets the places on the ground after the terrain has changed. */
    refresh() {
      grounds.clear();
    },

    /**
     * Moves the names to their cities. Call it after every drawn frame, because it uses the
     * matrices of the camera that belong to that picture.
     */
    update() {
      const { innerWidth: width, innerHeight: height } = window;
      const boxes: NameBox[] = [];
      const first = targetBox(width, height);
      if (first) boxes.push(first);
      if (toggle.checked)
        for (const city of destination.cities) {
          if (city.id === first?.id) continue;
          const place = placeOnScreen(groundOf(city), camera, width, height);
          if (!place) continue;
          let label = labels.get(city.id);
          if (!label) {
            label = createLabel(city.name, "");
            labels.set(city.id, label);
          }
          boxes.push({
            ...{ id: city.id, ...place, gap: DOT_GAP, selected: false },
            ...{ width: label.width, height: label.height },
          });
        }
      const visible = new Set(placed.map(({ id }) => id));
      placed = layoutNames(boxes, width, height, visible);

      const places = new Map(
        placed.map((name) => [
          name.selected ? target : labels.get(name.id),
          name,
        ]),
      );
      for (const label of [...labels.values(), ...(target ? [target] : [])]) {
        const name = places.get(label);
        label.element.hidden = !name;
        if (!name) continue;
        label.element.style.transform = `translate(${name.left}px, ${name.top}px)`;
        // The dot is on the side of the city.
        label.element.classList.toggle("dot-right", name.left < name.x);
      }
    },
  };
}
