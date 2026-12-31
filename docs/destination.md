# Destination

The player can choose a destination city by its name or its country. A pin on the ground marks its place, and
an arrow at the top of the screen shows the way there with the distance. The choice does not
steer the plane and is not saved. It ends when the plane arrives or when the player removes it.

## Files

| File                       | Role                                                                             |
| -------------------------- | -------------------------------------------------------------------------------- |
| `src/earth/cities.ts`      | `City`; checks, searches and labels the list                                     |
| `src/earth/destination.ts` | `createDestination()`: the selected city and its pin; `routeTo()`: the way there |
| `src/destinationPanel.ts`  | `createDestinationPanel()`: the button, the search and the results               |
| `src/destinationGuide.ts`  | `createDestinationGuide()`: the arrow, the distance and the arrival              |
| `src/earth/cityNames.ts`   | `placeOnScreen()`, `layoutNames()`: which names are visible and where            |
| `src/cityNameLayer.ts`     | `createCityNameLayer()`: the names over the picture and their switch             |
| `src/earth/assets.ts`      | `loadCities()` downloads the list                                                |
| `index.html`               | `#destination-open`, `#destination`, `#guide` and `#arrival`, inside `#hud`      |
| `tests/cities.test.ts`     | The list, the search and the place of the pin                                    |
| `tests/guide.test.ts`      | The direction, the distance and the arrival                                      |
| `e2e/guide.e2e.ts`         | The arrow, the arrival and the layout in the game                                |
| `tests/city-names.test.ts` | The horizon, the overlap and the order of the names                              |
| `e2e/city-names.e2e.ts`    | The names, the switch and the lights in the game                                 |
| `e2e/destination.e2e.ts`   | The download, the panel, the pin and the layout on phones                        |

## The list

`cities/cities.json` is an optional file of the package. It has `id`, `name`, `country`, `lat`
and `lon` for 611 cities. The coordinates are in degrees; north and east are positive.

- **Only `id` is unique.** Two Suzhou in China and two Vila Velha in Brazil have the same name and
  country, so never identify a city by its name.
- **`country` can be `null`.** Hargeysa and Pristina have none.

`parseCities()` checks every entry while the file is being decoded, so a wrong list is an
`EarthAssetError`, like a missing one. `searchCities()` ignores accents and capitals. It finds a
city by any part of its name, or by the beginning of a word in the English name of its country, so
"kingdom" finds the cities of the United Kingdom. The names that start with the text are first, then
the other names, then the cities found by their country. `cityLabels()` returns the name with the English name of
the country, and adds the coordinates where that is not enough.

## The destination

`createDestination(scene, surfaceRadius)` adds one hidden pin to the scene and returns:

- `setCities(cities)`: sets what can be selected.
- `select(id)`: moves the destination to a city; `undefined` clears it. An unknown id throws an
  Error and keeps the destination.
- `onChange(listener)`: calls the listener after every `select()`. The panel and the arrow use
  `onChange()` to follow the destination, so either of them can clear it.
- `cities`: what can be selected; empty until `setCities()`.
- `city`: the selected city, or `undefined`.
- `position`: a copy of its place on the [terrain](terrain.md) in scene units, or `undefined`.
- `pin`: the object in the scene. Its height is `PIN_HEIGHT`, see [Scale](scale.md).

In smoke mode `__flightSmoke()` returns the `id` and the `position` as `destination`, and the
angle of the arrow in degrees and the written kilometres as `guide`. Both can be `null`.

The destination is independent of the light. The pin ignores the lights of the scene, no light is
added, and `night/lights.jpg` is never requested.

## The arrow and the arrival

`routeTo(position, heading, target, previousAngle)` returns the great-circle way: `angle` in radians
clockwise from the heading, and `distance` in kilometres on a globe with a radius of 6371 km. It
works across the date line and the poles, because it uses vectors and not coordinates. On the
opposite side of the Earth every direction is equally good, so the arrow keeps `previousAngle`.

`createDestinationGuide(destination)` returns `update(position, heading, delta)`, which `main.ts`
calls in every frame, and `shown`. The heading always points up on the screen, so the arrow is right
for the picture too. It follows the heading and not the maneuvers: a loop does not turn it. The
distance is rounded to 10 km.

Within `ARRIVAL_DISTANCE` (250 km) the destination is cleared, and "Arrived in …" is shown for 4
seconds of game time. A new destination replaces the message.

- **Choosing a city within 250 km is an arrival at once.** Bloemfontein is this near to the start.
- **The turning circle is larger than the arrival distance.** Its radius is about 400 km at cruising
  speed. With a constant full turn the plane can circle around a city right beside it; fly straight
  for a moment or slow down first.

## The names of the cities

The name of the destination is written next to the head of its pin. The "Show city names" switch in
the panel adds the names of the other visible cities. It is on at every start and is not saved.
The list is downloaded after the first frame, so the switch downloads nothing itself.

The names are HTML elements in `#city-names`, between the picture and the instruments. They never
touch the scene, so the switch cannot change the light. `main.ts` calls `update()` after drawing a
frame: only then do the matrices of the camera belong to the picture.

`placeOnScreen()` returns no place for a point outside of the picture or beyond the horizon. A point
is visible if its angle from the camera, at the centre of the globe, is at most the angle from the
camera to its horizon plus the same angle for the point. The head of the pin is above the ground, so
its name appears a little earlier than that of a city without a pin. Mountains between the camera and
a city are not checked.

`layoutNames()` leaves out the names that would overlap. The order of priority is:

1. the destination, which is also moved into the picture at the edge of the screen;
2. the names of the previous frame, so that they do not flicker;
3. the order of the list. The package has no population, so a large city has no advantage.

A name is on the right of its city, or on the left if there is no space. Only the destination may
cover the plane. The instruments cover the names; the arrow shows the name of the destination
there too. Each label is created when its city is first in the picture, and measured only once.

## The panel

The button appears after the first frame, and only if the globe is made of the package; the
builds that draw `earth.png` have no list. `createDestinationPanel()` downloads the
list at once, because the names of the cities are on by default. Opening the panel sends no request.
After a failure the panel shows a Retry button, and the
next opening tries again too.

The flight goes on under the panel. The panel stops its own `keydown` events, so typing does not
steer, but lets `keyup` through: a key held while the panel opens would otherwise get stuck.

The "Show rivers" switch is here too, because small screens have no space for another button. It is
independent of the destination, see [Rivers](rivers.md#the-switch).

The search gets the focus only with the `keyboard` control scheme. On a phone the focus would
open the keyboard of the screen over the results. Up to a width of 480 pixels the button is
under the "Change quality" button, because they do not fit in one row. The arrow is between the two
buttons, and under them in a narrow, upright window. The end of a long name is cut, the distance never.
