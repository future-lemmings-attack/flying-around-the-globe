Spec: plan/spec/shadow-aircraft-layering/spec.md
Execution: inline

# A repülő és árnyéka takarásának megvalósítási terve

**Cél:** A repülő árnyéka ne jelenjen meg a gép előtt, miközben a felhők
továbbra is eltakarják az árnyékot.

**Architektúra:** Először valódi Three.js geometriával és anyagokkal,
Playwrightban reprodukáljuk a hibát. Ezután a bizonyított okot a repülő,
árnyéka és a felhők kapcsolatának lehető legkisebb módosításával javítjuk,
anélkül hogy megváltoztatnánk a repülési logikát.

**Technológia:** TypeScript, Three.js, Playwright, Vitest, Vite.

## Korlátok és hatáselemzés

- Ne változzon az irányítás, a manőverek pályája, a kamera, a felhők
  megjelenése vagy a felhőárnyékok viselkedése.
- A meglévő sziluettet, eltolást, átlátszóságot, felszínmagasságot,
  manőverkövetést és publikus interfészeket lehetőség szerint meg kell őrizni.
- A `createAircraftShadow()` átlátszó klónja jelenleg `renderOrder = 1`
  és `depthWrite = false` beállítást használ; a felhők sorrendje 2, a
  kabintetőé 3, a légcsavaré 4. A törzs átlátszatlan. Ezek megfigyelések,
  nem bizonyított hibamechanizmusok.
- Az előző `e2e/shadow-cloud-occlusion.e2e.ts` tesztben a repülő forrása
  nincs a jelenethez adva, így az önmagában nem bizonyítja az AC1/AC4-et.
- Graphify: a `start()` közvetlenül hívja a `createAircraftShadow()` és
  `createClouds()` függvényeket; a `createPlane()` és az árnyék között
  következtetett kapcsolat is van. A 2. feladat **nagy kockázatú**, mert
  a jelenet több, átlátszó és átlátszatlan eleme között érinti a takarást.
- A referencia-képet a teszt külön renderelési menetben hozza létre;
  az éles implementáció anyag- vagy sorrendértékeinek egyszerű lemásolása
  nem elfogadható referencia.
- Csak feladatban érintett teszteket futtass. Új függőség, teszt kedvéért
  bevezetett éles API vagy kézi commit nem része a feladatnak.

## 1. feladat: elfogadási tesztek először (AC1–AC8)

**Fájlok:** új `e2e/shadow-aircraft-layering.e2e.ts`; meglévő kontrollok:
`e2e/shadow-cloud-occlusion.e2e.ts`, `e2e/aircraft.e2e.ts`,
`tests/shadow-maneuver-height.test.ts`,
`tests/aircraft-shadow-exclusions.test.ts`, `tests/shadows.test.ts`.

**Interfész:** a böngészős segéd a meglévő `createPlane()`,
`createAircraftShadow(scene, aircraft, surfaceRadius, excludedObjects?)`,
`createClouds()` és `createManeuvers()` függvényeket használja. A
`measureLayering()` kizárólag tesztkód, nem éles interfész.

- [x] Készítsd el az alábbi kitöltött arrange/act/assert vázat. A segéd
      megadott méréseit tényleges WebGL-pixelekből kell kiszámítani:

