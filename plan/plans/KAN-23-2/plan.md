Spec: plan/spec/KAN-23-2/spec.md
Execution: subagents (feladatonként egy, sorban)

# KAN-23.2 megvalósítási terv

> Végrehajtáskor a `gf-implement` és a választott végrehajtási módhoz tartozó
> `executing-plans` vagy `subagent-driven-development` skill követendő.

**Cél:** változatos, enyhén zajos ellipszoidfelhők, a repülőtől távoli
utánpótlással és a meglévő felhőanimációk megtartásával.

**Architektúra:** a `CloudSystem` megőrzi az életciklust és a 450 helyet;
az ugyanilyen méretű, külön megjelenési adatsor helyenként tárolja az
ellipszoid tengelyarányait és színét. A renderer egy közös geometriát és
`InstancedMesh`-t használ. A repülő aktuális egységirányát a szimulációs
frissítés kapja meg; a jelölt csomót csak valamennyi eleme ellenőrzése után
szabad a készletbe másolni.

**Technológia:** TypeScript, Three.js, Vitest, Playwright, a meglévő
benchmark és Graphify; új függőség nem szükséges.

## Globális megkötések

- 75 kezdeti csomó × 6 elem, 450 újrahasznosítható példányhely.
- Kezdeti öt csomó a repülő indulópontja közelében; utánpótláskor minden
  új elem középpontja legalább 0,5 radiánra van a pillanatnyi repülőiránytól.
- Egy utánpótlási próbában legfeljebb 32 pozíciójelölt; sikertelen próba
  után a következő rendes, 3–8 másodperces próbáig várakozás.
- 0,012 radiános egyedi érintés, 1,25 + 1,25 másodperces eloszlás,
  1 másodperces megjelenés; a KAN-23 szél- és időlépési szabályai maradnak.
- Reprodukálható injektált random, normál módban `Math.random`; nincs
  képkockánként újraválasztott alak vagy szín.
- A deformáció legfeljebb a helyi sugár 10%-a, a Föld belsejébe nem kerül
  renderelt felületi pont, a szél nem változtatja a magasságot.
- A teljes képkockaidő-p95 három futásának mediánja legfeljebb 10%-kal
  nőhet; a három p95 relatív szóródása mindkét változatnál legfeljebb 10%.
- Nincs commit, hacsak a fejlesztő nem kéri. Kódmódosítás után
  `graphify update .`; csak érintett tesztek, lint és formázásellenőrzés.

## Fájlok és kockázatok

| Fájl                                                                                                                   | Felelősség                                                                                       |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `src/clouds.ts`                                                                                                        | A pozíció, életciklus, csomógenerálás és távoli utánpótlás.                                      |
| `src/cloud-renderer.ts`                                                                                                | Közös zajos geometria, alak, szín, alfa és mátrixok.                                             |
| `src/main.ts`                                                                                                          | Repülőirány továbbítása, sugarak és smoke fixture.                                               |
| `tests/cloud-shape.acceptance.test.ts`                                                                                 | AC1–AC12 és AC14 viselkedéstesztek.                                                              |
| `tests/cloud-shape.fixtures.ts`                                                                                        | Seedelt bemenetek, geometriai mérések és eseményrögzítés a tesztekhez.                           |
| `tests/fixtures/cloud-shape-baseline.json`                                                                             | A változtatás előtti 75 csomó mért referenciaadatai.                                             |
| `tests/clouds.acceptance.test.ts`, `tests/clouds.unit.test.ts`, `tests/cloud-renderer.test.ts`, `tests/flight.test.ts` | Meglévő érintett regressziók; a pozíciótól független utánpótlás tesztje az új szabályra módosul. |
| `e2e/cloud-shape.e2e.ts`, `e2e/clouds.e2e.ts`                                                                          | Valós WebGL-alak, szín, átfedés és meglévő alfa/hiba ellenőrzése.                                |
| `scripts/cloud-benchmark.mjs`, `tests/cloud-benchmark.test.ts`, `bench/cloud-performance.e2e.ts`                       | Az új formákat nem felülíró, összehasonlítható AC13 mérés.                                       |
| `docs/clouds.md`                                                                                                       | Az új működés és mérési eredmény fejlesztői dokumentációja.                                      |

A `CloudSystem` és a renderer több hívót és közösséget érint; a 3–6. feladat
**magas kockázatú**. A gráf a modellt a renderer importján és a `start()` →
`createCloudSystem()` híváson keresztül kapcsolja össze. A benchmark dinamikus
importját a gráf nem követi közvetlenül; a fájlokat ezért külön ellenőrizd.

## Öt kiemelt hibamód és teszt

1. Nulla, nem véges vagy hiányzó repülőirány → explicit hiba; 3. feladat,
   `érvénytelen repülőirány`.
2. A 32. jelölt is túl közeli → nincs részleges írás, a következő rendes
   próbáig nincs új generálás; AC9, 3. feladat.
