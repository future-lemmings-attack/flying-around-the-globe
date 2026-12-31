// The camera, the plane and the visible part of the globe in the running game.
import { expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 640, height: 360 } });

interface ScaleState {
  frames: number;
  /** Height of the camera and of the plane above the surface. */
  cameraAltitude: number;
  planeAltitude: number;
  /** Degrees between the line from the plane to the camera and straight up. */
  cameraTilt: number;
  /** Distance of the plane from the middle of the picture; 1 is the edge. */
  planeOffset: number;
  /** The vertical field of view in degrees. */
  cameraFov: number;
}
const state = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as { __flightSmoke?: () => ScaleState }
      ).__flightSmoke?.() ?? null,
  );
/** Starts the game and waits until it is flying. */
const fly = async (page: Page) => {
  await startGame(page);
  await expect
    .poll(async () => (await state(page))?.frames ?? 0)
    .toBeGreaterThan(1);
};
/** Waits until the game has drawn two more frames. */
const nextFrames = async (page: Page) => {
  const { frames } = (await state(page))!;
  await expect
    .poll(async () => (await state(page))!.frames)
    .toBeGreaterThan(frames + 1);
};

test("KAN-56 AC6: the tilted camera keeps the plane in the middle", async ({
  page,
}) => {
  await fly(page);
  await page.keyboard.down("w");
  await page.keyboard.down("a");
  const start = (await state(page))!.frames;
  let last = start;
  while (last < start + 40) {
    const now = (await state(page))!;
    last = now.frames;
    expect(now.planeAltitude).toBeCloseTo(0.52, 6);
    expect(now.planeOffset).toBeLessThan(1e-6);
    // 10.52 + 4.28 * cos(25°) up and 4.28 * sin(25°) back is 4.51 above the globe. The
    // camera follows with 5/s, so it is a little farther behind at full speed.
    expect(Math.abs(now.cameraAltitude - 4.51)).toBeLessThan(0.1);
    expect(Math.abs(now.cameraTilt - 25)).toBeLessThan(4);
  }
});

test("AC3, KAN-56 AC6: the view follows the window, and space is only in the upper corners", async ({
  page,
}) => {
  await fly(page);
  for (const [width, height, fov] of [
    [640, 360, 42],
    [840, 360, 32.6],
    [390, 844, 42],
    [640, 360, 42],
  ]) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(async () => (await state(page))!.cameraFov)
      .toBeCloseTo(fov, 1);
    await nextFrames(page);
    const image = (await page.screenshot()).toString("base64");
    const corners = await page.evaluate(async (data) => {
      const picture = new Image();
      picture.src = `data:image/png;base64,${data}`;
      await picture.decode();
      const canvas = document.createElement("canvas");
      canvas.width = picture.width;
      canvas.height = picture.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(picture, 0, 0);
      const [right, bottom] = [canvas.width - 2, canvas.height - 2];
      return [
        [1, bottom],
        [right, bottom],
        [1, 1],
      ].map(([x, y]) => [...context.getImageData(x, y, 1, 1).data.slice(0, 3)]);
    }, image);
    // The background of the scene is 0x071e31.
    const isSpace = corners.map((corner) =>
      [7, 30, 49].every((value, i) => Math.abs(value - corner[i]) <= 3),
    );
    expect(isSpace, `${width}x${height}: ${corners.join(" | ")}`).toEqual([
      ...[false, false],
      // On a narrow screen the globe fills the whole picture.
      width > height,
    ]);
  }
});

