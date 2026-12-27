import * as THREE from "three";
import {
  createFlight,
  dissipateClouds,
  latLonToVector,
  updateBank,
} from "./flight.ts";
import { createCompass } from "./compass.ts";
import { createInput } from "./input.ts";
import { createManeuvers, stepFlight } from "./maneuvers.ts";
import { createPlane } from "./plane.ts";
import {
  ALTITUDE,
  CAMERA_ALTITUDE,
  DISSIPATE_ANGLE,
  FLIGHT_ALTITUDE,
  RADIUS,
} from "./scale.ts";
import { createSmoke } from "./smoke.ts";
import { createSpeedometer } from "./speed.ts";
import { createTrails } from "./trail.ts";
import "./style.css";
import { createClouds } from "./clouds.ts";
import { createCloudShadows } from "./cloudShadow.ts";
import { createAircraftShadow } from "./shadows.ts";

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

async function start() {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: "low-power",
    stencil: true,
  });
  if (!renderer.getContext().getContextAttributes()?.stencil) {
    renderer.dispose();
    throw new Error(
      "A repülő árnyékához szükséges stencilpuffer nem érhető el.",
    );
  }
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
  const speedometer = createSpeedometer(requiredElement("#speed"));
  const plane = createPlane();
  scene.add(plane.group);
  const trails = createTrails(scene);
  const smoke = createSmoke(scene);
  const maneuvers = createManeuvers();
  const controls = createInput(window, {
    KeyF: () => maneuvers.toggleFlip(),
    KeyE: () => maneuvers.start(),
    KeyG: () => smoke.toggle(),
  });
  const cloudSystem = createClouds(scene, RADIUS, ALTITUDE, flight.position);
  const cloudShadows = createCloudShadows(
    scene,
    cloudSystem.clouds,
    cloudSystem.meshes,
    () => RADIUS,
  );
  const aircraftShadow = createAircraftShadow(scene, plane.group, () => RADIUS);
  const { clouds } = cloudSystem;
  const cameraPosition = new THREE.Vector3();
  const lookAt = new THREE.Vector3();
  const right = new THREE.Vector3();
  const basis = new THREE.Matrix4();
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
        speed: flight.speed,
        flip: maneuvers.flip,
        maneuver: maneuvers.active,
        smoke: smoke.enabled,
        puffs: smoke.mesh.count,
        // Magasságok a felszín felett, és a kamera lemaradása (rad).
        cameraAltitude: camera.position.length() - RADIUS,
        planeAltitude: plane.group.position.length() - RADIUS,
        cameraLag: camera.position.angleTo(flight.position),
      }),
    });
  }

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  renderer.setAnimationLoop((time) => {
    const delta =
      lastTime === undefined ? 0 : Math.min((time - lastTime) / 1000, 0.05);
    lastTime = time;
    stepFlight(flight, maneuvers, controls, delta);
    compass.update(flight, delta);
    speedometer.update(flight.speed);
    plane.group.position
      .copy(flight.position)
      .multiplyScalar(RADIUS + FLIGHT_ALTITUDE);
    right.crossVectors(flight.position, flight.heading).normalize();
    basis.makeBasis(right, flight.position, flight.heading);
    plane.group.quaternion.setFromRotationMatrix(basis);
    bank = updateBank(bank, controls, delta);
    plane.update(maneuvers, bank, time / 1000);
    aircraftShadow.update(maneuvers, bank, plane.model);
    // A csíkok és a füst a látható géptől indulnak, így a hurkot is kirajzolják.
    trails.update(plane.trailOrigins, right, delta);
    smoke.update(plane.tail, plane.center, delta);
    // Ütközésvizsgálat és a felhők meglökése.
    dissipateClouds(clouds, flight.position, DISSIPATE_ANGLE, flight.heading);

    // A felhők mozgásának és áttetszőségének frissítése.
    cloudSystem.update(time / 1000, delta, flight.position);
    cloudShadows.update();

    cameraPosition
      .copy(flight.position)
      .multiplyScalar(RADIUS + CAMERA_ALTITUDE);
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