3. Póluson degenerált érintőtengely vagy Földbe lógó nagy ellipszoid →
   véges mátrix, minden deformált csúcs a felszínen kívül; AC7, 4–5. feladat.
4. Újrahasznosított helyen régi szín/arány marad vagy eloszlás közben ugrik →
   új csomó adatai teljesen lecserélődnek, méret/alfa folytonos; AC5/AC10,
   3–5. feladat.
5. A benchmark visszaírja a régi alakot vagy a mérés hibás/más környezetű →
   a jelölt saját, nagy felhőit méri; eltérő környezet, forrásazonosság,
   hibás vagy ingadozó sorozat explicit hiba; AC13, 2. és 6. feladat.

## 1. feladat — Elfogadási tesztek először [x]

**Fájlok:** új `tests/cloud-shape.fixtures.ts`,
`tests/fixtures/cloud-shape-baseline.json`,
`tests/cloud-shape.acceptance.test.ts`, `e2e/cloud-shape.e2e.ts`; módosított
`bench/cloud-performance.e2e.ts`. **AC:** AC1–AC14.

Mielőtt alkalmazáskódhoz nyúlnál, írd meg az alábbi teszteket. A fixture
kizárólag bemenetet állít elő és adatot mér, nem helyettesíti az állításokat:

- `world(seed, start)` a valódi `createCloudSystem` példányt, 450
  helyenkénti megjelenési adatot és az eseményeket adja; a 34-es seedű
  generátor a jelenlegi 1664525/1013904223 LCG.
- `groups(world)` a csomóazonosító alapján adja az elemeket; mindegyik elem
  pozícióját, méretét, három tengelyarányát, színét és az eredeti
  csomóközéppontot is visszaadja. Kezdetben a 6-os blokkok a csoportok;
  az új csomók tagjai a `respawn` esemény indexei. A középpont az adott
  példány megjelenési adatából olvasott, létrehozáskori `centerAtBirth`;
  a csomószélességet születéskori állapoton kell mérni.
- `width(group)` az eredeti generátor érintő/bitangens koordinátáiban méri
  az **összes teljes méretű elem zaj nélküli vetített csúcsának** befoglaló
  téglalapja hosszabbik oldalát. A referencia: seed 34, induló irány
  `(1,0,0)`, régi `IcosahedronGeometry(1,1)`, 10,14 sugár, a régi
  `(1,25; 0,75; 1,25) × size` méret és 75 csomó mediánja:
  **`B = 0.47359950100332304`** világméret-egység. Módosítás előtt a
  fixture mérje újra a régi geometriát, és `1e-6` tűréssel ellenőrizze;
  eltérésnél állj meg, ne állítsd át önkényesen B-t. A 75 régi csomó
  középpontját, elempozícióját és méretét mentsd a megnevezett JSON
  fixture-be; a későbbi tesztek ebből és a régi geometriából mérjék B-t,
  ne a módosított generátorból.
- `overlapConnected(group)` a középpontokat összekötő egyenes mentén pozitív
  hosszban metsző ellipszoidok gráfján végez bejárást, nem pusztán a
  távolságukat hasonlítja. `matrixParts()` a tényleges példánymátrixból olvas.
- `symmetryError(group, order)` a lokális középpontokat súlypontjuk körül
  `2π/order` szöggel elforgatva méri az eredetiekhez való legkisebb
  párosítás maximális távolságát, a csomószélességgel osztva.
  `rescaleProbe(seed, factor)` a 4. feladatban definiált, az induló és
  utánpótlási csomók által is használt `generateClusterShape` függvényt
  hívja hat elemre, újraindított, azonos seedű randommal és a megadott
  léptékkel; a lokális eltolásokat és `axes × baseSize` értékeket méri.
- `freeAndSpawn(world, plane, seedOrSequence)` tényleges érintéssel,
  időléptetéssel és a `respawn` esemény indexeivel állítja elő az új
  csomót; a scripted random forrás hívásait is megszámolja. A szél alatt
  születéshez időzített előrehaladást használ, nem ír kézzel állapotot.
  A `"near-first"` sorozat első jelöltje az északi pólushoz, második
  jelöltje a déli pólushoz közeli teljes csomó; a két összehasonlított
  rendszer pontosan ugyanazt a sorozatot kapja.
- `surfaceSamples(world)` a tényleges közös geometria eredeti és deformált
  csúcsait, normálisait és a példánymátrixokkal transzformált pontokat adja;
  tartalmaz pólusokat, induló és új csomót, valamint megjelenés, eloszlás és
  szél alatti időpontokat.
- `snapshot(world)` a 450 állapotot, pozíciót, alakot, színt, alfa- és
  méretértéket és eseményidőt rögzíti; lebegőpontos összehasonlításhoz
  `1e-6` tűrést használ.

Az elfogadási tesztek **kitöltött arrange/act/assert váza**:

