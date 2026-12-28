import { expect, test, type Page } from "@playwright/test";

type Pose =
  | "straight"
  | "left"
  | "right"
  | "loop-start"
  | "loop-quarter"
  | "loop-half"
  | "loop-three-quarter"
  | "loop-end"
  | "roll-start"
  | "roll-quarter"
  | "roll-half"
  | "roll-three-quarter"
  | "roll-end";

interface Measurement {
  bodyShadowOverlap: number;
  uncoveredShadowPixels: number;
  visibleUncoveredShadowPixels: number;
  maxBodyDifference: number;
  tripleOverlap: number;
  maxTripleDifference: number;
  canopyShadowOverlap: number;
  maxCanopyDifference: number;
  propellerShadowOverlap: number;
  maxPropellerDifference: number;
  shadowRadiusError: number;
  shadowRotationError: number;
}

async function openEmptyPage(page: Page): Promise<void> {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
}

async function measureLayering(
  page: Page,
  pose: Pose,
  view: "game" | "canopy" | "propeller" = "game",
): Promise<Measurement> {
  return page.evaluate(
    async ({ selectedPose, view }) => {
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
      const { RADIUS } = (await import(
        paths[5]
      )) as typeof import("../src/scale.ts");
      // Fixed low altitudes, not those of the game: in the game the shadows are too far
      // from the plane to overlap it, so the masking would not be tested.
      const [ALTITUDE, FLIGHT_ALTITUDE] = [0.07, 0.11];

      const renderer = new THREE.WebGLRenderer({
        antialias: false,
        stencil: true,
      });
      renderer.setSize(128, 128);
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9eb0, 2));
      const light = new THREE.DirectionalLight(0xffffff, 1.3);
      light.position.set(6, 12, 8);
      scene.add(light);
      const surface = new THREE.Mesh(
        new THREE.PlaneGeometry(10, 10),
        new THREE.MeshBasicMaterial({ color: 0x7799aa }),
      );
      surface.position.z = RADIUS - 0.1;
      scene.add(surface);

      const plane = createPlane();
      plane.group.position.set(0, 0, RADIUS + FLIGHT_ALTITUDE);
      plane.group.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(0, 0, 1),
      );
      scene.add(plane.group);
      const shadow = createAircraftShadow(scene, plane.group, () => RADIUS, [
        plane.canopy,
        plane.propeller,
      ]);
      const maneuvers = createManeuvers();
      const times = {
        start: 0,
        quarter: 0.25,
        half: 0.5,
        "three-quarter": 0.75,
        end: 1,
      } as const;
      if (
        selectedPose.startsWith("loop-") ||
        selectedPose.startsWith("roll-")
      ) {
        const isRoll = selectedPose.startsWith("roll-");
        maneuvers.start();
        if (isRoll) {
          maneuvers.update(2.2);
          maneuvers.start();
        }
        const phase = selectedPose.slice(5) as keyof typeof times;
        maneuvers.update(times[phase] * (isRoll ? 1.4 : 2.2));
      }
      const bank =
        selectedPose === "left" ? -0.4 : selectedPose === "right" ? 0.4 : 0;
      plane.update(maneuvers, bank, 0);
      shadow.update(maneuvers, bank, plane.model);
      const shadowModel = shadow.group.children[0];
      const shadowPosition = shadowModel.getWorldPosition(new THREE.Vector3());
      const modelPosition = plane.model.getWorldPosition(new THREE.Vector3());
      const shadowRadiusError = Math.abs(
        shadowPosition.length() - (RADIUS + SHADOW_CONFIG.surfaceOffset),
      );
      const shadowRotationError = shadowModel.quaternion.angleTo(
        plane.model.quaternion,
      );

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
        shadowPosition.x + 0.025,
        shadowPosition.y,
        RADIUS + ALTITUDE,
      );
      cloud.quaternion.identity();
      cloud.scale.setScalar(0.25);

      const extent = 0.3;
      const camera = new THREE.OrthographicCamera(
        -extent,
        extent,
        extent,
        -extent,
        0.1,
        30,
      );
      camera.position.set(
        (shadowPosition.x + modelPosition.x) / 2,
        (shadowPosition.y + modelPosition.y) / 2,
        20,
      );
      camera.lookAt(camera.position.x, camera.position.y, RADIUS);
      if (view !== "game") {
        const part = plane[view];
        part.geometry.computeBoundingBox();
        const partCenter = part.geometry.boundingBox!.getCenter(
          new THREE.Vector3(),
        );
        part.localToWorld(partCenter);
        const direction = partCenter.clone().sub(shadowPosition).normalize();
        camera.position.copy(partCenter).addScaledVector(direction, 2);
        camera.lookAt(partCenter);
      }

      type Parts = {
        body: boolean;
        canopy: boolean;
        propeller: boolean;
        shadow: boolean;
        cloud: boolean;
      };
      const none: Parts = {
        body: false,
        canopy: false,
        propeller: false,
        shadow: false,
        cloud: false,
      };
      function setParts(parts: Parts): void {
        plane.body.visible = parts.body;
        plane.canopy.visible = parts.canopy;
        plane.propeller.visible = parts.propeller;
        shadow.group.visible = parts.shadow;
        cloud.visible = parts.cloud;
      }
      function capture(parts: Parts, reference = false): Uint8Array {
        renderer.autoClear = true;
        if (!reference) {
          setParts(parts);
          renderer.render(scene, camera);
        } else {
          setParts({ ...none, shadow: parts.shadow });
          renderer.render(scene, camera);
          renderer.autoClear = false;
          surface.visible = false;
          renderer.clearDepth();
          setParts({ ...none, cloud: parts.cloud });
          renderer.render(scene, camera);
          renderer.clearDepth();
          setParts({
            ...none,
            body: parts.body,
            canopy: parts.canopy,
            propeller: parts.propeller,
          });
          renderer.render(scene, camera);
          surface.visible = true;
        }
        const gl = renderer.getContext();
        const pixels = new Uint8Array(128 * 128 * 4);
        gl.readPixels(0, 0, 128, 128, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        return pixels;
      }
      const empty = capture(none);
      const body = capture({ ...none, body: true });
      const canopy = capture({ ...none, canopy: true });
      const propeller = capture({ ...none, propeller: true });
      const shadowOnly = capture({ ...none, shadow: true });
      const cloudOnly = capture({ ...none, cloud: true });
      const bodyParts = { ...none, body: true, shadow: true };
      const bodyActual = capture(bodyParts);
      const bodyReference = capture(bodyParts, true);
      const tripleParts = { ...bodyParts, cloud: true };
      const tripleActual = capture(tripleParts);
      const tripleReference = capture(tripleParts, true);
      const canopyParts = { ...none, canopy: true, shadow: true };
      const canopyActual = capture(canopyParts);
      const canopyReference = capture(canopyParts, true);
      const propellerParts = { ...none, propeller: true, shadow: true };
      const propellerActual = capture(propellerParts);
      const propellerReference = capture(propellerParts, true);

      function difference(a: Uint8Array, b: Uint8Array, index: number): number {
        return Math.max(
          ...[0, 1, 2].map((channel) =>
            Math.abs(a[index + channel] - b[index + channel]),
          ),
        );
      }
      let bodyShadowOverlap = 0;
      let uncoveredShadowPixels = 0;
      let visibleUncoveredShadowPixels = 0;
      let maxBodyDifference = 0;
      let tripleOverlap = 0;
      let maxTripleDifference = 0;
      let canopyShadowOverlap = 0;
      let maxCanopyDifference = 0;
      let propellerShadowOverlap = 0;
      let maxPropellerDifference = 0;
      for (let index = 0; index < empty.length; index += 4) {
        const hasBody = difference(body, empty, index) >= 3;
        const hasCanopy = difference(canopy, empty, index) >= 3;
        const hasPropeller = difference(propeller, empty, index) >= 3;
        const hasShadow = difference(shadowOnly, empty, index) >= 3;
        const hasCloud = difference(cloudOnly, empty, index) >= 3;
        if (hasBody && hasShadow) {
          bodyShadowOverlap++;
          maxBodyDifference = Math.max(
            maxBodyDifference,
            difference(bodyActual, bodyReference, index),
          );
          if (hasCloud) {
            tripleOverlap++;
            maxTripleDifference = Math.max(
              maxTripleDifference,
              difference(tripleActual, tripleReference, index),
            );
          }
        }
        if (hasCanopy && hasShadow) {
          canopyShadowOverlap++;
          maxCanopyDifference = Math.max(
            maxCanopyDifference,
            difference(canopyActual, canopyReference, index),
          );
        }
        if (hasPropeller && hasShadow) {
          propellerShadowOverlap++;
          maxPropellerDifference = Math.max(
            maxPropellerDifference,
            difference(propellerActual, propellerReference, index),
          );
        }
        if (hasShadow && !hasBody && !hasCanopy && !hasPropeller && !hasCloud) {
          uncoveredShadowPixels++;
          if (difference(tripleActual, empty, index) >= 3)
            visibleUncoveredShadowPixels++;
        }
      }
      shadow.dispose();
      surface.geometry.dispose();
      surface.material.dispose();
      renderer.dispose();
      return {
        bodyShadowOverlap,
        uncoveredShadowPixels,
        visibleUncoveredShadowPixels,
        maxBodyDifference,
        tripleOverlap,
        maxTripleDifference,
        canopyShadowOverlap,
        maxCanopyDifference,
        propellerShadowOverlap,
        maxPropellerDifference,
        shadowRadiusError,
        shadowRotationError,
      };
    },
    { selectedPose: pose, view },
  );
}

