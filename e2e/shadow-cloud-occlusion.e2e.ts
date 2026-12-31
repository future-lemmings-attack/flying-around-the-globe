import { expect, test, type Page } from "@playwright/test";

type Scenario =
  | "straight"
  | "turn"
  | "loop-quarter"
  | "loop-half"
  | "roll-quarter"
  | "roll-half"
  | "fallback";

interface Result {
  overlapPixels: number;
  uncoveredShadowPixels: number;
  visibleUncoveredShadowPixels: number;
  maxReferenceDifference: number;
  modelRadiusError: number;
  modelRotationError: number;
  excludedClonesHidden: boolean;
  sourcePartsVisible: boolean;
}

async function openEmptyPage(page: Page): Promise<void> {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
}

async function renderCase(page: Page, scenario: Scenario): Promise<Result> {
  return page.evaluate(async (selectedCase) => {
    const paths = [
      "/@id/three",
      "/src/clouds.ts",
      "/src/shadows.ts",
      "/src/plane.ts",
      "/src/maneuvers.ts",
      "/src/scale.ts",
    ];
    const THREE = (await import(paths[0])) as typeof import("three");
    const { createClouds } = (await import(
      paths[1]
    )) as typeof import("../src/clouds.ts");
    const { createAircraftShadow, SHADOW_CONFIG } = (await import(
      paths[2]
    )) as typeof import("../src/shadows.ts");
    const { createPlane } = (await import(
      paths[3]
    )) as typeof import("../src/plane.ts");
    const { createManeuvers } = (await import(
      paths[4]
    )) as typeof import("../src/maneuvers.ts");
    const { ALTITUDE, FLIGHT_ALTITUDE, RADIUS } = (await import(
      paths[5]
    )) as typeof import("../src/scale.ts");
    const renderer = new THREE.WebGLRenderer({ antialias: false });
    renderer.setSize(128, 128);
    const scene = new THREE.Scene();
    const background = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10),
      new THREE.MeshBasicMaterial({ color: 0x7799aa }),
    );
    background.position.z = RADIUS - 0.1;
    scene.add(background);

    const fallback = selectedCase === "fallback";
    const plane = fallback ? null : createPlane();
    const aircraft = plane?.group ?? new THREE.Group();
    aircraft.position.set(0, 0, RADIUS + FLIGHT_ALTITUDE);
    if (plane) {
      aircraft.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(0, 0, 1),
      );
    }
    const shadow = createAircraftShadow(
      scene,
      aircraft,
      () => RADIUS,
      plane ? [plane.canopy, plane.propeller] : [],
    );
    const maneuvers = createManeuvers();
    if (selectedCase.startsWith("loop")) {
      maneuvers.start();
      maneuvers.update(selectedCase === "loop-quarter" ? 0.55 : 1.1);
    } else if (selectedCase.startsWith("roll")) {
      maneuvers.start();
      maneuvers.update(2.2);
      maneuvers.start();
      maneuvers.update(selectedCase === "roll-quarter" ? 0.35 : 0.7);
    }
    const bank = selectedCase === "turn" ? 0.4 : 0;
    plane?.update(maneuvers, bank, 0);
    shadow.update(maneuvers, bank, plane?.model);

    const shadowModel = plane ? shadow.group.children[0] : shadow.group;
    const shadowPosition = shadowModel.getWorldPosition(new THREE.Vector3());
    const modelRadiusError = fallback
      ? 0
      : Math.abs(
          shadowPosition.length() - (RADIUS + SHADOW_CONFIG.surfaceOffset),
        );
    const modelRotationError = plane
      ? shadowModel.quaternion.angleTo(plane.model.quaternion)
      : 0;
    const clouds = createClouds(
      scene,
      RADIUS,
      ALTITUDE,
      new THREE.Vector3(0, 0, 1),
    );
    const cloud = clouds.meshes[0];
    scene.add(cloud);
    clouds.mesh.visible = false;
    const cloudMaterial = cloud.material as import("three").ShaderMaterial;
    cloudMaterial.uniforms.uOpacity.value = 1;
    cloud.position.set(
      shadowPosition.x + (fallback ? 0.25 : 0.025),
      shadowPosition.y,
      RADIUS + ALTITUDE,
    );
    cloud.quaternion.identity();
    cloud.scale.setScalar(fallback ? 1.1 : 0.25);
    const extent = fallback ? 1.2 : 0.23;
    const camera = new THREE.OrthographicCamera(
      -extent,
      extent,
      extent,
      -extent,
      0.1,
      30,
    );
    camera.position.set(shadowPosition.x, shadowPosition.y, 20);
    camera.lookAt(shadowPosition.x, shadowPosition.y, RADIUS);

    function pixels(): Uint8Array {
      renderer.render(scene, camera);
      const gl = renderer.getContext();
      const result = new Uint8Array(128 * 128 * 4);
      gl.readPixels(0, 0, 128, 128, gl.RGBA, gl.UNSIGNED_BYTE, result);
      return result;
    }

    shadow.group.visible = false;
    cloud.visible = false;
    const empty = pixels();
    shadow.group.visible = true;
    const shadowOnly = pixels();
    shadow.group.visible = false;
    cloud.visible = true;
    const cloudOnly = pixels();
    shadow.group.visible = true;
    const combined = pixels();
    // The control always blends the real cloud over the shadow.
    cloudMaterial.depthTest = false;
    const reference = pixels();
    cloudMaterial.depthTest = true;

    function difference(a: Uint8Array, b: Uint8Array, index: number): number {
      return Math.max(
        ...[0, 1, 2].map((channel) =>
          Math.abs(a[index + channel] - b[index + channel]),
        ),
      );
    }

    let overlapPixels = 0;
    let uncoveredShadowPixels = 0;
    let visibleUncoveredShadowPixels = 0;
    let maxReferenceDifference = 0;
    for (let index = 0; index < empty.length; index += 4) {
      const hasShadow = difference(shadowOnly, empty, index) >= 3;
      const hasCloud = difference(cloudOnly, empty, index) >= 3;
      if (hasShadow && hasCloud) {
        overlapPixels++;
        maxReferenceDifference = Math.max(
          maxReferenceDifference,
          difference(combined, reference, index),
        );
      } else if (hasShadow && !hasCloud) {
        uncoveredShadowPixels++;
        if (difference(combined, cloudOnly, index) >= 3) {
          visibleUncoveredShadowPixels++;
        }
      }
    }
    const result = {
      overlapPixels,
      uncoveredShadowPixels,
      visibleUncoveredShadowPixels,
      maxReferenceDifference,
      modelRadiusError,
      modelRotationError,
      excludedClonesHidden:
        shadow.excludedObjects.length === 2 &&
        shadow.excludedObjects.every((object) => !object.visible),
      sourcePartsVisible:
        !plane || (plane.canopy.visible && plane.propeller.visible),
    };
    shadow.dispose();
    background.geometry.dispose();
    background.material.dispose();
    renderer.dispose();
    return result;
  }, scenario);
}

