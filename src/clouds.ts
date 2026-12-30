import * as THREE from "three";
import { SUN_SHADER } from "./earth/dayNight.ts";
import type { Cloud } from "./flight.ts";
import {
  CLOUD_GROUP_SPREAD,
  CLOUD_HEIGHT,
  CLOUD_MIN_DISTANCE,
  CLOUD_WIDTH,
} from "./scale.ts";

const CLOUD_GROUP_COUNT = 11;
const MIN_CLOUDS_PER_GROUP = 18;
const MAX_CLOUDS_PER_GROUP = 28;
const CLOUD_DRIFT_SPEED = 0.0017;
const CLOUD_RESPAWN_THRESHOLD = 23;

/** Ennyi másodperc alatt úszik be egy pótlásként megjelenő csoport. */
const APPEAR_SECONDS = 4;

// A felhők csak a kép közepe körül léteznek. Szögtávolságok onnan mérve (rad);
// a képernyő sarka legfeljebb 0,485 radiánra van, mert a látómező 16:9 fölött nem
// szélesedik (camera.ts). Egy csoport a felhőivel és az árnyékaival kb. 0,16 radiánt nyúlik ki.
/** Ennél messzebb kerülve egy csoport a terület túloldalára kerül át. */
const REGION_EXIT = 0.79;
/** Ebben a sávban, ahol a felhők már átlátszók, lépnek be az áthelyezett csoportok. */
const REGION_ENTRY = { min: 0.67, max: 0.73 };
/**
 * The clouds fade out in this band (rad). The tilted camera sees farther ahead than the
 * region, so without it whole groups would appear and disappear on the screen.
 */
const REGION_FADE = { min: 0.42, max: 0.6 };

const vertexShader = `
  ${SUN_SHADER}
  varying vec2 vUv;
  // The light of the Sun; a cloud is small, so its corners are enough.
  varying vec3 vLight;

  void main() {
    vUv = uv;
    vLight = sunlight(normalize((modelMatrix * vec4(position, 1.0)).xyz));

    gl_Position = projectionMatrix
      * modelViewMatrix
      * vec4(position, 1.0);
  }
`;

const fragmentShader = `
  uniform float uTime;
  uniform float uSeed;
  uniform float uOpacity;

  varying vec2 vUv;
  varying vec3 vLight;

  // Véletlenszerű zaj.
  float random(vec2 st) {
    return fract(
      sin(dot(st.xy, vec2(12.9898, 78.233)) + uSeed)
      * 43758.5453123
    );
  }

  // Folytonos 2D zaj.
  float noise(vec2 st) {
    vec2 i = floor(st);
    vec2 f = fract(st);

    f = f * f * (3.0 - 2.0 * f);

    float a = random(i);
    float b = random(i + vec2(1.0, 0.0));
    float c = random(i + vec2(0.0, 1.0));
    float d = random(i + vec2(1.0, 1.0));

    return mix(
      mix(a, b, f.x),
      mix(c, d, f.x),
      f.y
    );
  }

  // Több zajréteg kombinálása.
  float fbm(vec2 st) {
    float value = 0.0;
    float amplitude = 0.5;

    for (int i = 0; i < 5; i++) {
      value += amplitude * noise(st);
      st *= 2.0;
      amplitude *= 0.5;
    }

    return value;
  }

  void main() {
    vec2 uv = vUv;

    // A felhő középpontjához viszonyított koordináták.
    vec2 centered = (uv - 0.5) * vec2(2.0, 2.7);

    // Lassú, folyamatos mozgás.
    vec2 movingUv = uv * 4.0
      + vec2(uTime * 0.018, uTime * 0.008);

    // Nagyobb és kisebb részletekből álló zaj.
    float largeNoise = fbm(movingUv + uSeed);
    float detailNoise = fbm(movingUv * 2.8 + 5.0);

    // A zaj módosítja a felhő körvonalát.
    float distortion = (largeNoise - 0.5) * 0.65
      + (detailNoise - 0.5) * 0.2;

    float distanceFromCenter = length(centered);

    float shape = 0.82 + distortion;

    // Puha, szabálytalan sziluett.
    float density = 1.0 - smoothstep(
      shape - 0.12,
      shape + 0.12,
      distanceFromCenter
    );

    // A felhő belsejében is legyenek változatok.
    float innerDetail = fbm(movingUv * 5.0 + 10.0);
    density *= smoothstep(0.15, 0.65, innerDetail + 0.35);

    float alpha = density * 0.78 * uOpacity;

    if (alpha < 0.015) {
      discard;
    }

        // Változatos, enyhén kékes-szürkés felhőszínek.
    vec3 lightColor = vec3(1.0, 1.0, 1.0);
    vec3 shadowColor = vec3(0.55, 0.65, 0.78);
    vec3 middleColor = vec3(0.82, 0.88, 0.95);

    // A zaj alapján változik a felhő színe.
    float colorVariation = largeNoise * 0.65
    + detailNoise * 0.35;

    vec3 cloudColor = mix(
    shadowColor,
    lightColor,
    smoothstep(0.2, 0.85, colorVariation)
    );

    // Finom kékes árnyalat.
    cloudColor = mix(
    middleColor,
    cloudColor,
    0.75
    );

    // These colours are sRGB, but the light is linear.
    cloudColor *= pow(vLight, vec3(1.0 / 2.2));

    gl_FragColor = vec4(cloudColor, alpha);
  }
`;