```ts
// tests/cloud-shape.acceptance.test.ts
import { test, vi } from "vitest";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import {
  world,
  groups,
  width,
  overlapConnected,
  symmetryError,
  rescaleProbe,
  matrixParts,
  freeAndSpawn,
  surfaceSamples,
  snapshot,
  advanceWithHistory,
  exhaustCandidates,
  resourceReferences,
  recordedRandomErrors,
  readCloudDoc,
} from "./cloud-shape.fixtures.ts";

const start = new Vector3(1, 0, 0);
const B = 0.47359950100332304;
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6);

test("AC1: 75 induló csomó, 450 újrahasznosítható hely", () => {
  const w = world(34, start);
  assert.equal(w.clouds.length, 450);
  assert.deepEqual(
    groups(w).map((g) => g.length),
    Array(75).fill(6),
  );
  assert.ok(
    groups(w)
      .slice(0, 5)
      .flat()
      .every((c) => c.position.angleTo(start) < 0.23),
  );
});

test("AC2: változó ellipszoid-tengelyek és renderelt mátrix", () => {
  const w = world(34, start);
  const spawned = freeAndSpawn(w, new Vector3(0, -1, 0), 34);
  const elements = [...groups(w).flat(), ...spawned.elements];
  assert.ok(
    elements.every((e) => e.axes.x > 0 && e.axes.y > 0 && e.axes.z > 0),
  );
  assert.ok(new Set(elements.map((e) => e.axes.toArray().join(","))).size > 1);
  assert.ok(
    elements.some((e) => e.axes.x !== e.axes.y || e.axes.y !== e.axes.z),
  );
  for (const e of elements.filter((e) => e.fullSize))
    assert.ok(
      matrixParts(w, e.index).scale.distanceTo(
        e.axes.clone().multiplyScalar(e.size),
      ) < 1e-6,
    );
});

test("AC3: szabálytalan, átfedő összefüggő csomók", () => {
  const w = world(34, start);
  const spawned = freeAndSpawn(w, new Vector3(0, -1, 0), 34);
  for (const group of [...groups(w), spawned.elements]) {
    assert.ok(
      new Set(group.map((e) => e.localOffset.toArray().join(","))).size > 1,
    );
    assert.ok(overlapConnected(group));
    for (const order of [2, 3, 4, 5, 6])
      assert.ok(symmetryError(group, order) > 0.02);
  }
});

test("AC4: kis, közepes és 2–3-szoros csomók", () => {
  const sizes = groups(world(34, start)).map(width);
  assert.ok(sizes.some((x) => x >= 0.75 * B && x < 1.25 * B));
  assert.ok(sizes.some((x) => x >= 1.25 * B && x < 2 * B));
  assert.ok(sizes.some((x) => x >= 2 * B && x <= 3 * B));
  assert.ok(sizes.every((x) => x >= 0.75 * B && x <= 3 * B));
  const normal = rescaleProbe(34, 1),
    large = rescaleProbe(34, 3);
  normal.forEach((element, index) => {
    assert.ok(
      large[index].localOffset.distanceTo(
        element.localOffset.clone().multiplyScalar(3),
      ) < 1e-6,
    );
    assert.ok(
      large[index].fullAxes.distanceTo(
        element.fullAxes.clone().multiplyScalar(3),
      ) < 1e-6,
    );
  });
});

test("AC5: palettaszínek csomónként, életciklus alatt állandók", () => {
  const w = world(34, start);
  const initial = groups(w);
  const palette = ["#ffffff", "#f7f6f2", "#e7e9eb", "#e3ebf0"];
  assert.ok(new Set(initial.map((g) => g[0].color)).size > 1);
  assert.ok(
    initial.every((g) =>
      g.every((e) => palette.includes(e.color) && e.color === g[0].color),
    ),
  );
  const before = snapshot(w);
  advanceWithHistory(w, [{ seconds: 2, plane: start }]);
  assert.deepEqual(snapshot(w).colors, before.colors);
  const spawned = freeAndSpawn(w, new Vector3(0, -1, 0), 34);
  assert.ok(
    spawned.elements.every(
      (e) => palette.includes(e.color) && e.color === spawned.elements[0].color,
    ),
  );
});

test("AC6: eltérő, legfeljebb 10%-os zaj és véges normálisok", () => {
  const samples = surfaceSamples(world(34, start));
  assert.ok(samples.vertices.some((v) => v.displacement > 1e-6));
  assert.ok(
    samples.vertices.every((v) => v.displacement <= v.radius * 0.1 + 1e-6),
  );
  assert.ok(
    samples.vertices.every((v) => v.normal.toArray().every(Number.isFinite)),
  );
  assert.ok(samples.neighbors.length > 0);
  assert.ok(
    samples.neighbors.every(
      (n) =>
        Math.abs(n.displacementA - n.displacementB) <= 0.25 * n.baseDistance,
    ),
  );
});

test("AC7: radiális igazítás, felszínen kívül, változatlan magasság", () => {
  const samples = surfaceSamples(world(34, start));
  assert.ok(
    samples.matrices.length > 0 && samples.transformedVertices.length > 0,
  );
  assert.ok(samples.windRadiusPairs.length > 0);
  assert.ok(samples.matrices.every((m) => m.up.distanceTo(m.direction) < 1e-6));
  assert.ok(
    samples.matrices.every(
      (m) => m.center.clone().normalize().distanceTo(m.direction) < 1e-6,
    ),
  );
  assert.ok(samples.transformedVertices.every((p) => p.length() >= 10 - 1e-6));
  for (const pair of samples.windRadiusPairs) near(pair.before, pair.after);
});

test("AC8: minden új középpont legalább 0,5 radiánra van", () => {
  const a = world(34, start),
    b = world(34, start);
  const p = new Vector3(0, 1, 0),
    q = new Vector3(0, -1, 0);
  const x = freeAndSpawn(a, p, "near-first"),
    y = freeAndSpawn(b, q, "near-first");
  assert.ok(x.elements.every((e) => e.position.angleTo(p) >= 0.5 - 1e-6));
  assert.ok(y.elements.every((e) => e.position.angleTo(q) >= 0.5 - 1e-6));
  assert.notDeepEqual(
    x.elements.map((e) => e.position.toArray()),
    y.elements.map((e) => e.position.toArray()),
  );
  a.system.dissipate(x.elements[0].position);
  assert.equal(a.clouds[x.elements[0].index].state, "dissipating");
});

test("AC9: 32 hibás jelölt vagy kevés hely esetén nincs részleges csomó", () => {
  const rejected = exhaustCandidates(world(34, start), 32);
  assert.equal(rejected.candidateCount, 32);
  assert.deepEqual(rejected.beforeSlots, rejected.afterSlots);
  assert.equal(rejected.respawnsBeforeNextAttempt, 0);
  const insufficient = freeAndSpawn(world(34, start), start, 34, {
    freeSlots: 2,
  });
  assert.equal(insufficient.elements.length, 0);
  assert.ok(insufficient.preCompletionSlots.every((s) => s !== "free"));
});

test("AC10: egyedi eloszlás, megjelenés, szél és időalapúság", () => {
  const a = world(34, start),
    b = world(34, start);
  const target = a.clouds[0].position.clone();
  a.system.dissipate(target);
  const original = a.clouds[0].size;
  advanceWithHistory(a, [{ seconds: 1.25, plane: start }]);
  near(a.clouds[0].size, original / 3);
  a.system.dissipate(target);
  advanceWithHistory(a, [{ seconds: 1.25, plane: start }]);
  assert.equal(a.clouds[0].state, "free");
  const spawned = freeAndSpawn(b, new Vector3(0, -1, 0), 34, {
    duringWind: true,
  });
  assert.ok(spawned.windRemainingAngle > 0);
  assert.ok(
    spawned.positionAfterWind.distanceTo(spawned.expectedAfterWind) < 1e-6,
  );
  near(spawned.alphaAtOneSecond, 1);
  assert.equal(
    spawned.eventsAtFineStep.length,
    spawned.eventsAtCoarseStep.length,
  );
  spawned.eventsAtFineStep.forEach((event, i) => {
    assert.equal(event.type, spawned.eventsAtCoarseStep[i].type);
    near(event.time, spawned.eventsAtCoarseStep[i].time);
  });
});

test("AC11: azonos seed és repüléstörténet reprodukál", () => {
  const history = [{ seconds: 60, plane: start }];
  const a = world(34, start),
    b = world(34, start),
    c = world(35, start);
  advanceWithHistory(a, history);
  advanceWithHistory(b, history);
  assert.deepEqual(snapshot(a), snapshot(b));
  assert.notDeepEqual(snapshot(a).appearance, snapshot(c).appearance);
  const spy = vi.spyOn(Math, "random").mockReturnValue(0.4);
  try {
    world(undefined, start);
    assert.ok(spy.mock.calls.length > 0);
  } finally {
    spy.mockRestore();
  }
});

test("AC12: erőforrások és hibák nem fedhetők el", () => {
  const w = world(34, start),
    before = resourceReferences(w);
  for (let i = 0; i < 100; i++) freeAndSpawn(w, new Vector3(0, -1, 0), i);
  assert.equal(w.clouds.length, 450);
  const after = resourceReferences(w);
  assert.equal(after.length, before.length);
  before.forEach((resource, index) => assert.equal(after[index], resource));
  assert.throws(() => w.system.update(1, new Vector3()));
  assert.throws(() => w.system.update(1, new Vector3(NaN, 0, 0)));
  assert.deepEqual(recordedRandomErrors(), [true, true, true]);
});

test("AC14: a fejlesztői dokumentáció ismerteti a változást", () => {
  const doc = readCloudDoc();
  for (const topic of ["ellipszoid", "szín", "0,5", "teljesítmény"])
    assert.ok(doc.includes(topic));
});
```

