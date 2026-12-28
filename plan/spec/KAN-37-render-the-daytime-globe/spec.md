# KAN-37: Render the Daytime Globe

## Cél

A játékos a valós partvonalak és tavak alapján tájékozódhasson: a nappali szárazföld, az
óceán és a tavak a valós földrajzi helyükön látszanak, a választott felbontás térképeiből.

Források: a KAN-37 jegy és `docs/ideas/06-fold-betoltes.md`, 04. feladat. Függ: KAN-34,
KAN-36. Blokkolja: KAN-38, KAN-40.

## Kizárások

- Domborzat: a gömb sima marad, a `terrain.bin` továbbra is betöltődik, de nem látszik.
- Animált víz, csillanás és hab. A `surface.png` zöld és kék csatornája nincs használatban.
- Napszakok és megvilágítás: a felszín a mostanihoz hasonlóan fényektől független.
- Az Earth-csomag tartalma, az éles kapcsoló és a felbontásválasztás.

## Kiindulási állapot

- A `start()` egy `SphereGeometry(RADIUS, 96, 64)` gömböt rajzol `MeshBasicMaterial`
  anyaggal, az utólag világosított `earth.png` képből.
- A `loadStartupFiles()` a csomag öt fájlját is betölti és dekódolja, de a rétegeket
  azonnal felszabadítja. A két színtérkép már sRGB, a két maszk `NoColorSpace`.
- A csomag csak a fejlesztői szerveren és a bekapcsolt éles kiadásban érhető el
  (`hasEarthPackage`). A CI-ben csak apró, egyszínű mintacsomag van.

A v1.3.0 csomagon mért értékek:

| Pont                       | `surface` R (mindhárom szint) | `lakes` 1K / 2K / 4K |
| -------------------------- | ----------------------------- | -------------------- |
| Balaton, 46,84° É 17,72° K | 255                           | 47 / 91 / 116        |
| Viktória-tó, 1° D 33° K    | 255                           | 255 / 255 / 255      |
| Felső-tó, 47,7° É 87,5° Ny | 255                           | 255 / 255 / 255      |
| Budapest, 47,5° É 19,04° K | 255                           | 0 / 0 / 0            |
| Kezdőpont, 30° D 26° K     | 255                           | 0 / 0 / 0            |
| Csendes-óceán, 0° 150° Ny  | 0                             | 0 / 0 / 0            |

Két következmény:

- A `surface.png` a tavakat szárazföldnek jelöli, ezért a tavakhoz külön szín kell.
- 1K-ban a Balaton csak két gyenge képpont (legfeljebb 48/255), ezért ott nem várható el,
  hogy felismerhető legyen.

## Döntések

- **Saját `ShaderMaterial`, külön GLSL-fájlokkal** (a fejlesztő döntése). Elvetve: a
  `MeshBasicMaterial` módosítása `onBeforeCompile`-lal, mert a Three.js belső
  shaderrészeitől függ; az előre kevert textúra, mert 4K-ban lassítja az indulást, és az
  animált vízhez újra kellene írni.
- **Egységes tókék** (a fejlesztő döntése): egyetlen, a `material.ts`-ben megadott szín.
  A `land.webp` a nagy tavaknál majdnem fekete, az `ocean.webp` ott világos türkiz.
- **Keverés**, lineáris színtérben, küszöbölés nélkül:

  ```text
  alap  = mix(ocean, land, surface.r)
  szín  = mix(alap, tókék, lakes.r)
  ```

  A végén a shader a renderer kimeneti színterére (sRGB) alakít.

- **Csomaggal rendelkező build csak a csomagot tölti be.** Az `earth.png` kérése ott
  megszűnik. Csomag nélkül az `earth.png` útja és mostani képe változatlan. Nincs
  tartalékváltás: hibás csomagfájl esetén továbbra is a „Retry” látszik.
- **A dátumválasztónál a textúrák vízszintesen ismétlődnek**, így a szűrés a kép két széle
  között is folytonos. Függőlegesen a széleken megállnak.
- **Valódi maszkok a tesztadatok között** (a fejlesztő döntése): a 4K `lakes.png` (97 KB) és
  az 1K `surface.png` (265 KB) változatlan bájtokkal, licencmegjelöléssel bekerül a
  repóba, a mintacsomagtól külön mappába. A buildbe nem kerülhetnek be.

## Érintett komponensek

- `src/earth/createEarth.ts` (új): `createEarth()`, a gömb a betöltött rétegekből.
- `src/earth/material.ts` (új): a textúrák beállítása, a tókék és a `ShaderMaterial`.
- `src/earth/shaders/earth.vert.glsl`, `earth.frag.glsl` (új): UV-átadás és keverés.
- `src/main.ts`: `loadStartupFiles()`, `loadUntilReady()`, `start()` és a
  `__flightSmoke()` állapota.
