import { expect, test, type Page } from "@playwright/test";

type Pose =
  | "straight"
  | "left"
  | "right"
  | "loop-quarter"
  | "loop-half"
  | "roll-quarter"
  | "roll-half";
type Shape = "plane" | "separate-meshes" | "single-mesh" | "fallback";
type Options = {
  pose: Pose;
  shape: Shape;
  excludeCanopy?: boolean;
  zoomCanopy?: boolean;
};
type Result = {
  interiorPixels: number;
  bodyCanopyOverlapPixels: number;
  geometryOverlapPixels: number;
  canopyOnlyPixels: number;
  silhouetteMismatchPixels: number;
  maxReferenceDifference: number;
  maxOverlapDifference: number;
  shadowRadiusError: number;
  shadowRotationError: number;
  sourceCanopyVisible: boolean;
  excludedCanopyHidden: boolean;
  repeatedFrameDifference: number;
};

async function openEmptyPage(page: Page): Promise<void> {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
}

/** Renders actual shadow pixels and independent, opaque source-geometry masks. */
async function measure(page: Page, options: Options): Promise<Result> {
  return page.evaluate(async (selected) => {
    const paths = [
      "/@id/three",
      "/src/shadows.ts",
      "/src/plane.ts",
      "/src/maneuvers.ts",
      "/src/scale.ts",
    ];
    const THREE = (await import(paths[0])) as typeof import("three");
    const { createAircraftShadow, calculateShadowOffset, SHADOW_CONFIG } =
      (await import(paths[1])) as typeof import("../src/shadows.ts");
    const { createPlane } = (await import(
      paths[2]
    )) as typeof import("../src/plane.ts");
    const { createManeuvers } = (await import(
      paths[3]
    )) as typeof import("../src/maneuvers.ts");
    const { RADIUS, FLIGHT_ALTITUDE } = (await import(
      paths[4]
    )) as typeof import("../src/scale.ts");
    const size = 128;
    const makeRenderer = () => {
      const renderer = new THREE.WebGLRenderer({
        antialias: false,
        stencil: true,
        preserveDrawingBuffer: true,
      });
      renderer.setSize(size, size);
      return renderer;
    };
    const renderer = makeRenderer();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x7799aa);
    const plane = selected.shape === "plane" ? createPlane() : null;
    const aircraft = plane?.group ?? new THREE.Group();
    aircraft.position.set(0, 0, RADIUS + FLIGHT_ALTITUDE);
    if (plane || selected.shape !== "fallback") {
      aircraft.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(0, 0, 1),
      );
    }

    // Two intersecting squares also exercise multiple faces of a single mesh.
    const square = (x: number) => [
      x - 0.12,
      0,
      -0.12,
      x + 0.12,
      0,
      -0.12,
      x + 0.12,
      0,
      0.12,
      x - 0.12,
      0,
      -0.12,
      x + 0.12,
      0,
      0.12,
      x - 0.12,
      0,
      0.12,
    ];
    const positions = [square(-0.04), square(0.04)];
    const geometry = (vertices: number[]) => {
      const result = new THREE.BufferGeometry();
      result.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(vertices, 3),
      );
      return result;
    };
    const sourceMaterial = new THREE.MeshBasicMaterial();
    if (selected.shape === "single-mesh") {
      aircraft.add(new THREE.Mesh(geometry(positions.flat()), sourceMaterial));
    } else if (selected.shape === "separate-meshes") {
      for (const vertices of positions)
        aircraft.add(new THREE.Mesh(geometry(vertices), sourceMaterial));
    }

    const shadow =
      selected.excludeCanopy && plane
        ? createAircraftShadow(scene, aircraft, () => RADIUS, [plane.canopy])
        : createAircraftShadow(scene, aircraft, () => RADIUS);
    const maneuvers = createManeuvers();
    if (selected.pose.startsWith("loop")) {
      maneuvers.start();
      maneuvers.update(selected.pose === "loop-quarter" ? 0.55 : 1.1);
    } else if (selected.pose.startsWith("roll")) {
      maneuvers.start();
      maneuvers.update(2.2);
      maneuvers.start();
      maneuvers.update(selected.pose === "roll-quarter" ? 0.35 : 0.7);
    }
    const bank =
      selected.pose === "left" ? -0.4 : selected.pose === "right" ? 0.4 : 0;
    plane?.update(maneuvers, bank, 0);
    shadow.update(maneuvers, bank, plane?.model);

    // Reconstruct the expected placement from the source, not the shadow clone.
    const expectedRoot = aircraft.position
      .clone()
      .add(calculateShadowOffset(aircraft.position, FLIGHT_ALTITUDE))
      .normalize()
      .multiplyScalar(RADIUS + SHADOW_CONFIG.surfaceOffset);
    const referenceRoot = aircraft.clone(true);
    referenceRoot.position.copy(expectedRoot);
    if (plane) {
      const referenceModel = referenceRoot.children[0];
      referenceModel.position.y -= maneuvers.lift;
      referenceRoot.updateMatrixWorld(true);
      const modelPosition = referenceModel.getWorldPosition(
        new THREE.Vector3(),
      );
      referenceRoot.position.add(
        modelPosition
          .clone()
          .normalize()
          .multiplyScalar(RADIUS + SHADOW_CONFIG.surfaceOffset)
          .sub(modelPosition),
      );
    }
    referenceRoot.updateMatrixWorld(true);
    const shadowModel = plane ? shadow.group.children[0] : shadow.group;
    const shadowPosition = shadowModel.getWorldPosition(new THREE.Vector3());
    const referencePosition = (
      plane ? referenceRoot.children[0] : referenceRoot
    ).getWorldPosition(new THREE.Vector3());
    const shadowRadiusError = plane
      ? Math.max(
          Math.abs(
            shadowPosition.length() - (RADIUS + SHADOW_CONFIG.surfaceOffset),
          ),
          shadowPosition.distanceTo(referencePosition),
        )
      : shadowPosition.distanceTo(referencePosition);
    const shadowRotationError = plane
      ? shadowModel.quaternion.angleTo(plane.model.quaternion)
      : shadow.group.quaternion.angleTo(aircraft.quaternion);
    const extent = selected.zoomCanopy
      ? 0.055
      : selected.shape === "fallback"
        ? 1.2
        : 0.3;
    const camera = new THREE.OrthographicCamera(
      -extent,
      extent,
      extent,
      -extent,
      0.1,
      30,
    );
    camera.position.set(referencePosition.x, referencePosition.y, 20);
    camera.lookAt(referencePosition.x, referencePosition.y, RADIUS);

    const read = (
      activeRenderer: import("three").WebGLRenderer,
      activeScene: import("three").Scene,
    ) => {
      activeRenderer.render(activeScene, camera);
      const gl = activeRenderer.getContext();
      const pixels = new Uint8Array(size * size * 4);
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels;
    };
    shadow.group.visible = false;
    const background = read(renderer, scene);
    shadow.group.visible = true;
    const actual = read(renderer, scene);

    const referenceScene = new THREE.Scene();
    referenceScene.background = new THREE.Color(0x7799aa);
    const referenceMaterial = new THREE.MeshBasicMaterial({
      color: 0x171a1f,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    const referencePlane = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10),
      referenceMaterial,
    );
    referencePlane.position.set(
      referencePosition.x,
      referencePosition.y,
      RADIUS,
    );
    referenceScene.add(referencePlane);
    const singlePass = read(renderer, referenceScene);

    const maskScene = new THREE.Scene();
    maskScene.background = new THREE.Color(0x000000);
    const maskMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
    });
    const masks: import("three").Mesh[] = [];
    if (selected.shape === "fallback") {
      const mesh = new THREE.Mesh(
        new THREE.CircleGeometry(0.9, 32),
        maskMaterial,
      );
      referenceRoot.add(mesh);
      masks.push(mesh);
    } else if (selected.shape === "single-mesh") {
      referenceRoot.clear();
      for (const vertices of positions) {
        const mesh = new THREE.Mesh(geometry(vertices), maskMaterial);
        referenceRoot.add(mesh);
        masks.push(mesh);
      }
    } else {
      referenceRoot.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.material = maskMaterial;
          masks.push(object);
        }
      });
    }
    maskScene.add(referenceRoot);
    const partPixels = masks.map((target) => {
      for (const mesh of masks) mesh.visible = mesh === target;
      return read(renderer, maskScene);
    });
    const maskAt = (pixels: Uint8Array, pixel: number) =>
      pixels[pixel * 4] > 127;
    const union = (pixel: number) =>
      partPixels.some(
        (pixels, index) =>
          !(selected.excludeCanopy && plane && index === 1) &&
          maskAt(pixels, pixel),
      );
    const overlap = (pixel: number) =>
      partPixels.length >= 2 &&
      maskAt(partPixels[0], pixel) &&
      maskAt(partPixels[1], pixel);
    const inner = (predicate: (pixel: number) => boolean, pixel: number) => {
      const x = pixel % size;
      const y = Math.floor(pixel / size);
      if (x === 0 || y === 0 || x === size - 1 || y === size - 1) return false;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++)
          if (!predicate(pixel + dy * size + dx)) return false;
      }
      return true;
    };
    const difference = (a: Uint8Array, b: Uint8Array, pixel: number) =>
      Math.max(
        ...[0, 1, 2].map((channel) =>
          Math.abs(a[pixel * 4 + channel] - b[pixel * 4 + channel]),
        ),
      );
    const actualMask = (pixel: number) =>
      difference(actual, background, pixel) >= 3;
    let interiorPixels = 0;
    let bodyCanopyOverlapPixels = 0;
    let geometryOverlapPixels = 0;
    let canopyOnlyPixels = 0;
    let silhouetteMismatchPixels = 0;
    let maxReferenceDifference = 0;
    let maxOverlapDifference = 0;
    for (let pixel = 0; pixel < size * size; pixel++) {
      const inside = inner(union, pixel);
      const insideActual = inner(actualMask, pixel);
      if ((inside && !actualMask(pixel)) || (insideActual && !union(pixel)))
        silhouetteMismatchPixels++;
      if (inside) {
        interiorPixels++;
        maxReferenceDifference = Math.max(
          maxReferenceDifference,
          difference(actual, singlePass, pixel),
        );
      }
      if (inner(overlap, pixel)) {
        if (plane) bodyCanopyOverlapPixels++;
        else geometryOverlapPixels++;
        maxOverlapDifference = Math.max(
          maxOverlapDifference,
          difference(actual, singlePass, pixel),
        );
      }
      if (
        plane &&
        inner(
          (index) =>
            maskAt(partPixels[1], index) &&
            !maskAt(partPixels[0], index) &&
            !maskAt(partPixels[2], index),
          pixel,
        )
      )
        canopyOnlyPixels++;
    }
    read(renderer, scene);
    aircraft.position.x += 0.1;
    plane?.update(maneuvers, bank, 0);
    shadow.update(maneuvers, bank, plane?.model);
    const moved = read(renderer, scene);
    const freshRenderer = makeRenderer();
    const fresh = read(freshRenderer, scene);
    let repeatedFrameDifference = 0;
    for (let pixel = 0; pixel < size * size; pixel++)
      repeatedFrameDifference = Math.max(
        repeatedFrameDifference,
        difference(moved, fresh, pixel),
      );
    const result = {
      interiorPixels,
      bodyCanopyOverlapPixels,
      geometryOverlapPixels,
      canopyOnlyPixels,
      silhouetteMismatchPixels,
      maxReferenceDifference,
      maxOverlapDifference,
      shadowRadiusError,
      shadowRotationError,
      sourceCanopyVisible: plane?.canopy.visible ?? true,
      excludedCanopyHidden:
        shadow.excludedObjects.length === 1 &&
        !shadow.excludedObjects[0].visible,
      repeatedFrameDifference,
    };
    shadow.dispose();
    referencePlane.geometry.dispose();
    referenceMaterial.dispose();
    maskMaterial.dispose();
    sourceMaterial.dispose();
    renderer.dispose();
    freshRenderer.dispose();
    return result;
  }, options);
}

