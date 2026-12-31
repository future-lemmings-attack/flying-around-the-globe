import * as THREE from "three";
import {
  PUFF_CONTACT_RADIUS,
  PUFF_DISPERSE_SPEED,
  PUFF_END_SIZE,
  PUFF_SPACING,
  PUFF_START_SIZE,
} from "./scale.ts";

// Rózsaszín füst: fix méretű, körkörösen újrahasznált készlet, amely egyetlen
// rajzolási hívással jelenik meg.

/** Az egyszerre élő pamacsok legnagyobb száma. */
export const MAX_PUFFS = 480;
/** Egy érintetlen pamacs élettartama másodpercben. */
export const PUFF_LIFETIME = 6;
/** Ennyi ideig nem reagál a gépre, különben az azonnal szétfújná (s). */
const FRESH_TIME = 1;
/** Az érintett pamacs eltűnésének ideje (s). */
const DISPERSE_TIME = 0.6;
const MAX_OPACITY = 0.8;
const FADE_IN_TIME = 0.12;

const vertexShader = /* glsl */ `
  attribute float aOpacity;
  attribute float aSeed;
  varying vec2 vPoint;
  varying float vOpacity;
  varying float vSeed;
  void main() {
    vPoint = uv * 2.0 - 1.0;
    vOpacity = aOpacity;
    vSeed = aSeed;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix
      * vec4(position, 1.0);
  }
`;

// A hullámos perem és a belső foltok adják a felhőszerű formát, textúra nélkül.
const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uLight;
  varying vec2 vPoint;
  varying float vOpacity;
  varying float vSeed;
  void main() {
    float angle = atan(vPoint.y, vPoint.x);
    float edge = 0.82 + 0.1 * sin(angle * 3.0 + vSeed)
      + 0.07 * sin(angle * 5.0 - vSeed * 1.7);
    float alpha = 1.0 - smoothstep(edge * 0.35, edge, length(vPoint));
    float light = 0.5 + 0.25 * sin(vPoint.x * 4.0 + vSeed)
      + 0.25 * sin(vPoint.y * 5.0 - vSeed);
    vec3 color = mix(uColor, vec3(1.0), light * 0.35) * uLight;
    gl_FragColor = vec4(color, alpha * vOpacity);
    #include <colorspace_fragment>
  }