function expectOcclusion(result: Result): void {
  expect(result.overlapPixels).toBeGreaterThan(5);
  expect(result.uncoveredShadowPixels).toBeGreaterThan(5);
  expect(result.visibleUncoveredShadowPixels).toBeGreaterThan(5);
  expect(result.maxReferenceDifference).toBeLessThanOrEqual(2);
}

test("AC1 és AC6: a felhő ténylegesen takarja az árnyékot", async ({
  page,
}) => {
  await openEmptyPage(page);
  expectOcclusion(await renderCase(page, "straight"));
});

for (const scenario of [
  "turn",
  "loop-quarter",
  "loop-half",
  "roll-quarter",
  "roll-half",
] as const) {
  test(`AC2: felhőtakarás ${scenario} közben`, async ({ page }) => {
    await openEmptyPage(page);
    expectOcclusion(await renderCase(page, scenario));
  });
}

test("AC3: a modell forgása és felszíni magassága megmarad", async ({
  page,
}) => {
  await openEmptyPage(page);
  for (const scenario of ["turn", "loop-quarter", "roll-quarter"] as const) {
    const result = await renderCase(page, scenario);
    expect(result.modelRadiusError).toBeLessThan(1e-8);
    expect(result.modelRotationError).toBeLessThan(1e-8);
  }
});

test("AC4: a kizárt részek csak az árnyékból tűnnek el", async ({ page }) => {
  await openEmptyPage(page);
  const result = await renderCase(page, "straight");
  expect(result.excludedClonesHidden).toBe(true);
  expect(result.sourcePartsVisible).toBe(true);
});

test("AC5: a tartalék árnyékot is takarja a felhő", async ({ page }) => {
  await openEmptyPage(page);
  expectOcclusion(await renderCase(page, "fallback"));
});
