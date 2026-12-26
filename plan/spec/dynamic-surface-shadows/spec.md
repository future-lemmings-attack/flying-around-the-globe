# Dinamikus felszíni árnyékok

## Cél

A felhők és a repülőgép aktuális helyzetét, méretét, magasságát és
orientációját követő, földfelszínen megjelenő árnyékok biztosítása. Az
árnyékrendszer egységes, konfigurálható irányszámítást használ, és lehetővé
teszi későbbi felhőanimációk, repülőgép-mutatványok és valódi napirány
integrálását.

## Nem célok

- Valódi napmodell, napszakok vagy nappal–éjszaka ciklus implementálása.
- Füstárnyék vagy dinamikus globális megvilágítás implementálása.
- A Three.js árnyéktérképének vagy a Föld teljes renderelési architektúrájának
  bevezetése.
- A jelenlegi földtextúra, megvilágítás vagy vezérlés módosítása.

## Blokkoló függőség

A KAN-26 repülőgép-irányítási és megjelenítési storyt sikeresen be kell
fejezni és felül kell vizsgálni, mielőtt az implementáció megkezdődik.
A grafikon és a meglévő terv szerint a KAN-26 érintett feladatai kész
állapotúak.

## Megközelítés

Ajánlott: egy önálló, `src/shadows.ts` árnyékmodul egy központi irány-
és eltolásszámító függvénnyel. A felhők és a repülőgép árnyékai lapos,
áttetsző, felszínközeli geometriát használnak. A megközelítés elkülöníti a
renderelést a helyszámítástól, megtartja a MeshBasicMaterial alapú
Föld-architektúrát, és később lecserélhető irányforrást tesz lehetővé.

Alternatívák:

1. Külön, felhő- és repülőgépmódul: egyszerűbb helyi határok, de duplikált
   irányszámítás és nagyobb szinkronizálási kockázat.
2. Three.js native shadow map: természetesebb vetítés, de jelentősen több
   architektúrabeli és teljesítménybeli bevezetést igényel, és a jelenlegi
   renderelési szerződést módosítaná.

## Érintett komponensek

- `CloudShadowSystem` és `createCloudShadows()`:
  felhőárnyékok létrehozása, frissítése, visszanyerése és felszabadítása.
- `CloudSystem`, `createClouds()` és `dissipateClouds()`:
  a felhő láthatóságának és példányállapotának forrása.
- `createPlane()` és a `plane.ts` `.update()` módszere:
  a repülőgép sziluettjének és világtranszformációjának forrása.
- `start()`:
  az árnyékmodul animációs ciklusba kötése és a földfelszín sugara.
- `advanceFlight()`, `updateBank()` és `maneuvers.ts`:
  a repülőgép pozíciója, haladási iránya, bedőlése és manőverállapota.
- `flight.ts` és `Cloud`:
  objektummagasság és helymeghatározás az árnyékeltoláshoz.
- `tests/` és `docs/`:
  egység-, állapot- és kézi ellenőrzési lefedettség.

## Interfézek és adatváltozások

- Új tiszta árnyékszámító függvény fogadja az objektum világpozícióját és
  magasságát, valamint a központi szögeket, és világkoordinátájú eltolást
  ad vissza.
- Az alapárnyékirány északi bázisirányból kelet felé 45°, zenitszöge pedig
  30°. Ezek nevekkel ellátott konfigurációs konstansokként legyenek módosíthatók.
- Az objektum magassága az aktuális, a KAN-26 által beállított transzformációból
  származzon; nem kerülhet belé fix méret.
- A felszíntől mért renderelési eltolás alapértelmezése `0,01` egység.
- A felhőárnyékok és a felhőmesh-ek közötti megfeleltetés a meglévő
  példánymátrixokból legyen egyértelmű.
- Az árnyékok nem kapnak saját, az animációtól független életciklust: láthatóság,
  méret és átlátszóság a forrásobjektum állapotával marad szinkronban.

## Szélső esetek és hibakezelés

- Pólusokon és a földrajzi tengelyhez párhuzamos helyeken az érintőirányok
  stabil fallbackot kapnak.
- Nem véges vagy nem pozitív felszínsugár, valamint nem véges objektummagasság
  esetén az árnyékfrissítés explicit hibát jelez; csendes alapérték vagy NaN
  pozíció nem kerülhet a jelenetbe.
