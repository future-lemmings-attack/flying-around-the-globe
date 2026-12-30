import * as THREE from "three";
import type { Cloud } from "./flight.ts";
import {
  AIRCRAFT_STENCIL_BIT,
  castConstantShadow,
  SHADOW_CONFIG,
  type ShadowCaster,
} from "./shadows.ts";

const SHADOW_OPACITY = 0.18;

export interface CloudShadowSystem {
  update: () => void;
  dispose: () => void;
}

/**
 * Létrehozza és frissíti a felhők felszín fölé helyezett árnyékait.
 *
 * @param scene az árnyékokat tartalmazó jelenet
 * @param clouds a felhők logikai állapota
 * @param cloudMeshes a felhők állapotával azonos sorrendű mesh-ek
 * @param surfaceRadius a felszín sugara a megadott, nem módosítható egységvektor irányában
 * @param castShadow the light: castShadow() of dayNight.ts, or a constant day
 * @returns az árnyékokat frissítő és felszabadító rendszer
 */
export function createCloudShadows(
  scene: THREE.Scene,
  clouds: Cloud[],
  cloudMeshes: readonly THREE.Mesh[],
  surfaceRadius: (direction: THREE.Vector3) => number,
  castShadow: ShadowCaster = castConstantShadow,
): CloudShadowSystem {
  const shadowGroup = new THREE.Group();
  scene.add(shadowGroup);

  const shadowsByCloudMesh = new Map<THREE.Mesh, THREE.Mesh>();
  const freeShadowMeshes: THREE.Mesh[] = [];

  const worldPosition = new THREE.Vector3();
  const worldNormal = new THREE.Vector3();
  const shadowDirection = new THREE.Vector3();
  const worldQuaternion = new THREE.Quaternion();
  const worldScale = new THREE.Vector3();
  const shadowOffset = new THREE.Vector3();

  function createShadow(cloudMesh: THREE.Mesh): THREE.Mesh {
    const sourceMaterial = cloudMesh.material as THREE.ShaderMaterial;

    const material = sourceMaterial.clone();

    // A körvonal lágyítása.
    material.fragmentShader = material.fragmentShader.replace(
      /shape - 0\.12,\s*shape \+ 0\.12/,
      "shape - 0.22, shape + 0.22",
    );

    // A felhő színeinek lecserélése árnyékszínre.
    material.fragmentShader = material.fragmentShader.replace(
      /\/\/ Változatos, enyhén kékes-szürkés felhőszínek\.[\s\S]*?gl_FragColor = vec4\(cloudColor, alpha\);/,
      `
        vec3 shadowColor = vec3(0.13, 0.16, 0.20);
        gl_FragColor = vec4(shadowColor, alpha * ${SHADOW_OPACITY.toFixed(2)});
      `,
    );

    material.depthWrite = false;
    material.depthTest = true;
    material.transparent = true;
    material.side = THREE.DoubleSide;
    // A bedőlt szárny az árnyék síkja alá kerülhet: a repülő törzsének
    // jelölt képpontjait kihagyjuk, a stencil puffert nem írjuk.
    material.stencilWrite = true; // a stencil-vizsgálat bekapcsolása
    material.stencilWriteMask = 0;
    material.stencilFunc = THREE.NotEqualStencilFunc;
    material.stencilRef = AIRCRAFT_STENCIL_BIT;
    material.stencilFuncMask = AIRCRAFT_STENCIL_BIT;

    const shadow = new THREE.Mesh(cloudMesh.geometry.clone(), material);

    shadow.renderOrder = 1;
    shadowGroup.add(shadow);

    return shadow;
  }

  /** Leválasztja a már aktív felhőhöz nem tartozó árnyékokat, hogy újrahasználhatók legyenek. */
  function releaseRetiredShadows() {
    const activeMeshes = new Set(cloudMeshes);
    for (const [cloudMesh, shadow] of shadowsByCloudMesh) {
      if (!activeMeshes.has(cloudMesh)) {
        shadowsByCloudMesh.delete(cloudMesh);
        shadowGroup.remove(shadow);
        freeShadowMeshes.push(shadow);
      }
    }
  }

  function update() {
    if (clouds.length !== cloudMeshes.length) {
      throw new Error("A felhők és a mesh-ek száma nem egyezik.");
    }
    releaseRetiredShadows();

    for (let i = 0; i < clouds.length; i++) {
      const cloud = clouds[i];
      const cloudMesh = cloudMeshes[i];
      let shadowMesh = shadowsByCloudMesh.get(cloudMesh);
      if (!shadowMesh) {
        shadowMesh = freeShadowMeshes.pop();
        if (shadowMesh) {
          shadowGroup.add(shadowMesh);
        } else {
          shadowMesh = createShadow(cloudMesh);
        }
        shadowsByCloudMesh.set(cloudMesh, shadowMesh);
      }

      if (!cloud.visible) {
        shadowMesh.visible = false;
        continue;
      }

      // A felhő aktuális világkoordinátáinak lekérése.
      cloudMesh.updateWorldMatrix(true, false);

      cloudMesh.getWorldPosition(worldPosition);
      cloudMesh.getWorldQuaternion(worldQuaternion);
      cloudMesh.getWorldScale(worldScale);

      // A felhőből a Föld közepe felé mutató irány.
      worldNormal.copy(worldPosition).normalize();

      const surfaceNormalRadius = surfaceRadius(worldNormal);
      if (!Number.isFinite(surfaceNormalRadius) || surfaceNormalRadius <= 0) {
        throw new Error(
          "A felszínsugárnak pozitív, véges számnak kell lennie.",
        );
      }
      const height = Math.max(worldPosition.length() - surfaceNormalRadius, 0);
      if (!Number.isFinite(height) || height <= 0) {
        throw new Error(
          "Az objektummagasságnak pozitív, véges számnak kell lennie.",
        );
      }
      const strength = castShadow(worldPosition, height, shadowOffset);
      shadowDirection.copy(worldPosition).add(shadowOffset).normalize();
      const radius = surfaceRadius(shadowDirection);
      if (!Number.isFinite(radius) || radius <= 0) {
        throw new Error(
          "A felszínsugárnak pozitív, véges számnak kell lennie.",
        );
      }
      shadowMesh.position
        .copy(shadowDirection)
        .multiplyScalar(radius + SHADOW_CONFIG.surfaceOffset);

      // Az árnyék követi a felhő méretét és tájolását.
      shadowMesh.quaternion.copy(worldQuaternion);
      shadowMesh.scale.copy(worldScale);

      shadowMesh.visible = strength > 0;

      // A felhő shaderének idő- és zajértékeit is átvesszük.
      const sourceMaterial = cloudMesh.material as THREE.ShaderMaterial;

      const shadowMaterial = shadowMesh.material as THREE.ShaderMaterial;

      shadowMaterial.uniforms.uTime.value = sourceMaterial.uniforms.uTime.value;

      shadowMaterial.uniforms.uSeed.value = sourceMaterial.uniforms.uSeed.value;

      shadowMaterial.uniforms.uOpacity.value =
        sourceMaterial.uniforms.uOpacity.value * strength;
    }
  }

  function dispose() {
    for (const shadow of [
      ...shadowsByCloudMesh.values(),
      ...freeShadowMeshes,
    ]) {
      shadow.geometry.dispose();
      (shadow.material as THREE.Material).dispose();
    }

    shadowsByCloudMesh.clear();
    freeShadowMeshes.length = 0;
    scene.remove(shadowGroup);
  }

  return {
    update,
    dispose,
  };
}
