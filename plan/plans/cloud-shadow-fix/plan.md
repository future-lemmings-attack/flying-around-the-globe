Spec: plan/spec/cloud-shadow-fix/spec.md
Execution: inline

# A felhőárnyék repülő fölé rajzolódásának javítási terve

**Cél:** a felhőárnyék soha ne sötétítse a repülő átlátszatlan részeit, és
közben a jelenet többi része ne változzon.

**Megoldás:** a felhőárnyék anyaga a rajzolás előtt megvizsgálja a repülő
törzsének meglévő stencil-jelölését (`AIRCRAFT_STENCIL_BIT`), és a jelölt
képpontokat kihagyja.

## Hatáselemzés és korlátok

- Az egyetlen módosítandó éles fájl a `src/cloudShadow.ts`. A
  `createCloudShadows()` egyetlen éles hívója a `start()`, amely nem változik.
- A `start()`, a `createPlane()`, a `createClouds()` és a
  `createAircraftShadow()` központi (god) node. Egyiket sem módosítjuk, de a
  jelölés a repülő, az árnyék és a felhő közösségét köti össze, ezért a 2. feladat **nagy kockázatú**.
- A stencil 1-es bitje a törzsé, a 2-es bitje a repülőárnyéké. A felhőárnyék
  csak az 1-es bitet olvassa, és egyik bitet sem írja.
- Az átlátszatlan törzs az átlátszó elemek előtt rajzolódik, ezért a jelölés a
  felhőárnyék rajzolásakor már kész. A `start()` renderere stencil puffert
  kér, és hibát jelez, ha nincs.
- A munka a még nem commitolt `uniform-aircraft-shadow` módosításra épül
  (`src/shadows.ts`, `docs/shadows.md`). Azt nem szabad visszavonni vagy
  felülírni.
- **Eltérés a specifikációtól:** az AC6 meglévő felhőárnyék-tesztekre
  hivatkozik, de a `createCloudShadows()` függvénynek nincs saját tesztje. A
  `tests/shadows.test.ts` a játékban nem használt `createSurfaceShadows()`
  függvényt vizsgálja. A hiányt az új `tests/cloud-shadow.test.ts` pótolja.

A tesztkódot a terv írásakor ideiglenesen lefuttattuk. A jelenlegi kódnál
fordulás közben kb. 550 repülőpixelre kerül árnyék, legfeljebb 31 értéknyi
eltéréssel. Ugyanez a teszt az oldalon belül szimulált javítással 0 eltérést
mért. Egyenes repülésnél és a vizsgált hurokállapotokban nem volt átfedés:
ezek a megőrzendő működést ellenőrzik.

## 1. feladat: elfogadási tesztek (AC1–AC6)

**Fájlok:** új `e2e/cloud-shadow-fix.e2e.ts` és új `tests/cloud-shadow.test.ts`.

- [x] Hozd létre az `e2e/cloud-shadow-fix.e2e.ts` fájlt:

```ts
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
    const { RADIUS, ALTITUDE, FLIGHT_ALTITUDE, CAMERA_ALTITUDE } =
      (await import(paths[6])) as typeof import("../src/scale.ts");

    // Arrange: a játékkal azonos fény, magasság és felülnézeti kamera.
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
    surface.position.z = RADIUS;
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
      mesh.scale.set(0.35, 0.35, 1);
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
```

- [x] Hozd létre a `tests/cloud-shadow.test.ts` fájlt:

```ts
import { test } from "vitest";
import assert from "node:assert/strict";
import { Mesh, Scene, Vector3 } from "three";
import { createCloudShadows } from "../src/cloudShadow.ts";
import { createClouds } from "../src/clouds.ts";
import { ALTITUDE, RADIUS } from "../src/scale.ts";
import { SHADOW_CONFIG } from "../src/shadows.ts";

/** Egy valódi felhő és az árnyéka, állítható felszínsugárral. */
function setup() {
  const scene = new Scene();
  const system = createClouds(scene, RADIUS, ALTITUDE, new Vector3(0, 0, 1));
  const cloud = system.clouds[0];
  const surface = { radius: RADIUS };
  const shadows = createCloudShadows(
    scene,
    [cloud],
    [system.meshes[0]],
    () => surface.radius,
  );
  const group = scene.children[scene.children.length - 1];
  return { scene, cloud, surface, shadows, group };
}

test("AC6: a felhőárnyék követi a felszínt és a felhő láthatóságát", () => {
  const { cloud, surface, shadows, group } = setup();
  shadows.update();
  const shadow = group.children[0] as Mesh;
  const height = () => shadow.position.length() - surface.radius;
  assert.ok(Math.abs(height() - SHADOW_CONFIG.surfaceOffset) < 1e-8);
  surface.radius = RADIUS - 1;
  shadows.update();
  assert.ok(Math.abs(height() - SHADOW_CONFIG.surfaceOffset) < 1e-8);
  cloud.visible = false;
  shadows.update();
  assert.equal(shadow.visible, false);
});

test("AC6: érvénytelen felszínsugárnál hibát jelez", () => {
  const { surface, shadows } = setup();
  for (const radius of [0, -1, NaN, Infinity]) {
    surface.radius = radius;
    assert.throws(() => shadows.update(), /felszínsugárnak/);
  }
});

test("AC6: a dispose felszabadítja az árnyék erőforrásait", () => {
  const { scene, shadows, group } = setup();
  shadows.update();
  const shadow = group.children[0] as Mesh;
  let disposed = 0;
  shadow.geometry.addEventListener("dispose", () => disposed++);
  (shadow.material as import("three").Material).addEventListener(
    "dispose",
    () => disposed++,
  );
  shadows.dispose();
  assert.equal(disposed, 2);
  assert.equal(scene.children.includes(group), false);
});
```