- A felszín túlsó oldalán az árnyék a helyi, világtérbeli felszíni irányban
  maradjon stabil.
- Elhalványuló, eltűnő vagy újrahasznosított felhő esetén ne maradjon látható
  vagy hibásan hozzárendelt árnyék.
- A repülőgép átfordulás, hurok vagy orsó közben is az aktuális transzformációt
  követi; a füstárnyék nem készül.
- Egybeeső vagy nagyon kicsi eltolás esetén az árnyék felszíntől való elhelyezése
  nem okozhat z-fightingot.
- Az egymást fedő felhőárnyékok sötétebb összegző megjelenése elfogadható.

## Elfogadási kritériumok

AC1: Ha a KAN-26 elkészült állapotú és a kapcsolat felülvizsgálata megtörtént,
a telepített repülőgépméretek és animációs transzformációk az árnyékrendszer
forrásául használhatók; ellenkező állapotban az implementáció nem indul.

AC2: Három különböző pozícióban lévő, látható felhő esetén az animáció egy
frissítése után mindháromhoz egy látható árnyék tartozik a földfelszínen.

AC3: A felhő világpozíciójával és az alapértelmezett iránybeállítással végzett
tesztben az árnyék a 45°-os helyi azimut és a 30°-os zenitszög által adott
irányba tolódik, és az eltolás nagysága a felhő aktuális magasságával nő.

AC4: Ha egy felhő mesh skálázási tényezője kétszeresére változik, a hozzá tartozó
árnyék mérete arányosan kétszeresére változik; kisebb felhőpéldányhoz kisebb
árnyék tartozik.

AC5: Láthatóságot `true`-ra és `false`-ra váltó felhő mellett az árnyék
láthatósága ugyanaz; eltűnés után nincs visszamaradó vagy újra használatlan
árnyékfolt.

AC6: Új felhő létrejöttekor és meglévő felhő példányának újrahasznosításakor
az árnyék a megfelelő felhőpozícióhoz és mérethez kapcsolódik, hibás korábbi
pár nem maradhat.

AC7: A repülőgép látható pozícióban álló tesztállapota mellett az árnyék
megjelenik a felszínen, és a repülőgép világpozíciójától az alapértelmezett
irányban a magasságtól függő távolságra tolódik.

AC8: A repülőgép fordulási és bedőlési állapota változásakor a világtranszformált
árnyék sziluettje ugyanazt a forgást és dőlést követi; az árnyék nem marad
fix, orientációtól független alak.

AC9: A repülőgép átfordulás, hurok és orsó animációjának tesztállapota mellett
az árnyék a `createPlane()` aktuális modelltranszformációját követi; a füst
állapota nem hoz létre árnyékot.

AC10: Pólus közelében, a föld túloldalán és a földrajzi tengelyhez párhuzamos
pozícióban végzett frissítés véges, nem NaN világkoordinátákat eredményez.

AC11: Nullás, negatív vagy nem véges felszínsugár és nullás, negatív vagy nem
véges objektummagasság esetén az árnyékfrissítés explicit hibát jelez.

AC12: A tesztfutásban az északi azimut, a zenitszög, a magasság alapú eltolás,
az árnyékméretezés és a pólusfallback tiszta függvényekkel, automatikus tesztek
által lefedett.

AC13: Az árnyékirány és a zenitszög változtatása a konfigurációs konstansokban
megváltoztatja az eltolást úgy, hogy a renderelőmodul vagy a felhőmesh
kódját nem kell módosítani.

AC14: A teljes lefutó tesztköteg, beleértve a meglévő teszteket, hibamentes;
1280×720 felbontáson 30 FPS alatti észlelhető regresszió nem fogadható el.

AC15: Az árnyékok nem kapnak egér-eseményeket és nem fedik el a vezérlést,
iránytűt vagy sebességjelzőt.

AC16: A `docs/` fejlesztői dokumentáció ismerteti az árnyékirányt, a
zenitszöget, a felszíni eltolást, a konfigurációt, a tesztelt szélső eseteket
és a későbbi napmodell-integráció lehetőségét.

## Graphify queries

```sh
graphify query "createCloudShadows CloudShadowSystem createClouds"
graphify query "createPlane updateBank maneuvers Aircraft"
graphify explain "createCloudShadows"
graphify path "start()" "createPlane()"
graphify query "shadow offset surface radius pole fallback"
```