Az `AC10` mellett a meglévő KAN-23 AC3–AC10, AC11–AC13 és AC16 tesztek
szintén futnak a módosított repülőirány-bemenettel. Ne gyengítsd az
állításaikat. A régi, az új követelménnyel ellentétes AC14 tesztet cseréld a
fenti távolsági tesztre, és a régi dokumentációs állítást őrizd meg.

**Valós WebGL-váz** `e2e/cloud-shape.e2e.ts` fájlban: a smoke mód
`?cloud-test=shape` tesztjelenete fix kamerával és fénnyel, valódi
`WebGLRenderTarget`-be renderel, és pixeleket olvas vissza. A
`window.__cloudShapeTest()` eredménye a renderelt alakok pixelszáma, a
színteszt egyes RGB-mintái, valamint a zaj nélküli/zajos bináris
sziluettek tényleges pixelenkénti eltérése; a számokat nem a modellből
számolja. A fix jelenetben két részben átfedő ellipszoid, legalább két
palettaszín és ugyanannak a geometriának zajos/zaj nélküli változata van.

```ts
import { expect, test } from "@playwright/test";

test("AC3 AC5 AC6: átfedés, szín és zaj tényleges WebGL-képen", async ({
  page,
}) => {
  await page.goto("/?cloud-test=shape");
  await expect
    .poll(() => page.evaluate(() => window.__cloudShapeTest?.()))
    .toBeDefined();
  const result = await page.evaluate(() => window.__cloudShapeTest!());
  expect(result.singlePixels).toBeGreaterThan(0);
  expect(result.overlapPixels).toBeGreaterThan(result.singlePixels);
  expect(result.overlapPixels).toBeLessThan(result.sumSeparatePixels);
  expect(result.colorA).not.toEqual(result.colorB);
  expect(result.silhouetteDifferentPixels).toBeGreaterThanOrEqual(4);
});
```

