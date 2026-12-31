# Clouds

Groups of small clouds float just above the globe and slowly drift around it. They
exist only in a region around the middle of the screen: in flight, the groups left
behind come back ahead of the plane.
When the plane flies into a cloud, that cloud breaks away from its group, drifts
off, fades out and is removed. New groups appear nearby to replace the
removed clouds.

## Files

| File                                             | Role                                                                                           |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `src/clouds.ts`                                  | `createClouds()`: groups, meshes, shaders, drift, fade-out, respawn                            |
| `src/flight.ts`                                  | `Cloud` type; `dissipateClouds()`: detects contact with the plane and sets the cloud in motion |
| `src/main.ts`                                    | `start()`: creates the system; the animation loop updates it                                   |
| `src/scale.ts`                                   | `RADIUS`, `ALTITUDE`, cloud sizes and spread, contact angle; see [scale.md](scale.md)          |
| `tests/cloud*.test.ts`, `e2e/cloud-shape.e2e.ts` | tests                                                                                          |

## Life cycle of a cloud

| State    | `visible` | `drifting` | What happens                                                         |
| -------- | --------- | ---------- | -------------------------------------------------------------------- |
| Grouped  | `true`    | `false`    | moves with its group; opacity 1, or fading in when new               |
| Drifting | `true`    | `true`     | detached from the group, moves on its own, slows down and fades out  |
| Removed  | `false`   | `true`     | mesh removed from the scene, material disposed, skipped from then on |

The transitions only go forward. `dissipateClouds()` starts the drifting state;
`update()` ends it when the opacity reaches 0.02 or less. At 0.85 opacity per
second this takes about 1.2 s.

## Data flow

On every frame, after the plane has moved, the animation loop calls:

1. `dissipateClouds(clouds, flight.position, DISSIPATE_ANGLE, flight.heading)`;
2. `cloudSystem.update(time / 1000, delta, flight.position)`, with the times in
   seconds. The camera looks at the plane, so `flight.position` is the middle of
   the screen.

A cloud that is hit therefore starts moving in the same frame.

`createClouds(scene, radius, altitude, center)` adds its root group to the scene and
returns a `CloudSystem`:

- `clouds`: the logical state of every cloud, shared with `dissipateClouds()`;
- `mesh`: the root `THREE.Group`, which holds the cloud groups and the detached
  clouds;
- `update(time, delta, center?)`: advances everything by one frame. Without
  `center` the region stays where it is.

`Cloud.position` is a unit vector from the centre of the globe. Mesh positions
are in world units, at a distance of `radius + altitude`. `Cloud.velocity` is in
world units per second.

`clouds[i]` and the internal `cloudMeshes[i]` describe the same cloud. Keep the
two arrays in step: always append to both, and never remove or reorder items in
only one of them.

## Initial layout

- 11 groups are spread evenly over the region on a golden-angle spiral, turned by a
  random angle.
- Each group has 18 to 28 clouds. With the current seed this gives 240 clouds.
- Clouds are scattered around the group centre, denser towards the middle and
  at most 0.675 units away.
- Clouds in a group keep a minimum distance of 0.05625 units. Each one gets 30
  attempts to find a free place; if all fail, it is put at the group centre.

Random values come from `randomGenerator(34)`, a generator with a fixed seed, so
the initial layout is the same on every page load. Adding or removing a
`random()` call changes every value after it, and so the whole layout.

## The region around the camera

All distances are angles at the centre of the globe, measured from the middle of
the screen. The camera is tilted, so it sees farther ahead than behind: the lower corners of a 16:9
screen are at about 0.36 rad, and at the top the view reaches the horizon in the corners, see
[scale.md](scale.md). Clouds up to the horizon would need about three times as many meshes. Instead
they fade out before the edge of the region.

| Constant       | Value         | Meaning                                                 |
| -------------- | ------------- | ------------------------------------------------------- |
| `REGION_FADE`  | 0.42–0.6 rad  | where the clouds and their shadows fade out             |
| `REGION_ENTRY` | 0.67–0.73 rad | where replacement and recycled group centres are placed |
| `REGION_EXIT`  | 0.79 rad      | beyond this, a group leaves the region                  |

`recycleGroups()` moves each group that left the region, with its remaining clouds,
to the opposite side, which is ahead of the plane in flight. A cloud is transparent from 0.6 rad, and a group entering at
0.67 rad or more is nearly all beyond that, so nobody sees it jump. The fade is written only into the
`uOpacity` uniform, from where the shadow copies it; `cloud.opacity` stays the state of the cloud
itself. If you change the camera or the spread of the groups, keep the end of `REGION_FADE` below
`REGION_ENTRY` by the reach of the clouds in a group. Empty groups that leave the region are deleted.

## Drift

All groups turn around one fixed, tilted axis at 0.0017 rad/s, about an hour
for a full circle. `update()` then copies the world position of each grouped
mesh back to `cloud.position`, so that contact detection uses what is on the
screen.