test("AC1 és AC6: a kabin és a törzs árnyalata egyszeres", async ({ page }) => {
  await openEmptyPage(page);
  const result = await measure(page, { pose: "straight", shape: "plane" });
  expect(result.interiorPixels).toBeGreaterThan(5);
  expect(result.bodyCanopyOverlapPixels).toBeGreaterThan(5);
  expect(result.maxReferenceDifference).toBeLessThanOrEqual(2);
  expect(result.maxOverlapDifference).toBeLessThanOrEqual(2);
});

for (const shape of ["separate-meshes", "single-mesh"] as const) {
  test(`AC2: ${shape} átfedése egyszer sötétít`, async ({ page }) => {
    await openEmptyPage(page);
    const result = await measure(page, { pose: "straight", shape });
    expect(result.geometryOverlapPixels).toBeGreaterThan(5);
    expect(result.maxOverlapDifference).toBeLessThanOrEqual(2);
  });
}

for (const pose of [
  "straight",
  "left",
  "right",
  "loop-quarter",
  "loop-half",
  "roll-quarter",
  "roll-half",
] as const) {
  test(`AC3 és AC4: egységes teljes sziluett ${pose} alatt`, async ({
    page,
  }) => {
    await openEmptyPage(page);
    const result = await measure(page, { pose, shape: "plane" });
    expect(result.interiorPixels).toBeGreaterThan(5);
    expect(result.bodyCanopyOverlapPixels).toBeGreaterThan(5);
    expect(result.maxReferenceDifference).toBeLessThanOrEqual(2);
    expect(result.silhouetteMismatchPixels).toBe(0);
    expect(result.shadowRadiusError).toBeLessThan(1e-8);
    expect(result.shadowRotationError).toBeLessThan(1e-8);
    expect(result.repeatedFrameDifference).toBeLessThanOrEqual(2);
  });
}

