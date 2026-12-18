# Compass HUD

The compass in the bottom-right corner of the screen shows which way the plane
is heading relative to the geographic cardinal directions. The camera is
unchanged: the top of the screen is still the direction of travel. That is why
the cardinal scale rotates while the marker at the top (the plane's nose) stays
fixed.

## Files

| File                                                                   | Role                                                          |
| ---------------------------------------------------------------------- | ------------------------------------------------------------- |
| `index.html`                                                           | `#compass` SVG: `#compass-rose` (rotates), `#compass-marker`  |
| `src/style.css`                                                        | position, size, `pointer-events`, appearance                  |
| `src/flight.ts`                                                        | `latLonToVector()`, `computeBearing()`, `POLE_EPSILON`        |
| `src/compass.ts`                                                       | `smoothAngle()`, `createCompass()`                            |
| `src/main.ts`                                                          | `start()`: creates the compass, the animation loop updates it |
| `tests/flight.test.ts`, `tests/compass*.test.ts`, `e2e/compass.e2e.ts` | tests                                                         |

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
- at full turn rate the display lags by about 8° (1.4 rad/s ÷ 10).

Raising `rate` above 10 may break the AC17 test (< 30° per frame). Do not add a
CSS `transition` to `#compass-rose`; the smoothing is done in JS.

## Appearance and placement

- `position: fixed`, 50 px from the right and bottom edges, 100 × 100 px.
  Both values are CSS variables on `#compass` (`--compass-offset`,
  `--compass-size`) and can be tuned after play-testing.
- `pointer-events: none` on `#compass` and all its descendants: mouse events
  reach the canvas.
- `#compass-rose` rotates around its own centre (`transform-box: fill-box;
transform-origin: center`). Do not use `view-box` with `50% 50%`: that
  measures from the viewBox (0,0) point, i.e. the SVG's bottom-right corner.
- Degree numbers (`.degree`) sit on the ring every 30°, clockwise from north.
  The cardinal letters take the place of 0, 90, 180 and 270. Each number is
  placed with `transform="rotate(<bearing>)"`, so it is upright when it is
  under the marker. They are static markup inside `#compass-rose` and rotate
  with it; no JS is involved.
- Colours: `N` (`#compass-north`) is red (`#ff5252`), the other labels are
  white, the marker is yellow (`#ffb347`).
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
- `e2e/compass.e2e.ts` (AC1–AC6, AC19, AC21, AC23, AC24): position, size,
  labels, degree numbers, colours,
  `pointer-events`, resizing, rotation on D, fixed marker.
