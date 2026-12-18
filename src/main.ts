import * as THREE from "three";
import {
  advanceFlight,
  createFlight,
  dissipateClouds,
  latLonToVector,
  updateBank,
} from "./flight.ts";
import type { Controls } from "./flight.ts";
import { createCompass } from "./compass.ts";
import { createTrail } from "./trail.ts";
import "./style.css";

const RADIUS = 10;
const ALTITUDE = 0.14;
const controls: Controls = { forward: false, left: false, right: false };
const keys: Record<string, keyof Controls> = {
  KeyW: "forward",
  KeyA: "left",
  KeyD: "right",
};
function requiredElement(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element)
    throw new Error(`Az alkalmazás eleme nem található: ${selector}`);
  return element;
}
const app = requiredElement("#app");
const error = requiredElement("#error");

function showError(message: string, cause: unknown) {
  console.error(message, cause);
  error.textContent = message;
  error.hidden = false;
}

function makePlane() {
  const group = new THREE.Group();
  const yellow = new THREE.MeshStandardMaterial({
    color: 0xffc926,
    roughness: 0.65,
  });
  const dark = new THREE.MeshStandardMaterial({
    color: 0x684817,
    roughness: 0.8,
  });
  const box = (
    width: number,
    height: number,
    length: number,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
  ) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, length),
      material,
    );
    mesh.position.set(x, y, z);
    group.add(mesh);
  };
  box(0.1, 0.07, 0.63, yellow, 0, 0, 0);
  box(0.78, 0.045, 0.15, yellow, 0, 0.02, 0.03);
  box(0.32, 0.035, 0.09, yellow, 0, 0.03, -0.25);
  box(0.06, 0.09, 0.1, yellow, 0, 0.07, -0.25);
  box(0.075, 0.04, 0.13, dark, 0, 0.05, 0.1);
  group.scale.setScalar(0.4);
  return group;
}

function randomGenerator(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function createClouds(scene: THREE.Scene, start: THREE.Vector3) {
  const random = randomGenerator(34);
  const clouds = [];
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1,
  });
  const count = 450;
  const mesh = new THREE.InstancedMesh(geo, material, count);
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const point = new THREE.Vector3();
  const centers = [];
  for (let i = 0; i < 75; i++) {
    if (i < 5) {
      const axis = new THREE.Vector3(
        random() - 0.5,
        random() - 0.5,
        random() - 0.5,
      ).normalize();
      centers.push(
        start
          .clone()
          .applyAxisAngle(axis, 0.04 + random() * 0.16)
          .normalize(),
      );
    } else {
      const y = random() * 2 - 1;
      const theta = random() * Math.PI * 2;
      const r = Math.sqrt(1 - y * y);
      centers.push(
        new THREE.Vector3(r * Math.cos(theta), y, r * Math.sin(theta)),
      );
    }
  }
  let index = 0;
  for (const center of centers) {
    const tangent = new THREE.Vector3().crossVectors(
      center,
      new THREE.Vector3(0, 1, 0),
    );
    if (tangent.lengthSq() < 0.001)
      tangent.crossVectors(center, new THREE.Vector3(1, 0, 0));
    tangent.normalize();
    const bitangent = new THREE.Vector3()
      .crossVectors(center, tangent)
      .normalize();
    for (let i = 0; i < 6; i++) {
      const position = center
        .clone()
        .addScaledVector(tangent, (random() - 0.5) * 0.035)
        .addScaledVector(bitangent, (random() - 0.5) * 0.035)
        .normalize();
      const size = 0.045 + random() * 0.055;
      clouds.push({ position, visible: true, size });
      point.copy(position).multiplyScalar(RADIUS + ALTITUDE);
      scale.set(size * 1.25, size * 0.75, size * 1.25);
      quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), position);
      matrix.compose(point, quaternion, scale);
      mesh.setMatrixAt(index++, matrix);
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  scene.add(mesh);
  return { clouds, mesh };
}

