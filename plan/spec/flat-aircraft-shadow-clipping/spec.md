# Lapos repülőgépárnyék és felszíni szegély

## Cél

A repülőgép árnyéka a földfelszínen lapos, kétdimenziós vetületi alakzat legyen,
ne legyen 3D testmagassága, és semmilyen kanyarodás, bedőlés, hurok, orsó vagy
átfordulás közben ne csússzon be a földfelszín alá.

## Nem célok

- A kabintető látható modelljének eltávolítása.
- Új árnyékirány vagy valódi napmodell bevezetése.
- A felhőárnyékok vagy a Föld felszíni geometriájának módosítása.
- Árnyékhangsúlyozás vagy lágy árnyékanyag teljes újrarajzolása.

## Megközelítés

Ajánlott: megszüntetni a jelenlegi teljes repülőgépgép-`clone` használatát az
árnyékhoz, és helyette a látható repülőgép állapotából lapos, felszínhez
illesztett sziluettgeometriát vagy Text-Sprite-et készíteni. A vetület
`plane.model` aktuális pozícióját, forgását és méretét követi, de a
transzformált pontokat a helyi földfelszín érintősíkjára vetíti. Ez megfelel
a térbeli kimenetelnek, nem ad az árnyékhoz saját z-tengely-magasságot, és
képes garantálni, hogy minden vetett csúcspont a felszíni eltolás felett marad.

Alternatívák:

1. A jelenlegi 3D clone megtartása és minden csúcs felszíni clampelése:
   kevesebb újrafogalmazást igényel, de a 3D objektum magassága és belső
   geometriája továbbra is könnyen okozhat alácsúszást és z-fightingot.
2. Állandó lapos ellipszis/sziluett: egyszerű, de nem követi a repülőgép
   kanyarodását és manővereit.
3. Pontvetített sík sziluett: ajánlott, mert a repülőgép animációját követi,
   lapos marad és a felszín mentén stabilan clampelhető.

## Érintett komponensek

- `createAircraftShadow()` és `AircraftShadowSystem`:
  3D clone helyett lapos vetületi sziluett, életciklus és frissítés.
- `createPlane()`, `plane.model` és `plane.update()`:
  repülőgép pozíciója, orientációja, bedőlés és manőverállapot.
- `createManeuvers()` és `updateBank()`:
  hurok, orsó, átfordulás és kanyarodási szögforrás.
- `src/main.ts`:
  árnyékfrissítés a látható modell frissítése után.
- `src/shadows.ts`, `SHADOW_CONFIG` és `calculateShadowOffsetInto()`:
  közös irány, eltolás és felszínsugár.
- `tests/shadows.test.ts`, `tests/aircraft.test.ts` és `docs/shadows.md`:
  laposság, clampelés, animációkövetés és dokumentáció.

## Interfészek és adatváltozások

- `createAircraftShadow()` ne klónozza a teljes repülőgép 3D hierarchiáját.
- Az árnyék megjelenését egyetlen sík vetítési geometria vagy egy arra
  leképezett, lapos mesh adja; az árnyék nem kap saját test-, propeller- vagy
  kabintető-testmagasságot.
- A vetítési sík legyen a földfelszín helyi érintősíkja az árnyék
  felszíni irányában.
- Az árnyék minden vetett pontját legalább `SHADOW_CONFIG.surfaceOffset`
  távolságra helyezze a felszín felett.
- A futó hurok/orsó/flip/bank állapotból származó síkbeli orientáció és
  méretfrissítés legyen a látható `plane.model` állapotával szinkronban.
- A kabintető továbbra is kizárt maradjon a sík vetületi sziluettből.
- Az újraszámítás során ne jöjjön létre új Three.js mesh, geometria, anyag
  vagy konténerobjektum képkockánként.

## Szélső esetek és hibakezelés

- Kanyarodás közbeni nagy bedőlésnél sem lehet az árnyék egy része a
  földfelszín alatt vagy túloldalán.
- Hurok, orsó és átfordulás közbeni forgási extrémeknél minden vetett pont
  véges és a felszíni eltolás felett marad.
- Pólusok, földtúlsó oldal és tengelyközeli irányok esetén a vetítéshez
  stabil tangent-bázist kell használni.
- Nem véges helyzet, sugár vagy vetületi pont esetén explicit hibát kell
  jelezni; NaN vagy Csendes 0-s alapérték nem készülhet.
- A kabintető látható állapota nem változik az árnyék síkbeli vetítésének
  eredményeképp.
- Z-fighting esetén az árnyék felszíni eltolása maradjon végig a biztosított
  `surfaceOffset` felett.

## Elfogadási kritériumok

AC1: A repülőgépárnyék újrafelépítésekor nincs teljes `aircraft.clone(true)`
3D árnyékhierarchia; az árnyék egyetlen vagy több lapos, felszínhez illesztett
meshből áll.

AC2: Az árnyék minden vetett pontja rendelkezik véges világkoordinátával, és
helyi felszínsugara nem kisebb a felszínsugár + `surfaceOffset` értéknél.

AC3: A repülőgép 0°, köztes és π radiános átfordulási állapotában az árnyék
síkbeli vetülete a 3D magasság és mélység helyett az aktuális síkbeli
sziluettet követi.

AC4: Hurok vagy orsó végrehajtása közben az árnyék kontúrja folytonosan követi
a repülőgép animált helyzetét, de egyetlen pontja sem kerül a gömb alá.

AC5: Balra és jobbra kanyarodás közbeni 0,35 radián körüli bedőlés mellett
az árnyék sík vetületi pontjai között a felszín alatti magasság értéke nulla.

AC6: Pólus, földtúlsó oldal és tengelyirányú pozíció mellett a vetületi pontok
végesek; a felszínhez mért távolság legalább a konfigurált eltolás.

AC7: Kabintetővel rendelkező repülőgépnél a látható canopy nem kerül külön
árnyékmagasságot vagy külön árnyékmesh-et adó vetületbe.

AC8: 120 egymást követő lapos árnyékfrissítés közben nem jön létre új Three.js
mesh, geometria, anyag vagy konténerobjektum.

AC9: Az árnyék síkbeli vetületének mérete és orientációja hurok, orsó,
átfordulás és kanyarodás során változik, de a repülőgép jelenlegi
felszíntől mért magasságától és irányától származó eltolása változatlan
szabály szerint marad.

AC10: Nem véges árnyékirány, sugár vagy vetületi pont esetén a frissítés
explicit hibát jelez, nem ad NaN vagy érvénytelen pozíciót.

AC11: A repülőgép látható 3D modellje, kabintetője, vezérlése, kamera,
felhőárnyék-rendszere és füst/ösvény rendszere változatlan marad.

AC12: A teljes Vitest-készlet, típusellenőrzés, lint és formázás lefutása
sikeres; a 1280×720 Playwright ellenőrzés elérhető környezetben a lapos,
felszínfeletti árnyékot vizuálisan igazolja.

AC13: A `docs/shadows.md` ismerteti, hogy az árnyék sík vetület, nem 3D
repülőgépmásolat, és hogy a vetület minden pontja a felszín feletti
konfigurált eltoláson marad.

## Graphify queries

```sh
graphify query "createAircraftShadow plane model canopy surface clipping"
graphify query "calculateShadowOffsetInto SHADOW_CONFIG surface offset"
graphify query "createManeuvers updateBank aircraft shadow"
graphify explain "createAircraftShadow()"
graphify path "src/plane.ts::createPlane()" "src/shadows.ts::createAircraftShadow()"
```