- `src/earth/assets.ts`: csak a `loadPicture()` megjegyzése; a betöltés nem változik.
- Tesztek: `e2e/earth.e2e.ts` (új), a két maszk tesztadata, `e2e/loading.e2e.ts`. Ez
  utóbbiban módosulnak azok a tesztek, amelyek a csomag mellett `earth.png`-t várnak:
  `startFiles()`, KAN-36 AC4 és AC7, KAN-34 AC5.
- Fejlesztői dokumentáció, angolul: `docs/earth-surface.md` (új), továbbá
  `docs/architecture.md`, `docs/earth-assets.md`, `docs/loading-screen.md`,
  `docs/graphics-quality.md`, `docs/browser-tests.md` és a `README.md` hivatkozása.

Új függőség nem kell.

## Interfészek és adatok

- `createEarth()` bemenete a négy térkép (`land`, `ocean`, `surface`, `lakes`) és az
  anizotrópia; visszaadja a jelenethez adható gömböt. A sugár `RADIUS`.
- A térképek a játék végéig a memóriában maradnak. Sikertelen vagy megszakított betöltésnél
  a mostani felszabadítás marad érvényben.
- A `__flightSmoke()` új mezője megmondja, miből készült a kirajzolt gömb: a csomag
  térképeiből vagy az `earth.png`-ből. Éles buildben nem létezik.

## Szélső esetek és hibakezelés

- **Dátumválasztó és pólusok:** nincs rés, csík vagy kilátszó háttér.
- **Partvonal és tópart:** a részleges fedettség arányos átmenetet ad.
- **Hibás shader:** nem maradhat rejtve; a böngészős próba a konzolhibákra is elbukik.
- **Kontextusvesztés:** a mostani `#error` üzenet marad.

## Elfogadási kritériumok

AC1–AC5 a jegyből származik, a pontosításokkal együtt.

- **AC1** – Ismert színű, 1 × 1-es térképekkel a kirajzolt képpont a fenti képlet eredménye
  (csatornánként legfeljebb 2/255 eltéréssel): `surface.r` = 255 esetén a szárazföld, 0
  esetén az óceán, 128 esetén a kettő lineáris keveréke. A `surface` zöld és kék
  csatornájának módosítása nem változtat a képen.
- **AC2** – A 4K `lakes.png` értéke a 46,84° É, 17,72° K pontnál a játék betöltője által
  dekódolva 116/255. 116/255-ös tófedettségnél a kirajzolt képpont a szárazföld és a
  tókék ennek megfelelő keveréke, és eltér a 0, valamint a 255 értéknél kapott képtől.
  Mindkét maszk `NoColorSpace`.
- **AC3** – A valódi csomaggal, rögzített kamerából, már az első kirajzolt képkockán
  felismerhető a Viktória-tó és a Felső-tó mindhárom felbontáson, a Balaton 2K-ban és
  4K-ban. A CI-ben a valódi 4K tómaszkkal a három tó helyén tószín, a kijelölt közeli
  szárazföldi pontokon szárazföldszín látszik.
- **AC4** – A valódi 1K `surface.png` maszkkal kirajzolva Budapest és a kezdőpont (30° D,
  26° K) szárazföldszínű, a Csendes-óceán mintapontja óceánszínű. A dátumválasztónál, a 180. hosszúsági kör két oldalán a gömb mindenhol fedi a hátteret. Vízszintesen
  folytonos próbatérképpel a varraton nincs a szomszédos képpontokénál nagyobb ugrás.
- **AC5** – A böngészős próbában 1K, 2K és 4K választásakor is: az első képkocka előtt a
  betöltőképernyő látszik, utána eltűnik, és a `__flightSmoke()` szerint a gömb a választott
  szint térképeiből készült. Nincs konzolhiba, és nem indul `earth.png`-kérés.
- **AC6** – Csomag nélküli éles buildben a játék az `earth.png` képpel indul, és egyetlen
  `/earth/` kérés sem indul. Az `earth.png` hibája a „Retry” gombbal továbbra is
  újrapróbálható.
- **AC7** – A két tesztmaszk bájtjai megegyeznek a zárolt csomag manifestjében szereplő
  SHA-256 értékekkel, licencük fel van tüntetve, és a `dist/` nem tartalmazza őket.
- **AC8** – Az angol fejlesztői dokumentáció leírja a keverést, a színtereket, a tókék
  helyét, a dátumválasztó kezelését, az `earth.png` megmaradó szerepét és a tesztmaszkok
  cseréjét csomagváltáskor.

## Kézi ellenőrzés

A valódi csomaggal, mindhárom felbontáson, rögzített kamerából: a három tó, a kezdőpont és
a dátumválasztó. A képernyőképek az átvételhez készülnek, nem kerülnek a repóba. Ezután a
meglévő smoke próba is lefut.

## Graphify queries

- `graphify query "loadStartupFiles loadUntilReady hasEarthPackage"`
- `graphify explain "createEarthLoader()"`
- `graphify path "loadStartupFiles()" "createEarthLoader()"`
- `graphify query "startFiles earthRequests openGated holdRequests"`
- `graphify query "earth-assets.e2e.ts smoke.e2e.ts playwright.config.ts"`