## Contact with the plane: `dissipateClouds()`

A cloud is hit when the angle between its direction and the direction of the
plane is at most `radius`. The 0.03 rad (`DISSIPATE_ANGLE`) is about 0.32 units
at cloud altitude. Only the centre of the cloud counts, not its drawn size.
The plane flies at the height of the clouds, so it can also cut the edge of a large cloud
without pushing it away.
Clouds that are already drifting or removed are skipped. The function returns
`true` if it hit at least one cloud.

The cloud gets a speed of 0.3 units/s (`CLOUD_PUSH_SPEED`). The direction combines the heading of the
plane with a sideways push, half as strong, away from the plane.

> **Known mismatch:** the comment in the code says the push is opposite to the
> direction of travel, and the variable is called `backward`, but the cloud is
> pushed forward, along the heading. This section describes what the code does.

While drifting, the velocity is kept tangent to the globe and decays by
`e^(−0.8·delta)`. The cloud travels roughly 0.23 units before it disappears.

## Respawn

Every removed cloud increases a counter. When it reaches
`CLOUD_RESPAWN_THRESHOLD` (23, the average group size), 23 is subtracted and one
new group of 18 to 28 clouds is created in the `REGION_ENTRY` band, where the
clouds are transparent. The number of visible
clouds therefore stays roughly constant.

- The new group fades in over 4 s (`APPEAR_SECONDS`).
- Removed clouds stay in `clouds` and `cloudMeshes` as invisible entries. Both
  arrays grow slowly during a long session.

## Appearance

Each cloud is a 1×1 plane, scaled to 0.50–0.99 by 0.41–1.04 units, that lies flat
above the surface. There is no texture: the fragment shader draws the soft,
irregular outline and the white to blue-grey colours from layered noise.

| Uniform        | Meaning                                                  |
| -------------- | -------------------------------------------------------- |
| `uTime`        | elapsed time in seconds; slowly moves the noise          |
| `uSeed`        | random per cloud, so that each one has a different shape |
| `uOpacity`     | `cloud.opacity`, updated on every frame                  |
| `sunDirection` | the shared direction of the [Sun](day-night.md)          |

Clouds are transparent and do not write depth, so overlapping clouds do not cut
each other off.

Cloud shadows are maintained by `src/cloudShadow.ts` and use the shared offset
calculation in `src/shadows.ts`. The shadow position follows the cloud height
and the [Sun](day-night.md); lifecycle visibility and mesh
recycling remain synchronized with the cloud system. The shadows are not drawn
on the body of the plane; see [Surface shadows](shadows.md).

## Performance

All clouds share one geometry, but each has its own `ShaderMaterial` and is a
separate draw call. The noise is also calculated per pixel.

Before clouds were limited to the region, they covered the whole globe, and those
on its far side were also sent to the GPU. Measured on 2026-12-19 in flight:

|                                 | Whole globe  | Region only  |
| ------------------------------- | ------------ | ------------ |
| Clouds                          | 2775         | 240          |
| Clouds drawn per frame, average | about 1100   | about 60     |
| CPU time per frame for clouds   | about 1.5 ms | about 0.1 ms |
| Software rendering, 2 CPU cores | about 3 fps  | 5–12 fps     |

The last row does not predict the speed on a GPU. It varies with the number of
clouds on the screen, and it is why the browser tests wait up to 20 s in
`playwright.config.ts`.

## Tuning

| Constant                                       | Value  | Effect                                |
| ---------------------------------------------- | ------ | ------------------------------------- |
| `CLOUD_GROUP_COUNT`                            | 11     | number of groups at the start         |
| `MIN_CLOUDS_PER_GROUP`, `MAX_CLOUDS_PER_GROUP` | 18, 28 | clouds per group                      |
| `CLOUD_DRIFT_SPEED`                            | 0.0017 | rotation of the groups in rad/s       |
| `CLOUD_RESPAWN_THRESHOLD`                      | 23     | removed clouds needed for a new group |

If you change the group size, set the respawn threshold to the new average.
Otherwise the number of clouds will slowly grow or shrink.

## Tests

- `tests/cloud-shape.acceptance.test.ts`: grouping, matching logical and drawn
  positions, drifting, fading and removal.
- `tests/clouds.test.ts`: respawn after exactly 23 removed clouds, no free place
  in a group, a new group at the pole, fade-in, the region around the camera.
- `tests/flight.test.ts`: contact detection and the direction of the push.
- `e2e/cloud-shape.e2e.ts`: the drawn WebGL image of a cloud fades and
  disappears.
- `tests/cloud-shadow.test.ts`: surface height and visibility of a cloud shadow,
  invalid surface radius, disposal and the stencil test.
- `e2e/cloud-shadow-fix.e2e.ts`: cloud shadows are not drawn on the plane.