**Várt eredmény a javítás előtt:**

| Teszt                          | Eredmény | Ok                                                           |
| ------------------------------ | -------- | ------------------------------------------------------------ |
| AC1 (balra, jobbra), AC4, AC5  | piros    | a `maxAircraftDifference` kb. 30, a megengedett legfeljebb 2 |
| AC2 orsó                       | piros    | ugyanez az eltérés                                           |
| AC2 egyenes és hurok, AC3, AC6 | zöld     | a megőrzendő működést rögzítik                               |

Az import- vagy WebGL-hiba, illetve az üres átfedés nem érvényes piros
eredmény.

**Ellenőrzés:**

- `npx playwright test e2e/cloud-shadow-fix.e2e.ts --workers=1`
- `npx vitest run tests/cloud-shadow.test.ts`

Ha a böngésző hiányzó rendszerkönyvtár (például `libnspr4.so`) miatt nem indul,
lásd a `docs/browser-tests.md` telepítési lépését.

## 2. feladat: a felhőárnyék kihagyja a repülőt (AC1–AC5, nagy kockázatú)

**Fájlok:** `src/cloudShadow.ts`, `tests/cloud-shadow.test.ts`.

- [x] Előbb írd meg ezt az egységtesztet a `tests/cloud-shadow.test.ts` fájlba:
      `a felhőárnyék csak olvassa a repülő stencil-jelölését`. Bemenet: egy
      frissített felhőárnyék anyaga. Elvárt: a stencil-vizsgálat be van
      kapcsolva, csak az `AIRCRAFT_STENCIL_BIT` bitet vizsgálja, a jelölt
      képpontot elutasítja, és az írási maszkja 0. A javítás előtt piros.
- [x] A `createCloudShadows()` belső `createShadow()` függvényében állítsd be
      az árnyék klónozott anyagán ezt a vizsgálatot. A jelölés értékét a
      `src/shadows.ts` meglévő exportjából vedd át, ne írj be új számot. A
      forrásfelhő anyaga nem változhat.
- [x] Rövid megjegyzés írja le, miért kell a vizsgálat: a bedőlt szárny az
      árnyék síkja alá kerülhet.
- [x] Az újrahasznosítás ugyanazt az anyagot használja, ezért az `update()`
      nem igényel módosítást. Ezt az AC4 teszt igazolja.

**Ellenőrzés:** az 1. feladat két parancsa; minden teszt zöld.

## 3. feladat: dokumentáció (AC6)

**Fájl:** `docs/shadows.md`.

- [x] A „Cloud shadows” rész angolul írja le, hogy a felhőárnyék kihagyja a
      törzs jelölt képpontjait, miért szükséges ez, és hogy a stencil puffert
      nem írja. Említse meg, hogy az áttetsző kabintető és légcsavar nincs
      jelölve.

**Ellenőrzés:** `npx prettier --check docs/shadows.md` és
`npx vitest run tests/docs.test.ts`.

## 4. feladat: záró ellenőrzés (AC1–AC6)

- [x] `npx playwright test e2e/cloud-shadow-fix.e2e.ts e2e/shadow-cloud-occlusion.e2e.ts e2e/shadow-aircraft-layering.e2e.ts e2e/uniform-aircraft-shadow.e2e.ts --workers=1`
- [x] `npx vitest run tests/cloud-shadow.test.ts tests/shadows.test.ts tests/shadow-render-order.test.ts tests/clouds.test.ts tests/docs.test.ts`
- [x] `npm run typecheck`
- [x] `npx eslint src/cloudShadow.ts tests/cloud-shadow.test.ts e2e/cloud-shadow-fix.e2e.ts`
- [x] `npx prettier --check src/cloudShadow.ts tests/cloud-shadow.test.ts e2e/cloud-shadow-fix.e2e.ts docs/shadows.md plan/spec/cloud-shadow-fix/spec.md plan/plans/cloud-shadow-fix/plan.md`
- [x] `graphify update .`
- [x] Követelményenként sorold fel a tesztet és a tényleges eredményét. Amihez
      nincs sikeres teszt, az nincs kész.

## Lefedettség

| Követelmény | Feladat | Teszt vagy ellenőrzés                                                                               |
| ----------- | ------- | --------------------------------------------------------------------------------------------------- |
| AC1         | 1, 2, 4 | `AC1: a felhőárnyék nem kerül a szárnyra balra fordulva` és `... jobbra fordulva`                   |
| AC2         | 1, 2, 4 | `AC2: egyenesen és hurok közben tiszta marad a repülő`, `AC2: orsó közben tiszta marad a repülő`    |
| AC3         | 1, 2, 4 | `AC3: a repülőn kívül változatlan a felhőárnyék`                                                    |
| AC4         | 1, 2, 4 | `AC4: az újrahasznosított felhőárnyék sem kerül a szárnyra`                                         |
| AC5         | 1, 2, 4 | `AC5: felhővel és repülőárnyékkal együtt sem változik más`, valamint a három meglévő képi tesztfájl |
| AC6         | 1, 3, 4 | az `AC6: ...` egységtesztek, valamint a típus-, lint- és formázásellenőrzés                         |

## Graphify queries

```text
# 1. feladat
graphify query "shadow-aircraft-layering.e2e.ts measureLayering shadow-cloud-occlusion.e2e.ts renderCase"
graphify query "createCloudShadows createClouds"
# 2. feladat
graphify explain "createCloudShadows"
graphify path "createCloudShadows" "AIRCRAFT_STENCIL_BIT" --undirected
# 3. feladat
graphify explain "Cloud shadows"
# 4. feladat
graphify query "createCloudShadows cloud shadow stencil AIRCRAFT_STENCIL_BIT body material tests"
```
