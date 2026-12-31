import { expect, test, type Page } from "@playwright/test";

/** Manőverállapot: melyik manőver és hány másodperccel az indítása után. */
type Pose = { bank?: number; loop?: number; roll?: number };
type Options = Pose & {
  /** Az árnyékot előbb egy másik, eltűnő felhő használja. */
  recycled?: boolean;
  /** A felhő és a repülő saját árnyéka is látszik. */
  fullScene?: boolean;
};
type Result = {
  /** Belső repülőpixelek, amelyekre maszkolás nélkül felhőárnyék kerülne. */
  overlapPixels: number;
  /** Legnagyobb eltérés a repülőn a felhőárnyék nélküli képtől. */
  maxAircraftDifference: number;
  /** A repülőn kívül látható felhőárnyék pixelei. */
  outsideShadowPixels: number;
  /** Legnagyobb eltérés a repülőn kívül a maszkolatlan képtől. */
  maxOutsideDifference: number;
  positionError: number;
  rotationError: number;
  scaleError: number;
  hiddenWithCloud: boolean;
  reusedMesh: boolean;
};

async function openEmptyPage(page: Page): Promise<void> {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
}

/** Az éles modulokkal rajzol, és a visszaolvasott képpontokat hasonlítja össze. */
async function measure(page: Page, options: Options): Promise<Result> {
  return page.evaluate(async (selected) => {
    const paths = [
      "/@id/three",
      "/src/clouds.ts",
      "/src/cloudShadow.ts",
      "/src/shadows.ts",
      "/src/plane.ts",
      "/src/maneuvers.ts",
      "/src/scale.ts",
    ];
    const THREE = (await import(paths[0])) as typeof import("three");
    const { createClouds } = (await import(
      paths[1]
    )) as typeof import("../src/clouds.ts");
    const { createCloudShadows } = (await import(
      paths[2]
    )) as typeof import("../src/cloudShadow.ts");
    const { createAircraftShadow, calculateShadowOffset, SHADOW_CONFIG } =
      (await import(paths[3])) as typeof import("../src/shadows.ts");
    const { createPlane } = (await import(
      paths[4]
    )) as typeof import("../src/plane.ts");
    const { createManeuvers } = (await import(
      paths[5]
    )) as typeof import("../src/maneuvers.ts");
    const { RADIUS } = (await import(
      paths[6]
    )) as typeof import("../src/scale.ts");
    // Fixed low altitudes, not those of the game: in the game the shadows are too far
    // from the plane to overlap it, so the masking would not be tested.
    // The drawn surface is lower than RADIUS, so that the shadows are 0.16 above it and a
    // banked wing of the large plane still dips below them.
    const [ALTITUDE, FLIGHT_ALTITUDE, CAMERA_ALTITUDE] = [0.06, 0.14, 3.12];

    // Arrange: a játékkal azonos fény és felülnézeti kamera.
    const size = 256;
    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      stencil: true,
    });
    renderer.setSize(size, size);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9eb0, 2));
    const light = new THREE.DirectionalLight(0xffffff, 1.3);
    light.position.set(6, 12, 8);
    scene.add(light);
    const surface = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10),
      new THREE.MeshBasicMaterial({ color: 0x7799aa }),
    );
    surface.position.z = RADIUS - 0.08;
    scene.add(surface);

    const up = new THREE.Vector3(0, 0, 1);
    const heading = new THREE.Vector3(0, 1, 0);
    const plane = createPlane();
    plane.group.position.copy(up).multiplyScalar(RADIUS + FLIGHT_ALTITUDE);
    plane.group.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(
        new THREE.Vector3().crossVectors(up, heading),
        up,
        heading,
      ),
    );
    scene.add(plane.group);
    const maneuvers = createManeuvers();
    if (selected.loop !== undefined || selected.roll !== undefined) {
      maneuvers.start();
      if (selected.roll !== undefined) {
        // Az első manőver a hurok; az orsó csak ezután indítható.
        maneuvers.update(2.2);
        maneuvers.start();
      }
      maneuvers.update(selected.loop ?? selected.roll ?? 0);
    }
    const bank = selected.bank ?? 0;
    plane.update(maneuvers, bank, 0);
    const aircraftShadow = createAircraftShadow(
      scene,
      plane.group,
      () => RADIUS,
    );
    aircraftShadow.update(maneuvers, bank, plane.model);
    aircraftShadow.group.visible = selected.fullScene ?? false;

    // A valódi felhőkből kettőt használunk, úgy elhelyezve, hogy a második
    // árnyéka a repülő közepére essen.
    const system = createClouds(scene, RADIUS, ALTITUDE, up);
    const [firstMesh, cloudMesh] = system.meshes;
    system.mesh.visible = false;
    scene.add(firstMesh, cloudMesh);
    const target = plane.center
      .clone()
      .normalize()
      .multiplyScalar(RADIUS + ALTITUDE);
    for (const mesh of [firstMesh, cloudMesh]) {
      mesh.position
        .copy(target)
        .sub(calculateShadowOffset(target, ALTITUDE))
        .setLength(RADIUS + ALTITUDE);
      mesh.quaternion.setFromUnitVectors(up, mesh.position.clone().normalize());
      mesh.scale.set(0.7, 0.7, 1);
    }
    const clouds = [selected.recycled ? system.clouds[0] : system.clouds[1]];
    const meshes = [selected.recycled ? firstMesh : cloudMesh];
    const cloudShadows = createCloudShadows(
      scene,
      clouds,
      meshes,
      () => RADIUS,
    );
    const shadowGroup = scene.children[scene.children.length - 1];
    cloudShadows.update();
    const originalShadow = shadowGroup.children[0];
    clouds[0].visible = false;
    cloudShadows.update();
    const hiddenWithCloud = !originalShadow.visible;
    clouds[0].visible = true;
    if (selected.recycled) {
      clouds[0] = system.clouds[1];
      meshes[0] = cloudMesh;
    }
    cloudShadows.update();
    const shadow = shadowGroup.children[0] as import("three").Mesh;
    const reusedMesh =
      shadow === originalShadow && shadowGroup.children.length === 1;
    firstMesh.visible = false;
    cloudMesh.visible = selected.fullScene ?? false;

    const height = cloudMesh.position.length() - RADIUS;
    const expectedPosition = cloudMesh.position
      .clone()
      .add(calculateShadowOffset(cloudMesh.position, height))
      .setLength(RADIUS + SHADOW_CONFIG.surfaceOffset);

    const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 100);
    camera.position.copy(up).multiplyScalar(RADIUS + CAMERA_ALTITUDE);
    camera.up.copy(heading);
    camera.lookAt(0, 0, RADIUS + ALTITUDE);
    camera.zoom = 4;
    camera.updateProjectionMatrix();

    // Act: a maszkolatlan referencia ugyanaz az árnyék, stencil-vizsgálat
    // nélkül; ez mutatja meg, hol kerülne az árnyék a repülőre.
    const capture = (): Uint8Array => {
      renderer.render(scene, camera);
      const gl = renderer.getContext();
      const pixels = new Uint8Array(size * size * 4);
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels;
    };
    const actual = capture();
    const material = shadow.material as import("three").Material;
    const unmaskedMaterial = material.clone();
    unmaskedMaterial.stencilWrite = false;
    shadow.material = unmaskedMaterial;
    const unmasked = capture();
    shadow.material = material;
    shadow.visible = false;
    const withoutShadow = capture();

    // A repülő átlátszatlan részének maszkja: fehér törzs fekete háttéren.
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const bodyMaterial = plane.body.material;
    surface.visible = false;
    plane.canopy.visible = false;
    plane.propeller.visible = false;
    aircraftShadow.group.visible = false;
    cloudMesh.visible = false;
    (plane.body as import("three").Mesh).material = white;
    const mask = capture();
    plane.body.material = bodyMaterial;

    const difference = (a: Uint8Array, b: Uint8Array, pixel: number) =>
      Math.max(
        ...[0, 1, 2].map((channel) =>
          Math.abs(a[pixel * 4 + channel] - b[pixel * 4 + channel]),
        ),
      );
    /** A 3×3-as környezet repülőpixeleinek száma; 9 = belső, 0 = külső. */
    const coverage = (pixel: number) => {
      let count = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++)
          if (mask[(pixel + dy * size + dx) * 4] > 127) count++;
      return count;
    };
    let overlapPixels = 0;
    let maxAircraftDifference = 0;
    let outsideShadowPixels = 0;
    let maxOutsideDifference = 0;
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        const pixel = y * size + x;
        const covered = coverage(pixel);
        if (covered === 9) {
          if (difference(unmasked, withoutShadow, pixel) >= 3) overlapPixels++;
          maxAircraftDifference = Math.max(
            maxAircraftDifference,
            difference(actual, withoutShadow, pixel),
          );
        } else if (covered === 0) {
          if (difference(actual, withoutShadow, pixel) >= 3)
            outsideShadowPixels++;
          maxOutsideDifference = Math.max(
            maxOutsideDifference,
            difference(actual, unmasked, pixel),
          );
        }
      }
    }
    const result = {
      overlapPixels,
      maxAircraftDifference,
      outsideShadowPixels,
      maxOutsideDifference,
      positionError: shadow.position.distanceTo(expectedPosition),
      rotationError: shadow.quaternion.angleTo(cloudMesh.quaternion),
      scaleError: shadow.scale.distanceTo(cloudMesh.scale),
      hiddenWithCloud,
      reusedMesh,
    };
    cloudShadows.dispose();
    aircraftShadow.dispose();
    unmaskedMaterial.dispose();
    white.dispose();
    surface.geometry.dispose();
    surface.material.dispose();
    renderer.dispose();
    return result;
  }, options);
}

