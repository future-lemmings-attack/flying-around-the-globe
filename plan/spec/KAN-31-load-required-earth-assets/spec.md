# KAN-31: Load Required Earth Assets

## Cél

A játékos csak a választott részletességhez szükséges adatokat töltse le. Az öt
kötelező fájl egyetlen, követhető és megszakítható betöltési művelet.

A jegy emellett pótolja a korábbi feladatokból kimaradt fejlesztői dokumentációt,
angolul.

Forrás: `docs/ideas/06-fold-betoltes.md`, 02. Függ: KAN-29, KAN-30. Blokkolja:
KAN-32.

## Kizárások

- A felbontás kiválasztása, mentése és a `VITE_EARTH_RESOLUTION` értelmezése.
- A progress felület, a hibaképernyő és az „Újrapróbálás” gomb.
- A betöltő bekötése a `src/main.ts` fájlba. A játék ebben a jegyben még az
  `earth.png` képet mutatja, és nem kér le Föld-csomagot. A bekötés a KAN-32-ben
  jön.
- A Föld anyaga, a domborzat geometriája és a víz megjelenítése.
- Időtúllépés és automatikus újrapróbálás.
- A letöltött fájlok hash-ellenőrzése. Ez az `npm run check:earth` feladata.
- A pótolt dokumentáció a jelenlegi működést írja le. A leírt kód, a szkriptek és a
  workflow-k nem változnak.

## Döntések

- **Saját letöltés és dekódolás:** `fetch` és `createImageBitmap()`. A Three.js
  `ImageBitmapLoader` nem vizsgálja a HTTP-státuszt, ezért az AC6-hoz nem elég.
- **Rögzített forrás:** a betöltő létrehozásakor dől el a cím és a verzió. Az
  újrapróbálás ugyanazon a betöltőn egy új `load()` hívás, ezért a forrás nem
  változhat.
- **Mindent vagy semmit:** az eredmény csak mind az öt fájl feldolgozása után jut a
  hívóhoz. Félkész textúrát a hívó nem kap.
- **A víz külön művelet:** a betöltő addig elutasítja, amíg a hívó nem jelzi az első
  játszható képkockát.

## Érintett komponensek

- Új `src/earth/assets.ts`: a betöltő.
- `earth-assets.lock.json`: a betöltő innen veszi a verziót. A tartalma nem változik.
- `tests/earth-assets.test.ts`: új tesztek a KAN-28 tesztjei mellett.
- Új `e2e/earth-assets.e2e.ts`: valódi böngészős dekódolás a smoke mintával.
- `vitest.config.ts`: a `src/earth/assets.ts` bekerül a coverage-mérésbe. A
  küszöbök nem változnak.
- Fejlesztői dokumentáció, angolul: `docs/earth-assets.md`.
- Új `docs/architecture.md`, `docs/browser-tests.md`, `docs/workflows.md` és
  `docs/development.md`, valamint frissített `docs/COVERAGE.md`: a pótolt
  dokumentáció. Hivatkozás rájuk a `README.md` fájlban.
- `src/main.ts`, `scripts/earth-server.ts`: nem változik.

Új függőség nem kell.

## Interfészek és adatok

### A cím feloldása

A teljes útvonal: `<alap>/<lock verzió>/<relatív fájlnév>`.

| `VITE_EARTH_ASSET_SOURCE` | Alap                                                              |
| ------------------------- | ----------------------------------------------------------------- |
| üres vagy `local`         | az alkalmazás alapútvonala (`BASE_URL`) alatti `earth`            |
| `remote`                  | `VITE_EARTH_ASSET_BASE_URL`, kötelező, egyetlen `/` jellel kezdve |
| más érték                 | hiba a betöltő létrehozásakor                                     |