```ts
import { expect, test, type Page } from "@playwright/test";

type Pose =
  | "straight"
  | "left"
  | "right"
  | "loop-start"
  | "loop-quarter"
  | "loop-half"
  | "loop-three-quarter"
  | "loop-end"
  | "roll-start"
  | "roll-quarter"
  | "roll-half"
  | "roll-three-quarter"
  | "roll-end";

type Measurement = {
  bodyShadowOverlap: number;
  uncoveredShadowPixels: number;
  visibleUncoveredShadowPixels: number;
  maxBodyDifference: number;
  tripleOverlap: number;
  maxTripleDifference: number;
  canopyShadowOverlap: number;
  maxCanopyDifference: number;
  propellerShadowOverlap: number;
  maxPropellerDifference: number;
  shadowRadiusError: number;
  shadowRotationError: number;
};

async function openEmptyPage(page: Page): Promise<void> {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
}

async function measureLayering(page: Page, pose: Pose): Promise<Measurement> {
  return page.evaluate(async (selectedPose) => {
    // Arrange:
    // 1. Dinamikusan importáld a three, plane, shadows, clouds, maneuvers
    //    és scale modulokat a shadow-cloud-occlusion.e2e.ts mintájára.
    //    Állíts be 128×128-as, antialias nélküli WebGLRenderer-t, tényleges
    //    felszínt, jelenetvilágítást és a valós plane.group-ot a jelenetben.
    // 2. A createAircraftShadow() a valódi gépet és a tényleges
    //    surfaceRadius függvényt kapja; az állapotot plane.update(), majd
    //    shadow.update(maneuvers, bank, plane.model) állítsa elő.
    //    A bal/jobb bank -0,4/+0,4 radián; az E-állapotokat a valós
    //    createManeuvers().start()/update() adja.
    //    A hurok időpontjai 0, 0,55, 1,1, 1,65, 2,2 s; az orsó előtt
    //    fejezd be a hurkot, utána 0, 0,35, 0,7, 1,05, 1,4 s.
    // 3. Egy createClouds() által létrehozott tényleges shaderes felhőt
    //    helyezz az átfedési tartományba; minden más felhőt rejts el.
    //    A részben átlátszó felhő és az árnyék ne tűnjön el.
    // 4. A kamera és gép normálját a main.ts repülési képkockája szerint
    //    állítsd be; a kamera helyzete/vetítése az átfedés kiméréséhez
    //    determinisztikus lehet, de a modell és az árnyék transzformációit
    //    nem szabad egymáshoz képest a teszt kedvéért eltolni.
    //
    // Act:
    // 5. Olvass vissza külön háttér-, törzs-, kabin-, légcsavar-, árnyék-,
    //    felhő- és teljesjelenet-képeket, az eredeti anyagokkal. A
    //    komponensek külön képei adják a pixelenkénti jelenlétmaszkokat;
    //    a háttérhez képest legalább 3 RGB-érték eltérést tekints jelenlétnek.
    // 6. Készíts független referenciát: rendereld a felszínt és árnyékot,
    //    majd az előtte lévő felhőt, végül a repülő tényleges, eredeti
    //    anyagú elemeit külön rendereléssel az előtérbe. A rétegek közti
    //    mélységi puffert a tesztreferenciához töröld, a színpuffert ne.
    //    A törzs, kabintető és légcsavar referenciájához külön kapcsold
    //    be a megfelelő valódi repülőrészt; így az áttetsző elemek tényleges
    //    keverése mérhető. Ne állítsd át a valódi anyagok átlátszóságát.
    //    Minden ilyen referencia párja a teljes render azonos, külön
    //    láthatóvá tett repülőrész-készlettel, azonos kamerával, fénnyel és
    //    színtérrel; ne hasonlíts eltérő összetételű jeleneteket.
    //    A felhő legyen az árnyék előtt és a repülő mögött a tesztképen;
    //    ez a kiválasztott jelenet érvényes rétegsorrendje.
    // 7. A teljes jelenet és referencia legnagyobb RGB-különbségét számold
    //    ki külön a törzs+árnyék, mindhárom réteg, kabin+árnyék és
    //    légcsavar+árnyék metszetében. Az uncoveredShadowPixels az
    //    árnyékmaszk repülő- és felhőmaszkon kívüli része;
    //    visibleUncoveredShadowPixels ezek közül a teljes képen is
    //    háttértől eltérő pixelek száma.
    // 8. Mérd a shadow modellorigójának sugárhibáját a konfigurált
    //    felszínmagasságtól, valamint a klón és forrásmodell forgásának
    //    eltérését radiánban. Szabadítsd fel a teszt erőforrásait.
    //
    // Return: az összes fenti Measurement mező ténylegesen mért értéke.
    // Egyik átfedési számláló sem lehet mesterségesen beégetett konstans.
  }, pose);
}

test("AC1: a törzs takarja az árnyékot, a szabad árnyékrész látható", async ({
  page,
}) => {
  await openEmptyPage(page);
  const result = await measureLayering(page, "straight");
  expect(result.bodyShadowOverlap).toBeGreaterThan(5);
  expect(result.uncoveredShadowPixels).toBeGreaterThan(5);
  expect(result.visibleUncoveredShadowPixels).toBeGreaterThan(5);
  expect(result.maxBodyDifference).toBeLessThanOrEqual(2);
});

for (const pose of [
  "straight",
  "left",
  "right",
  "loop-start",
  "loop-quarter",
  "loop-half",
  "loop-three-quarter",
  "loop-end",
  "roll-start",
  "roll-quarter",
  "roll-half",
  "roll-three-quarter",
  "roll-end",
] as const) {
  test(`AC2: helyes törzstakarás ${pose} alatt`, async ({ page }) => {
    await openEmptyPage(page);
    const result = await measureLayering(page, pose);
    expect(result.bodyShadowOverlap).toBeGreaterThan(5);
    expect(result.visibleUncoveredShadowPixels).toBeGreaterThan(5);
    expect(result.maxBodyDifference).toBeLessThanOrEqual(2);
  });
}

test("AC3: a felhő és a törzs együtt is helyesen takarja az árnyékot", async ({
  page,
}) => {
  await openEmptyPage(page);
  const result = await measureLayering(page, "straight");
  expect(result.tripleOverlap).toBeGreaterThan(5);
  expect(result.maxTripleDifference).toBeLessThanOrEqual(2);
});

test("AC4: az áttetsző repülőrészek mögött marad az árnyék", async ({
  page,
}) => {
  await openEmptyPage(page);
  const result = await measureLayering(page, "straight");
  expect(result.canopyShadowOverlap).toBeGreaterThan(5);
  expect(result.maxCanopyDifference).toBeLessThanOrEqual(2);
  expect(result.propellerShadowOverlap).toBeGreaterThan(5);
  expect(result.maxPropellerDifference).toBeLessThanOrEqual(2);
});

test("AC5: az árnyék magassága és fordulása követi a modellt", async ({
  page,
}) => {
  await openEmptyPage(page);
  for (const pose of [
    "left",
    "right",
    "loop-quarter",
    "roll-quarter",
  ] as const) {
    const result = await measureLayering(page, pose);
    expect(result.shadowRadiusError).toBeLessThan(1e-8);
    expect(result.shadowRotationError).toBeLessThan(1e-8);
    expect(result.visibleUncoveredShadowPixels).toBeGreaterThan(5);
  }
});
```

