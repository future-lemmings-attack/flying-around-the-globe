# Scale

How big things are compared to the globe. Every size and distance in the scene
comes from `src/scale.ts` as a ratio of `RADIUS`, so the proportions are tuned in
one place. The scale is chosen for visibility and gameplay, not for realism.

`src/scale.ts` only exports constants. It has no side effects and does not import
Three.js. The modules import what they need; `src/main.ts` passes `RADIUS` and
`ALTITUDE` to `createClouds()`.

## Constants

Values are in scene units, with `RADIUS = 10`.

| Constant              | Value       | Value / `RADIUS` | Used in                    | Meaning                                                |
| --------------------- | ----------- | ---------------- | -------------------------- | ------------------------------------------------------ |
| `RADIUS`              | 10          | 1                | `src/main.ts`              | radius of the globe                                    |
| `TERRAIN_HEIGHT`      | 0.3         | 0.03             | `src/earth/terrain.ts`     | largest possible height of the mountains               |
| `TERRAIN_SMOOTHING`   | 0.4         | 0.04             | `src/earth/terrain.ts`     | ground whose average height the plane follows          |
| `PLANE_SCALE`         | 0.4         | 0.04             | `src/plane.ts`             | size of one model unit of the plane                    |
| `LOOP_RADIUS`         | 0.3         | 0.03             | `src/maneuvers.ts`         | radius of the loop                                     |
| `ALTITUDE`            | 0.52        | 0.052            | `src/main.ts`              | clouds above the surface                               |
| `FLIGHT_ALTITUDE`     | 0.52        | 0.052            | `src/main.ts`              | plane above the smoothed terrain                       |
| `SHADOW_ALTITUDE`     | 0.08        | 0.008            | `src/shadows.ts`           | shadows above the surface                              |
| `CAMERA_ALTITUDE`     | 4.8         | 0.48             | `src/camera.ts`            | camera above the surface without the tilt              |
| `CAMERA_TILT`         | 25°         | –                | `src/camera.ts`            | angle of the camera behind the vertical                |
| `DISSIPATE_ANGLE`     | 0.03 rad    | –                | `src/main.ts`              | contact angle passed to `dissipateClouds`              |
| `CLOUD_PUSH_SPEED`    | 0.3 / s     | 0.03             | `src/flight.ts`            | initial speed of a cloud that was hit                  |
| `CLOUD_WIDTH`         | 0.495–0.99  | 0.0495–0.099     | `src/clouds.ts`            | range of cloud widths                                  |
| `CLOUD_HEIGHT`        | 0.405–1.035 | 0.0405–0.1035    | `src/clouds.ts`            | range of cloud heights                                 |
| `CLOUD_GROUP_SPREAD`  | 0.5         | 0.05             | `src/clouds.ts`            | base spread of a cloud group                           |
| `CLOUD_MIN_DISTANCE`  | 0.05625     | 0.005625         | `src/clouds.ts`            | smallest gap between clouds of a group                 |
| `TRAIL_START_WIDTH`   | 0.006       | 0.0006           | `src/trail.ts`             | half width of a new trail                              |
| `TRAIL_END_WIDTH`     | 0.021       | 0.0021           | `src/trail.ts`             | half width of the end of a trail                       |
| `PUFF_START_SIZE`     | 0.2         | 0.02             | `src/smoke.ts`             | size of a new smoke puff                               |
| `PUFF_END_SIZE`       | 0.6         | 0.06             | `src/smoke.ts`             | size of a puff at the end of its life                  |
| `PUFF_SPACING`        | 0.06        | 0.006            | `src/smoke.ts`             | distance between puffs                                 |
| `PUFF_CONTACT_RADIUS` | 0.18        | 0.018            | `src/smoke.ts`             | distance at which the plane hits a puff                |
| `RIVER_WIDTH`         | 0.03        | 0.003            | `src/earth/riverMesh.ts`   | width of a river with the data 1                       |
| `RIVER_DEPTH_LEAD`    | 0.06        | 0.006            | `src/earth/riverMesh.ts`   | how far the depth of the rivers is ahead of the ground |
| `PIN_HEIGHT`          | 0.3         | 0.03             | `src/earth/destination.ts` | height of the pin of the destination                   |
| `PUFF_DISPERSE_SPEED` | 0.5 / s     | 0.05             | `src/smoke.ts`             | speed of a puff that was hit                           |

The model is 1.01 units wide and 0.96 units long. With `PLANE_SCALE` the wingspan
is 0.404 (about 1:25 of `RADIUS`) and the length is 0.384 (about 1:26).

## Camera and view

The camera height decides how sharp the globe looks, because the maps have a fixed
number of pixels. Size of one map pixel in the middle of a 1080 pixel high screen:

| `CAMERA_ALTITUDE` | Visible arc, vertically | 4K map  | 2K map | 1K map |
| ----------------- | ----------------------- | ------- | ------ | ------ |
| 1.6 (before)      | 7°                      | 13.5 px | 27 px  | 54 px  |
| 4.8               | 22°                     | 4.5 px  | 9 px   | 18 px  |

