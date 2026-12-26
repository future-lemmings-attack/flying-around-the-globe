Spec: plan/spec/cloud-shadows/spec.md
Execution: inline

# Cloud Shadows Implementation Plan

**Goal:** Visible cloud shadows follow an independently supplied surface radius.

**Architecture:** `createCloudShadows` receives a radius callback; `start`
supplies the current globe radius. Shadows move tangentially and are placed
just above the queried surface.

**Tech stack:** TypeScript, Three.js, Vitest, Playwright.

## Constraints and review focus

- Preserve the current cloud lifecycle and the existing uncommitted changes.
- Keep the radius callback independent of the Earth mesh.
- Test repeated updates, invalid radii, polar and axis-aligned positions,
  respawn, and the actual rendered effect.
- `start()` is a graph hub; changing its shadow call crosses communities.

## Task 1: Acceptance tests (AC1–AC5)

Status: complete.

Files: `tests/clouds.test.ts`.

Add a fixture using a real cloud mesh from `createClouds`, place it at a known
world coordinate and pass a supplied radius function to `createCloudShadows`.
Add these behavior-level tests before implementation:

```ts
test("AC1: shadow separates from the cloud near the surface", () => {
  const { cloud, shadow, update } = shadowFixture(
    new Vector3(0, 0, 10.14),
    () => 10,
  );
  update();
  assert.ok(shadow.position.length() >= 10);
  assert.ok(shadow.position.length() <= 10.02);
  assert.ok(shadow.position.angleTo(cloud.position) * 10 >= 0.1);
});

test("AC2: shadow follows changes in the queried radius", () => {
  let radius = 10;
  const { shadow, update } = shadowFixture(
    new Vector3(0, 0, 10.14),
    () => radius,
  );
  update();
  const before = shadow.position.length();
  radius = 11;
  update();
  assert.ok(Math.abs(shadow.position.length() - before - 1) < 1e-8);
});

test("AC3: poles and the offset axis yield finite separated shadows", () => {
  for (const point of [new Vector3(0, 10.14, 0), new Vector3(10.14, 0, 0)]) {
    const { cloud, shadow, update } = shadowFixture(point, () => 10);
    update();
    assert.ok(shadow.position.toArray().every(Number.isFinite));
    assert.ok(shadow.position.angleTo(cloud.position) * 10 >= 0.1);
  }
});

test("AC4: invalid surface radii throw", () => {
  for (const radius of [0, -1, NaN, Infinity]) {
    const { update } = shadowFixture(new Vector3(0, 0, 10.14), () => radius);
    assert.throws(update);
  }
});
```

AC5 is the existing lifecycle test; adapt its call to supply the callback.
Run `npm test -- tests/clouds.test.ts`; AC1–AC4 must fail before implementation.

## Task 2: Projection and wiring (AC1–AC5)

Status: complete.

Files: `src/cloudShadow.ts`, `src/main.ts`, `docs/clouds.md`.

Update the shadow factory to require the radius callback. Offset each shadow
approximately 0.2 world units tangentially, normalize the result, query the
surface radius at that direction, and place the shadow 0.01 units above it.
Choose a fallback tangent if the reference direction is parallel to the cloud
normal. Reject invalid callback results with an explicit error. Pass
`() => RADIUS` in `start()` and describe the surface contract and limitation in
the cloud developer documentation.

Run the affected tests, `npm run build`, ESLint and Prettier on changed files.
Verify the rendered result in the available browser.

## Coverage

| Criterion | Task | Test                                                         |
| --------- | ---- | ------------------------------------------------------------ |
| AC1       | 1–2  | AC1 shadow separates from the cloud near the surface         |
| AC2       | 1–2  | AC2 shadow follows changes in the queried radius             |
| AC3       | 1–2  | AC3 poles and the offset axis yield finite separated shadows |
| AC4       | 1–2  | AC4 invalid surface radii throw                              |
| AC5       | 1–2  | a felhők árnyékai követik az eltűnést és az utánpótlást      |

## Graphify queries

```sh
graphify query "clouds.test.ts createCloudShadows"
graphify query "createCloudShadows start cloudMeshes"
```
