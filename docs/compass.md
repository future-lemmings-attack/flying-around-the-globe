# Compass HUD

The compass in the bottom-right corner of the screen shows which way the plane
is heading relative to the geographic cardinal directions. It
works like a floating-card compass: the case is fixed, the dial and the plane
symbol in the middle rotate together. The nose of the symbol always points to
geographic north, not in the direction of travel.

The camera keeps the direction of travel at the top of the screen, so the
compass is aligned with the map: the nose of the symbol shows where north is on
the screen, and the heading is read at the top of the dial.

## Files

| File                                                                   | Role                                                                                                                    |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `index.html`                                                           | `#compass` SVG: `#compass-case` (fixed), `#compass-rose` (dial and `#compass-plane`, rotates), `#compass-glass` (fixed) |
| `public/compass-case.webp`                                             | image of the empty square instrument case with screws, transparent background                                           |
| `public/compass-plane.webp`                                            | image of the green plane symbol, nose up, transparent background                                                        |
| `src/style.css`                                                        | position, size, `pointer-events`, appearance                                                                            |
| `src/flight.ts`                                                        | `latLonToVector()`, `computeBearing()`, `POLE_EPSILON`                                                                  |
| `src/compass.ts`                                                       | `smoothAngle()`, `createCompass()`                                                                                      |
| `src/main.ts`                                                          | `start()`: creates the compass, the animation loop updates it                                                           |
| `tests/flight.test.ts`, `tests/compass*.test.ts`, `e2e/compass.e2e.ts` | tests                                                                                                                   |

## Data flow

On every frame, `renderer.setAnimationLoop` calls
`compass.update(flight, delta)` right after `advanceFlight()`. It:

1. computes the bearing with `computeBearing()` (at the poles it keeps the
   previous value);
2. smooths the displayed angle with `smoothAngle()`;
3. writes `#compass-rose` exactly once: `style.transform = rotate(<deg>deg)`,
   where deg = −bearing (in degrees, continuous, not wrapped).

No objects are allocated per frame and no WebGL work is done: the helper
vectors are module-level.

## Orientation: +Y = geographic north

`latLonToVector(lat, lon)` (radians) → `(cos lat·cos lon, sin lat,
−cos lat·sin lon)`. This matches the UV layout of the Three.js
`SphereGeometry` (`u = 0.5` → lon 0 → +X; `u = 0.75` → lon +90° → −Z;
`v = 1` → +Y). `public/earth.png` is an equirectangular image with north at
the top and the Greenwich meridian in the middle. The AC7 test checks this.

The camera looks at the globe from outside with `up = heading`, so the
screen's right direction is `heading × position`. When heading north this is
east, so the scale is not mirrored: N at the top, E on the right.

## `computeBearing(position, heading, fallback = 0)`

- north = +Y projected onto the tangent plane at `position`, then normalised;
- east = `north × position`;
- bearing = `atan2(heading·east, heading·north)`, normalised to [0, 2π)
  (0 = N, π/2 = E, π = S, 3π/2 = W).

**Pole:** if the north projection is shorter than `POLE_EPSILON` (1e-9) before
normalisation, north is undefined and the function returns `fallback`.
`createCompass()` passes the previous bearing as the fallback, so the compass
never receives NaN.

## `smoothAngle(current, target, delta, rate = 10)`

Moves the displayed angle towards the target along the shorter path
(−π, π]: `current + diff · (1 − e^(−rate·delta))`, the same pattern as
`updateBank()`. This handles:

- the 359° → 0° transition: no full spin;
- crossing a pole: the bearing physically flips by 180°, and the smoothing
  turns it over in about 0.3 s, at most about 28° per frame at 60 fps;
- at full turn rate the display lags by about 3.5° (0.61 rad/s ÷ 10).

Raising `rate` above 10 may break the AC17 test (< 30° per frame). Do not add a
CSS `transition` to `#compass-rose`; the smoothing is done in JS.

## Appearance and placement

- `position: fixed`, 18vmin wide and 5.5vmin from the right and bottom edges
  (vmin = 1% of the shorter side of the window); the height follows from the
  aspect ratio of the case image. Both values are CSS variables on `#compass`
  (`--compass-size`, `--compass-offset`) and can be tuned after play-testing.
- With the joystick controls the compass stands above the buttons of the bottom right
  corner, see [Controls](controls.md#the-action-buttons). A `:has()` rule in
  `src/style.css` raises it only while the buttons are shown; its size does not change.
- In a low landscape window with the buttons (lower than 320 pixels, at least 568×232) the
  compass keeps this place, and the other elements move away from it, see
  [Controls](controls.md#the-low-landscape-layout).
- Do not use px for these values: browser zoom scales px, so the compass would
  grow while the globe, which always fills the window, stays the same.
- Layers, bottom to top: case image, rotating dial with the plane symbol, glass
  highlight. Only `#compass-rose` moves.
- Geometry: the viewBox origin (0,0) is the centre of the dial and 1 unit is
  5.9 pixels of the case image. The dial of the case has a radius of 40 units:
  the tick marks sit on its raised outer ring (from about 33.6 units), the
  labels inside it.
  If the image is replaced, its dial must stay centred on (0,0): adjust the
  `x`, `y`, `width` and `height` of `#compass-case`, the `viewBox` and the
  `aspect-ratio` in the CSS together.
- The plane symbol (`#compass-plane`) is part of the dial: it is centred on
  (0,0) with its nose towards `N`, and fits inside the ring of the cardinal
  letters (radius about 20 units), so it never covers a label. If the image is
  replaced, crop it tightly and keep the nose up.
- The tick marks are dashed circles with `pathLength="360"`, so the dash
  lengths are in degrees: a minor tick every 5°, a major one every 20°.
- `pointer-events: none` on `#compass` and all its descendants: mouse events
  reach the canvas.
- `#compass-rose` rotates around the viewBox origin
  (`transform-origin: 0 0`), which is the centre of the dial.
- Degree numbers (`.degree`) sit on the ring every 20° (0 to 340), clockwise from
  north. The cardinal letters (`.cardinal`) and `NE`, `SE`, `SW`, `NW`
  (`.intercardinal`) are on an inner ring. Each label is
  turned by its own bearing (`transform="rotate(<bearing>)"`), so it is upright
  when it is at the top of the dial.
- Colours on the dark dial: `N` is red (`#ff4d4d`), `E`, `S`, `W` are green
  (`#5df06e`), everything else is white. The plane
  symbol is green.
- The cardinal labels are always English (`N`, `E`, `S`, `W`), regardless of the page
  language.

## Tests

- `tests/flight.test.ts` (AC7–AC13): orientation, the four cardinal
  directions at several latitudes, poles, 89.9999°, turn direction.
- `tests/compass.test.ts` (AC14–AC18, AC21, AC22): smoothing, angle
  wrap-around, pole crossing, rotation direction, style writes. Uses a fake
  `{ style }` element; there is no jsdom.
- `tests/compass-alloc.test.ts` (AC21): `update()` allocates no new
  `Vector3`.
- `e2e/compass.e2e.ts` (AC1–AC6, AC19, AC21, AC23–AC28): position, size,
  labels, degree numbers, colours, case image, plane symbol,
  `pointer-events`, resizing, dial rotation on D, fixed case.
