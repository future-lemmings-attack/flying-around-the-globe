# KAN-56: Destination Guidance and Tilted Camera

## Cél

- A pilóta lássa, merre és milyen messze van a kiválasztott célváros, és tudja meg, ha odaért.
- A kamera kicsit a repülő mögül nézzen, hogy a térbeli dolgok térbelinek is lássanak.

Kiegészíti a `plan/spec/KAN-56-select-a-destination-city/spec.md` specifikációt.

## Kizárások

- Automatikus útvonaltervezés és robotpilóta.
- Állítható kameraszög, a kamera kézi forgatása.
- Városfeliratok a földgömbön, hátralévő idő kijelzése.
- Égbolt, csillagok vagy légkör: a földgömb mögött a mostani sötétkék háttér marad.

## Döntések

A fejlesztő válaszai:

- **Nyíl felül középen,** alatta a város neve és a valós távolság kilométerben. Csak kiválasztott
  célnál látszik.
- **A jelölés levehető** közvetlenül a nyíl mellett is.
- **Megérkezéskor** rövid üzenet jelenik meg, majd a cél törlődik.
- **A kamera 25°-kal dől hátra.** A próbaképek alapján 15°-nál a gombostű még korongnak hat, 35°-nál a
  felhők a horizont felett lebegnek.

Az ezekből következő, ajánlott megoldások:

- **A nyíl a legrövidebb út irányát mutatja a képernyőn:** felfelé, ha a cél egyenesen elöl van. A kép
  teteje mindig a haladási irány, ezért a nyíl követhető kormányzás.
- **A „Destination” gomb nem írja ki a város nevét,** mert a nyíl alatt már látszik. Így a gomb szélessége
  állandó, és telefonon marad hely a nyílnak.
- **A megérkezés határa 250 km,** nagyjából a gép fesztávolsága a képen. Ennél kisebb határ mellett a gép
  a fordulóköre miatt elkerülhetné a célt.
- **A kamera távolsága a géptől nem változik,** ezért a gép mérete és a térkép élessége sem.
- **A felhők a látótér szélén fokozatosan jelennek meg és tűnnek el,** mert a döntött kamera messzebbre lát,
  mint a mostani felhőterület széle. Elvetve: a felhőterület kiterjesztése a horizonton túlra, mert
  nagyjából háromszor ennyi felhőt kellene rajzolni.

## Érintett komponensek

- `src/earth/destination.ts`, `createDestination()`: irány, távolság és megérkezés.
- `src/destinationGuide.ts` (új), `index.html`, `src/style.css`: a nyíl, a felirat és az üzenet.
- `src/destinationPanel.ts`: a gomb felirata, és a máshonnan törölt cél követése.
- `src/camera.ts`, `src/scale.ts`, `src/main.ts`, `start()`: a kamera helye és a bekötés. **Magas kockázat.**
- `src/earth/graphicsProbe.ts`: a mérés ugyanazt a nézetet használja, mint a játék.
- `src/clouds.ts`, `createClouds()`, `src/cloudShadow.ts`: átmenet a felhőterület szélén.
- Tesztek: új tesztek a nyílhoz és a kamerához. A változó követelmény miatt módosulnak a függőleges
  nézetet, a 4,8-as kameramagasságot, a teljes képet kitöltő földgömböt és a gomb feliratát ellenőrző
  tesztek (`camera.test.ts`, `scale.test.ts`, `scale.e2e.ts`, `terrain.e2e.ts`, `destination.e2e.ts`).
- Fejlesztői dokumentáció, angolul: `docs/destination.md`, `docs/scale.md`, `docs/clouds.md`,
  `docs/terrain.md`, `docs/architecture.md`, `docs/graphics-quality.md`.

Új függőség nincs.

## Interfészek

- A célpont kezelője a gép helyéből és irányából megadja a cél képernyőirányát és a távolságát. Cél
  nélkül nincs eredmény.
- A `__flightSmoke()` új mezői: a kamera dőlésszöge, valamint a nyíl szöge és a kijelzett távolság vagy
  `null`. Éles buildben nem léteznek.

## Szélső esetek és hibakezelés

- **A cél pontosan a Föld túloldalán van:** minden irány egyformán jó; a nyíl az előző irányt tartja.
- **A határon belüli város kiválasztása:** azonnal megérkezésnek számít.
- **Új cél az üzenet alatt:** az üzenet eltűnik, és az új cél nyila jelenik meg.
- **Hosszú városnév:** a felirat vége kimarad, a távolság mindig látszik.
- **Manőver közben:** a nyíl a repülési irányt követi, nem a gép pillanatnyi forgását.
- **Pólus és dátumválasztó:** a nyíl és a kamera ugrás nélkül halad át.
- **Hegyek felett:** a kamera saját magassága marad, a gép a kép közepén van.

## Elfogadási kritériumok

- **AC1** – Cél nélkül nincs nyíl. Kiválasztás után a kép tetején, középen megjelenik a nyíl, alatta a
  város neve és a távolság, például „Budapest · 8,650 km”.
- **AC2** – A nyíl felfelé mutat, ha a cél elöl van, jobbra 90°-ot, ha jobbra, és lefelé, ha mögötte.
  Kormányzás közben folyamatosan fordul. A dátumválasztón és a pólusokon át is a rövidebb utat mutatja.
- **AC3** – A távolság a gömbi távolság 6371 km-es földsugárral, 10 km-re kerekítve, legfeljebb 10 km
  eltéréssel. A cél felé repülve csökken.
- **AC4** – A nyíl melletti gomb és a panel „Clear destination” gombja is leveszi a jelölést: eltűnik a
  nyíl, a gombostű és a lista kijelölése.
- **AC5** – 250 km-en belül az „Arrived in Budapest” üzenet jelenik meg, a cél törlődik, a gombostű
  eltűnik. Az üzenet 4 másodperc múlva eltűnik, és utána új cél választható.
- **AC6** – A kamera 25°-kal a függőleges mögül, változatlan távolságból néz a gépre. A gép a kép
  közepén marad egyenes repülésnél, fordulásnál, hegy felett és a póluson is; hirtelen ugrás nincs.
- **AC7** – Felhő a képen belül nem jelenik meg és nem tűnik el hirtelen: két képkocka között az
  átlátszósága legfeljebb 10 százalékponttal változik.
- **AC8** – A grafikai mérés ugyanazt a dőlésszöget és távolságot használja, mint a játék.
- **AC9** – 320 × 568-as, 568 × 320-as és 1280 × 720-as képernyőn a nyíl és a felirat nem fed más
  kezelőszervet. A levétel gombja érintéssel is használható, legalább 40 képpontos.
- **AC10** – Csomag nélküli buildben nincs nyíl, a döntött kamera viszont ott is működik.
- **AC11** – Az angol fejlesztői dokumentáció leírja a nyilat, a megérkezést, a kamera dőlését és a
  felhőterület szélét.

## Kézi ellenőrzés

Valódi csomaggal: repülés Budapestre a nyíl alapján a megérkezésig. A döntött nézet szép, a horizont és a
felhők nem zavaróak. Telefonon a képkockasebesség nem érezhetően rosszabb.

## Graphify queries

- `graphify explain "createDestination()"`
- `graphify explain "createCompass()"`
- `graphify query "camera altitude vertical view lookAt CAMERA_ALTITUDE field of view"`
- `graphify explain "createClouds()"`
- `graphify query "graphics probe scene camera view createProbeScene"`