test("AC1: a törzs takarja az árnyékot, a szabad árnyékrész látható", async ({
  page,
}) => {
  await openEmptyPage(page);
  const result = await measureLayering(page, "straight");
  expect(result.bodyShadowOverlap).toBeGreaterThan(5);
  expect(result.uncoveredShadowPixels).toBeGreaterThan(5);
  expect(result.visibleUncoveredShadowPixels).toBeGreaterThan(5);
  expect(result.maxBodyDifference).toBeLessThanOrEqual(2);
});

for (const pose of [
  "straight",
  "left",
  "right",
  "loop-start",
  "loop-quarter",
  "loop-half",
  "loop-three-quarter",
  "loop-end",
  "roll-start",
  "roll-quarter",
  "roll-half",
  "roll-three-quarter",
  "roll-end",
] as const) {
  test(`AC2: helyes törzstakarás ${pose} alatt`, async ({ page }) => {
    await openEmptyPage(page);
    const result = await measureLayering(page, pose);
    expect(result.bodyShadowOverlap).toBeGreaterThan(5);
    expect(result.visibleUncoveredShadowPixels).toBeGreaterThan(5);
    expect(result.maxBodyDifference).toBeLessThanOrEqual(2);
  });
}

test("AC3: a felhő és a törzs együtt is helyesen takarja az árnyékot", async ({
  page,
}) => {
  await openEmptyPage(page);
  const result = await measureLayering(page, "straight");
  expect(result.tripleOverlap).toBeGreaterThan(5);
  expect(result.maxTripleDifference).toBeLessThanOrEqual(2);
});