function randomGenerator(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export interface CloudSystem {
  clouds: Cloud[];
  mesh: THREE.Group;
  meshes: readonly THREE.Mesh[];
  update: (time: number, delta: number, center?: THREE.Vector3) => void;
}

/**
 * Létrehozza a felhőrendszert a kép közepe körül, és a jelenethez adja.
 *
 * @param scene a jelenet
 * @param radius a Föld sugara világegységben
 * @param altitude a felhők magassága a felszín felett
 * @param center a kép közepének kezdeti iránya a gömb közepétől
 * @param sunDirection the shared direction of the Sun; without it, it is day everywhere
 * @returns a felhők állapota, a gyökércsoport és a képkockánkénti `update()`,
 *   amelynek a kép közepének aktuális irányát kell átadni
 */
export function createClouds(
  scene: THREE.Scene,
  radius: number,
  altitude: number,
  center: THREE.Vector3,
  sunDirection: Readonly<THREE.Vector3> = new THREE.Vector3(),
): CloudSystem {
  const random = randomGenerator(34);

  const clouds: Cloud[] = [];
  const cloudMeshes: THREE.Mesh[] = [];
  const mesh = new THREE.Group();
  const cloudGroups: THREE.Group[] = [];

  const geometry = new THREE.PlaneGeometry(1, 1);

  const normal = new THREE.Vector3(0, 0, 1);
  const rotationAxis = new THREE.Vector3(0.3, 1, 0.2).normalize();
  const cloudRotation = new THREE.Quaternion();

  const cloudRadius = radius + altitude;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  let deletedCloudCount = 0;

  /** A kép közepének iránya; e körül vannak a felhők. */
  const view = center.clone().normalize();
  const between = ({ min, max }: { min: number; max: number }) =>
    min + random() * (max - min);

  /**
   * A kép közepétől adott távolságra és irányban lévő pont.
   *
   * @param distance szögtávolság radiánban
   * @param bearing irány radiánban, a `bearingOf()`-fal azonos rendszerben
   * @returns új egységvektor
   */
  function aroundView(distance: number, bearing: number): THREE.Vector3 {
    return new THREE.Vector3(
      Math.sin(distance) * Math.cos(bearing),
      Math.sin(distance) * Math.sin(bearing),
      Math.cos(distance),
    ).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(normal, view));
  }

  /** Egy hely iránya a kép közepéből nézve, radiánban. */
  function bearingOf(position: THREE.Vector3): number {
    const local = position
      .clone()
      .applyQuaternion(
        new THREE.Quaternion().setFromUnitVectors(normal, view).invert(),
      );
    return Math.atan2(local.y, local.x);
  }

  // Egy teljes felhőcsoport létrehozása a megadott kezdeti átlátszatlansággal.
  function createCloudGroup(groupDirection: THREE.Vector3, opacity = 1) {
    const cloudGroup = new THREE.Group();

    // A csoport középpontja a gömb felszínére kerül.
    cloudGroup.position.copy(groupDirection).multiplyScalar(cloudRadius);

    // A csoport helyi Z tengelye a gömb középpontjától kifelé mutat.
    cloudGroup.quaternion.setFromUnitVectors(normal, groupDirection);

    mesh.add(cloudGroup);
    cloudGroups.push(cloudGroup);

    const tangent = new THREE.Vector3().crossVectors(
      groupDirection,
      new THREE.Vector3(0, 1, 0),
    );

    if (tangent.lengthSq() < 0.0001) {
      tangent.set(1, 0, 0);
    }

    tangent.normalize();

    const bitangent = new THREE.Vector3()
      .crossVectors(groupDirection, tangent)
      .normalize();

    const cloudCount =
      MIN_CLOUDS_PER_GROUP +
      Math.floor(random() * (MAX_CLOUDS_PER_GROUP - MIN_CLOUDS_PER_GROUP + 1));

    const MAX_ATTEMPTS = 30;

    const groupDirections: THREE.Vector3[] = [];

    for (let i = 0; i < cloudCount; i++) {
      let direction: THREE.Vector3 | null = null;
      let offsetX = 0;
      let offsetY = 0;

      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        const angle = random() * Math.PI * 2;
        const distance = Math.pow(random(), 1.3) * CLOUD_GROUP_SPREAD;

        const irregularityX = 0.65 + random() * 0.7;
        const irregularityY = 0.65 + random() * 0.7;

        const candidateOffsetX = Math.cos(angle) * distance * irregularityX;

        const candidateOffsetY = Math.sin(angle) * distance * irregularityY;

        const candidate = groupDirection
          .clone()
          .addScaledVector(tangent, candidateOffsetX / radius)
          .addScaledVector(bitangent, candidateOffsetY / radius)
          .normalize();

        const hasEnoughSpace = groupDirections.every(
          (existing) =>
            existing.distanceTo(candidate) >= CLOUD_MIN_DISTANCE / radius,
        );

        if (hasEnoughSpace) {
          direction = candidate;
          offsetX = candidateOffsetX;
          offsetY = candidateOffsetY;
          break;
        }
      }

      if (!direction) {
        direction = groupDirection.clone();
      }

      groupDirections.push(direction);

      const width = between(CLOUD_WIDTH);
      const height = between(CLOUD_HEIGHT);

      const material = new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          uTime: { value: random() * 100 },
          uSeed: { value: random() * 100 },
          uOpacity: { value: opacity },
          sunDirection: { value: sunDirection },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      const cloudMesh = new THREE.Mesh(geometry, material);

      // A felhő a csoport saját koordinátarendszerében helyezkedik el.
      cloudMesh.position.set(
        (offsetX * cloudRadius) / radius,
        (offsetY * cloudRadius) / radius,
        0,
      );

      cloudMesh.scale.set(width, height, 1);
      cloudMesh.renderOrder = 2;

      cloudGroup.add(cloudMesh);

      cloudMeshes.push(cloudMesh);

      clouds.push({
        position: direction.clone(),
        velocity: new THREE.Vector3(),
        visible: true,
        drifting: false,
        opacity,
      });
    }
  }

  // A kezdeti csoportok egyenletesen, spirálban töltik ki a területet.
  const layoutBearing = random() * Math.PI * 2;
  for (let groupIndex = 0; groupIndex < CLOUD_GROUP_COUNT; groupIndex++) {
    const share = (groupIndex + 0.5) / CLOUD_GROUP_COUNT;
    createCloudGroup(
      aroundView(
        Math.acos(1 - share * (1 - Math.cos(REGION_ENTRY.max))),
        layoutBearing + goldenAngle * groupIndex,
      ),
    );
  }

  /**
   * A területről kilépett csoportokat a terület túloldalára helyezi át, a
   * képernyőn kívülre. Így repülés közben elölről mindig érkeznek felhők, és a
   * bolygó többi részén nem kell felhőket tárolni és számolni.
   */
  function recycleGroups() {
    const limit = Math.cos(REGION_EXIT);
    for (let i = cloudGroups.length - 1; i >= 0; i--) {
      const cloudGroup = cloudGroups[i];
      const direction = cloudGroup.position.clone().normalize();
      if (direction.dot(view) >= limit) continue;

      // A teljesen eloszlott csoportra már nincs szükség.
      if (cloudGroup.children.length === 0) {
        mesh.remove(cloudGroup);
        cloudGroups.splice(i, 1);
        continue;
      }

      const target = aroundView(
        between(REGION_ENTRY),
        bearingOf(direction) + Math.PI + between({ min: -1.2, max: 1.2 }),
      );
      cloudGroup.position.copy(target).multiplyScalar(cloudRadius);
      cloudGroup.quaternion.premultiply(
        new THREE.Quaternion().setFromUnitVectors(direction, target),
      );
    }
  }

  // Új felhőcsoport létrehozása 23 törölt mesh után.
  function checkCloudRespawn() {
    if (deletedCloudCount < CLOUD_RESPAWN_THRESHOLD) {
      return;
    }

    deletedCloudCount -= CLOUD_RESPAWN_THRESHOLD;

    createCloudGroup(
      aroundView(between(REGION_ENTRY), random() * Math.PI * 2),
      0,
    );
  }

  scene.add(mesh);

  return {
    clouds,
    mesh,
    meshes: cloudMeshes,

    update(time: number, delta: number, center = view) {
      view.copy(center).normalize();

      cloudRotation.setFromAxisAngle(rotationAxis, CLOUD_DRIFT_SPEED * delta);

      // Minden meglévő csoport azonos forgatást kap.
      cloudGroups.forEach((cloudGroup) => {
        // A csoport középpontját is elforgatjuk a gömb körül.
        cloudGroup.position.applyQuaternion(cloudRotation);

        // A csoport saját orientációját is elforgatjuk.
        cloudGroup.quaternion.premultiply(cloudRotation);
      });
      recycleGroups();
      mesh.updateMatrixWorld(true);

      clouds.forEach((cloud, index) => {
        // A már törölt felhőket kihagyjuk.
        if (!cloud.visible) {
          return;
        }

        const cloudMesh = cloudMeshes[index];
        const material = cloudMesh.material as THREE.ShaderMaterial;

        material.uniforms.uTime.value = time;

        if (!cloud.drifting) {
          // A csoporttal együtt mozgó felhő világpozíciója.
          cloudMesh.getWorldPosition(cloud.position);
          cloud.position.normalize();
          cloud.opacity = Math.min(1, cloud.opacity + delta / APPEAR_SECONDS);
        } else {
          // A felhő leválasztása a csoportjáról.
          if (cloudMesh.parent !== mesh) {
            mesh.attach(cloudMesh);
          }

          // Sodródás a gömb felszínén.
          cloud.position
            .addScaledVector(cloud.velocity, delta / cloudRadius)
            .normalize();

          cloud.velocity.addScaledVector(
            cloud.position,
            -cloud.velocity.dot(cloud.position),
          );

          // Fokozatos lassulás.
          cloud.velocity.multiplyScalar(Math.exp(-0.8 * delta));

          // Fokozatos áttetszővé válás.
          cloud.opacity = Math.max(0, cloud.opacity - delta * 0.85);

          cloudMesh.position.copy(cloud.position).multiplyScalar(cloudRadius);

          cloudMesh.rotateZ(delta * 0.5);

          material.uniforms.uOpacity.value = cloud.opacity;

          // A felhő tényleges törlése.
          if (cloud.opacity <= 0.02) {
            cloud.visible = false;

            cloudMesh.parent?.remove(cloudMesh);

            material.dispose();

            // A törölt felhők számlálójának növelése.
            deletedCloudCount++;

            // Ellenőrizzük, szükséges-e új csoport.
            checkCloudRespawn();
          }
        }

        // Only the drawn opacity fades at the edge; the shadow copies it from here.
        material.uniforms.uOpacity.value =
          cloud.opacity *
          (1 -
            THREE.MathUtils.smoothstep(
              cloud.position.angleTo(view),
              REGION_FADE.min,
              REGION_FADE.max,
            ));
      });
    },
  };
}