test("AC4: a kabin külső sziluettje és kizárása is megmarad", async ({
  page,
}) => {
  await openEmptyPage(page);
  const views: Result[] = [];
  for (const pose of ["left", "right", "roll-quarter", "roll-half"] as const)
    views.push(await measure(page, { pose, shape: "plane", zoomCanopy: true }));
  const excluded = await measure(page, {
    pose: "left",
    shape: "plane",
    excludeCanopy: true,
    zoomCanopy: true,
  });
  expect(
    Math.max(...views.map((result) => result.canopyOnlyPixels)),
  ).toBeGreaterThan(5);
  for (const result of views) expect(result.silhouetteMismatchPixels).toBe(0);
  expect(excluded.silhouetteMismatchPixels).toBe(0);
  expect(excluded.sourceCanopyVisible).toBe(true);
  expect(excluded.excludedCanopyHidden).toBe(true);
});

test("AC7: a tartalék árnyék egyszeres és látható", async ({ page }) => {
  await openEmptyPage(page);
  const result = await measure(page, { pose: "straight", shape: "fallback" });
  expect(result.interiorPixels).toBeGreaterThan(5);
  expect(result.maxReferenceDifference).toBeLessThanOrEqual(2);
  expect(result.silhouetteMismatchPixels).toBe(0);
});