/** A repülő érintetlen, a rajta kívüli árnyék pedig látszik és változatlan. */
function expectClean(result: Result): void {
  expect(result.maxAircraftDifference).toBeLessThanOrEqual(2);
  expect(result.outsideShadowPixels).toBeGreaterThan(1000);
  expect(result.maxOutsideDifference).toBeLessThanOrEqual(2);
}

for (const [name, bank] of [
  ["balra", -0.448],
  ["jobbra", 0.448],
] as const) {
  test(`AC1: a felhőárnyék nem kerül a szárnyra ${name} fordulva`, async ({
    page,
  }) => {
    await openEmptyPage(page);
    const result = await measure(page, { bank });
    expect(result.overlapPixels).toBeGreaterThan(100);
    expect(result.maxAircraftDifference).toBeLessThanOrEqual(2);
  });
}

test("AC2: egyenesen és hurok közben tiszta marad a repülő", async ({
  page,
}) => {
  await openEmptyPage(page);
  expectClean(await measure(page, {}));
  for (const loop of [0.3, 0.55, 1.1, 1.65, 1.9])
    expectClean(await measure(page, { loop }));
});

test("AC2: orsó közben tiszta marad a repülő", async ({ page }) => {
  await openEmptyPage(page);
  for (const roll of [0.2, 0.35, 0.5, 0.9, 1.05]) {
    const result = await measure(page, { roll });
    expect(result.overlapPixels).toBeGreaterThan(100);
    expectClean(result);
  }
});

