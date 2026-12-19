import { expect, test } from "@playwright/test";

test("a sodródó felhő tényleges WebGL-képe elhalványul és eltűnik", async ({
  page,
}) => {
  await page.goto("/");

  const result = await page.evaluate(async () => {
    const cloudsPath = "/src/clouds.ts";
    const flightPath = "/src/flight.ts";
    const threePath = performance
      .getEntriesByType("resource")
      .find((entry) =>
        entry.name.includes("/node_modules/.vite/deps/three.js"),
      )?.name;
    if (!threePath) throw new Error("A Three.js modul nem található.");
    const THREE = await import(threePath);
    const { createClouds } = await import(cloudsPath);
    const { dissipateClouds } = await import(flightPath);

    const scene = new THREE.Scene();
    const system = createClouds(scene, 10, 0.14, new THREE.Vector3(1, 0, 0));
    const cloud = system.clouds[0];
    for (let i = 1; i < system.mesh.children.length; i++) {
      system.mesh.children[i].visible = false;
    }
    // Az első csoport többi felhőjét is elrejtjük, hogy a képen csak a
    // vizsgált felhő (a csoport első eleme) látszódjon.
    for (const sibling of system.mesh.children[0].children.slice(1)) {
      sibling.visible = false;
    }

    const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 100);
    const renderer = new THREE.WebGLRenderer({ antialias: false });
    const target = new THREE.WebGLRenderTarget(128, 128);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 1);
    const pixels = new Uint8Array(128 * 128 * 4);
    const brightness = () => {
      camera.position.copy(cloud.position).multiplyScalar(12.14);
      // A kamera a sodródó felhőt követi: a fekete kép így az eltűnését
      // jelzi, nem azt, hogy kisodródott a látómezőből.
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, 128, 128, pixels);
      let sum = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        sum += pixels[i] + pixels[i + 1] + pixels[i + 2];
      }
      return sum;
    };

    system.update(0, 0);
    const initial = brightness();
    const heading = new THREE.Vector3(0, 1, 0)
      .addScaledVector(cloud.position, -cloud.position.y)
      .normalize();
    const hit = dissipateClouds(
      system.clouds,
      cloud.position.clone(),
      0.000001,
      heading,
    );
    system.update(1, 1);
    const faded = brightness();
    system.update(5, 4);
    const hidden = brightness();
    const visible = cloud.visible;
    target.dispose();
    renderer.dispose();
    return { initial, faded, hidden, hit, visible };
  });

  expect(result.hit).toBe(true);
  expect(result.initial).toBeGreaterThan(0);
  expect(result.faded).toBeGreaterThan(0);
  expect(result.faded).toBeLessThan(result.initial);
  expect(result.hidden).toBe(0);
  expect(result.visible).toBe(false);
});