test("AC15, KAN-56 AC8: the graphics probe uses the place and the view of the game", async ({
  page,
}) => {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
  const views = await page.evaluate(async () => {
    const paths = ["/src/earth/graphicsProbe.ts", "/@id/three"];
    const { measureFrameTimes } = (await import(
      paths[0]
    )) as typeof import("../src/earth/graphicsProbe.ts");
    const THREE = (await import(paths[1])) as typeof import("three");
    const renderer = new THREE.WebGLRenderer();
    const views: { altitude: number; tilt: number; fov: number }[] = [];
    for (const [width, height] of [
      [320, 180],
      [420, 180],
    ]) {
      renderer.setSize(width, height);
      const controller = new AbortController();
      renderer.render = (_, camera) => {
        const { position, fov } = camera as import("three").PerspectiveCamera;
        // The plane would be 0.52 above the top of the globe.
        const toCamera = position.clone().sub(new THREE.Vector3(0, 0, 10.52));
        const view = camera.getWorldDirection(new THREE.Vector3()).negate();
        views.push({
          altitude: position.length() - 10,
          // The camera looks at the plane, from this angle.
          tilt: THREE.MathUtils.radToDeg(
            Math.max(toCamera.angleTo(new THREE.Vector3(0, 0, 1)), 0) +
              view.angleTo(toCamera),
          ),
          fov,
        });
        controller.abort(new Error("seen"));
      };
      await measureFrameTimes(renderer, controller.signal).catch(() => {});
    }
    return views;
  });
  expect(views).toHaveLength(2);
  for (const { altitude, tilt } of views) {
    expect(altitude).toBeCloseTo(4.511, 2);
    expect(tilt).toBeCloseTo(25, 4);
  }
  expect(views[0].fov).toBeCloseTo(42, 6);
  expect(views[1].fov).toBeCloseTo(32.6, 1);
});

test("AC17: the top of a plane inside a cloud stays above the cloud", async ({
  page,
}) => {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
  const result = await page.evaluate(async () => {
    const paths = [
      ...["/@id/three", "/src/clouds.ts", "/src/plane.ts"],
      ...["/src/maneuvers.ts", "/src/scale.ts"],
    ];
    const THREE = (await import(paths[0])) as typeof import("three");
    const { createClouds } = (await import(
      paths[1]
    )) as typeof import("../src/clouds.ts");
    const { createPlane } = (await import(
      paths[2]
    )) as typeof import("../src/plane.ts");
    const { createManeuvers } = (await import(
      paths[3]
    )) as typeof import("../src/maneuvers.ts");
    const { RADIUS, ALTITUDE, FLIGHT_ALTITUDE } = (await import(
      paths[4]
    )) as typeof import("../src/scale.ts");

    const size = 256;
    const renderer = new THREE.WebGLRenderer({ antialias: false });
    renderer.setSize(size, size);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xffffff, 2));
    const up = new THREE.Vector3(0, 0, 1);
    const plane = createPlane();
    plane.group.position.set(0, 0, RADIUS + FLIGHT_ALTITUDE);
    plane.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
    scene.add(plane.group);
    plane.update(createManeuvers(), 0, 0);
    plane.canopy.visible = plane.propeller.visible = false;
    const system = createClouds(scene, RADIUS, ALTITUDE, up);
    system.mesh.visible = false;
    const cloud = system.meshes[0];
    scene.add(cloud);
    cloud.position.set(0, 0, RADIUS + ALTITUDE);
    cloud.quaternion.identity();
    cloud.scale.set(1, 1, 1);
    const camera = new THREE.OrthographicCamera(-0.3, 0.3, 0.3, -0.3, 0.1, 30);
    camera.position.z = 20;

    const capture = () => {
      renderer.render(scene, camera);
      const gl = renderer.getContext();
      const pixels = new Uint8Array(size * size * 4);
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels;
    };
    const withCloud = capture();
    cloud.visible = false;
    const alone = capture();
    // A red body and a green sheet at the height of the cloud show which part of the
    // body is above the cloud. Without the sheet the whole body is red.
    const body = plane.body as import("three").Mesh;
    body.material = new THREE.MeshBasicMaterial({ color: 0xff0000 });
    const whole = capture();
    const sheet = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({ color: 0x00ff00 }),
    );
    sheet.position.z = RADIUS + ALTITUDE;
    scene.add(sheet);
    const cut = capture();

    const counts = { above: 0, aboveChanged: 0, below: 0, belowChanged: 0 };
    for (let i = 0; i < whole.length; i += 4) {
      if (whole[i] < 128) continue;
      const change = Math.max(
        ...[0, 1, 2].map((c) => Math.abs(withCloud[i + c] - alone[i + c])),
      );
      if (cut[i] >= 128) {
        counts.above++;
        if (change > 2) counts.aboveChanged++;
      } else {
        counts.below++;
        if (change > 2) counts.belowChanged++;
      }
    }
    return counts;
  });
  expect(result.above).toBeGreaterThan(500);
  expect(result.aboveChanged).toBe(0);
  expect(result.below).toBeGreaterThan(100);
  expect(result.belowChanged / result.below).toBeGreaterThan(0.8);
});