test("AC3: a repülőn kívül változatlan a felhőárnyék", async ({ page }) => {
  await openEmptyPage(page);
  for (const bank of [-0.448, 0, 0.448]) {
    const result = await measure(page, { bank });
    expect(result.outsideShadowPixels).toBeGreaterThan(1000);
    expect(result.maxOutsideDifference).toBeLessThanOrEqual(2);
    expect(result.positionError).toBeLessThan(1e-8);
    expect(result.rotationError).toBeLessThan(1e-8);
    expect(result.scaleError).toBeLessThan(1e-8);
  }
});

test("AC4: az újrahasznosított felhőárnyék sem kerül a szárnyra", async ({
  page,
}) => {
  await openEmptyPage(page);
  const result = await measure(page, { bank: 0.448, recycled: true });
  expect(result.hiddenWithCloud).toBe(true);
  expect(result.reusedMesh).toBe(true);
  expect(result.overlapPixels).toBeGreaterThan(100);
  expect(result.positionError).toBeLessThan(1e-8);
  expectClean(result);
});

test("AC5: felhővel és repülőárnyékkal együtt sem változik más", async ({
  page,
}) => {
  await openEmptyPage(page);
  const result = await measure(page, { bank: 0.448, fullScene: true });
  expect(result.overlapPixels).toBeGreaterThan(100);
  expectClean(result);
});
