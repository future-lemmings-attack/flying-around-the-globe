# Repülőgépárnyék manőverszinkronja

## Cél

A repülőgép felszíni árnyéka legyen egységes, és ne legyen külön árnyék a
szélvédőről (kabintetőről). Az árnyék vizuálisan követse a repülőgép
aktuális animációját az `E` billentyűvel indított hurok és orsó közben, valamint
kanyarodáskor, bedőléskor és átforduláskor.

## Nem célok

- A látható kabintető vagy a repülőgép modelljének eltávolítása.
- Új árnyékirány vagy napmodell bevezetése.
- Új, külön kabintető-, propeller- vagy füstárnyék létrehozása.
- Felhőárnyékok vagy a meglévő árnyékkonfiguráció módosítása.

## Megközelítés

Ajánlott: a meglévő `createAircraftShadow()` árnyékmásolatban a kabintető
(`canopy`) legyen láthatatlanná téve vagy kizárva, a test, szárnyak, farok és
légcsavar pedig kapja meg a forrásmodell aktuális belső hierarchia-transzformációit.
A repülőgép külső pozíciója és orientációja mellett a `maneuvers` állapotából
származó `flip`, `pitch`, `roll`, `lift` és `forward` értékeket is át kell vinni
az árnyékmásolat megfelelő belső csomópontjára.

Alternatívák:

1. Csak a külső géptranszformáció követése: egyszerűbb, de az `E` műrepülő
   animáció közben az árnyék nem változik.
2. Állandó ellipszis vagy sziluettlap: olcsóbb, de elveszíti a repülőgép
   formájának és a manővereknek a vizuális kapcsolatát.
3. Külön kabintetőárnyékot rajzoló modul: megfelelne a jelenlegi hibás
   látszatnak, de a kérés szerint törölni kell a külön árnyékot.

## Érintett komponensek

- `createAircraftShadow()` és `AircraftShadowSystem`:
  árnyékmásolat létrehozása, frissítése és kizárási lista kezelése.
- `createPlane()` és `plane.ts` `.update()`:
  a látható modell belső hierarchiájának és a kabintető hivatkozásának forrása.
- `createManeuvers()`, `stepFlight()` és `Maneuvers`:
  hurok, orsó, átfordulás és eltolások állapota.
- `updateBank()` és `src/main.ts`:
  kanyarodási bedőlés és az animációs ciklusban történő árnyékfrissítés.
- `tests/shadows.test.ts` és `tests/aircraft.test.ts`:
  sziluett-, manőver- és kabintetőleválasztási tesztek.
- `docs/shadows.md` és `docs/aircraft.md`:
  a sziluett és manőverszinkron dokumentációja.

## Interfészek és adatváltozások

- `createAircraftShadow()` kapjon opcionálisan kizárható `Object3D` elemeket,
  például a `plane.canopy` értékét. Az árnyékmásolatban a megfelelő megfeleltetett
  elem legyen láthatatlan; a látható modell ne változzon.
- Az árnyék belső másolata frissítse a `model` helyzetét és forgását a forrás
  `model` állapotából:
  - hurok: `pitch`, `lift`, `forward`;
  - orsó: `roll`;
  - átfordulás: `flip`;
  - kanyarodási bedőlés: `bank`.
- A frissítés ne hozzon létre új `Three.js` objektumot a képkockánkénti
  szokásos animációs útvonalban.
- Az árnyék eltolása és felszíni elhelyezése maradjon a meglévő
  `SHADOW_CONFIG`, `calculateShadowOffsetInto()` és felszínsugár-szerződés szerint.

## Szélső esetek és hibakezelés

- Ha a kabintető hiányzik vagy a kizárási lista hibás, az árnyék ne kapjon
  hibásan replikált, átlátszó külön mesh-et.
- Hurok, orsó vagy átfordulás közben az árnyék és a látható modell transzformációja
  ugyanazon állapot alapján frissüljön; ne maradjon az előző képkocka sziluettje.
- Manőver vagy átfordulás vége után az árnyékmodell térjen vissza az alapállapotba
  ugrás vagy előző transzformáció maradéka nélkül.
- Kanyarodásnál kis, folyamatos bedőlésváltás legyen látható az árnyékon;
  padló vagy hátoldalváltásnál ne legyen érvénytelen pozíció vagy NaN.
- Pólusok és a föld túloldala mellett az árnyék helyezése maradjon véges.
- Nem látható kabintető esetén a látható modell sem változik.

## Elfogadási kritériumok

AC1: Ha `plane.canopy` bekerül kizárási elemként a `createAircraftShadow()` hívásába,
akkor az árnyékmásolat megfelelő canopy `Mesh`-e rejtett vagy eltávolított állapotú,
miközben `plane.canopy` a látható modellben látható marad.

AC2: Három különböző átfordulási állapotban — 0, köztes és π radián — az
árnyékmásolat belső modelldőlése megegyezik a látható modell elfordulásával.

AC3: Hurok futtatásakor adott `progress` értékeknél az árnyék `pitch`, `lift`
és `forward` transzformációja megegyezik a `Maneuvers` által számolt állapottal.

AC4: Orsó futtatásakor adott `progress` értékeknél az árnyék `roll` transzformációja
megegyezik a látható modell orsóállásával.

AC5: Balra és jobbra kanyarodás plusz bedőlés közbeni tesztállapotban az
árnyék külső vagy belső forgása azonos irányt és értéket követ, mint a repülőgép.

AC6: E első megnyomására a hurok indul, és a következő képkockákban az árnyék
sziluettje folyamatosan változik; a hurok végén az árnyék alaptranszformációra
tér vissza.

AC7: E második megnyomására az orsó indul, és az orsó animáció teljes
időtartama alatt az árnyék `roll` állása azonos a látható modellel; végén nincs
maradék elfordulás.

AC8: A kabintető, propeller, test és szárnyak hozzárendelése a forrásmeshből
az árnyékmásolat megfelelő meshére stabil; a kabintető kizárás után sem marad
különárnyék-mesh.

AC9: 120 egymást követő animációfrissítésben a sikeres eset nem hoz létre új
Three.js mesh-, geometria-, anyag- vagy konténerobjektumot az árnyékfrissítés útvonalán.

AC10: Pólus közelében, a föld túloldalán és kanyar/manőver kombinációban az
árnyék pozíciója véges és NaN-mentes marad.

AC11: A látható repülőgép vezérlése, a kabintető megjelenése, a kamera és a
felhőárnyék-rendszer viselkedése változatlan marad.

AC12: A teljes lefutó Vitest-készlet és a kód-ellenőrzések sikeresek; a
Playwright Chromium teszt, ha a környezet rendszerkönyvtárai elérhetők,
ellenőrzi a 1280×720-as megjelenítés és a vezérlések működését.

AC13: A `docs/shadows.md` és `docs/aircraft.md` dokumentáció ismerteti, hogy a
kabintető nem része az árnyéksziluettnek, és hogy az árnyék belső transzformációja
követi a hurok, orsó, átfordulás és bedőlés animációját.

## Graphify queries

```sh
graphify query "createAircraftShadow canopy plane model maneuvers"
graphify query "createManeuvers stepFlight updateBank Aircraft"
graphify explain "createAircraftShadow()"
graphify path "src/maneuvers.ts::createManeuvers()" "src/shadows.ts::createAircraftShadow()"
graphify query "aircraft shadow frame allocation canopy"
```