One pixel of the 4K map covers 4.5 screen pixels, so even that map is slightly soft, and
the 1K map is visibly blocky. Only a higher camera or larger maps would change this.

`verticalFov()` in `src/camera.ts` receives the aspect ratio and returns the vertical
field of view: 42° up to 16:9. On a wider screen the horizontal angle stays at the 16:9
value (68.6°) and the vertical one shrinks. Without this limit, a 21:9 screen would show much
more space and reach far beyond the clouds. The game uses it at the start and on every resize, the
graphics probe once.

`cameraPlace()` in the same file receives the position and the heading and returns the place of
the camera. It leans back by `CAMERA_TILT`, so the sides of the mountains and of the pin are
visible. The distance from the plane at its normal altitude stays `CAMERA_ALTITUDE −
FLIGHT_ALTITUDE`, therefore the plane has the same size as without the tilt, and the camera is
about 4.51 units above the surface. The game follows this place smoothly and always looks at the plane,
so the plane stays in the middle in a turn too. The probe uses the same place.

The tilted camera sees farther ahead than behind. In a landscape window space shows in the two
upper corners; the lower corners and a narrow, upright screen show only the globe.

## Relations

- **Apparent size of the plane:** it depends on `PLANE_SCALE` divided by
  `CAMERA_ALTITUDE − FLIGHT_ALTITUDE` (4.28 units). The wingspan is about 133 px on a
  1080 pixel high screen.
- **Ground clearance:** half the wingspan (0.202) must stay below
  `FLIGHT_ALTITUDE`, otherwise a wingtip cuts into the globe in a roll.
- **Terrain:** the highest possible mountain (0.3) is below the lowest point of a rolling
  plane (0.32), see [Terrain](terrain.md#tuning).
- **Separate shadows:** a shadow moves sideways by the height of its object times
  tan 30°. That is about 0.3 units for the plane, three quarters of its wingspan.
- **Plane and clouds at one height:** `FLIGHT_ALTITUDE` equals `ALTITUDE`, so above the sea and
  low land the plane flies inside the clouds. Above mountains it is higher, because only the
  plane follows the [terrain](terrain.md#flying-above-the-terrain). A cloud is a flat sheet that does not write depth: it covers the
  parts of the plane below its height and never the parts above. If the visible cut is
  disturbing, raise `FLIGHT_ALTITUDE` by about 0.1.
- **Trails and smoke:** they start at the wingtips and at the tail of the model,
  so their origins follow `PLANE_SCALE` without extra constants.
- **Angles are not scaled.** The speed levels and the cloud drift are in rad/s and
  do not depend on `RADIUS`. `DISSIPATE_ANGLE` is 0.32 units at cloud altitude,
  about the smallest half diagonal of a cloud.
- **Speed and turning:** the radius of a turn on the globe is the speed divided by the
  turn rate. Change the speed levels and `TURN_SPEED` in `src/flight.ts` by the same
  factor, otherwise the plane spins in place or turns in a very wide arc.
- **Visible area:** a higher camera sees more of the globe, so `REGION_FADE`,
  `REGION_ENTRY` and `REGION_EXIT` in `src/clouds.ts` belong to `CAMERA_ALTITUDE` and `CAMERA_TILT`. They are angles and
  stay in their module.

The scale is set on `plane.model`, not on `plane.group`. The model moves inside the
group during a loop, and that offset is already in scene units.

## Tuning

- **Size of the plane:** change `PLANE_SCALE`, then multiply the altitudes, the
  cloud, trail and puff sizes and `LOOP_RADIUS` by the same factor.
- **Camera:** after changing `CAMERA_ALTITUDE` or `CAMERA_TILT`, check that the lower corners still
  show the globe, and that the end of the clouds ahead is not disturbing, see
  [clouds.md](clouds.md). A larger tilt shows more space and more of the area without clouds.
- **Smoke spacing:** halving `PUFF_SPACING` doubles the number of live puffs, so
  raise `MAX_PUFFS` in `src/smoke.ts` too. The fastest flight with constant loops
  must stay below it.
- **Radius of the globe:** change only `RADIUS`; the distances follow. The speed is
  an angle, so it grows in units too; check `MAX_PUFFS` again.

`tests/scale.test.ts` checks the expected numbers and not the constants, so update
it on purpose when you tune the scale. `tests/camera.test.ts` checks the field of view and the place of the camera.
`e2e/scale.e2e.ts` checks the real altitudes, the view after a resize, the corners of the
screen and the view of the graphics probe in a browser.

## Manual checks

Run `npm run dev` with the 4K level, in a 16:9 and in a 21:9 window:

1. Continents and lakes are recognizable, and the plane is easy to see.
2. The plane flies inside the clouds, and its top stays visible. No cloud appears or disappears suddenly, and
   only the upper corners show space.
3. The speed and the turns with **W**, **A**, **S** and **D** are comfortable, and the
   camera follows smoothly. The shadows are separate from the plane and the clouds.
4. The trails touch the wingtips and the smoke (**G**) starts at the tail: in a
   turn, upside down (**F**) and in a loop (**E**).
5. A cloud breaks up when the plane visibly reaches it.
6. With smoke on, the frame rate in the browser's Performance panel is not worse
   than before.
