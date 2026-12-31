import * as THREE from "three";
import { SHADOW_ALTITUDE } from "./scale.ts";

/** Stencil bit reserved for the visible aircraft body. */
export const AIRCRAFT_STENCIL_BIT = 1;

/** Stencil bit marking pixels already shaded by the aircraft shadow. */
const AIRCRAFT_SHADOW_STENCIL_BIT = 2;

/** Default shadow direction and surface placement configuration. */
export const SHADOW_CONFIG = Object.freeze({
  azimuthDegrees: 45,
  zenithDegrees: 30,
  surfaceOffset: SHADOW_ALTITUDE,
});

export interface ShadowConfig {
  azimuthDegrees: number;
  zenithDegrees: number;
  surfaceOffset: number;
}

const SCRATCH_NORMAL = new THREE.Vector3();
const SCRATCH_WORLD_UP = new THREE.Vector3(0, 1, 0);
const SCRATCH_NORTH = new THREE.Vector3();
const SCRATCH_EAST = new THREE.Vector3();
const SCRATCH_OFFSET = new THREE.Vector3();
const SCRATCH_POSITION = new THREE.Vector3();
const SCRATCH_DIRECTION = new THREE.Vector3();
const SCRATCH_QUATERNION = new THREE.Quaternion();
const SCRATCH_SCALE = new THREE.Vector3();
const SCRATCH_Z_AXIS = new THREE.Vector3(0, 0, 1);

/**
 * Calculates a finite tangent-plane shadow offset from an object position,
 * height and configured azimuth/zenith angles.
 *
 * @param position world position of the object
 * @param height finite, positive height above the local surface
 * @param config shadow angles and surface placement; defaults to SHADOW_CONFIG
 * @returns tangent-plane offset vector in world units
 */
export function calculateShadowOffset(
  position: THREE.Vector3,
  height: number,
  config: ShadowConfig = SHADOW_CONFIG,
): THREE.Vector3 {
  const offset = new THREE.Vector3();
  calculateShadowOffsetInto(position, height, offset, config);
  return offset;
}

/**
 * Writes a shadow offset into a reusable target to avoid per-frame allocations.
 *
 * @param position world position of the object
 * @param height finite, positive height above the local surface
 * @param target vector that receives the calculated offset
 * @param config shadow angles and surface placement
 */
export function calculateShadowOffsetInto(
  position: THREE.Vector3,
  height: number,
  target: THREE.Vector3,
  config: ShadowConfig = SHADOW_CONFIG,
): THREE.Vector3 {
  if (!position.toArray().every(Number.isFinite)) {
    throw new Error("Az objektum pozíciójának végesnek kell lennie.");
  }
  if (!Number.isFinite(height) || height <= 0) {
    throw new Error(
      "Az objektummagasságnak pozitív, véges számnak kell lennie.",
    );
  }
  if (
    !Number.isFinite(config.azimuthDegrees) ||
    !Number.isFinite(config.zenithDegrees)
  ) {
    throw new Error("Az árnyék szögeinek végesnek kell lenniük.");
  }

  SCRATCH_NORMAL.copy(position).normalize();
  if (
    !SCRATCH_NORMAL.toArray().every(Number.isFinite) ||
    SCRATCH_NORMAL.lengthSq() === 0
  ) {
    throw new Error("Az árnyékpozíció nem lehet az origóban.");
  }
  SCRATCH_NORTH.copy(SCRATCH_WORLD_UP).addScaledVector(
    SCRATCH_NORMAL,
    -SCRATCH_WORLD_UP.dot(SCRATCH_NORMAL),
  );
  if (SCRATCH_NORTH.lengthSq() < 1e-10) {
    SCRATCH_NORTH.set(1, 0, 0)
      .addScaledVector(SCRATCH_NORMAL, -SCRATCH_NORMAL.x)
      .normalize();
  } else {
    SCRATCH_NORTH.normalize();
  }
  SCRATCH_EAST.crossVectors(SCRATCH_NORMAL, SCRATCH_NORTH).normalize();

  const azimuth = THREE.MathUtils.degToRad(config.azimuthDegrees);
  const zenith = THREE.MathUtils.degToRad(config.zenithDegrees);
  const distance = height * Math.tan(zenith);
  target
    .copy(SCRATCH_NORTH)
    .multiplyScalar(Math.cos(azimuth) * distance)
    .addScaledVector(SCRATCH_EAST, Math.sin(azimuth) * distance);
  if (!target.toArray().every(Number.isFinite)) {
    throw new Error("Az árnyékeltolás nem véges.");
  }
  return target;
}