`local` forrásnál a `VITE_EARTH_ASSET_BASE_URL` hatástalan. Az alap csak saját
eredetű útvonal lehet: teljes URL, `//` vagy `/\` kezdet hibát ad. A kérések más
eredetre nem mehetnek, és átirányítást sem követnek, így egy hibás kiszolgáló sem
tudja a játékot `r2.dev` címre vinni. Tartalék forrás nincs.

### A betöltő

| Művelet                   | Bemenet                                                          | Eredmény                                  |
| ------------------------- | ---------------------------------------------------------------- | ----------------------------------------- |
| létrehozás                | a fenti beállítások; alapból a build változói és a lock verziója | betöltő; kérést nem indít                 |
| `load()`                  | felbontás (`1k`, `2k`, `4k`), `onProgress`, `AbortSignal`        | az öt kész réteg                          |
| `markFirstFrame()`        | nincs                                                            | engedélyezi a víz rétegeinek kérését      |
| `loadWater()`             | `AbortSignal`                                                    | `wave-a`, `wave-b` és `noise` textúra     |
| `dispose()` az eredményen | nincs                                                            | felszabadítja a művelet összes textúráját |

A `load()` eredménye: `land`, `ocean`, `surface`, `lakes` textúra és a `terrain`
magasságrács, amely 513 × 257 darab előjel nélküli, 16 bites érték.

### Dekódolás

- `land` és `ocean`: `SRGBColorSpace`. Minden más textúra: `NoColorSpace`.
- A böngésző nem alakíthatja át a színeket, és nem szorozhat az átlátszósággal. A
  maszkok és a hullámok adatot tárolnak: a `wave-b.png` sRGB-jelölést, a `noise.png`
  alfa-csatornát tartalmaz.
- A kép iránya megegyezik a Three.js szokásos textúráival: az északi szél a felső
  (`v = 1`) oldalra kerül. A bitképnél a `flipY` hatástalan, ezért ezt a dekódolás
  állítja be.
- A `terrain.bin` pontosan 263 682 bájt, little-endian.

### Események és hibák

- **Progress:** fájlonként egy esemény, a feldolgozás után: a fájl relatív neve, a
  kész fájlok száma (1–5) és az összes fájl száma (5). A sorrend a tényleges
  elkészülést követi.
- **Fájlszintű hiba:** `EarthAssetError`. Tartalma: relatív fájlnév (például
  `4k/lakes.png`), a HTTP-státusz, ha érkezett válasz, és az eredeti ok.
- **Megszakítás:** a hívó `AbortSignal` jelzésének oka, nem `EarthAssetError`. A
  felület így meg tudja különböztetni a hibától.

## Pótolt fejlesztői dokumentáció

A `plan/spec/` alatti korábbi feladatok mindegyikének van angol dokumentációja a
`docs/` mappában. A régebbi, `specs/` alatti feladatoknál és a segédszkripteknél az
alábbiak hiányoznak:

| Dokumentum              | Tartalom                                                                                                                         | Korábbi feladat  |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `docs/architecture.md`  | Az indulás és a képkockánkénti sorrend a `src/main.ts` fájlban, a földgömb és a kamera, a modulok szerepe, a hibák megjelenítése | 001, 002         |
| `docs/browser-tests.md` | A Playwright-tesztek futtatása, a `smoke` mód, a `__flightSmoke` állapot, a szoftveres WebGL és az új teszt írása                | 010              |
| `docs/workflows.md`     | A `release.yml`, `protect-main.yml`, `pr-title.yml` és `codeql.yml`: mikor futnak, mit ellenőriznek, mi a teendő hibánál         | 004, 007, KAN-18 |
| `docs/development.md`   | A `start.sh` ellenőrzései és hibái, a `scripts/graphify-build.sh` használata                                                     | 003, 005         |
| `docs/COVERAGE.md`      | Frissítés: a mért modulok listája elavult, csak négy fájlt sorol fel                                                             | 008              |

A meglévő leírásokat, például a `README.md` kiadási lépéseit, a `docs/ci.md` és a
`docs/HUSKY.md` tartalmát az új dokumentumok nem másolják le, hanem hivatkoznak rájuk.

Két meglévő hiba javítása is ide tartozik:

- `README.md`: kikerülnek a bent maradt Git-ütközés jelölői és a duplikált szöveg, a
  magyar bekezdéssel együtt. Ennek tartalma angolul is szerepel a fájlban.
- `docs/ci.md`: kikerül a nem létező `docs/stories/01-ci-finomitas.md` hivatkozása.

## Szélső esetek és hibakezelés

- **Az első hiba** leállítja a többi kérést. A hívó ezt a hibát kapja, nem a többi
  kérés emiatti megszakadását.
- **Késve elkészülő bitkép:** ha a dekódolás a megszakítás vagy a hiba után fejeződik
  be, az eredményt a betöltő azonnal lezárja. Progress esemény ekkor már nincs.
- **Eleve megszakított jelzés:** egyetlen kérés sem indul.
- **Megszakítás sikeres betöltés után:** hatástalan. A textúrák a hívóhoz tartoznak.
- **Sérült kép vagy hibás méretű `terrain.bin`:** `EarthAssetError` a fájl nevével és
  a 200-as státusszal.
- **Hálózati hiba vagy átirányítás:** `EarthAssetError` státusz nélkül.
- **403, 404, 429:** ugyanaz a hibatípus a státusszal. A betöltő magától nem próbálja
  újra.
- **Hiányzó hullám- vagy zajtextúra:** csak a `loadWater()` hibázik. A már betöltött
  öt réteg érintetlen marad.
- **Felszabadítás:** a textúra `dispose()` hívása a bitképet nem zárja le, ezért ezt a
  betöltő külön elvégzi. A többszöri `dispose()` ártalmatlan.

## Elfogadási kritériumok

Az AC1–AC9 a jegy számozását követi, az AC10–AC13 kiegészítés.

- **AC1:** `1k`, `2k` és `4k` választásnál a `load()` pontosan öt kérést indít: a
  választott almappa `land.webp`, `ocean.webp`, `surface.png` és `lakes.png` fájljára,
  valamint a közös `terrain.bin` fájlra. Az útvonal saját eredetű, és a lock verzióját
  tartalmazza. Más felbontás fájlja nem szerepel.
- **AC2:** Visszatartott válaszok mellett mind az öt kérés elindul, mielőtt bármelyik
  válasz megérkezne.
- **AC3:** A `land` és az `ocean` színtere `SRGBColorSpace`, a `surface`, a `lakes`, a
  két hullám és a zaj színtere `NoColorSpace`. A dekódolás színátalakítás és
  alfa-szorzás nélkül történik.
- **AC4:** Fordított sorrendben elengedett válaszoknál öt progress esemény érkezik,
  1-től 5-ig növekvő számlálóval, mindegyik fájlra egyszer. A letöltött, de még nem
  dekódolt fájl nem növeli a számlálót. Az eredmény csak az ötödik esemény után
  érkezik.
- **AC5:** Megszakításkor minden függő kérés jelzése megszakad, a már elkészült
  textúrák és bitképek felszabadulnak, a késve elkészülő bitkép is lezárul. A művelet a
  megszakítás okával utasít el, és további progress esemény nincs.
- **AC6:** Egy 404-es fájlnál a hiba tartalmazza a fájl relatív nevét és a 404-es
  státuszt. Hálózati hibánál a nevet tartalmazza, a státusz hiányzik. Sérült képnél és
  rossz méretű `terrain.bin` fájlnál is megnevezi a fájlt. A többi kérés leáll, az
  elkészült erőforrások felszabadulnak.
- **AC7:** Hiba utáni új `load()` pontosan ugyanazokat a címeket kéri, akkor is, ha a
  beállítások a betöltő létrehozása után megváltoztak. Sikertelen kérés után más címre
  nem indul kérés.
- **AC8:** A `loadWater()` a `markFirstFrame()` előtt kérés nélkül hibát ad, sikeres
  `load()` után is. Utána pontosan a `wave-a.png`, a `wave-b.png` és a `noise.png`
  fájlt kéri.
- **AC9:** A betöltő létrehozása nem indít kérést. A `load()` és a `loadWater()` során
  nem indul kérés a manifestre, a licencekre, a folyókra, a városokra és az éjszakai
  fényekre.
- **AC10:** Teljes URL, `//` vagy `/\` kezdetű alap, hiányzó `remote` alap és
  ismeretlen forrás esetén a betöltő létrehozása a változót megnevező hibával leáll.
  Minden kérés tiltja a más eredetet és az átirányítást.
