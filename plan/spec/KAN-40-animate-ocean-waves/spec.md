# KAN-40: Animate Ocean Waves

## Cél

A játékos álló kameránál is lássa a víz mozgását, és a fénycsillanás kövesse a nézőpontot.

Források: a KAN-40 jegy és `docs/ideas/06-fold-betoltes.md`, 06. feladat. Függ: KAN-37.
Blokkolja: KAN-41.

## Kizárások

- Parti hab, tavi csillanás és a `noise.png` használata (KAN-41).
- A víz geometriája: a tengerszint sima marad, csak a fénye mozog.
- Napszakok. A csomag nélküli, `earth.png`-t rajzoló build vize változatlan.
- A hullámok újrapróbálása: hiba után a víz a következő indulásig statikus.

## Kiindulási állapot

- A betöltő `loadWater()` függvénye készen van, és `markFirstFrame()` előtt elutasítja a kérést,
  de a játék egyiket sem hívja. A két hullámtextúra mellett a `noise.png`-t is lekéri.
- A `createEarthMaterial()` a vízhez csak a térkép színét használja.
- A `wave-a.png` (256 × 256) és a `wave-b.png` (512 × 512) normáltérkép, semleges átlaggal.

## Döntések

A fejlesztő kérésére mindenhol az ajánlott megoldás került be.

- **Vetítés három irányból** a térkép koordinátái helyett. A hullám mindenhol egyforma méretű, és
  sem a varraton, sem a pólusokon nincs törés. Elvetve: a térkép UV-je, mert a pólusnál
  összecsípődik; a mozgó geometria, mert a rács túl durva hozzá.
- **Két réteg, eltérő mérettel, iránnyal és sebességgel.** Az eltolás a játék idejével halad, ezért
  a kamerától független.
- **A fény a gép és a felhők árnyékával egyező irányból jön,** mindenhol 30°-ra a függőlegestől. A
  csillanás ott a legerősebb, ahonnan a víz a fényt a kamerába tükrözi.
- **A statikus anyag a kiindulás.** Textúrák nélkül a víz pontosan a KAN-37 szerinti. Érkezéskor a
  hullám és a csillanás 2 másodperc alatt úszik be, a shader nem fordul újra.
- **A `loadWater()` csak a két hullámtextúrát tölti be.** A `noise.png` most fölösleges letöltés
  lenne, és a hibája a hullámokat is leállítaná. A KAN-41 teszi vissza.
- **Hiba esetén figyelmeztetés a konzolon,** a játékos nem kap üzenetet.

## Érintett komponensek

- `src/earth/ocean.ts` (új): a hullámok beállításai, bekapcsolása és léptetése.
- `src/earth/shaders/ocean.glsl` (új), `earth.frag.glsl`: a hullám és a csillanás.
- `src/earth/material.ts`, `createEarthMaterial()`: az új uniformok.
- `src/earth/assets.ts`, `loadWater()`: két fájl három helyett.
- `src/main.ts`, `start()`: betöltés az első irányítható képkocka után, léptetés.
- Tesztek: `tests/ocean.test.ts` (új), `e2e/ocean.e2e.ts` (új), `tests/earth-assets.test.ts`,
  `tests/docs.test.ts`; `e2e/loading.e2e.ts`, ahol a repülés közbeni kéréseket is számolja.
- Fejlesztői dokumentáció, angolul: `docs/ocean.md` (új) és a kapcsolódó leírások.

Új függőség nincs.

## Interfészek

- A hullámkezelő a gömb anyagát kapja. Átveszi a két textúrát, és képkockánként az eltelt
  másodpercekkel léptethető. Textúrák nélkül a léptetés nem csinál semmit.
- A `loadWater()` eredménye: `waveA`, `waveB`, `dispose()`.
- A `__flightSmoke()` új mezője, a `waterTime`: ennyi másodperce mozog a víz, 0, ha statikus. Éles
  buildben nem létezik.

## Szélső esetek és hibakezelés

- **Csak az egyik textúra hibás:** a másik sem használható, a víz statikus marad.
- **Soha be nem fejeződő letöltés:** a betöltő 20 másodperc után feladja, a repülés közben is megy.
- **A grafika elvesztése letöltés közben:** a letöltés leáll, a meglévő hibaüzenet marad.
- **Partvonal:** a hatás a víz arányával csökken, a szárazföldön és a tavakon nulla.
- **Hosszú játék:** az eltolás egy textúránként körbefordul, ezért nem veszít a pontosságából.

## Elfogadási kritériumok

AC1–AC4 a jegyből származik, a pontosításokkal együtt.

- **AC1** – Az első képkocka kirajzolásáig nincs hullámkérés. A kérések indulásakor a HUD látszik, és
  a billentyűk már irányítják a gépet. Pontosan a két hullámtextúrát kéri le, a `noise.png`-t nem.
- **AC2** – Rögzített kamerával két időpont képe az óceánon eltér akkor is, ha csak az egyik réteg
  mintás. A szárazföld és a tó képe azonos. A két réteg sebessége legalább 20%-kal különbözik.
- **AC3** – Ugyanaz az óceáni pont a fénnyel szemközti, tükröző irányból világosabb, mint felülről.
  A szárazföld és a tó színe a nézőponttól nem függ.
- **AC4** – Ha bármelyik hullámtextúra 404-et ad, megszakad vagy nem érkezik meg, a gép irányítható,
  a víz statikus, és nincs hibaüzenet.
- **AC5** – A textúrák megérkezése előtt az óceán színe a térképé, legfeljebb 2/255 eltéréssel. A
  hatás 2 másodperc alatt, fokozatosan éri el a teljes erejét.
- **AC6** – A dátumválasztón és a pólusoknál a hullámok folytonosak.
- **AC7** – Csomag nélküli buildben nem indul hullámkérés, és a játék úgy működik, mint eddig.
- **AC8** – Az angol fejlesztői dokumentáció leírja a rétegeket, a hangolást, a betöltés idejét és a
  statikus vizet.

## Kézi ellenőrzés

Valódi csomaggal, nyílt óceán felett és partnál: a víz egyenes repülésnél is láthatóan mozog, a
csillanás fordulásnál vándorol, és nem zavaró. Telefonon a képkockasebesség nem érezhetően rosszabb.

## Graphify queries

- `graphify explain "createEarthMaterial()"`
- `graphify explain "createEarthLoader()"`
- `graphify query "loadWater markFirstFrame Water layers"`
- `graphify query "createEarth material.ts SHADOW_CONFIG"`
