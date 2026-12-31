Spec: plan/spec/shadow-fix/spec.md
Execution: inline

# A repülő árnyéka a felhők alatt – megvalósítási terv

**Cél:** A felhők eltakarják a repülő árnyékát repülés, fordulás és az
E billentyűvel indított mindkét manőver közben.

**Architektúra:** Először célzott böngészős pixeltesztben reprodukáljuk a
hibát a tényleges Three.js árnyékkal és felhőanyaggal. A hiba igazolt oka
alapján kizárólag a repülő árnyékának szükséges elhelyezését és megjelenítését
módosítjuk, a meglévő manőver- és felhőviselkedés megőrzésével.

**Technológia:** TypeScript, Three.js, Vitest, Playwright, Vite.

## Korlátok és hatáselemzés

- A nyilvános interfészeket és az árnyéksziluettet lehetőség szerint meg kell
  őrizni; az irányítás, a felhők és a felhőárnyékok viselkedése nem változik.
- A grafikon szerint a `createAircraftShadow()` és a `createClouds()` közös
  hívója a `main.ts`; az árnyék frissítése a repülőmodell és a manőverek
  állapotától függ. A megjelenítési javítás **nagy kockázatú**, mert több
  megjelenítési közösséget érint.
- A `SHADOW_CONFIG.surfaceOffset` jelenleg 0,08, az `ALTITUDE` 0,07: az
  árnyék eredete így a felhőréteg fölé kerül. A klónozott geometria
  háromdimenziós, ezért az eredet magassága önmagában nem bizonyítja minden
  árnyékrész helyes takarását. A tényleges okot a pixelteszttel kell igazolni.
- A közös `SHADOW_CONFIG` módosítása a felhőárnyékokra is hathat; ne változzon
  a felhőárnyék viselkedése. Ha eltérő repülőárnyék-eltolás szükséges, legyen
  külön konfigurált érték, és az AC3 tesztje ahhoz igazodjon.
- A meglévő `tests/shadow-render-order.test.ts` a sorrendet ellenőrzi, nem a
  tényleges pixel-összetételt; ezt nem szabad képi tesztként elfogadni.
- Nem szabad új függőséget vagy kizárólag a teszt kedvéért éles felületet
  bevezetni. A böngészőteszt a Vite által kiszolgált modulokat importálja.

## 1. feladat: elfogadási tesztek és reprodukció (AC1–AC6)

**Fájlok:**

- Új: `e2e/shadow-cloud-occlusion.e2e.ts`
- Módosítás: `tests/shadow-maneuver-height.test.ts`, amennyiben a repülő
  árnyékához külön konfigurált felszíneltolás szükséges.
- Meglévő kontroll: `tests/aircraft-shadow-exclusions.test.ts`,
  `tests/shadow-render-order.test.ts`, `e2e/aircraft.e2e.ts`.

**Interfész:** Az új böngészőteszt a `createAircraftShadow(scene, aircraft,
surfaceRadius, excludedObjects?)`, `createClouds(scene, radius, altitude,
center)`, `createPlane()` és `createManeuvers()` meglévő interfészeit használja.

- [x] Készítsd el az alábbi kitöltött tesztváz alapján a pixelvizsgálatot.
      A `renderCase` a böngészőben futó tesztsegéd, nem éles API. Minden
      megadott mérést és állítást meg kell valósítani:

```ts
import { expect, test, type Page } from "@playwright/test";

type Case =
  | "straight"
  | "turn"
  | "loop-quarter"
  | "loop-half"
  | "roll-quarter"
  | "roll-half"
  | "fallback";

type Result = {
  overlapPixels: number;
  uncoveredShadowPixels: number;
  visibleUncoveredShadowPixels: number;
  maxReferenceDifference: number;
  modelRadiusError: number;
  modelRotationError: number;
  excludedClonesHidden: boolean;
  sourcePartsVisible: boolean;
};

async function openEmptyPage(page: Page) {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
}

async function renderCase(page: Page, scenario: Case): Promise<Result> {
  // Arrange: page.evaluate() alatt dinamikusan importáld a three, shadows,
  // clouds, plane és maneuvers modulokat az earth-assets.e2e.ts mintájára.
  // Hozz létre egy 128×128-as, antialias nélküli WebGLRenderer-t és rögzített
  // ortografikus kamerát, valamint háttérként egy átlátszatlan felszínt.
  // A valódi createClouds() egyik shaderes meshét helyezd rögzített,
  // részleges átfedésbe a valódi createAircraftShadow() árnyékával; minden
  // más felhőt rejts el. Az opacity legyen nem nulla és ne teljesen fedő.
  // A normál esetekhez createPlane()-t, a fallbackhez üres Groupot használj;
  // a canopy és a propeller kizárását is add át. A forrást ne rajzold a képre.
  //
  // Act: állítsd be a scenario szerinti bankot és manővert. A hurok/orsó
  // állapotát a createManeuvers().start()/update() adja; a két orsóállapot
  // előtt futtasd le az első hurkot. Hívd a plane.update()-ot és a shadow
  // update()-jét a tényleges modellel. Az eltolt árnyékhoz igazítsd a felhő
  // pozícióját úgy, hogy maradjon fedett és nem fedett árnyékterület.
  //
  // Renderelj és olvass vissza RGBA pixeleket négy állapotban:
  // háttér, csak árnyék, csak felhő, valamint árnyék + felhő. Renderelj egy
  // referenciát is árnyék + felhő mellett, kizárólag erre a kontrollképre
  // kikapcsolt cloudMaterial.depthTest beállítással. Ez a referencia előbb
  // az árnyékot, majd a tényleges áttetsző felhőt rajzolja; ezután a
  // beállítást állítsd vissza. A háttér geometriája ne takarja a felhőt.
  //
  // Assert-adatok: a háttérhez képest legalább 3 csatornaértékkel változó
  // pixelekből képezz árnyék- és felhőmaszkot. overlapPixels a maszkok
  // metszete; uncoveredShadowPixels az árnyékmaszk felhőmaszkon kívüli része.
  // visibleUncoveredShadowPixels az utóbbiak közül azokat számolja,
  // amelyeknél a kombinált kép eltér a csak felhőt tartalmazó képtől.
  // maxReferenceDifference a normál és kontrollkép legnagyobb RGB eltérése
  // a metszetben; így a teszt nem csak renderOrder értéket vizsgál.
  // modelRadiusError az árnyékmodell origójának eltérése a külön konfigurált
  // repülőárnyék-felszínmagasságtól, modelRotationError a szögeltérés a
  // forrásmodell forgásától. A fallbacknél mindkettő 0. Ellenőrizd a kizárt
  // klónok rejtettségét és a forrásalkatrészek láthatóságát.
  // Szabadítsd fel a renderert és a tesztben létrehozott erőforrásokat.
  return await page.evaluate(async (selectedCase) => {
    // A fenti arrange/act/mérés teljes implementációja itt fut.
    // A visszatérő objektum valamennyi Result mezője kötelező.
  }, scenario);
}

function expectOcclusion(result: Result) {
  expect(result.overlapPixels).toBeGreaterThan(5);
  expect(result.uncoveredShadowPixels).toBeGreaterThan(5);
  expect(result.visibleUncoveredShadowPixels).toBeGreaterThan(5);
  expect(result.maxReferenceDifference).toBeLessThanOrEqual(2);
}

test("AC1 és AC6: a felhő ténylegesen takarja az árnyékot", async ({
  page,
}) => {
  await openEmptyPage(page);
  expectOcclusion(await renderCase(page, "straight"));
});

for (const scenario of [
  "turn",
  "loop-quarter",
  "loop-half",
  "roll-quarter",
  "roll-half",
] as const) {
  test(`AC2: felhőtakarás ${scenario} közben`, async ({ page }) => {
    await openEmptyPage(page);
    expectOcclusion(await renderCase(page, scenario));
  });
}

test("AC3: a modell forgása és felszíni magassága megmarad", async ({
  page,
}) => {
  await openEmptyPage(page);
  for (const scenario of ["turn", "loop-quarter", "roll-quarter"] as const) {
    const result = await renderCase(page, scenario);
    expect(result.modelRadiusError).toBeLessThan(1e-8);
    expect(result.modelRotationError).toBeLessThan(1e-8);
  }
});

test("AC4: a kizárt részek csak az árnyékból tűnnek el", async ({ page }) => {
  await openEmptyPage(page);
  const result = await renderCase(page, "straight");
  expect(result.excludedClonesHidden).toBe(true);
  expect(result.sourcePartsVisible).toBe(true);
});

test("AC5: a tartalék árnyékot is takarja a felhő", async ({ page }) => {
  await openEmptyPage(page);
  expectOcclusion(await renderCase(page, "fallback"));
});
```

Az AC2 tényleges E-billentyű bekötését a meglévő
`e2e/aircraft.e2e.ts` `AC9, AC12, AC17` tesztje külön ellenőrzi. Az
orsó- és hurokállapotok pixeltesztje azonos `createManeuvers()` állapotgépet
használ, determinisztikus köztes időpontokkal.

