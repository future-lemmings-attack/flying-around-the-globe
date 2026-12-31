# Cloud and shadow resource efficiency

## Goal and scope

Exclude off-screen shadows from rendering and reuse resources of disappeared
clouds and their shadows without changing visible flight, fade, respawn or
surface-projection behavior. Document the result in English.

## Interfaces and constraints

`createClouds()` retains stable `clouds` and `cloudMeshes` array objects and
matching indices, but they contain only active clouds after each update.
Retired cloud state is not reused. Retired cloud meshes and materials may be
reused. Callers must not retain an individual mesh after its cloud disappears.
`createCloudShadows()` tracks source mesh identity as indices change and reuses
retired shadow resources. Off-screen shadows use Three.js frustum culling.

The existing surface radius callback, opacity, shape and projection remain
unchanged. No unrelated rendering changes or new dependencies are introduced.

## Acceptance criteria

- AC1: A shadow outside the camera frustum is not drawn; one inside or
  intersecting it remains drawable.
- AC2: Once a cloud disappears it is removed from the active arrays, which
  remain paired and retain their original array identities.
- AC3: After a respawn, retired cloud and shadow rendering resources are
  reused; repeated removal/respawn cycles do not accumulate a tombstone per
  removed cloud.
- AC4: Remaining, drifting and newly spawned clouds and their shadows keep
  their correct transforms, shader uniforms, opacity and lifecycle, including
  after index changes and after multiple removals in a frame.
- AC5: Shadow disposal releases active and pooled resources exactly once.
- AC6: The configured coverage includes the shadow module; statements,
  branches, functions and lines for the two affected modules are each 100%.
- AC7: English developer documentation describes culling, resource lifecycle,
  array ownership and measured coverage.

## Graphify queries

```sh
graphify query "createClouds createCloudShadows cloudMeshes"
graphify query "clouds.test.ts cloud shadow update"
graphify explain "createCloudShadows"
```
