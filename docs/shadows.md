# Surface shadows

The surface-shadow module is in `src/shadows.ts`. It owns the shared
configuration, tangent-plane offset calculation, cloud shadow meshes and the
aircraft silhouette shadow.

## Configuration

`SHADOW_CONFIG` defines the surface offset, and the angles of a constant day without a Sun:

- azimuth: 45 degrees, measured from north toward east
- zenith: 30 degrees
- surface offset: `SHADOW_ALTITUDE` from `src/scale.ts`, 0.08 world units

`calculateShadowOffset(position, height, config?)` receives a world position,
the current object height above the surface and optional configuration. It
returns a finite tangent-plane offset. Invalid positions, heights or angles
throw instead of producing silent or NaN coordinates.

At the poles and along axis-aligned fallback directions, the tangent basis
uses a stable alternate axis so the offset stays finite.

## Cloud shadows

The game uses `createCloudShadows()` in `src/cloudShadow.ts`, which draws the
shadows with the soft cloud shader and reuses the meshes of removed clouds.
`createSurfaceShadows()` in `src/shadows.ts` is a simpler variant with the same
offset calculation; the game does not use it.

The cloud shadows sit `surfaceOffset` above the surface. If `FLIGHT_ALTITUDE` is tuned
low, a banked or rolling wing can dip below them. To keep them off the aircraft, their material tests
`AIRCRAFT_STENCIL_BIT` (set by the opaque body) and skips the marked pixels. It
never writes the stencil buffer. The transparent canopy and propeller are not
marked, so a shadow can still show through them where no opaque part is behind.

## Aircraft shadow

`createAircraftShadow()` clones the current aircraft, applies a dark
transparent material and follows `plane.group` after `plane.update()`. The
shadow uses the live world transform, so turn, bank, flip and maneuvers
affect it. Smoke and trails do not create shadow meshes.

Shadow meshes render before the clouds without writing to the depth buffer.
This lets transparent clouds cover even shadow geometry that extends above
the cloud layer during a maneuver, while the shadow still tests against
existing surface depth. The renderer requests a stencil buffer: the opaque
aircraft body marks its visible pixels, and the aircraft shadow skips those
pixels. This prevents the three-dimensional shadow from drawing over the
body without changing cloud ordering. A separate stencil bit marks pixels
already shaded in the current frame, so overlapping shadow meshes and faces
blend only once. The renderer must clear the stencil buffer for each frame.
The transparent canopy and propeller
still render after the shadow with their original materials. Renderer
initialization fails explicitly if the stencil buffer is unavailable.
Callers can exclude specific aircraft objects, such as the canopy, from the
shadow clone without changing the visible aircraft. For flip, loop, roll and
bank, the shadow follows the model's rotation and forward movement, while its
origin stays at the configured surface height rather than following loop
lift. The cloned geometry remains three-dimensional.

## Integration

`src/main.ts` creates both shadow systems from `start()`. The cloud system
uses `cloudSystem.meshes`; the aircraft system uses `plane.group`. Both update
after the live object state has changed.

Both get the `surfaceRadius` function of the [terrain](terrain.md#asking-for-the-height), so
they lie 0.08 units above the local ground. A shadow stays flat: on a steep slope the mountain
can hide a part of it.

Both also get a `ShadowCaster`, which tells where a shadow falls and how strong it is. The game
passes `castShadow()` of the [Sun model](day-night.md): the shadows fall away from it, and none is visible
after the sunset. Without it `castConstantShadow()` uses `SHADOW_CONFIG`, the same direction
everywhere.

## Tests

- `tests/shadows.test.ts`: offset calculation, `createSurfaceShadows()` and the
  aircraft shadow.
- `tests/cloud-shadow.test.ts`: `createCloudShadows()`.
- `tests/aircraft-shadow-exclusions.test.ts`,
  `tests/shadow-maneuver-height.test.ts`, `tests/shadow-render-order.test.ts`:
  exclusions, height during maneuvers and render order of the aircraft shadow.
- `e2e/cloud-shadow-fix.e2e.ts` and `e2e/shadow-aircraft-layering.e2e.ts` use fixed low
  altitudes. At the altitudes of the game the shadows hardly overlap the plane, so the
  masking could not be tested.
- `e2e/*shadow*.e2e.ts`: pixel tests of the layering of the shadows, the clouds
  and the plane, see [Browser tests](browser-tests.md).