- **AC11:** Valódi böngészőben, smoke módban mindhárom felbontás betöltődik a helyi
  mintából. Az öt kérés a tesztszerverhez megy, a domborzat 131 841 értéket tartalmaz.
  Egy eltérő felső és alsó szélű tesztkép felső széle a textúra `v = 1` oldalára kerül.
- **AC12:** A `docs/earth-assets.md` angolul leírja a betöltő használatát, a hibákat, a
  felszabadítást és a víz külön betöltését. Az új modul szerepel a coverage-mérésben,
  és a meglévő küszöbök teljesülnek. A `lint`, a `typecheck`, a `format:check` és az
  érintett tesztek sikeresek.
- **AC13:** A `docs/architecture.md`, a `docs/browser-tests.md`, a `docs/workflows.md` és
  a `docs/development.md` létezik, angol nyelvű, leírja a fenti táblázatban hozzá
  tartozó tartalmat, és megnevezi az érintett fájlokat. A `README.md` mindegyikre
  hivatkozik. A `docs/COVERAGE.md` a `vitest.config.ts` minden mért modulját
  felsorolja. A `README.md` és a `docs/*.md` belső hivatkozásai létező fájlra mutatnak,
  és a `README.md` nem tartalmaz ütközésjelölőt.

## Graphify queries

- `graphify query "earth assets loader versioned url lock terrain.bin decode"`
- `graphify query "load earth texture TextureLoader main start render first frame"`
- `graphify explain "earth-assets.test.ts"`
- `graphify explain "earth-fixture.ts"`
- `graphify explain "Asset source"`
- `graphify query "developer documentation docs flight compass input speed smoke trail"`