A fixture külön `declare global` típusa és a fenti RGB-minták rögzített
képernyőkoordinátái a tesztben legyenek; hiba, üres kép vagy nem valós
WebGL-kimenet nem siker. A meglévő `e2e/clouds.e2e.ts` átlátszóság- és
hibatesztje változatlanul fut.

**AC13** a `bench/cloud-performance.e2e.ts` meglévő valódi, háromfutásos
tesztjének továbbfejlesztése. A `measureBaselineAndCandidate(page)` a meglévő
mezők mellett `candidateInitialWidths` mezőben a ténylegesen renderelt 75
kezdőcsomó mért szélességét adja vissza. A három futás belső validálása
ellenőrzi a forrásazonosítót, látható/aktív oldalt és a kontextusvesztést:

```ts
import { expect, test } from "@playwright/test";
const benchmarkModule = "../scripts/cloud-benchmark.mjs";

test("AC13: teljes képkockaidő és aktív nagy csomók", async ({ page }) => {
  const { measureBaselineAndCandidate } = await import(benchmarkModule);
  const r = await measureBaselineAndCandidate(page);
  expect(r.baselineRuns).toHaveLength(3);
  expect(r.candidateRuns).toHaveLength(3);
  for (const run of [...r.baselineRuns, ...r.candidateRuns]) {
    expect(run.samples).toBeGreaterThanOrEqual(3600);
    expect(Number.isFinite(run.clockResolutionMs)).toBe(true);
    expect(run.clockResolutionMs).toBeGreaterThan(0);
    expect(Number.isFinite(run.p95)).toBe(true);
    expect(run.p95).toBeGreaterThan(20 * run.clockResolutionMs);
  }
  expect(r.comparableEnvironment).toBe(true);
  expect(r.baselineRelativeSpread).toBeLessThanOrEqual(0.1);
  expect(r.candidateRelativeSpread).toBeLessThanOrEqual(0.1);
  expect(r.candidateInitialWidths).toHaveLength(75);
  expect(
    r.candidateInitialWidths.some(
      (x: number) =>
        x >= 2 * 0.47359950100332304 && x <= 3 * 0.47359950100332304,
    ),
  ).toBe(true);
  expect(r.candidateMedianP95).toBeLessThanOrEqual(r.baselineMedianP95 * 1.1);
});
```

Hiányzó baseline esetén explicit hiba. Nem elegendő egy
modellfrissítési mikromérés.

**Red:** `npm test -- tests/cloud-shape.acceptance.test.ts` és
`npm run test:smoke -- e2e/cloud-shape.e2e.ts`: hiányzó fixture/interfész
vagy az új viselkedés miatt buknak. A teljesítményteszt explicit baseline
nélkül hibázik; összehasonlító green mérés csak a 6. feladatban lehetséges.
Az egyes valódi hibákat rögzítsd. A fixture és a tesztek elkészítése nem
módosíthatja az alkalmazáskódot.

## 2. feladat — Referencia és benchmark [x]