async function start() {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: "low-power",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  app.appendChild(renderer.domElement);
  renderer.domElement.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    showError(
      "A grafikus megjelenítés megszakadt. Frissítsd az oldalt.",
      event,
    );
  });

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x071e31);
  const camera = new THREE.PerspectiveCamera(
    42,
    window.innerWidth / window.innerHeight,
    0.05,
    100,
  );
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9eb0, 2.0));
  const light = new THREE.DirectionalLight(0xffffff, 1.3);
  light.position.set(6, 12, 8);
  scene.add(light);

  const image = await new THREE.ImageLoader().loadAsync(
    `${import.meta.env.BASE_URL}earth.png`,
  );
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("A Föld képének feldolgozása nem támogatott.");
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const r = pixels.data[i];
    const g = pixels.data[i + 1];
    const b = pixels.data[i + 2];
    if (b > r * 1.5 && b > g * 1.3 && r < 30 && g < 30) {
      pixels.data[i] = 10 + r;
      pixels.data[i + 1] = 64 + g * 2;
      pixels.data[i + 2] = 105 + b;
    }
  }
  context.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(RADIUS, 96, 64),
    new THREE.MeshBasicMaterial({ map: texture }),
  );
  scene.add(earth);

  const position = latLonToVector(
    THREE.MathUtils.degToRad(-30),
    THREE.MathUtils.degToRad(26),
  );
  const heading = new THREE.Vector3(0, 1, 0);
  const flight = createFlight(position, heading);
  // Iránytű HUD: a számlap képkockánként a haladási irányhoz forog.
  const compass = createCompass(requiredElement("#compass-rose"));
  const plane = makePlane();
  scene.add(plane);
  const trail = createTrail(scene);
  const { clouds, mesh: cloudMesh } = createClouds(scene, flight.position);
  const cameraPosition = new THREE.Vector3();
  const lookAt = new THREE.Vector3();
  const right = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const trailPosition = new THREE.Vector3();
  const matrix = new THREE.Matrix4().makeScale(0, 0, 0);
  let firstFrame = true;
  let lastTime: number | undefined;
  let bank = 0;
  let renderedFrames = 0;

  if (import.meta.env.MODE === "smoke") {
    Object.defineProperty(window, "__flightSmoke", {
      configurable: true,
      value: () => ({
        controls: { ...controls },
        bank,
        frames: renderedFrames,
      }),
    });
  }

  window.addEventListener("keydown", (event) => {
    if (keys[event.code]) {
      controls[keys[event.code]] = true;
      event.preventDefault();
    }
  });
  window.addEventListener("keyup", (event) => {
    if (keys[event.code]) controls[keys[event.code]] = false;
  });
  window.addEventListener("blur", () => {
    controls.forward = false;
    controls.left = false;
    controls.right = false;
  });
  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  renderer.setAnimationLoop((time) => {
    const delta =
      lastTime === undefined ? 0 : Math.min((time - lastTime) / 1000, 0.05);
    lastTime = time;
    advanceFlight(flight, controls, delta);
    compass.update(flight, delta);
    plane.position
      .copy(flight.position)
      .multiplyScalar(RADIUS + ALTITUDE + 0.08);
    right.crossVectors(flight.position, flight.heading).normalize();
    basis.makeBasis(right, flight.position, flight.heading);
    plane.quaternion.setFromRotationMatrix(basis);
    bank = updateBank(bank, controls, delta);
    plane.rotateZ(-bank);
    trailPosition.copy(plane.position).addScaledVector(flight.heading, -0.13);
    trail.update(trailPosition, delta);

    if (dissipateClouds(clouds, flight.position, 0.012)) {
      clouds.forEach((cloud, index) => {
        if (!cloud.visible) cloudMesh.setMatrixAt(index, matrix);
      });
      cloudMesh.instanceMatrix.needsUpdate = true;
    }

    cameraPosition.copy(flight.position).multiplyScalar(RADIUS + 3.2);
    const smoothing = firstFrame ? 1 : 1 - Math.exp(-5 * delta);
    camera.position.lerp(cameraPosition, smoothing);
    camera.up.copy(flight.heading);
    lookAt.copy(flight.position).multiplyScalar(RADIUS + ALTITUDE);
    camera.lookAt(lookAt);
    firstFrame = false;
    renderer.render(scene, camera);
    if (import.meta.env.MODE === "smoke") renderedFrames++;
  });
}

start().catch((cause) =>
  showError(
    "Az alkalmazás nem indítható el: a grafika vagy a Föld képe nem tölthető be.",
    cause,
  ),
);
