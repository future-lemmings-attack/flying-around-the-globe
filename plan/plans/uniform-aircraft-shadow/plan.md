Spec: plan/spec/uniform-aircraft-shadow/spec.md
Execution: inline

# A repülőárnyék egységes árnyalatának megvalósítási terve

**Cél:** A teljes repülőárnyék egyszeres árnyalattal jelenjen meg a meglévő
sziluett és a korábbi felhő-, illetve repülőtakarás megtartásával.

**Architektúra:** Először a tényleges játékbeli, külön kizárás nélkül
létrehozott árnyékkal és külön átfedési esetekkel reprodukáljuk a sötétedést.
Az igazolt okot a `createAircraftShadow()` lehető legkisebb módosításával
javítjuk; a korábbi képi tesztek védik a három réteg kapcsolatát.

**Technológia:** TypeScript, Three.js, Playwright, Vitest, Vite.

## Korlátok és hatáselemzés

- Ne változzon az egyszeres árnyék színe (`0x171a1f`), opacitása (`0.22`),
  az alakja, helye, mérete, a repülés, a kamera vagy a felhők működése.
- A `start()` közvetlenül használja a `createAircraftShadow()` függvényt
  kizárt alkatrészek nélkül. A jelenlegi klón több meshből áll, kétoldalas,
  átlátszó és nem ír mélységet: ez lehetséges, de még nem igazolt oka a
  többszörös sötétítésnek.
- A `createPlane()` és az árnyék kapcsolata több közösséget érint, a
  repülő törzsét takaró `AIRCRAFT_STENCIL_BIT` pedig már foglalt. A 2. feladat
  **nagy kockázatú**: a korábbi repülő–árnyék–felhő takarást meg kell őrizni.
- Az esetleges sziluett-összevonásnál ugyanazon mesh több felületét és
  különböző meshek átfedését is kezelni kell; nem elég kizárni a kabint.
- Ne változzon a publikus interfész, a kifejezett kizárások, az üres modell
  tartalék árnyéka és az élettartam-kezelés. A létrehozott erőforrásokat
  a meglévő `dispose()` szabadítsa fel.
- Ne adj új csomagot, és ne változtasd meg a felhők vagy az eredeti repülő
  anyagait a teszt kedvéért. A referencia és az alkatrész-maszk kizárólag
  a teszt saját külön jelenetében készüljön.

## 1. feladat: elfogadási tesztek és reprodukció (AC1–AC7)

**Fájlok:** új `e2e/uniform-aircraft-shadow.e2e.ts`; meglévő kontrollok:
`e2e/shadow-aircraft-layering.e2e.ts`,
`e2e/shadow-cloud-occlusion.e2e.ts`,
`tests/aircraft-shadow-exclusions.test.ts`,
`tests/shadow-maneuver-height.test.ts`, `tests/shadows.test.ts`.

**Interfész:** a böngészős teszt a meglévő `createPlane()`,
`createAircraftShadow(scene, aircraft, surfaceRadius, excludedObjects?)`
és `createManeuvers()` függvényeket használja. A `measure()` csak
tesztsegéd, nem éles felület.

- [x] Készítsd el az alábbi kitöltött arrange/act/assert vázat. Az összes
      számláló és különbség tényleges visszaolvasott WebGL-pixelekből jön:

```ts
import { expect, test, type Page } from "@playwright/test";

type Pose =
  | "straight"
  | "left"
  | "right"
  | "loop-quarter"
  | "loop-half"
  | "roll-quarter"
  | "roll-half";
type Shape = "plane" | "separate-meshes" | "single-mesh" | "fallback";
type Options = { pose: Pose; shape: Shape; excludeCanopy?: boolean };
type Result = {
  interiorPixels: number;
  bodyCanopyOverlapPixels: number;
  geometryOverlapPixels: number;
  canopyOnlyPixels: number;
  silhouetteMismatchPixels: number;
  maxReferenceDifference: number;
  maxOverlapDifference: number;
  shadowRadiusError: number;
  shadowRotationError: number;
  sourceCanopyVisible: boolean;
  excludedCanopyHidden: boolean;
  repeatedFrameDifference: number;
};

async function openEmptyPage(page: Page): Promise<void> {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
}

async function measure(page: Page, options: Options): Promise<Result> {
  return page.evaluate(async (selected) => {
    // Arrange:
    // - Importáld a three, shadows, plane, maneuvers és scale modulokat a
    //   shadow-cloud-occlusion.e2e.ts mintájára. A 128×128-as renderer
    //   antialias:false, stencil:true; háttere egyszínű, a felhő és az
    //   eredeti repülő nincs a tesztképben. A háttér előtt a tényleges
    //   árnyék látható, az éles rendererhez tartozó színtérrel.
    // - A "plane" esetben createPlane() és createAircraftShadow(scene,
    //   plane.group, () => RADIUS) a tényleges játékbeli hívás: ne adj át
    //   kizárást. A forrásgépet ne add a renderelt jelenethez.
    // - Állítsd be a valós plane.update() és shadow.update() használatával
    //   a bankot: left -0,4, right +0,4. A createManeuvers() adja a hurok
    //   0,55/1,1 s és az első hurok utáni orsó 0,35/0,7 s állapotát.
    //   Az aircraft és az árnyék egymáshoz képesti transzformációja éles.
    // - A "separate-meshes" esetben két, bizonyíthatóan egymásra vetülő,
    //   külön Mesh alkossa a forráscsoportot. A "single-mesh" esetben egy
    //   BufferGeometry két egymásra vetülő felületet tartalmazzon. Mindkettő
    //   ugyanazon createAircraftShadow()-n keresztül rajzolódjon.
    // - A "fallback" eset üres Groupot használjon. A kizárásos plane eset
    //   csak a plane.canopy objektumot adja át excludedObjects-ként.
    //
    // Act:
    // - Olvasd vissza a hátteret és a tényleges árnyékot, majd ugyanazon
    //   háttéren egyetlen egyszer kirajzolt 0x171a1f színű, 0.22 opacitású,
    //   egyoldalas sík referencia-pixelét. A referencia ne a módosítható
    //   árnyékanyagból vagy az árnyékkép átlagából számolódjon.
    // - Az elvárt sziluettmaszkot a forrásgeometriákból, külön tesztjelenetben,
    //   átlátszatlan fehér anyaggal és keverés nélkül képezd. A törzs, a
    //   kabin és a légcsavar egyedi maszkját is rajzold ki, majd vedd ezek
    //   unióját; kizáráskor a kabin maradjon ki az unióból. Ne az éles
    //   árnyékrendszer esetleg elrejtett geometriáiból építsd az elvárást.
    //   A forrás geometriája a tényleges árnyék-transzformációt kapja,
    //   de a hely, méret és forgás megőrzését függetlenül is ellenőrizd a
    //   meglévő projekció és plane.model állapota alapján.
    // - A synthetic esetekben a két felületet egymástól függetlenül is
    //   maszkolva képezd a metszetüket. Az AC1-hez a törzs- és kabinmaszk
    //   metszetét és az önálló kabinrészét is számold meg. Érvényes
    //   determinisztikus kameranézet választható, de a modell és árnyéka
    //   transzformációja nem módosítható az átfedés kikényszerítésére.
    // - A maszkból csak teljesen fedett belső pixeleket mérj: erodáld az
    //   uniót és a metszeteket egy pixellel. Számold meg a tényleges és az
    //   elvárt sziluett eltérő belső pixeleit. A referencia és az árnyék
    //   maximális RGB-csatornaeltérését külön mérd az egész belső unióban
    //   és az igazolt átfedésben. A nem átfedő háttér maradjon változatlan.
    // - Ugyanazzal a rendererrel rajzolj egymást követő két képkockát:
    //   az első után mozgasd el a forrásgépet, frissítsd az árnyékot,
    //   majd vesd össze a második képet egy azonos állapotú, friss
    //   rendereléssel. Ez ellenőrzi, hogy nem marad előző képkockából maszk.
    // - Mérd az árnyékmodell origójának felszínmagasság-hibáját és a
    //   plane.model forgásától mért szögeltérését. Ellenőrizd a forrás
    //   kabin láthatóságát és a kifejezett kizárás állapotát; dispose().
    //
    // Return: az összes Result mező ténylegesen mért értéke, nem konstans.
  }, options);
}

test("AC1 és AC6: a kabin és a törzs árnyalata egyszeres", async ({ page }) => {
  await openEmptyPage(page);
  const result = await measure(page, { pose: "straight", shape: "plane" });
  expect(result.interiorPixels).toBeGreaterThan(5);
  expect(result.bodyCanopyOverlapPixels).toBeGreaterThan(5);
  expect(result.maxReferenceDifference).toBeLessThanOrEqual(2);
  expect(result.maxOverlapDifference).toBeLessThanOrEqual(2);
});

for (const shape of ["separate-meshes", "single-mesh"] as const) {
  test(`AC2: ${shape} átfedése egyszer sötétít`, async ({ page }) => {
    await openEmptyPage(page);
    const result = await measure(page, { pose: "straight", shape });
    expect(result.geometryOverlapPixels).toBeGreaterThan(5);
    expect(result.maxOverlapDifference).toBeLessThanOrEqual(2);
  });
}

for (const pose of [
  "straight",
  "left",
  "right",
  "loop-quarter",
  "loop-half",
  "roll-quarter",
  "roll-half",
] as const) {
  test(`AC3 és AC4: egységes teljes sziluett ${pose} alatt`, async ({
    page,
  }) => {
    await openEmptyPage(page);
    const result = await measure(page, { pose, shape: "plane" });
    expect(result.interiorPixels).toBeGreaterThan(5);
    expect(result.bodyCanopyOverlapPixels).toBeGreaterThan(5);
    expect(result.maxReferenceDifference).toBeLessThanOrEqual(2);
    expect(result.silhouetteMismatchPixels).toBe(0);
    expect(result.shadowRadiusError).toBeLessThan(1e-8);
    expect(result.shadowRotationError).toBeLessThan(1e-8);
    expect(result.repeatedFrameDifference).toBeLessThanOrEqual(2);
  });
}

test("AC4: a kabin külső sziluettje és kizárása is megmarad", async ({
  page,
}) => {
  await openEmptyPage(page);
  const views: Result[] = [];
  for (const pose of ["left", "right", "roll-quarter", "roll-half"] as const)
    views.push(await measure(page, { pose, shape: "plane" }));
  const excluded = await measure(page, {
    pose: "left",
    shape: "plane",
    excludeCanopy: true,
  });
  expect(
    Math.max(...views.map((result) => result.canopyOnlyPixels)),
  ).toBeGreaterThan(5);
  for (const result of views) expect(result.silhouetteMismatchPixels).toBe(0);
  expect(excluded.silhouetteMismatchPixels).toBe(0);
  expect(excluded.sourceCanopyVisible).toBe(true);
  expect(excluded.excludedCanopyHidden).toBe(true);
});

test("AC7: a tartalék árnyék egyszeres és látható", async ({ page }) => {
  await openEmptyPage(page);
  const result = await measure(page, { pose: "straight", shape: "fallback" });
  expect(result.interiorPixels).toBeGreaterThan(5);
  expect(result.maxReferenceDifference).toBeLessThanOrEqual(2);
  expect(result.silhouetteMismatchPixels).toBe(0);
});
```