**Fájlok:** `scripts/cloud-benchmark.mjs`, `tests/cloud-benchmark.test.ts`,
`bench/cloud-performance.e2e.ts`. **AC:** AC4, AC13. **Kockázat:** magas.

Az alkalmazás módosítása előtt mérd és ellenőrizd a fenti B értéket.
Először teszteld, majd módosítsd a benchmarkot: a jelenlegi instrumentáció
felülírja a jelölt 450 pozícióját és méretét a régi kezdőállapottal. Ez
eltüntetné a mérendő nagy formákat. Mindkét változat azonos seedet,
automatikus repülést, kamerát, viewportot, 1/60 s szimulációs lépést és 450
kezdőhelyet kapjon, de mindkettő a **saját generált felhőállapotát**
renderelje. A jelöltben mérés előtt ellenőrizd, hogy valóban van 2–3B nagy
csomó. Ne módosítsd a mérés kedvéért a termelési randomforrást.

A referencia a **jelenlegi KAN-23 alkalmazásról**, az új kód előtt készül;
a régebbi, KAN-23 előtti `66,7 ms` adat nem használható ehhez az
összehasonlításhoz. Három friss futás, futásonként 600 bemelegítő és 3600
mért böngészős képkockaintervallum; p95 nearest-rank, három p95 mediánja,
`(max-min)/median <= 0.1`. A baseline és jelölt fájl tartalmazzon
forrás/lockfile hash-t, környezetet, Chrome-verziót, viewportot,
forgatókönyvet, mintaszámot, órák felbontását és mindhárom p95 értéket.
Hiányzó, nem összehasonlítható vagy önmagához hasonlított baseline hiba.

**További egységtesztek:** `a jelölt saját kezdőállapota megmarad` →
mentett baseline-pozíciók nem kerülnek rá; `eltérő környezet és instabil
sorozat` → explicit hiba; `hiányzó nagy csomó` → hibás jelöltmérés.
**Red → green:** a jelenlegi visszaírás miatt az első teszt piros, a
benchmarkjavítás után zöld. **Parancs:** `npm test --
tests/cloud-benchmark.test.ts`; a baseline-parancs a meglévő `capture
--output /abszolut/utvonal/baseline.json`. Rögzítsd a tényleges kimenetet.

## 3. feladat — Távoli, biztonságos utánpótlás [x]

**Fájlok:** `src/clouds.ts`, `src/main.ts`,
`tests/cloud-shape.acceptance.test.ts`, `tests/clouds.acceptance.test.ts`,
`tests/clouds.unit.test.ts`, `tests/flight.test.ts`. **AC:** AC8–AC12.
**Kockázat:** magas.

**Interfész:** `CloudSystem.update(delta: number, planeDirection: Vector3):
boolean`; a hívó minden képkockán a repülő aktuális egységvektorát adja át.
A hiányzó, nulla, nem véges vagy nem egységnyi irány explicit hiba. A
meglévő `CloudEvent` `respawn` eseményindexei továbbra is használhatók.

Az utánpótlás előbb ideiglenes csomójelöltet állít elő, valamennyi elemére
ellenőrzi a 0,5 radiánt, és csak siker esetén írja a szabad helyekre. Legfeljebb
32 pozíciójelölt; sikertelenség esetén nincs részleges módosítás, újrapróbálás
a normál időzítéssel. A repülő későbbi mozgása és a szél nem garantál
állandó távolságot. A `main.ts` minden régi hívót és hibajelzést következetesen
igazítson az új szerződéshez.

**További egységtesztek:** `érvénytelen repülőirány` → nulla, NaN, nem
egységnyi és hiányzó bemenet hiba; `pontosan 0,5 radián` → elfogadott;
`32 sikertelen jelölt` → egyetlen hely sem változik; `szél alatt született`
→ csak a hátralévő forgatást kapja. **Red → green:** AC8–AC9 és AC12
irányellenőrzése. **Parancs:** `npm test -- tests/cloud-shape.acceptance.test.ts
tests/clouds.acceptance.test.ts tests/clouds.unit.test.ts tests/flight.test.ts`;
érintett fájlokra ESLint és Prettier.

## 4. feladat — Determinisztikus csomóforma és szín [x]

**Fájlok:** `src/clouds.ts`, `tests/cloud-shape.fixtures.ts`,
`tests/cloud-shape.acceptance.test.ts`, `tests/clouds.unit.test.ts`.
**AC:** AC1–AC5, AC10–AC12. **Kockázat:** magas.

**Interfész:** `CloudAppearance` helyenként három pozitív `axes` értéket,
`color` palettaértéket, csomóazonosítót és létrehozáskori egységvektoros
`centerAtBirth` középpontot tárol; `CloudSystem.appearances` a `clouds`
tömbbel azonos 450 hosszú, helyenként újrahasznosított külön adatsor. A
középpont a szél alatt sem módosul, és kizárólag a csomó születéskori
geometriáját írja le; újrahasznosításnál le kell cserélni. A `Cloud.position`,
`size`, `alpha` és állapot továbbra is a logikai modell része. Az ellipszoid
abszolút mérete `axes × size`.