- [x] Futtasd: `npx playwright test e2e/shadow-cloud-occlusion.e2e.ts`.
      Elvárt piros állapot: legalább az átfedési képi ellenőrzés a tényleges
      hibát mutassa; ne hiányzó átfedés, importhiba vagy WebGL-hiba miatt
      bukjon. A megőrzendő AC3/AC4 kontrollok már eleve zöldek is lehetnek.
- [x] Az AC6 lint/formázás része nem pixelteszt: a 3. feladat parancsai külön
      teljesítési feltételt képeznek.

## 2. feladat: árnyék és felhő kapcsolatának javítása (AC1–AC5)

**Nagy kockázatú.**

**Fájlok:** `src/shadows.ts`; indokolt esetben `src/clouds.ts` és
`tests/shadow-maneuver-height.test.ts`; dokumentáció:
`docs/shadows.md`, szükség esetén `docs/browser-tests.md`.

- [x] A piros teszt alapján különítsd el az eredet magassága, a háromdimenziós
      árnyékrészek és a mélységírás/takarás hatását. Dokumentáld a tényleges
      okot a feladat eredményében; ne feltételezd, hogy csak a sorrend hibás.
- [x] Javítsd a bizonyított okot a legkisebb változtatással. A repülőárnyék
      origója és valamennyi látható része megfelelően legyen takarva a
      felhőknél, a felhőn kívüli árnyék maradjon látható. Ha külön eltolt
      magasság kell, az ne módosítsa a felhőárnyékok közös értékét.
- [x] A fallback árnyékra is alkalmazd ugyanazt a takarási szerződést.
- [x] Egészítsd ki szükség esetén a meglévő Vitest-állapotellenőrzéseket:
      normál és fallback árnyék, kizárt elemek, több gömbnormális, hurok/orsó
      köztes állapota. Ezek a meglévő funkciók megtartását igazolják.
- [x] Frissítsd az árnyékdokumentációt a ténylegesen megvalósított
      renderelési és felszínmagasság-szabállyal.
- [x] Futtasd újra az 1. feladat Playwright-parancsát: minden eset zöld.

## 3. feladat: célzott ellenőrzés (AC1–AC6)

- [x] `npx playwright test e2e/shadow-cloud-occlusion.e2e.ts e2e/aircraft.e2e.ts`
      – minden érintett képi és E-billentyűs teszt sikeres.
- [x] `npm test -- tests/shadow-render-order.test.ts tests/shadow-maneuver-height.test.ts tests/aircraft-shadow-exclusions.test.ts tests/shadows.test.ts`
      – minden érintett logikai teszt sikeres.
- [x] `npm run typecheck` – sikeres.
- [x] `npx eslint src/shadows.ts e2e/shadow-cloud-occlusion.e2e.ts` – sikeres;
      add hozzá a ténylegesen módosított további TypeScript-fájlokat is.
- [x] `npx prettier --check plan/spec/shadow-fix/spec.md plan/plans/shadow-fix/plan.md src/shadows.ts e2e/shadow-cloud-occlusion.e2e.ts docs/shadows.md`
      – sikeres; a ténylegesen módosított további fájlokat is ellenőrizd.
- [x] Kódmódosítás után futtasd: `graphify update .`.
- [x] Az eredményben minden AC-hez nevezd meg a tesztet és annak valódi
      eredményét; sikertelen vagy nem futtatott ellenőrzést ne jelölj késznek.

## Lefedettség

| Követelmény | Feladat | Bizonyíték                                                                               |
| ----------- | ------- | ---------------------------------------------------------------------------------------- |
| AC1         | 1–3     | `AC1 és AC6: a felhő ténylegesen takarja az árnyékot`                                    |
| AC2         | 1–3     | `AC2: felhőtakarás ... közben`, `AC9, AC12, AC17`                                        |
| AC3         | 1–3     | `AC3: a modell forgása és felszíni magassága megmarad`, `shadow-maneuver-height.test.ts` |
| AC4         | 1–3     | `AC4: a kizárt részek csak az árnyékból tűnnek el`, `aircraft-shadow-exclusions.test.ts` |
| AC5         | 1–3     | `AC5: a tartalék árnyékot is takarja a felhő`                                            |
| AC6         | 1–3     | pixel-visszaolvasás és a 3. feladat lint-/formázásparancsai                              |

## Graphify queries

```text
graphify query "aircraft shadow cloud depthWrite renderOrder rendering test"
graphify path "createAircraftShadow" "createClouds" --undirected
graphify query "start createAircraftShadow createClouds plane update"
graphify explain "createAircraftShadow"
graphify explain "createClouds"
```
