# KAN-41: Render Coastal Foam and Lakes

## Cél

A játékos meg tudja különböztetni a tavakat az óceántól: az óceán partján hab van, a tavak finoman
csillannak.

Források: a KAN-41 jegy és `docs/ideas/06-fold-betoltes.md`, 07. feladat. Függ: KAN-40.
Blokkolja: KAN-48, KAN-53.

## Kizárások

- Folyók geometriája és új térképek generálása.
- A tavak színe, alakja és partvonala (KAN-37), valamint a tavi hullámzás a csillanáson túl.
- A csomag nélküli, `earth.png`-t rajzoló build vize változatlan.
- A zajtérkép újrapróbálása: hiba után a következő indulásig nincs hab.

## Kiindulási állapot

- A `surface.png` zöld csatornája 0 a szárazföldön, és a parttól az óceán felé haladva nagyjából 1°-on
  belül eléri a 255-öt. A tavak ott szárazföldnek számítanak, ezért a zöld a tavakon is 0.
- A `noise.png` szürke, folyamatosan ismételhető zaj, 0,5 körüli átlaggal. Ma senki nem tölti le.
- Az óceán hullámait és csillanását az `ocean.glsl` rajzolja, a tavak egyszínűek.

## Döntések

A fejlesztő kérésére mindenhol az ajánlott megoldás került be.

- **A hab a shaderben készül:** a parttávolságot a zaj szabdalja, az eredményt az óceán aránya
  korlátozza. Elvetve: a part menti geometria, mert új adatot kér; a zaj nélküli, egyenletes sáv,
  mert körvonalnak látszik.
- **A zaj mozog,** a hullámokhoz hasonlóan három irányból vetítve, ezért nincs varrat és pólusi torzulás.
- **A zajtérkép külön letöltés.** A hab és a hullámok nem függnek egymástól: bármelyik hibája mellett
  a másik működik. Elvetve: egy közös letöltés, mert a zaj hibája a hullámokat is leállítaná.
- **A tavak saját, gyengébb csillanást kapnak,** ugyanazokkal a hullámtextúrákkal. Hullámtextúra
  nélkül a tó is statikus.
- **A hab is 2 másodperc alatt úszik be.** A shader nem fordul újra.

## Érintett komponensek

- `src/earth/shaders/foam.glsl` (új), `earth.frag.glsl`, `ocean.glsl`: a hab és a tavi csillanás.
- `src/earth/ocean.ts`, `createOcean()`: a hab indítása és léptetése.
- `src/earth/material.ts`, `createEarthMaterial()`: új uniformok és hangolható értékek.
- `src/earth/assets.ts`, `createEarthLoader()`: a zajtérkép betöltése.
- `src/main.ts`, `start()`: a két késői letöltés egymástól független indítása.
- Tesztek: `e2e/foam.e2e.ts` (új), `tests/ocean.test.ts`, `tests/earth-assets.test.ts`,
  `tests/docs.test.ts`. A változó követelmény miatt módosul: `e2e/ocean.e2e.ts` (a tó már csillan) és
  `e2e/loading.e2e.ts` (egy késői kéréssel több van).
- Fejlesztői dokumentáció, angolul: `docs/ocean.md` és a kapcsolódó leírások.

Új függőség nincs.

## Interfészek

- A betöltő új művelete a zajtérképet kéri le, és a hullámokhoz hasonlóan az első képkocka előtt kérés
  nélkül elutasítja a hívást.
- A hullámkezelő új művelete átveszi a zajtérképet. A léptetés a habot a hullámoktól függetlenül mozgatja.
- A `__flightSmoke()` új mezője, a `foamTime`: ennyi másodperce látszik a hab, 0, ha nincs. Éles
  buildben nem létezik.

## Szélső esetek és hibakezelés

- **Hiányzó, megszakadó vagy soha be nem fejeződő zajtérkép:** nincs hab, a repülés és a hullámok
  mennek tovább. A konzolon figyelmeztetés jelenik meg, a játékos nem kap üzenetet.
- **Hiányzó hullámtextúra:** a víz statikus, de a hab megjelenik.
- **Részben tó, részben óceán képpont:** a tó aránya csökkenti a habot.
- **A grafika elvesztése letöltés közben:** a letöltés leáll, a meglévő hibaüzenet marad.
- **Hosszú játék:** a zaj eltolása textúránként körbefordul.

## Elfogadási kritériumok

AC1–AC2 a jegy kritériumai, AC3–AC4 a jegy technikai követelményei és megjegyzése.

- **AC1** – A hab a part óceán felőli oldalán látszik. A zöld csatorna növekedésével gyengül, 255-nél
  pontosan nulla. A szárazföld színe nem változik. A hab a zaj szerint szabdalt, és álló kameránál is
  mozog.
- **AC2** – A Balaton, a Viktória-tó és a Felső-tó a tükröző irányból nézve világosabb, mint a
  szemközti irányból, de a csillanás gyengébb az óceáninál. A tavakon és a partjukon a zajtérkép
  semmit nem változtat.
- **AC3** – A `noise.png` kérése csak az első irányítható képkocka után indul. Amíg a válasz késik, a gép
  irányítható, a hullámok mozognak, és nincs hab. A válasz után a hab 2 másodperc alatt jelenik meg.
- **AC4** – Ha a `noise.png` 404-et ad vagy megszakad, a repülés és a hullámok hibaüzenet nélkül mennek
  tovább. Hiányzó hullámtextúra mellett a hab megjelenik.
- **AC5** – A zajtérkép és a hullámok nélkül minden szín a KAN-37 szerinti, legfeljebb 2/255 eltéréssel.
- **AC6** – Csomag nélküli buildben nem indul zajtérkép-kérés.
- **AC7** – Az angol fejlesztői dokumentáció leírja a habot, a tavi csillanást, a hangolást és a
  zajtérkép betöltését.

## Kézi ellenőrzés

Valódi csomaggal: a hab a partot követi, nem hat kemény körvonalnak, és a világos sekély víz mellett is
látszik. A nagy tavak csillannak, de nem vonják el a figyelmet. Telefonon a képkockasebesség nem
érezhetően rosszabb.

## Graphify queries

- `graphify explain "createOcean()"`
- `graphify explain "loadWaves()"`
- `graphify explain "createEarthMaterial()"`
- `graphify query "ocean waves glint shoreline surface green channel noise"`