- [x] Az AC6-ot a meglévő
      `explicitly excluded parts remain visible on the aircraft`,
      `the fallback shadow also renders before clouds`, a
      `shadow-cloud-occlusion.e2e.ts` `AC5` és a `shadows.test.ts`
      `AC11: invalid radii and heights throw` tesztje ellenőrzik.
      Ha valamelyik szükséges hibaágat
      nem fedik le, az 1. feladatban add hozzá az adott bemenethez tartozó
      viselkedést ellenőrző tesztet.
- [x] Az AC7 bizonyítéka a fenti AC1–AC4 pixelmérés és a következő piros–zöld
      futtatás. AC8-nál a 3. feladat teszt-, lint-, formázási és
      típusellenőrző parancsainak sikeres kilépése az ellenőrzés.
- [x] `npx playwright test e2e/shadow-aircraft-layering.e2e.ts --workers=1`
      – a javítás előtt legalább egy releváns, átfedést igazoló pixelteszt
      bukjon a tényleges takarási különbségen. Az AC5 és AC6 meglévő
      viselkedést őrző tesztje zöld is lehet. Importhiba, hiányzó WebGL vagy
      nullás átfedés nem érvényes reprodukció.
- [x] Ha egy valós állapotban a repülő és az árnyék nem fedheti egymást a
      megadott nézetből, ne hamisíts átfedést a transzformációk módosításával:
      használj érvényes determinisztikus kameranézetet; ezt és a nem üres
      maszkokat dokumentáld. A kezelőgombok működését a meglévő
      `e2e/aircraft.e2e.ts` külön igazolja.

## 2. feladat: a bizonyított hiba javítása (AC1–AC7)

**Nagy kockázatú.**

