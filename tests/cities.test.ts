// The list of the cities and the selected destination (KAN-56). The panel is checked by
// e2e/destination.e2e.ts. See docs/destination.md.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import {
  AmbientLight,
  DirectionalLight,
  Light,
  Mesh,
  Raycaster,
  Scene,
  Vector3,
} from "three";
import {
  cityLabels,
  parseCities,
  searchCities,
  type City,
} from "../src/earth/cities.ts";
import { createDestination } from "../src/earth/destination.ts";
import { createGlobeGeometry, raiseTerrain } from "../src/earth/terrain.ts";

const city = (
  id: string,
  name: string,
  country: string | null,
  lat: number,
  lon: number,
): City => ({ id, name, country, lat, lon });
const budapest = city("1", "Budapest", "HU", 47.501952, 19.081375);
const sydney = city("2", "Sydney", "AU", -33.918065, 151.183234);
const osaka = city("3", "Ōsaka", "JP", 34.75, 135.460145);
const copenhagen = city("4", "København", "DK", 55.678564, 12.563486);
const suzhouA = city("5", "Suzhou", "CN", 31.304874, 120.595);
const suzhouB = city("6", "Suzhou", "CN", 33.636332, 116.978866);
const birminghamUk = city("7", "Birmingham", "GB", 52.47, -1.91);
const birminghamUs = city("8", "Birmingham", "US", 33.53, -86.82);
/** Two places of the real list have no country. */
const pristina = city("9", "Pristina", null, 42.66671, 21.165984);
const cities = [
  ...[budapest, sydney, osaka, copenhagen, suzhouA, suzhouB],
  ...[birminghamUk, birminghamUs],
];

test("AC2: the pin stands on the terrain at the latitude and the longitude", () => {
  // Heights that differ from place to place.
  const samples = Uint16Array.from(
    { length: 513 * 257 },
    (_, i) => ((i % 513) % 512) * 60 + Math.floor(i / 513) * 100,
  );
  const geometry = createGlobeGeometry();
  const surfaceRadius = raiseTerrain(geometry, samples);
  const globe = new Mesh(geometry);
  const scene = new Scene();
  const destination = createDestination(scene, surfaceRadius);
  for (const { id, lat, lon } of [budapest, sydney]) {
    destination.setCities(cities);
    destination.select(id);
    const { position } = destination;
    assert.ok(position);
    // The globe itself tells which place of the maps is there.
    const direction = position.clone().normalize();
    const [hit] = new Raycaster(
      direction.clone().multiplyScalar(20),
      direction.clone().negate(),
    ).intersectObject(globe);
    assert.ok(Math.abs(hit.uv!.x * 360 - 180 - lon) < 0.05, `${hit.uv!.x}`);
    assert.ok(Math.abs(hit.uv!.y * 180 - 90 - lat) < 0.05, `${hit.uv!.y}`);
    assert.ok(Math.abs(hit.point.length() - position.length()) < 1e-3);
    // The pin is drawn there and points away from the Earth.
    assert.equal(destination.pin.visible, true);
    assert.ok(destination.pin.position.distanceTo(position) < 1e-9);
    const up = new Vector3(0, 1, 0).applyQuaternion(destination.pin.quaternion);
    assert.ok(up.angleTo(direction) < 1e-6);
  }
});

test("AC3: the selection moves by id and can be cleared", () => {
  const scene = new Scene();
  const destination = createDestination(scene, () => 10);
  assert.equal(destination.city, undefined);
  assert.equal(destination.position, undefined);
  assert.equal(destination.pin.visible, false);
  destination.setCities(cities);
  const objects = scene.children.length;

  destination.select(suzhouA.id);
  const first = destination.position!.clone();
  destination.select(suzhouB.id);
  assert.equal(destination.city, suzhouB);
  assert.ok(destination.position!.distanceTo(first) > 0.1);
  // The same pin moves; there is never a second one.
  assert.equal(scene.children.length, objects);

  assert.throws(() => destination.select("unknown"), /unknown/);
  assert.equal(destination.city, suzhouB);

  destination.select(undefined);
  assert.equal(destination.city, undefined);
  assert.equal(destination.position, undefined);
  assert.equal(destination.pin.visible, false);
});