- [x] AC5: futtasd változtatás nélkül a meglévő
      `shadow-aircraft-layering.e2e.ts` és `shadow-cloud-occlusion.e2e.ts`
      képi teszteket. Ezek ellenőrzik a repülő és felhő általi takarást és
      az áttetsző elemek színkeverését.
- [x] AC7: a fenti teszt mellett futtasd a meglévő
      `aircraft-shadow-exclusions.test.ts`, `shadows.test.ts` és
      `shadow-maneuver-height.test.ts` teszteket, majd a 3. feladat
      típus-, lint- és formázásellenőrzését.
- [x] `npx playwright test e2e/uniform-aircraft-shadow.e2e.ts --workers=1`
      – a javítás előtt legalább az AC1/AC2 vagy AC3 tényleges,
      nem üres átfedési pixelkülönbségen bukjon. Importhiba, WebGL-hiba,
      hiányzó átfedés vagy a referencia hibája nem érvényes reprodukció.
      A meglévő működést őrző tesztek már ekkor is lehetnek zöldek.
- [x] A piros futtatás előtt rögzítsd a kiválasztott kameranézetet és az
      elvárt árnyéktranszformációt; a referencia ne kövesse és ne rejtse el
      az éles megvalósítás későbbi sziluett- vagy pozícióváltozását.

## 2. feladat: az igazolt többszörös sötétítés megszüntetése (AC1–AC7)

**Nagy kockázatú.**