Az indulás és az utánpótlás közös alakgenerátora legyen
`generateClusterShape(count: number, random: () => number, scale: number)` a
`src/clouds.ts` fájlban; eredménye elemenként `localOffset: Vector2`,
`baseSize: number` és `axes: Vector3`. Azonos seed és elemszám mellett a
`scale` a lokális eltolást és a `baseSize`-ot egyaránt szorozza, az `axes`
arányokat nem változtatja. A `rescaleProbe` ebből a ténylegesen használt
generátorból olvassa a tesztértékeket, nem számol külön helyettesítő alakot.
A választott végső csomóléptéket az érintősíkra vetített tényleges méret
alapján kell beállítani, hogy a bolygó görbülete mellett is teljesüljenek a
kategóriahatárok.

Paletta sRGB hexben: `#ffffff`, `#f7f6f2`, `#e7e9eb`, `#e3ebf0`; egy
csomón belül azonos szín. A rögzített seed 34 induló 75 csomójában legyen
mindhárom, specifikáció szerinti méretkategória. A csomó léptéke az elemek
és lokális eltolások mindegyikére érvényes; a tényleges mért szélesség a
`0.75B..3B` tartományban van. Minden csomó elemeiből képezz összefüggő
átfedési gráfot anélkül, hogy az elemek azonos helyre kerülnének.

Használd az injektált randomforrást létrehozáskor, ne a renderelési
ciklusban. A szabad helyek megjelenési adatait sikeres új csomónál
maradéktalanul írd felül; animáció alatt ne változtasd a tengelyarányokat
vagy színeket. A csomó növelése ne módosítsa a 450-es korlátot.

**További egységtesztek:** `újrahasznosított hely korábbi színe és tengelyei`
→ az új csomó értékei szerepelnek; `azonos seed` → azonos minden megjelenési
adat; `eltérő seed` → eltérő alak vagy szín; `konstans random` → véges,
összefüggő csomó és véges futási idő. **Red → green:** AC1–AC5 modellrészei,
AC11. **Parancs:** `npm test -- tests/cloud-shape.acceptance.test.ts
tests/clouds.unit.test.ts`; érintett fájlokra ESLint és Prettier.

## 5. feladat — Zajos geometria, szín és WebGL [x]

**Fájlok:** `src/cloud-renderer.ts`, `src/main.ts`,
`tests/cloud-renderer.test.ts`, `tests/cloud-shape.acceptance.test.ts`,
`e2e/cloud-shape.e2e.ts`, `e2e/clouds.e2e.ts`. **AC:** AC2–AC7, AC10,
AC12. **Kockázat:** magas.

**Interfész:** `createCloudRenderer(scene: Scene, clouds: readonly Cloud[],
radius: number, appearances: readonly CloudAppearance[])` egy
`{ mesh, update(clouds, appearances) }` objektumot ad. A két adatsor hossza
eltéréskor explicit hiba; a `mesh` és pufferei az életciklus során
újrahasznosulnak.

Használj egy közös, kellően részletes, induláskor egyszer, determinisztikus
folytonos 3D zajjal deformált geometriát; a sugárirányú elmozdulás minden
csúcsnál legfeljebb 0,1-szeres, a normálisokat számold újra. Az
`InstancedMesh` mátrix az állapot aktuális méretével szorozza a három
tengelyarányt, a példányonkénti szín a megadott palettából származik, a
meglévő példányalfa és átfedési viselkedés nem vész el.

A renderelt gömbközéppont sugara a lehető legkisebb olyan állandó érték,
amely az engedélyezett legnagyobb, zajjal növelt radiális félmagasság és a
10-es bolygósugár mellett minden megengedett csúcsot kívül tart. Ezt a
korlátot a választott generátortartományból vezesd le és teszteld, ne csak a
mintára. A `mesh.boundingSphere` tartalmazza a legnagyobb deformált
geometriát is. Az ütközés továbbra is a logikai szögön alapul.

A smoke-only `?cloud-test=shape` jelenetet az 1. feladat WebGL-szerződéséhez
valósítsd meg; normál buildben ne jelenjen meg teszt-UI. A meglévő
`instance-alpha`, hiba- és repülési smoke nem sérülhet.

**További egységtesztek:** `pólus és maximális méret` → véges mátrix,
minden deformált csúcs sugara legalább 10; `határológömb maximális szél és
méret alatt` → nem vágja le; `új szín nem érinti a másik példányt` →
külön attribútumértékek; `megjelenésből eloszlás` → arányok, méret és alfa
folytonos. **Red → green:** AC2–AC7 és a WebGL-teszt. **Parancs:** `npm test
-- tests/cloud-shape.acceptance.test.ts tests/cloud-renderer.test.ts`;
`npm run test:smoke -- e2e/cloud-shape.e2e.ts e2e/clouds.e2e.ts
e2e/smoke.e2e.ts`; érintett fájlokra ESLint és Prettier.