/**
 * Tells where the shadow of an object falls.
 * Input: the place of the object, its positive height above the ground, and the vector that
 * receives the way from the object to its shadow, along the surface.
 * Returns the strength of the shadow, from 0 (invisible) to 1.
 */
export type ShadowCaster = (
  position: THREE.Vector3,
  height: number,
  target: THREE.Vector3,
) => number;

/** The shadows of a constant day: the same direction everywhere, from SHADOW_CONFIG. */
export const castConstantShadow: ShadowCaster = (position, height, target) => {
  calculateShadowOffsetInto(position, height, target);
  return 1;
};

/** Opacity of the shadow of the aircraft in full light. */
const AIRCRAFT_SHADOW_OPACITY = 0.22;

export interface SurfaceShadows {
  visibleCount: number;
  meshes: readonly THREE.Mesh[];
  update: () => void;
  updateMeshMapping: (meshList: readonly THREE.Mesh[]) => void;
  dispose: () => void;
}

export interface AircraftShadowSystem {
  mesh: THREE.Mesh;
  group: THREE.Object3D;
  excludedObjects: readonly THREE.Object3D[];
  meshCount: number;
  createdObjectCount: number;
  update: (
    maneuvers?: import("./maneuvers.ts").Maneuvers,
    bank?: number,
    maneuverModel?: THREE.Object3D,
  ) => void;
  dispose: () => void;
}

