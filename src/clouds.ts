import * as THREE from "three";
import type { Cloud } from "./flight.ts";

const CLOUD_GROUP_COUNT = 120;
const MIN_CLOUDS_PER_GROUP = 18;
const MAX_CLOUDS_PER_GROUP = 28;
const CLOUD_DRIFT_SPEED = 0.005;

const vertexShader = `
  varying vec2 vUv;

  void main() {
    vUv = uv;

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
  update: (time: number, delta: number) => void;
}

export function createClouds(
  scene: THREE.Scene,
  radius: number,
  altitude: number,
): CloudSystem {
  const random = randomGenerator(34);

  const clouds: Cloud[] = [];
  const mesh = new THREE.Group();

  const geometry = new THREE.PlaneGeometry(1, 1);

  const normal = new THREE.Vector3(0, 0, 1);
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  // A felhőzet közös forgási tengelye.
  const rotationAxis = new THREE.Vector3(0.3, 1, 0.2).normalize();

  // A képkockánkénti forgatáshoz használt kvaternió.
  const cloudRotation = new THREE.Quaternion();

  // Felhőcsoportok létrehozása.
  // Fibonacci-gömbelosztás.
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  // Véletlenszerű forgatás, hogy az eloszlás ne mindig ugyanonnan induljon.
  const distributionRotation = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(
      random() * Math.PI * 2,
      random() * Math.PI * 2,
      random() * Math.PI * 2,
    ),
  );

  // Felhőcsoportok létrehozása.
  for (let groupIndex = 0; groupIndex < CLOUD_GROUP_COUNT; groupIndex++) {
    // Egyenletes pontelosztás a gömb felszínén.
    const y = 1 - 2 * ((groupIndex + 0.5) / CLOUD_GROUP_COUNT);

    const horizontalRadius = Math.sqrt(1 - y * y);
    const theta = goldenAngle * groupIndex;

    const groupDirection = new THREE.Vector3(
      horizontalRadius * Math.cos(theta),
      y,
      horizontalRadius * Math.sin(theta),
    )
      .applyQuaternion(distributionRotation)
      .normalize();

    // A csoport helyi koordinátarendszere.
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

    // A csoporthoz tartozó kisebb felhők.

    // Véletlenszerű irány.
    // A csoporthoz tartozó kisebb felhők.
    const MIN_DISTANCE = 0.045;
    const MAX_ATTEMPTS = 30;

    const groupDirections: THREE.Vector3[] = [];

    for (let i = 0; i < cloudCount; i++) {
      let direction: THREE.Vector3 | null = null;

      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        const angle = random() * Math.PI * 2;
        const distance = Math.pow(random(), 1.3) * 0.4;

        const irregularityX = 0.65 + random() * 0.7;
        const irregularityY = 0.65 + random() * 0.7;

        const offsetX = Math.cos(angle) * distance * irregularityX;
        const offsetY = Math.sin(angle) * distance * irregularityY;

        const candidate = groupDirection
          .clone()
          .addScaledVector(tangent, offsetX / radius)
          .addScaledVector(bitangent, offsetY / radius)
          .normalize();

        const hasEnoughSpace = groupDirections.every(
          (existing) => existing.distanceTo(candidate) >= MIN_DISTANCE / radius,
        );

        if (hasEnoughSpace) {
          direction = candidate;
          break;
        }
      }

      if (!direction) {
        direction = groupDirection.clone();
      }

      groupDirections.push(direction);

      // Innen folytatódik a meglévő mesh-létrehozás.

      position.copy(direction).multiplyScalar(radius + altitude);

      quaternion.setFromUnitVectors(normal, direction);

      // Kisebb, változatos méretű felhők.
      const width = (0.22 + random() * 0.22) * 1.8;
      const height = (0.18 + random() * 0.28) * 1.8;

      const material = new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          uTime: { value: random() * 100 },
          uSeed: { value: random() * 100 },
          uOpacity: { value: 1.0 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      const cloudMesh = new THREE.Mesh(geometry, material);

      cloudMesh.position.copy(position);
      cloudMesh.quaternion.copy(quaternion);
      cloudMesh.scale.set(width, height, 1);

      cloudMesh.renderOrder = 2;

      mesh.add(cloudMesh);

      clouds.push({
        position: direction.clone(),
        velocity: new THREE.Vector3(),
        visible: true,
        drifting: false,
        opacity: 1,
      });
    }
  }

  scene.add(mesh);

  return {
    clouds,
    mesh,

    update(time: number, delta: number) {
      const cloudRadius = radius + altitude;

      // A teljes felhőzet nagyon lassú, folyamatos forgatása.
      cloudRotation.setFromAxisAngle(rotationAxis, CLOUD_DRIFT_SPEED * delta);

      clouds.forEach((cloud, index) => {
        const cloudMesh = mesh.children[index] as THREE.Mesh;
        const material = cloudMesh.material as THREE.ShaderMaterial;

        material.uniforms.uTime.value = time;

        // A még nem eltalált felhők együtt mozognak.
        if (!cloud.drifting) {
          cloud.position.applyQuaternion(cloudRotation).normalize();

          // A felhő új pozíciója.
          cloudMesh.position.copy(cloud.position).multiplyScalar(cloudRadius);

          // A felhő tájolása is követi a forgást.
          cloudMesh.quaternion.premultiply(cloudRotation);
        }

        if (cloud.drifting) {
          // A felhő sodródása a gömb felszínén.
          cloud.position
            .addScaledVector(cloud.velocity, delta / cloudRadius)
            .normalize();

          // A sebesség maradjon a gömb érintősíkjában.
          cloud.velocity.addScaledVector(
            cloud.position,
            -cloud.velocity.dot(cloud.position),
          );

          // Fokozatos lassulás.
          cloud.velocity.multiplyScalar(Math.exp(-0.8 * delta));

          // Fokozatos áttetszővé válás.
          cloud.opacity = Math.max(0, cloud.opacity - delta * 0.85);

          // A mesh követi a felhő új pozícióját.
          cloudMesh.position.copy(cloud.position).multiplyScalar(cloudRadius);

          // A felhő lassú forgatása sodródás közben.
          cloudMesh.rotateZ(delta * 0.5);

          // Ha már eléggé áttetsző, eltüntetjük.
          if (cloud.opacity <= 0.02) {
            cloud.visible = false;
            cloudMesh.visible = false;
          }
        }

        material.uniforms.uOpacity.value = cloud.opacity;
      });
    },
  };
}
