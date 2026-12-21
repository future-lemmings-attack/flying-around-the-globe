# Scale

How big things are compared to the globe. Every size and distance in the scene
comes from `src/scale.ts` as a ratio of `RADIUS`, so the proportions are tuned in
one place. The scale is chosen for visibility and gameplay, not for realism.

`src/scale.ts` only exports constants. It has no side effects and does not import
Three.js. The modules import what they need; `src/main.ts` passes `RADIUS` and
`ALTITUDE` to `createClouds()`.

## Constants

Values are in scene units, with `RADIUS = 10`.

| Constant              | Value       | Value / `RADIUS` | Used in            | Meaning                                   |
| --------------------- | ----------- | ---------------- | ------------------ | ----------------------------------------- |
| `RADIUS`              | 10          | 1                | `src/main.ts`      | radius of the globe                       |
| `PLANE_SCALE`         | 0.2         | 0.02             | `src/plane.ts`     | size of one model unit of the plane       |
| `LOOP_RADIUS`         | 0.15        | 0.015            | `src/maneuvers.ts` | radius of the loop                        |
| `ALTITUDE`            | 0.07        | 0.007            | `src/main.ts`      | clouds above the surface                  |
| `FLIGHT_ALTITUDE`     | 0.11        | 0.011            | `src/main.ts`      | plane above the surface                   |
| `CAMERA_ALTITUDE`     | 1.6         | 0.16             | `src/main.ts`      | camera above the surface                  |
| `DISSIPATE_ANGLE`     | 0.012 rad   | –                | `src/main.ts`      | contact angle passed to `dissipateClouds` |
| `CLOUD_WIDTH`         | 0.198–0.396 | 0.0198–0.0396    | `src/clouds.ts`    | range of cloud widths                     |
| `CLOUD_HEIGHT`        | 0.162–0.414 | 0.0162–0.0414    | `src/clouds.ts`    | range of cloud heights                    |
| `CLOUD_GROUP_SPREAD`  | 0.2         | 0.02             | `src/clouds.ts`    | base spread of a cloud group              |
| `CLOUD_MIN_DISTANCE`  | 0.0225      | 0.00225          | `src/clouds.ts`    | smallest gap between clouds of a group    |
| `TRAIL_START_WIDTH`   | 0.002       | 0.0002           | `src/trail.ts`     | half width of a new trail                 |
| `TRAIL_END_WIDTH`     | 0.007       | 0.0007           | `src/trail.ts`     | half width of the end of a trail          |
| `PUFF_START_SIZE`     | 0.1         | 0.01             | `src/smoke.ts`     | size of a new smoke puff                  |
| `PUFF_END_SIZE`       | 0.3         | 0.03             | `src/smoke.ts`     | size of a puff at the end of its life     |
| `PUFF_SPACING`        | 0.03        | 0.003            | `src/smoke.ts`     | distance between puffs                    |
| `PUFF_CONTACT_RADIUS` | 0.09        | 0.009            | `src/smoke.ts`     | distance at which the plane hits a puff   |
| `PUFF_DISPERSE_SPEED` | 0.25 / s    | 0.025            | `src/smoke.ts`     | speed of a puff that was hit              |

The model is 1.01 units wide and 0.96 units long. With `PLANE_SCALE` the wingspan
is 0.202 (about 1:50 of `RADIUS`) and the length is 0.192 (about 1:52).

## Relations

- **Apparent size of the plane:** it depends on `PLANE_SCALE` divided by
  `CAMERA_ALTITUDE − FLIGHT_ALTITUDE` (1.49 units). Change them together to keep
  the plane the same size on the screen.
- **Ground clearance:** half the wingspan (0.101) must stay below
  `FLIGHT_ALTITUDE`, otherwise a wingtip cuts into the globe in a roll.
- **Trails and smoke:** they start at the wingtips and at the tail of the model,
  so their origins follow `PLANE_SCALE` without extra constants.
- **Angles are not scaled.** The speed levels and the cloud drift are in rad/s and
  do not depend on `RADIUS`. `DISSIPATE_ANGLE` is 0.12 units at cloud altitude,
  slightly more than half the wingspan.
- **Visible area:** a lower camera sees less of the globe, so `REGION_ENTRY` and
  `REGION_EXIT` in `src/clouds.ts` belong to `CAMERA_ALTITUDE`. They are angles and
  stay in their module.
- **Push of a cloud:** `dissipateClouds()` has its own fixed speed of 0.5 units/s,
  which does not follow the scale.

The scale is set on `plane.model`, not on `plane.group`. The model moves inside the
group during a loop, and that offset is already in scene units.

## Tuning

- **Size of the plane:** change `PLANE_SCALE`, then multiply the altitudes, the
  cloud, trail and puff sizes and `LOOP_RADIUS` by the same factor.
- **Camera:** after changing `CAMERA_ALTITUDE`, check that `REGION_ENTRY` is still
  outside the corner of the screen. See [clouds.md](clouds.md).
- **Smoke spacing:** halving `PUFF_SPACING` doubles the number of live puffs, so
  raise `MAX_PUFFS` in `src/smoke.ts` too. The fastest flight with constant loops
  must stay below it.
- **Radius of the globe:** change only `RADIUS`; the distances follow. The speed in
  units and the push of the clouds do not, so check `MAX_PUFFS` again.

`tests/scale.test.ts` checks the expected numbers and not the constants, so update
it on purpose when you tune the scale. `e2e/scale.e2e.ts` checks the real camera
and plane altitude in a browser.

## Manual checks

Run `npm run dev` and compare with the version before the change:

1. The plane looks as big as before, and the globe looks bigger.
2. The plane flies around the level of the clouds. The clouds match its size, and
   the picture is about as cloudy as before.
3. **W**, **A**, **S** and **D** steer as before, and the camera follows smoothly.
4. The trails touch the wingtips and the smoke (**G**) starts at the tail: in a
   turn, upside down (**F**) and in a loop (**E**).
5. A cloud breaks up when the plane visibly reaches it.
6. With smoke on, the frame rate in the browser's Performance panel is not worse
   than before.
