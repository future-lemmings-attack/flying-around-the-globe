# KAN-56: Select a Destination City

## Cél

A pilóta név alapján választhasson célvárost, amelynek a földrajzi helye meghatározza a célpontot.

Források: a KAN-56 jegy és `docs/ideas/06-fold-betoltes.md`, 13. feladat. Függ: KAN-39.
Blokkolja: KAN-57.

## Kizárások

- Automatikus útvonaltervezés, a célhoz vezető irány vagy távolság kijelzése.
- Városfeliratok a földgömbön és az ütközésük kezelése.
- A cél megjegyzése a következő indításra.
- Napszakok és éjszakai fények (10–12. feladat).

## Kiindulási állapot

- A `cities/cities.json` 611 várost tartalmaz `id`, `name`, `country` (kétbetűs országkód), `lat` és
  `lon` mezőkkel. A csomag nem kötelező fájlja, és ma senki nem tölti le.
- Két városnak (Hargeysa, Pristina) nincs országkódja, a mező értéke `null`.
- Az `id` egyedi. Öt név ismétlődik, két városnál az országgal együtt is (Suzhou, Vila Velha).
- A nevek között sok az ékezetes, például Ōsaka és København.
- A `raiseTerrain()` a domborzat szerinti felszíni sugarat adja, a `latLonToVector()` az irányt.

## Döntések

A fejlesztő kérésére mindenhol az ajánlott megoldás került be.

- **Kereshető lista egy panelen.** Elvetve: az egyetlen legördülő lista, mert 611 elemmel telefonon
  nehézkes; a térképre kattintás, mert a jegy név szerinti választást kér.
- **A városlista az első képkocka után töltődik le, egyszer.** (Eredetileg a panel megnyitásakor.)
- **A repülés a panel alatt folytatódik,** de a panelen lenyomott billentyűk nem irányítják a gépet.
- **A kereső nem különbözteti meg az ékezeteket és a kis- és nagybetűket.** A névvel kezdődő találatok
  vannak elöl.
- **A felirat név és angol országnév.** Ország nélküli városnál csak a név látszik. Ha így is azonos két
  város, a koordináta is megjelenik.
- **A cél gombostű a felszínen,** saját színnel, a fényektől függetlenül. A gomb felirata mutatja a nevét.

## Érintett komponensek

- `src/earth/cities.ts` (új): a városlista ellenőrzése, keresése és feliratai.
- `src/earth/destination.ts` (új): a kijelölt cél és a gombostű.
- `src/destinationPanel.ts` (új), `index.html`, `src/style.css`: a gomb és a panel.
- `src/earth/assets.ts`, `createEarthLoader()`: a városlista betöltése.
- `src/main.ts`, `start()`: bekötés és smoke-mező.
- Tesztek: `tests/cities.test.ts` (új), `e2e/destination.e2e.ts` (új), `tests/earth-assets.test.ts`,
  `tests/docs.test.ts`, `e2e/earth.e2e.ts`.
- Fejlesztői dokumentáció, angolul: `docs/destination.md` (új) és a kapcsolódó leírások.

Új függőség nincs.

## Interfészek

- Egy város: `id`, `name`, `country`, `lat`, `lon`; a koordináták fokban.
- A betöltő új művelete az ellenőrzött városlistát adja vissza, a többi fájllal azonos hibákkal.
- A célpont kezelője a kijelölt várost és a felszíni helyét adja; a KAN-57 erre épülhet. Kijelölés az
  `id` alapján, egyszerre legfeljebb egy cél van.
- A `__flightSmoke()` új mezője, a `destination`: a cél azonosítója és helye, vagy `null`. Éles buildben
  nem létezik.

## Szélső esetek és hibakezelés

- **Hiányzó vagy hibás városlista:** a panel angol üzenetet és újrapróbálás gombot mutat, a repülés
  megy tovább. Hibás egy lista, ha egy mező hiányzik vagy a koordináta a tartományon kívül esik.
- **Letöltés közben bezárt panel:** a letöltés befejeződik, a következő megnyitás már nem tölt le semmit.
- **Nincs találat:** a panel ezt kiírja.
- **Lenyomva tartott billentyű a panel megnyitásakor:** az elengedése a panelen is érvényes.
- **A Föld túloldalán lévő cél:** a földgömb eltakarja a gombostűt.
- **A csomag nélküli build:** a gomb nem jelenik meg.

## Elfogadási kritériumok

AC1–AC4 a jegyből származik, a pontosításokkal együtt.

- **AC1** – Az első képkocka után pontosan egy kérés indul a `cities/cities.json` fájlra, az indulást nem
  késlelteti. A panel megnyitása nem indít újat. (Módosítva 2026-12-29-én, mert a városnevek alapból látszanak;
  eredetileg csak a panel megnyitása töltötte le a listát.)
- **AC2** – A kiválasztott város gombostűje a `lat` és `lon` szerinti ponton, a domborzat felszínén áll,
  és látszik a képen.
- **AC3** – Másik város választásakor a kijelölés és a gombostű átkerül, az előző megszűnik. Azonos nevű
  és országú városok közül is a kiválasztott `id` lesz a cél. A cél törölhető.
- **AC4** – A funkció használata nem kér le fénytérképet, nem ad fényt a jelenethez, és a meglévő fényeket
  nem változtatja meg.
- **AC5** – A név részletére, ékezet nélkül is megtalálható a város. Az azonos nevű városok felirata
  különbözik.
- **AC6** – Amíg a panelen gépel a játékos, a gép iránya és sebessége nem változik. A panel az `Escape`
  billentyűvel és választáskor is bezárul.
- **AC7** – Hiányzó vagy hibás városlistánál a panel hibát jelez, újrapróbálható, és a repülés folytatódik.
- **AC8** – 320 × 568-as álló és 568 × 320-as fekvő kijelzőn a gomb nem takar más kezelőszervet, a panel
  kifér, és érintéssel is használható.
- **AC9** – Csomag nélküli buildben nincs gomb és nincs városlista-kérés.
- **AC10** – Az angol fejlesztői dokumentáció leírja a betöltést, a célpont kezelőjét és a panelt.

## Kézi ellenőrzés

Valódi csomaggal: Budapest, Sydney és egy azonos nevű várospár kiválasztása. A gombostű a megfelelő
helyen áll, és telefonon a billentyűzet mellett is látszanak a találatok.

## Graphify queries

- `graphify explain "createEarthLoader()"`
- `graphify explain "raiseTerrain()"`
- `graphify explain "createActionButtons()"`
- `graphify query "cities destination city selection optional layer assets"`