test("AC4: the destination neither adds nor changes a light", () => {
  const scene = new Scene();
  const lights = [new AmbientLight(0xffffff, 2), new DirectionalLight()];
  scene.add(...lights);
  const before = JSON.stringify(lights.map((light) => light.toJSON()));
  const destination = createDestination(scene, () => 10);
  destination.setCities(cities);
  destination.select(budapest.id);
  const found: Light[] = [];
  scene.traverse((object) => {
    if (object instanceof Light) found.push(object);
  });
  assert.deepEqual(found, lights);
  assert.equal(JSON.stringify(lights.map((light) => light.toJSON())), before);
  // Its colours do not depend on the lights either.
  destination.pin.traverse((object) => {
    if (object instanceof Mesh)
      assert.equal(object.material.type, "MeshBasicMaterial");
  });
});

test("AC5: a part of the name finds the city, without accents and case", () => {
  const find = (query: string) =>
    searchCities(cities, query).map(({ id }) => id);
  assert.deepEqual(find("buda"), [budapest.id]);
  assert.deepEqual(find("  BUDAPEST "), [budapest.id]);
  assert.deepEqual(find("osaka"), [osaka.id]);
  assert.deepEqual(find("Ōsaka"), [osaka.id]);
  assert.deepEqual(find("kobenhavn"), [copenhagen.id]);
  assert.deepEqual(find("nothing"), []);
  // Names that start with the text come first, then the alphabet decides.
  assert.deepEqual(find("s"), [
    ...[suzhouA.id, suzhouB.id, sydney.id],
    ...[budapest.id, osaka.id],
    // Only a word of its country, the United States, starts with the text.
    birminghamUs.id,
  ]);
  assert.equal(find("").length, cities.length);
  assert.equal(find("")[0], birminghamUk.id);
});

test("the English name of the country finds its cities", () => {
  const georgetown = city("10", "Georgetown", "GY", 6.8, -58.17);
  const tbilisi = city("11", "Tbilisi", "GE", 41.72, 44.79);
  const all = [...cities, pristina, tbilisi, georgetown];
  const find = (query: string) => searchCities(all, query).map(({ id }) => id);
  assert.deepEqual(find("Hungary"), [budapest.id]);
  assert.deepEqual(find(" CHINA "), [suzhouA.id, suzhouB.id]);
  // Every word of the country counts, but only from its beginning.
  assert.deepEqual(find("united k"), [birminghamUk.id]);
  assert.deepEqual(find("kingdom"), [birminghamUk.id]);
  assert.deepEqual(find("ingdom"), []);
  // The names of the cities come before the countries.
  assert.deepEqual(find("geor"), [georgetown.id, tbilisi.id]);
  // A city without a country is found only by its name.
  assert.deepEqual(find("null"), []);
  assert.deepEqual(find("pristina"), [pristina.id]);
});

test("AC5: cities with the same name have different labels", () => {
  const labels = cityLabels(cities);
  assert.equal(labels.get(budapest.id), "Budapest, Hungary");
  assert.equal(labels.get(birminghamUk.id), "Birmingham, United Kingdom");
  assert.equal(labels.get(birminghamUs.id), "Birmingham, United States");
  assert.equal(labels.get(suzhouA.id), "Suzhou, China (31.3° N, 120.6° E)");
  assert.equal(labels.get(suzhouB.id), "Suzhou, China (33.6° N, 117.0° E)");
  assert.equal(new Set(labels.values()).size, cities.length);
  assert.equal(cityLabels([pristina]).get(pristina.id), "Pristina");
});

const realList = fileURLToPath(
  new URL("../local-assets/earth-v1.3.0/cities/cities.json", import.meta.url),
);
test.skipIf(!existsSync(realList))(
  "AC5: every city of the real package is accepted and has its own label",
  () => {
    const real = parseCities(JSON.parse(readFileSync(realList, "utf8")));
    assert.equal(real.length, 611);
    assert.equal(new Set(cityLabels(real).values()).size, 611);
    assert.equal(searchCities(real, "budapest").length, 1);
  },
);

test("AC7: a wrong list is refused", () => {
  const list = [...cities, pristina];
  assert.deepEqual(parseCities(structuredClone(list)), list);
  for (const wrong of [
    ...[null, {}, "text", [null], [{}]],
    [{ ...budapest, id: 1 }],
    [{ ...budapest, name: "" }],
    [{ ...budapest, country: undefined }],
    [{ ...budapest, country: "Hungary" }],
    [{ ...budapest, lat: "47" }],
    [{ ...budapest, lat: 90.1 }],
    [{ ...budapest, lon: -180.1 }],
    [{ ...budapest, lon: null }],
    [budapest, { ...sydney, id: budapest.id }],
  ])
    assert.throws(() => parseCities(wrong), /cit/i, JSON.stringify(wrong));
});