`;

/**
 * A füst létrehozása és hozzáadása a jelenethez, kikapcsolt állapotban.
 *
 * @param light a fény színe; a hívó módosíthatja, a füst követi
 * @returns `toggle()`: be- vagy kikapcsol, és az új állapotot adja vissza;
 *   `update()`: képkockánként léptet; `mesh.count`: az élő pamacsok száma
 */
export function createSmoke(
  scene: THREE.Scene,
  light: Readonly<THREE.Color> = new THREE.Color(1, 1, 1),
) {
  const color = new THREE.Color(0xff6fb5);
  const geometry = new THREE.PlaneGeometry(1, 1);
  const opacities = new THREE.InstancedBufferAttribute(
    new Float32Array(MAX_PUFFS),
    1,
  ).setUsage(THREE.DynamicDrawUsage);
  const seeds = new THREE.InstancedBufferAttribute(
    new Float32Array(MAX_PUFFS),
    1,
  ).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("aOpacity", opacities);
  geometry.setAttribute("aSeed", seeds);
  const mesh = new THREE.InstancedMesh(
    geometry,
    new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { uColor: { value: color }, uLight: { value: light } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    MAX_PUFFS,
  );
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.count = 0;
  mesh.visible = false;
  scene.add(mesh);

  // A készlet minden objektuma itt, egyszer jön létre.
  const puffs = Array.from({ length: MAX_PUFFS }, (_, i) => ({
    alive: false,
    age: 0,
    /** Az érintés óta eltelt idő (s); −1, ha érintetlen. */
    dispersed: -1,
    seed: (i * 2.4) % (Math.PI * 2),
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    // A lap tengelyei: a felszínnel párhuzamos, így a kamera felé néz.
    tangent: new THREE.Vector3(),
    bitangent: new THREE.Vector3(),
    normal: new THREE.Vector3(),
  }));
  const matrix = new THREE.Matrix4();
  const last = new THREE.Vector3();
  const point = new THREE.Vector3();
  const travel = new THREE.Vector3();
  let hasLast = false;
  let untilNext = 0;
  let cursor = 0;

  /** Új pamacs a soron következő, vagyis legrégebben kiosztott helyre. */
  function emit(position: THREE.Vector3) {
    const puff = puffs[cursor];
    cursor = (cursor + 1) % MAX_PUFFS;
    puff.alive = true;
    puff.age = 0;
    puff.dispersed = -1;
    puff.position.copy(position);
    puff.velocity.set(0, 0, 0);
    puff.normal.copy(position).normalize();
    // Bármelyik, a normálissal nem párhuzamos tengelyből képezhető érintő.
    puff.tangent.set(0, 0, 0);
    if (Math.abs(puff.normal.y) < 0.9) puff.tangent.y = 1;
    else puff.tangent.x = 1;
    puff.tangent
      .cross(puff.normal)
      .normalize()
      .applyAxisAngle(puff.normal, puff.seed);
    puff.bitangent.crossVectors(puff.normal, puff.tangent);
  }

  const smoke = {
    mesh,
    color,
    enabled: false,

    toggle(): boolean {
      smoke.enabled = !smoke.enabled;
      // Bekapcsoláskor az új helyről indul, nem köti össze a régivel.
      hasLast = false;
      return smoke.enabled;
    },

    /**
     * @param tail a kibocsátás helye (a gép farka)
     * @param planePosition a gép közepe, az érintés vizsgálatához
     * @param delta eltelt idő másodpercben
     */
    update(
      tail: THREE.Vector3,
      planePosition: THREE.Vector3,
      delta: number,
    ): void {
      for (const puff of puffs) {
        if (!puff.alive) continue;
        puff.age += delta;
        if (puff.dispersed >= 0) {
          puff.dispersed += delta;
          puff.position.addScaledVector(puff.velocity, delta);
        } else if (
          puff.age > FRESH_TIME &&
          puff.position.distanceToSquared(planePosition) <
            PUFF_CONTACT_RADIUS ** 2
        ) {
          puff.dispersed = 0;
          puff.velocity
            .subVectors(puff.position, planePosition)
            .normalize()
            .multiplyScalar(PUFF_DISPERSE_SPEED);
        }
        puff.alive = puff.age < PUFF_LIFETIME && puff.dispersed < DISPERSE_TIME;
      }

      if (smoke.enabled) {
        if (!hasLast) {
          last.copy(tail);
          untilNext = 0;
          hasLast = true;
        }
        // Megtett út szerint bocsát ki, ezért a köz minden képkockasebességnél
        // és repülési sebességnél egyforma.
        travel.subVectors(tail, last);
        const distance = travel.length();
        while (untilNext <= distance) {
          point.copy(last);
          if (distance > 0) point.addScaledVector(travel, untilNext / distance);
          emit(point);
          untilNext += PUFF_SPACING;
        }
        untilNext -= distance;
        last.copy(tail);
      }

      // Csak az élő pamacsok kerülnek, hézag nélkül, a GPU-ra.
      let count = 0;
      for (const puff of puffs) {
        if (!puff.alive) continue;
        const life = puff.age / PUFF_LIFETIME;
        const spread = Math.max(0, puff.dispersed) / DISPERSE_TIME;
        const size =
          (PUFF_START_SIZE +
            (PUFF_END_SIZE - PUFF_START_SIZE) * Math.sqrt(life)) *
          (1 + spread * 0.6);
        matrix
          .makeBasis(puff.tangent, puff.bitangent, puff.normal)
          .scale(point.set(size, size, 1))
          .setPosition(puff.position)
          .toArray(mesh.instanceMatrix.array, count * 16);
        opacities.array[count] =
          MAX_OPACITY *
          Math.min(1, puff.age / FADE_IN_TIME) *
          (1 - life) *
          (1 - spread);
        seeds.array[count] = puff.seed;
        count++;
      }
      mesh.count = count;
      mesh.visible = count > 0;
      if (!count) return;
      for (const attribute of [mesh.instanceMatrix, opacities, seeds]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, count * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    },
  };
  return smoke;
}
