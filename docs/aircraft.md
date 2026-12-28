# Aircraft

How the plane is steered, animated and drawn. The plane's real path over the
globe and its visual animation are separate: the flip and the maneuvers only
rotate the model, never the flight state or the camera.

## Files

| File               | Purpose                                              |
| ------------------ | ---------------------------------------------------- |
| `src/flight.ts`    | Flight state, speed, turning, movement on the sphere |
| `src/input.ts`     | Keyboard: held keys and one-shot actions             |
| `src/maneuvers.ts` | Flip, loop and roll                                  |
| `src/plane.ts`     | The propeller plane model                            |
| `src/livery.ts`    | Generated textures: paint, gloss, reflected sky      |
| `src/smoke.ts`     | Pink smoke puffs                                     |
| `src/trail.ts`     | Two white wingtip trails                             |
| `src/scale.ts`     | Sizes and distances, see [scale.md](scale.md)        |
| `src/speed.ts`     | km/h conversion and the `#speed` HUD element         |
| `src/main.ts`      | Connects the parts in the animation loop             |
| `src/shadows.ts`   | Aircraft silhouette and shared shadow calculations   |

## Controls

| Key           | Function                                 |
| ------------- | ---------------------------------------- |
| **W** / **S** | Fast / slow while held, medium otherwise |
| **A** / **D** | Turn left / right while held             |
| **F**         | Flip upside down and back                |
| **E**         | Next maneuver: loop, roll, loop…         |
| **G**         | Smoke on / off                           |

- One-shot keys ignore key repeat. Combinations with Ctrl, Alt or Meta belong
  to the browser.
- Losing window focus releases every held key.

## Frame order

1. `stepFlight()` advances the maneuver, the speed and the position.
2. `main.ts` places `plane.group` on the path.
3. `plane.update()` applies the flip, the maneuver and the bank to the inner
   `model`, then computes `tail`,
   `center` and `trailOrigins` in world coordinates.
4. `aircraftShadow.update()` copies the live inner model hierarchy into the
   surface shadow, including the canopy (see [Surface shadows](shadows.md)).
5. `trails.update()` and `smoke.update()` use these visible positions, so they
   also draw the loop. Clouds still react to the real flight position.

## Speed and turning

`flight.speed` is in rad/s. It moves toward one of three levels: `MIN_SPEED`
with S, `MAX_SPEED` with W, and `CRUISE_SPEED` without keys or with both held.
`flight.turn` moves toward the target of `turnRate()` in the same way. Both use
an exponential approach, so they start and stop smoothly and do not depend on
the frame rate. The turn rate does not depend on the speed.
`updateBank()` leans the plane up to `MAX_BANK`, whatever the turn rate is.

At cruise speed a lap around the globe takes about 2.7 minutes, and a full turn takes
about 10 s. `TURN_SPEED` belongs to the speed levels, see [scale.md](scale.md).

Without keys the plane flies straight.

The HUD value is proportional to `flight.speed` (160, 240 and 400 km/h). It is
a game value, not a physical speed.

## Flip and maneuvers

- `flip`, `roll` and the bank add up on the same axis, so banking looks the
  same when the plane is upside down.
- **F** during a flip reverses it from the current angle.
- Every control works during a maneuver, because the maneuver only moves the
  model. Only a new maneuver has to wait: **E** is ignored until the current one
  ends.
- At the top of a loop the plane moves backward over the globe for a moment, because the
  loop is faster than the flight. This is how a real loop looks from above.

## Model

`createPlane()` builds the model in code, without model or image files. It uses
three draw calls: the body, the transparent canopy and the propeller.

- `loft()` makes round bodies from cross-sections, `wing()` makes airfoils along
  a path. Both give smooth surfaces. Build the right side only and add
  `mirror()` for the left.
- The paint is a texture from `src/livery.ts`. It is split into bands: wing top,
  wing bottom, fuselage, tail, and a row of plain swatches. `paintUv()` and
  `swatchUv()` give the texture coordinates. To change a pattern, edit
  `PATTERNS`; to change a plain material, edit `SWATCHES`.
- The top is yellow, the bottom navy and white, so the flip is easy to see.
- The gloss comes from a generated sky. `update()` turns it with the plane's
  position on the globe, so the sky is always above the plane.