/** Creates one surface shadow system for one source mesh. */
export function createSurfaceShadows(
  scene: THREE.Scene,
  clouds: readonly { visible: boolean }[],
  cloudMeshes: readonly THREE.Mesh[],
  surfaceRadius: (direction: THREE.Vector3) => number,
): SurfaceShadows {
  if (clouds.length !== cloudMeshes.length) {
    throw new Error("A felhők és a mesh-ek száma nem egyezik.");
  }

  const group = new THREE.Group();
  scene.add(group);
  let currentCloudMeshes = [...cloudMeshes];
  const shadowsByCloud = new Map<THREE.Mesh, THREE.Mesh>();
  const freeShadows: THREE.Mesh[] = [];
  let count = 0;

  function createShadow(): THREE.Mesh {
    const geometry = new THREE.CircleGeometry(1, 32);
    const material = new THREE.MeshBasicMaterial({
      color: 0x222832,
      opacity: 0.18,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 1;
    group.add(mesh);
    return mesh;
  }

  /**
   * Updates each visible cloud shadow from the current mesh position and scale.
   */
  function update(): void {
    count = 0;
    for (let index = 0; index < clouds.length; index++) {
      const cloudMesh = currentCloudMeshes[index];
      let shadow = shadowsByCloud.get(cloudMesh);
      if (!shadow) {
        shadow = freeShadows.pop() ?? createShadow();
        group.add(shadow);
        shadowsByCloud.set(cloudMesh, shadow);
      }
      if (!clouds[index].visible) {
        shadow.visible = false;
        continue;
      }

      cloudMesh.updateWorldMatrix(true, false);
      const position = cloudMesh.getWorldPosition(SCRATCH_POSITION);
      const normal = SCRATCH_NORMAL.copy(position).normalize();
      if (!normal.toArray().every(Number.isFinite) || normal.lengthSq() === 0) {
        throw new Error("Az objektum pozíciója nem lehet az origó.");
      }
      const surfaceNormalRadius = surfaceRadius(normal);
      if (!Number.isFinite(surfaceNormalRadius) || surfaceNormalRadius <= 0) {
        throw new Error(
          "A felszínsugárnak pozitív, véges számnak kell lennie.",
        );
      }
      const height = Math.max(position.length() - surfaceNormalRadius, 0);
      if (!Number.isFinite(height) || height <= 0) {
        throw new Error(
          "Az objektummagasságnak pozitív, véges számnak kell lennie.",
        );
      }
      calculateShadowOffsetInto(position, height, SCRATCH_OFFSET);
      const direction = SCRATCH_DIRECTION.copy(position)
        .add(SCRATCH_OFFSET)
        .normalize();
      const radius = surfaceRadius(direction);
      if (!Number.isFinite(radius) || radius <= 0) {
        throw new Error(
          "A felszínsugárnak pozitív, véges számnak kell lennie.",
        );
      }
      shadow.position
        .copy(direction)
        .multiplyScalar(radius + SHADOW_CONFIG.surfaceOffset);
      shadow.quaternion.setFromUnitVectors(SCRATCH_Z_AXIS, normal);
      shadow.scale.set(cloudMesh.scale.x, cloudMesh.scale.y, cloudMesh.scale.z);
      shadow.visible = true;
      count++;
    }
  }

  /**
   * Rebinds cloud mesh instances after lifecycle respawn or recycling.
   *
   * @param meshList new ordered cloud mesh list
   */
  function updateMeshMapping(meshList: readonly THREE.Mesh[]): void {
    if (meshList.length !== clouds.length) {
      throw new Error("A felhők és a mesh-ek száma nem egyezik.");
    }
    currentCloudMeshes = [...meshList];
  }

  /**
   * Releases all shadow geometry and removes the shadow group from the scene.
   */
  function dispose(): void {
    for (const shadow of [...shadowsByCloud.values(), ...freeShadows]) {
      shadow.geometry.dispose();
      (shadow.material as THREE.Material).dispose();
    }
    shadowsByCloud.clear();
    freeShadows.length = 0;
    scene.remove(group);
  }

  return {
    get visibleCount() {
      return count;
    },
    get meshes() {
      return [...shadowsByCloud.values()];
    },
    update,
    updateMeshMapping,
    dispose,
  };
}

/**
 * Creates an aircraft silhouette shadow tied to a live aircraft transform.
 *
 * @param scene scene that receives the shadow group
 * @param aircraft aircraft group whose world transform is followed
 * @param surfaceRadius surface radius callback for a normalized world direction
 * @param excludedObjects parts of the aircraft without a shadow
 * @param castShadow the light: castShadow() of dayNight.ts, or a constant day
 * @returns shadow system that updates the shadow mesh
 */
export function createAircraftShadow(
  scene: THREE.Scene,
  aircraft: THREE.Object3D,
  surfaceRadius: (direction: THREE.Vector3) => number,
  excludedObjects: readonly THREE.Object3D[] = [],
  castShadow: ShadowCaster = castConstantShadow,
): AircraftShadowSystem {
  const aircraftClone = aircraft.clone(true);
  let mesh: THREE.Mesh | undefined;
  let foundMesh = false;
  const sourceObjects: THREE.Object3D[] = [];
  const cloneObjects: THREE.Object3D[] = [];
  aircraft.traverse((object) => sourceObjects.push(object));
  aircraftClone.traverse((object) => cloneObjects.push(object));
  const excludedObjectSet = new Set(excludedObjects);
  const shadowExcludedObjects: THREE.Object3D[] = [];
  for (let index = 0; index < sourceObjects.length; index++) {
    if (excludedObjectSet.has(sourceObjects[index]) && cloneObjects[index]) {
      cloneObjects[index].visible = false;
      shadowExcludedObjects.push(cloneObjects[index]);
    }
  }
  // A clear stencil passes; invert sets only the shadow bit after blending.
  aircraftClone.traverse((object) => {
    if (!foundMesh && object instanceof THREE.Mesh) {
      mesh = object;
      foundMesh = true;
    }
    if (object instanceof THREE.Mesh) {
      object.renderOrder = 1;
      object.material = new THREE.MeshBasicMaterial({
        color: 0x171a1f,
        transparent: true,
        opacity: AIRCRAFT_SHADOW_OPACITY,
        depthWrite: false,
        side: THREE.DoubleSide,
        stencilWrite: true,
        stencilWriteMask: AIRCRAFT_SHADOW_STENCIL_BIT,
        stencilFunc: THREE.EqualStencilFunc,
        stencilRef: 0,
        stencilFuncMask: AIRCRAFT_STENCIL_BIT | AIRCRAFT_SHADOW_STENCIL_BIT,
        stencilZPass: THREE.InvertStencilOp,
      });
    }
  });

  if (!foundMesh) {
    mesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.9, 32),
      new THREE.MeshBasicMaterial({
        color: 0x171a1f,
        transparent: true,
        opacity: AIRCRAFT_SHADOW_OPACITY,
        depthWrite: false,
        side: THREE.DoubleSide,
        stencilWrite: true,
        stencilWriteMask: AIRCRAFT_SHADOW_STENCIL_BIT,
        stencilFunc: THREE.EqualStencilFunc,
        stencilRef: 0,
        stencilFuncMask: AIRCRAFT_STENCIL_BIT | AIRCRAFT_SHADOW_STENCIL_BIT,
        stencilZPass: THREE.InvertStencilOp,
      }),
    );
    aircraftClone.add(mesh);
  }
  aircraftClone.visible = true;
  scene.add(aircraftClone);
  const materials: THREE.Material[] = [];
  aircraftClone.traverse((object) => {
    if (object instanceof THREE.Mesh)
      materials.push(object.material as THREE.Material);
  });
  if (!mesh) {
    throw new Error("Az árnyékmesh létrehozása nem sikerült.");
  }

  /**
   * Updates the dark aircraft shadow from the live world transform.
   */
  function update(
    maneuvers?: import("./maneuvers.ts").Maneuvers,
    _bank: number = 0,
    maneuverModel?: THREE.Object3D,
  ): void {
    void _bank;
    const modelIndex = maneuverModel
      ? sourceObjects.indexOf(maneuverModel)
      : -1;
    if (
      maneuverModel &&
      (modelIndex < 1 || maneuverModel.parent !== aircraft)
    ) {
      throw new Error(
        "A manővermodellnek a repülő közvetlen gyermekének kell lennie.",
      );
    }
    aircraft.updateWorldMatrix(true, true);
    for (let index = 1; index < sourceObjects.length; index++) {
      const sourceObject = sourceObjects[index];
      const cloneObject = cloneObjects[index];
      if (!cloneObject) continue;
      cloneObject.position.copy(sourceObject.position);
      cloneObject.quaternion.copy(sourceObject.quaternion);
      cloneObject.rotation.copy(sourceObject.rotation);
      cloneObject.scale.copy(sourceObject.scale);
    }
    if (modelIndex > 0) {
      cloneObjects[modelIndex].position.y -= maneuvers?.lift ?? 0;
    }
    for (const excludedObject of shadowExcludedObjects) {
      excludedObject.visible = false;
    }
    const position = aircraft.getWorldPosition(SCRATCH_POSITION);
    const quaternion = aircraft.getWorldQuaternion(SCRATCH_QUATERNION);
    const scale = aircraft.getWorldScale(SCRATCH_SCALE);
    const normal = SCRATCH_NORMAL.copy(position).normalize();
    if (!normal.toArray().every(Number.isFinite) || normal.lengthSq() === 0) {
      throw new Error("Az objektum pozíciója nem lehet az origó.");
    }
    const surfaceNormalRadius = surfaceRadius(normal);
    if (!Number.isFinite(surfaceNormalRadius) || surfaceNormalRadius <= 0) {
      throw new Error("A felszínsugárnak pozitív, véges számnak kell lennie.");
    }
    const height = Math.max(position.length() - surfaceNormalRadius, 0);
    if (!Number.isFinite(height) || height <= 0) {
      throw new Error(
        "Az objektummagasságnak pozitív, véges számnak kell lennie.",
      );
    }
    const strength = castShadow(position, height, SCRATCH_OFFSET);
    const direction = SCRATCH_DIRECTION.copy(position)
      .add(SCRATCH_OFFSET)
      .normalize();
    const radius = surfaceRadius(direction);
    if (!Number.isFinite(radius) || radius <= 0) {
      throw new Error("A felszínsugárnak pozitív, véges számnak kell lennie.");
    }
    aircraftClone.position
      .copy(direction)
      .multiplyScalar(radius + SHADOW_CONFIG.surfaceOffset);
    aircraftClone.quaternion.copy(quaternion);
    aircraftClone.scale.copy(scale);
    if (modelIndex > 0) {
      // Project the maneuver model's origin back to the curved surface.
      cloneObjects[modelIndex].getWorldPosition(SCRATCH_POSITION);
      SCRATCH_DIRECTION.copy(SCRATCH_POSITION).normalize();
      const modelRadius = surfaceRadius(SCRATCH_DIRECTION);
      if (!Number.isFinite(modelRadius) || modelRadius <= 0) {
        throw new Error(
          "A felszínsugárnak pozitív, véges számnak kell lennie.",
        );
      }
      SCRATCH_OFFSET.copy(SCRATCH_DIRECTION)
        .multiplyScalar(modelRadius + SHADOW_CONFIG.surfaceOffset)
        .sub(SCRATCH_POSITION);
      aircraftClone.position.add(SCRATCH_OFFSET);
    }
    for (const material of materials)
      material.opacity = AIRCRAFT_SHADOW_OPACITY * strength;
    aircraftClone.visible = strength > 0;
  }

  /**
   * Releases the aircraft shadow clone and removes it from the scene.
   */
  function dispose(): void {
    aircraftClone.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        (object.material as THREE.Material).dispose();
      }
    });
    scene.remove(aircraftClone);
  }

  let meshCount = 0;
  aircraftClone.traverse((object) => {
    if (object instanceof THREE.Mesh && object.visible) meshCount++;
  });
  return {
    mesh,
    group: aircraftClone,
    excludedObjects: shadowExcludedObjects,
    meshCount,
    createdObjectCount: 0,
    update,
    dispose,
  };
}