test("AC4: az áttetsző repülőrészek mögött marad az árnyék", async ({
  page,
}) => {
  await openEmptyPage(page);
  const canopy = await measureLayering(page, "straight", "canopy");
  const propeller = await measureLayering(page, "straight", "propeller");
  expect(canopy.canopyShadowOverlap).toBeGreaterThan(5);
  expect(canopy.maxCanopyDifference).toBeLessThanOrEqual(2);
  expect(propeller.propellerShadowOverlap).toBeGreaterThan(5);
  expect(propeller.maxPropellerDifference).toBeLessThanOrEqual(2);
});

test("AC5: az árnyék magassága és fordulása követi a modellt", async ({
  page,
}) => {
  await openEmptyPage(page);
  for (const pose of [
    "left",
    "right",
    "loop-quarter",
    "roll-quarter",
  ] as const) {
    const result = await measureLayering(page, pose);
    expect(result.shadowRadiusError).toBeLessThan(1e-8);
    expect(result.shadowRotationError).toBeLessThan(1e-8);
    expect(result.visibleUncoveredShadowPixels).toBeGreaterThan(5);
  }
});

test("a hiányzó stencilpuffert az alkalmazás hibaként jelzi", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = WebGL2RenderingContext.prototype.getContextAttributes;
    WebGL2RenderingContext.prototype.getContextAttributes = function () {
      const attributes = original.call(this);
      return attributes && { ...attributes, stencil: false };
    };
  });
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/");
  await expect(page.locator("#error")).toBeVisible({ timeout: 5000 });
  expect(errors.some((message) => message.includes("stencilpuffer"))).toBe(
    true,
  );
});