- The propeller turns less than half a blade gap per frame at 60 FPS. A higher
  `PROPELLER_SPEED` can make it look still or reversed.

## Trails

- `createTrails()` draws two soft-edged ribbons in one mesh, so they cost one
  draw call. They start at the wingtips, in the order of `plane.trailOrigins`.
  There is no engine trail: a low-flying propeller plane does not make one.
- The plane follows the mountains, and the points of the trails stay where they were made, see
  [Terrain](terrain.md#flying-above-the-terrain).
- Samples are preallocated. `MAX_SAMPLES` times `SAMPLE_INTERVAL` must be longer
  than `LIFETIME`, otherwise the ends are cut off.
- The origins come from the last section of `WING` in `src/plane.ts`, so they
  follow the model if you change the wing.

## Smoke

- A fixed pool of `MAX_PUFFS` is reused in a circle and drawn with one
  `InstancedMesh`. Only live puffs are uploaded.
- Puffs are emitted by distance, not by time, so the spacing is the same at any
  speed and frame rate.
- A puff lives for `PUFF_LIFETIME` seconds. A full turn takes about 10 s, so
  the plane reaches its own smoke only in a loop, not by flying a circle.
- A puff ignores the plane for its first second. After that, contact pushes it
  away and it fades within 0.6 s.
- If you raise the lifetime or the maximum speed, or lower the spacing, raise
  `MAX_PUFFS` too. Otherwise old puffs vanish early.

## Tuning

| Constant                                 | File               | Value                     |
| ---------------------------------------- | ------------------ | ------------------------- |
| `MIN_SPEED`, `CRUISE_SPEED`, `MAX_SPEED` | `src/flight.ts`    | 0.026, 0.039, 0.065 rad/s |
| `TURN_SPEED`                             | `src/flight.ts`    | 0.61 rad/s                |
| `MAX_BANK`                               | `src/flight.ts`    | 0.448 rad                 |
| `SPEED_RESPONSE`, `TURN_RESPONSE`        | `src/flight.ts`    | 1.5, 6 per second         |
| `FLIP_DURATION`                          | `src/maneuvers.ts` | 0.5 s                     |
| `MANEUVER_DURATION`                      | `src/maneuvers.ts` | loop 2.2 s, roll 1.4 s    |
| `PLANE_SCALE`                            | `src/scale.ts`     | 0.4                       |
| `LOOP_RADIUS`                            | `src/scale.ts`     | 0.3                       |
| `MAX_PUFFS`, `PUFF_LIFETIME`             | `src/smoke.ts`     | 480, 6 s                  |
| `PUFF_SPACING`                           | `src/scale.ts`     | 0.06                      |
| `LIFETIME`                               | `src/trail.ts`     | 2.7 s                     |
| `SAMPLE_INTERVAL`, `MAX_SAMPLES`         | `src/trail.ts`     | 0.0375 s, 80              |
| `CRUISE_KMH`                             | `src/speed.ts`     | 240                       |

## Tests

- `tests/aircraft.test.ts`: behavior of every module.
- `tests/aircraft-alloc.test.ts`: the frame updates create no Three.js objects.
- `e2e/aircraft.e2e.ts`: HUD and keys in a real browser.

## Manual checks

Run `npm run dev` and check:

1. Without keys the plane flies straight at 240 km/h, with a spinning propeller
   and a short white trail from each wingtip. There is no trail or flame behind
   the engine.
2. Hold **W**: the speed rises smoothly to 400 km/h. Hold **S**: it falls to
   160 km/h. Release the keys: it returns to 240 km/h without a jump.
3. Press **F**: the navy bottom turns up in about half a second. The camera does
   not roll, and **A** and **D** still turn the same way.
4. Press **E** twice: first a loop, then a roll. Steer with **A**, **D**, **W**
   and **S** meanwhile: the plane responds as usual.
5. Press **G**: pink puffs appear and fade. Fly loops with **E** and hold
   **S**: puffs older than a second drift apart when the plane touches them.
6. Resize the window: the speed stays at the middle of the left side and does
   not cover the compass.
7. Record a few seconds in the browser's Performance panel with smoke on and
   check that the frame rate stays steady.