## 6. feladat — Dokumentáció és teljes körű érintett ellenőrzés

**Fájlok:** `docs/clouds.md`, szükség szerint az 1–5. feladat tesztjei.
**AC:** AC1–AC14.

Dokumentáld a modell/renderadat határt, lokális tengelyeket, méretkategóriákat,
palettát, deformációt, földfelszíni távolságot, távoli utánpótlást,
erőforrás-újrahasznosítást és a tényleges baseline/jelölt benchmarkadatokat.
A régi repülőfüggetlen utánpótlás leírását és tesztjét frissítsd. A régi
KAN-23 előtti mérés ne legyen az új AC13 referencia.

Futtasd a tényleges baseline-fájllal, ugyanazon környezetben:

```bash
npm test -- tests/cloud-shape.acceptance.test.ts tests/clouds.acceptance.test.ts tests/clouds.unit.test.ts tests/cloud-renderer.test.ts tests/flight.test.ts tests/cloud-benchmark.test.ts
npm run test:smoke -- e2e/cloud-shape.e2e.ts e2e/clouds.e2e.ts e2e/smoke.e2e.ts
CLOUD_BENCHMARK_BASELINE=/abszolut/utvonal/baseline.json npx playwright test --config=playwright.cloud-benchmark.config.ts
npm run typecheck
npm run build
npx eslint src/clouds.ts src/cloud-renderer.ts src/main.ts tests/cloud-shape.fixtures.ts tests/cloud-shape.acceptance.test.ts tests/clouds.acceptance.test.ts tests/clouds.unit.test.ts tests/cloud-renderer.test.ts tests/flight.test.ts tests/cloud-benchmark.test.ts e2e/cloud-shape.e2e.ts e2e/clouds.e2e.ts bench/cloud-performance.e2e.ts scripts/cloud-benchmark.mjs
npx prettier --check src/clouds.ts src/cloud-renderer.ts src/main.ts tests/cloud-shape.fixtures.ts tests/cloud-shape.acceptance.test.ts tests/clouds.acceptance.test.ts tests/clouds.unit.test.ts tests/cloud-renderer.test.ts tests/flight.test.ts tests/cloud-benchmark.test.ts e2e/cloud-shape.e2e.ts e2e/clouds.e2e.ts bench/cloud-performance.e2e.ts scripts/cloud-benchmark.mjs docs/clouds.md
graphify update .
```

A benchmark hiánya, hibája vagy 10%-nál nagyobb romlása esetén AC13 **nem
igazolt**. A végső beszámoló minden AC-hez és feladathoz nevezze meg a
tesztet és a tényleges eredményt.

## Lefedettségi tábla

Az AC1–AC12 és AC14 sorok tesztje a
`tests/cloud-shape.acceptance.test.ts` azonos AC-számú tesztje.

| Követelmény | Feladat    | Kiegészítő teszt                                        |
| ----------- | ---------- | ------------------------------------------------------- |
| AC1         | 1, 4, 6    | meglévő kezdőállapot-teszt                              |
| AC2         | 1, 4, 5, 6 | `tests/cloud-renderer.test.ts` mátrix                   |
| AC3         | 1, 4, 5, 6 | `e2e/cloud-shape.e2e.ts` átfedés                        |
| AC4         | 1, 2, 4, 6 | módosítás előtti B referencia                           |
| AC5         | 1, 4, 5, 6 | `e2e/cloud-shape.e2e.ts` szín                           |
| AC6         | 1, 5, 6    | `e2e/cloud-shape.e2e.ts` zajos sziluett                 |
| AC7         | 1, 5, 6    | pólus, maximum és határológömb                          |
| AC8         | 1, 3, 6    | 0,5 radiános határ                                      |
| AC9         | 1, 3, 6    | 32 jelölt és hiányzó szabad hely                        |
| AC10        | 1, 3–6     | érintett KAN-23 életciklus- és széltesztek              |
| AC11        | 1, 4, 6    | seedelt reprodukálhatóság                               |
| AC12        | 1, 3–6     | erőforrás-identitás és hiba                             |
| AC13        | 1, 2, 6    | `bench/cloud-performance.e2e.ts` teljes képkockaidő-p95 |
| AC14        | 1, 6       | dokumentáció és böngészős füsttesztek                   |

## Graphify queries

```bash
graphify query "CloudSystem populateCluster respawn Cloud random"
graphify query "cloud-benchmark.mjs cloud-performance.e2e.ts"
graphify path "src/main.ts::start()" "CloudSystem" --undirected
graphify query "CloudSystem Cloud populateCluster"
graphify query "createCloudRenderer Cloud InstancedMesh update"
graphify query "clouds.md cloud-performance.e2e.ts"
```