**Érintett fájlok:** elsődlegesen `src/shadows.ts`; a vizsgálat alapján
szükség esetén `src/plane.ts`, `src/clouds.ts` vagy `src/main.ts`. Az
érintett tesztek a fenti fájlok; dokumentáció: `docs/shadows.md`, szükség
szerint `docs/browser-tests.md`.

- [x] A piros tesztből különítsd el a mélységi összehasonlítás, rajzolási
      sorrend és tényleges geometriai átfedés hatását. Rögzítsd az igazolt
      okot; ne következtess pusztán `renderOrder` alapján.
- [x] A legkisebb, AC1–AC4-nek megfelelő javítást alkalmazd úgy, hogy a
      felhő–árnyék kapcsolat ne romoljon; ne módosítsd a repülési fizikát.
- [x] Szükség esetén adj célzott Vitest-esetet az érintett anyagra vagy
      transzformációra: mindkét fordulási irány, hurok/orsó, kizárt elemek,
      fallback és a meglévő hibajelzések. A képi tesztet ne helyettesítsd
      beállításérték-ellenőrzéssel.
- [x] Frissítsd a `docs/shadows.md` érintett részeit a végleges renderelési
      sorrenddel és a felhő–repülő–árnyék kapcsolatával.
- [x] Futtasd újra az 1. feladat böngészőtesztjét: valamennyi teszt zöld.

## 3. feladat: ellenőrzés (AC1–AC8)

- [x] `npx playwright test e2e/shadow-aircraft-layering.e2e.ts e2e/shadow-cloud-occlusion.e2e.ts e2e/aircraft.e2e.ts --workers=1`
      – minden érintett böngészőteszt sikeres.
- [x] `npm test -- tests/shadow-render-order.test.ts tests/shadow-maneuver-height.test.ts tests/aircraft-shadow-exclusions.test.ts tests/shadows.test.ts`
      – minden érintett egységteszt sikeres.
- [x] `npm run typecheck` – sikeres.
- [x] `npx eslint src/shadows.ts e2e/shadow-aircraft-layering.e2e.ts` –
      sikeres; bővítsd a ténylegesen módosított további TypeScript-fájlokkal.
- [x] `npx prettier --check plan/spec/shadow-aircraft-layering/spec.md plan/plans/shadow-aircraft-layering/plan.md src/shadows.ts e2e/shadow-aircraft-layering.e2e.ts docs/shadows.md`
      – sikeres; bővítsd minden további módosított fájllal.
- [x] Kódmódosítás után futtasd: `graphify update .`.
- [x] Minden AC-hez és feladathoz közöld a konkrét tesztet és a tényleges
      eredményt; a nem ellenőrzött követelmény nem teljesített.

## Lefedettség

| Követelmény | Feladat | Teszt vagy ellenőrzés                                                                             |
| ----------- | ------- | ------------------------------------------------------------------------------------------------- |
| AC1         | 1–3     | `AC1: a törzs takarja az árnyékot, a szabad árnyékrész látható`                                   |
| AC2         | 1–3     | `AC2: helyes törzstakarás ... alatt`; `aircraft.e2e.ts` E-billentyű                               |
| AC3         | 1–3     | `AC3: a felhő és a törzs együtt is helyesen takarja az árnyékot`; `shadow-cloud-occlusion.e2e.ts` |
| AC4         | 1–3     | `AC4: az áttetsző repülőrészek mögött marad az árnyék`                                            |
| AC5         | 1–3     | `AC5: az árnyék magassága és fordulása követi a modellt`; `shadow-maneuver-height.test.ts`        |
| AC6         | 1–3     | `aircraft-shadow-exclusions.test.ts`, fallback képi teszt, `shadows.test.ts`                      |
| AC7         | 1–3     | AC1–AC4 nem üres pixelmaszkjai és piros–zöld futtatása                                            |
| AC8         | 1–3     | 3. feladat: célzott tesztek, typecheck, ESLint, Prettier                                          |

## Graphify queries

```text
graphify query "createAircraftShadow createPlane createClouds plane body canopy propeller render depth test"
graphify query "shadow cloud occlusion browser test maneuver"
graphify path "src/main.ts::start" "createAircraftShadow" --undirected
graphify path "src/main.ts::start" "createClouds" --undirected
graphify path "createAircraftShadow" "createPlane" --undirected
```