**Fájlok:** elsődlegesen `src/shadows.ts`; ha a bizonyított ok ezt
elkerülhetetlenné teszi, `src/main.ts` és a hozzájuk tartozó célzott
tesztek. Dokumentáció: `docs/shadows.md`.

- [x] A piros képi teszt és a különálló/azonos mesh esete alapján azonosítsd
      a tényleges okot, beleértve a kétoldalas felületeket és a keverést.
- [x] Javítsd az átfedő képpontok összetételét a lehető legkisebb változással.
      Tartsd meg a pilótafülke hozzájárulását, a tényleges egyesített
      sziluettet és az egyetlen kirajzolás eredeti színét és fedését.
- [x] Az `AIRCRAFT_STENCIL_BIT` törzstakarása és az előző képkocka után
      tiszta renderelés továbbra is működjön; a fallback, kizárások és
      `dispose()` is maradjon helyes. Az erőforrások és képkockánkénti
      foglalások tekintetében használd a meglévő mintát.
- [x] A megváltozott logikára szükség esetén célzott egységteszt:
      kifejezett kabinkizárás, üres csoport, több mesh és ismételt
      `update()`/`dispose()`. A képi tesztet ne helyettesítsd puszta
      anyagbeállítás-vizsgálattal.
- [x] Frissítsd a `docs/shadows.md` árnyékösszetételről szóló részét.
- [x] Az 1. feladat új tesztjei és a korábbi takarási tesztek mind zöldek.

## 3. feladat: célzott ellenőrzés (AC1–AC7)

- [x] `npx playwright test e2e/uniform-aircraft-shadow.e2e.ts e2e/shadow-aircraft-layering.e2e.ts e2e/shadow-cloud-occlusion.e2e.ts --workers=1`
      – minden érintett képi teszt sikeres.
- [x] `npm test -- tests/shadow-render-order.test.ts tests/shadow-maneuver-height.test.ts tests/aircraft-shadow-exclusions.test.ts tests/shadows.test.ts`
      – minden érintett egységteszt sikeres.
- [x] `npm run typecheck` – sikeres.
- [x] `npx eslint src/shadows.ts e2e/uniform-aircraft-shadow.e2e.ts` –
      sikeres; bővítsd a ténylegesen módosított további TypeScript-fájlokkal.
- [x] `npx prettier --check plan/spec/uniform-aircraft-shadow/spec.md plan/plans/uniform-aircraft-shadow/plan.md src/shadows.ts e2e/uniform-aircraft-shadow.e2e.ts docs/shadows.md`
      – sikeres; bővítsd a további módosított fájlokkal.
- [x] Kódmódosítás után futtasd: `graphify update .`.
- [x] Követelményenként és feladatonként add meg a teszt nevét és valódi
      eredményét; nem mért követelményt ne jelölj teljesítettnek.

## Lefedettség

| Követelmény | Feladat | Teszt vagy ellenőrzés                                                                    |
| ----------- | ------- | ---------------------------------------------------------------------------------------- |
| AC1         | 1–3     | `AC1 és AC6: a kabin és a törzs árnyalata egyszeres`                                     |
| AC2         | 1–3     | `AC2: separate-meshes ...` és `AC2: single-mesh ...`                                     |
| AC3         | 1–3     | `AC3 és AC4: egységes teljes sziluett ... alatt`                                         |
| AC4         | 1–3     | `AC3 és AC4 ...`, `AC4: a kabin külső sziluettje és kizárása is megmarad`                |
| AC5         | 1–3     | `shadow-aircraft-layering.e2e.ts`, `shadow-cloud-occlusion.e2e.ts`                       |
| AC6         | 1–3     | `AC1 és AC6 ...`, egyszeres referencia, piros–zöld teszt                                 |
| AC7         | 1–3     | `AC7: a tartalék árnyék egyszeres és látható`, kizárástesztek és 3. feladat ellenőrzései |

## Graphify queries

```text
graphify query "createAircraftShadow canopy overlapping mesh opacity stencil uniform silhouette tests"
graphify path "src/main.ts::start" "createAircraftShadow" --undirected
graphify path "createAircraftShadow" "createPlane" --undirected
graphify query "shadow-aircraft-layering.e2e.ts shadow-cloud-occlusion.e2e.ts renderCase"
graphify explain "createAircraftShadow"
```
