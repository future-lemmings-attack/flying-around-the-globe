# KAN-33: Show Quality and Controls

## Cél

A játékos a repülés indítása előtt lássa az ajánlott grafikai minőséget, a választott
minőség adatméretét és az eszközéhez tartozó irányítást.

Források: `docs/ideas/06-fold-betoltes.md`, 03.1–03.2. és
`docs/ideas/07-mobil-iranyitas.md`, 01. Függ: KAN-32, KAN-42. Blokkolja: KAN-34, KAN-35.

## Kizárások

- A választás mentése és a repülés közbeni beállítások.
- A Föld-csomag letöltése és megjelenítése. A játék az indítás után továbbra is csak az
  `earth.png` képet kéri le. A jegy tesztjavaslatában szereplő első öt URL ellenőrzése a
  betöltőt (`createEarthLoader()`) bekötő későbbi jegy feladata.
- A joystick és a funkciógombok (KAN-43, KAN-44).
- A mérés és az ajánlás szabályainak módosítása (KAN-32), valamint az eszközfelismerésé
  (KAN-42).

## Kiindulási állapot

A KAN-32 választója már működik: van állapotjelzés, alapértelmezett Automatikus mód,
letiltott 4K és védett kézi választás. Ez a jegy ezt bővíti, és a még nem igazolt
feltételekhez tesztet ad.

## Döntések

- **A meglévő választó bővül.** Nem készül külön `src/loadingScreen.ts`, mert a
  `src/qualityScreen.ts` már ezt a képernyőt kezeli.
- **A méretek állandók a kódban.** A `src/earth/quality.ts` tárolja őket bájtban, a
  csomag verziójával együtt. A manifest nincs a gitben, letöltése pedig indítás előtti
  Föld-kérés lenne. Teszt jelez, ha a verzió eltér az `earth-assets.lock.json` értékétől.
- **A kiírt érték a csomag mérete.** Amíg a betöltő nincs bekötve, a tényleges letöltés
  ettől eltér, ezért a felirat „Adatcsomag mérete”, nem „Letöltés”.
- **A joystick útmutatója megjegyzést kap**, mert telefonon még nem lehet irányítani. A
  megjegyzést a joystickot elkészítő jegy törli.

## Érintett komponensek

- `src/earth/quality.ts`: a szintek adatmérete és a hozzájuk tartozó csomagverzió.
- `src/qualityScreen.ts`, `chooseResolution()`: méretek, indoklás, útmutató.
- `src/main.ts`, `selectResolution()` és `start()`: a `MAX_TEXTURE_SIZE` és a felismert
  `ControlScheme` átadása a választónak.
- `index.html`, `src/style.css`: az új elemek és megjelenésük.
- `src/controls/deviceDetection.ts`, `src/earth/assets.ts`: nem változik.
- Tesztek: `tests/quality.test.ts`, `e2e/loading.e2e.ts`, `e2e/device-detection.e2e.ts`.
- Fejlesztői dokumentáció, angolul: `docs/graphics-quality.md`, `docs/controls.md`,
  `docs/architecture.md`, `docs/browser-tests.md` és `docs/earth-assets.md`.

Új függőség nem kell.

## Interfészek és adatok

### Adatméretek

A `v1.3.0` csomag öt induló fájljának összege: a szint négy térképe és a `terrain.bin`.

| Szint | Bájt      | Kiírva   |
| ----- | --------- | -------- |
| 1K    | 662 042   | 0,63 MiB |
| 2K    | 1 519 264 | 1,45 MiB |
| 4K    | 4 300 449 | 4,10 MiB |

1 MiB = 1 048 576 bájt. A kiírás két tizedesjegyű, tizedesvesszővel.

### Kezdőképernyő

Laptopon, 2048-as `MAX_TEXTURE_SIZE` mellett, a mérés után:

```text
Grafikai minőség

◉ Automatikus – ajánlott 2K
○ Alacsony – 1K · 0,63 MiB
○ Közepes – 2K · 1,45 MiB
○ Magas – 4K · 4,10 MiB
  (ezen az eszközön nem támogatott: 4096 képpontos textúra kell hozzá,
  az eszköz határa 2048)

Adatcsomag mérete: 1,45 MiB

Irányítás billentyűzettel
W / S   gyorsítás / lassítás
A / D   fordulás balra / jobbra
F       háton repülés
E       műrepülés
G       füst be / ki

[ Repülés indítása ]
```

- Az „Adatcsomag mérete” sor az érvényes szintet követi: kézi módban a kijelöltet,
  Automatikus módban az ajánlottat. Automatikus módban, a mérés alatt „Adatcsomag mérete:
  a felmérés után” látszik. A változást a képernyőolvasó is jelzi.
- A letiltott szint indoklása a szükséges és a támogatott textúraméretet is tartalmazza.
- A minőségválasztó továbbra is négy natív rádiógomb, az indítás natív gomb.

### Vezérlési útmutató

- Induláskor a felismert `ControlScheme` útmutatója jelenik meg, már a mérés alatt is. A
  másik útmutató nem látszik, és a képernyőolvasó sem olvassa fel.
- Nincs vezérlésválasztó. Az útmutató nem kap fókuszt.
- A `joystick` útmutatója:

```text
Irányítás érintéssel
Bal oldali joystick   húzás oldalra: fordulás, fel / le: gyorsítás / lassítás
Jobb oldali gombok    háton repülés, műrepülés, füst
Az érintéses irányítás hamarosan érkezik.
```

## Szélső esetek és hibakezelés

- **Módváltás a mérés alatt:** a méret mindig az éppen kijelölt mód szerint változik.
- **Késve érkező ajánlás kézi választásnál:** csak az Automatikus feliratát módosítja, a
  kijelölést és a kiírt méretet nem.
- **Sikertelen vagy időtúllépő mérés:** a KAN-32 szerinti ajánlás és annak mérete látszik.
- **1024 alatti `MAX_TEXTURE_SIZE`:** a meglévő hibaüzenet jelenik meg, a választó és az
  útmutató nem.
- **Kis vagy alacsony ablak:** a képernyő görgethető, vízszintes görgetés nélkül, és az
  indítógomb elérhető.
- **Átméretezés vagy érintés laptopon:** a billentyűzetes útmutató marad.

## Elfogadási kritériumok

Az AC1–AC9 a jegy számozását követi, az AC10–AC12 kiegészítés.

- **AC1:** A mérés alatt „A grafikai teljesítmény felmérése…” és „Adatcsomag mérete: a
  felmérés után” látható. A mérés után az állapotjelzés eltűnik, az Automatikus marad
  kijelölve, és a felirata megnevezi az ajánlott szintet.
- **AC2:** Az 1K, 2K és 4K sorában rendre 0,63, 1,45 és 4,10 MiB látható. Kézi
  választásnál az „Adatcsomag mérete” sor ugyanezt az értéket mutatja. Automatikus módban
  4K, 2K és 1K ajánlásnál rendre 4,10, 1,45 és 0,63 MiB jelenik meg.
- **AC3:** 1024-es `MAX_TEXTURE_SIZE` mellett a 2K és a 4K is tiltott. Az indoklás a
  2K-nál 2048-as, a 4K-nál 4096-os szükséges méretet, mindkettőnél 1024-es határt nevez
  meg. Az 1K választható, és nincs indoklása.
- **AC4:** 4096-os `MAX_TEXTURE_SIZE` és 30 ms-os képkockák mellett az ajánlás 2K, a 4K
  mégis kiválasztható. A méret 4,10 MiB, és a játék 4K szinttel indul.
- **AC5:** A mérés alatt kiválasztott 1K a 4K ajánlás megérkezése után is kijelölt marad,
  a méret 0,63 MiB. Az indított játék szintje 1K. Mérés közbeni indításnál a később lejáró
  mérés sem változtatja meg.
- **AC6:** A játék csak billentyűzettel elindítható: a fókusz a rádiógombokról egy Tab
  leütéssel az indítógombra lép, az Enter indít. Emulált érintőképernyőn egy szint és az
  indítógomb megérintése is elindítja a választott szinttel.
- **AC7:** Üres böngészőtárolóval megnyitott oldalon a mérés, a módváltások és a méretek
  kiírása alatt sem indul kérés az `earth.png` képre vagy az `/earth/` fájljaira. Az első
  ilyen kérés a „Repülés indítása” után indul.
- **AC8:** Emulált telefonon és tableten csak az érintéses, asztali gépen és
  érintőkijelzős laptopon csak a billentyűzetes útmutató látható. A laptopon ez érintés és
  390 képpontos ablakszélesség után is így marad. A képernyőn csak a négy minőségi
  rádiógomb van, vezérlésválasztó nincs.
- **AC9:** 2048-as `MAX_TEXTURE_SIZE` mellett a 4K tiltott, az indoklása a szükséges
  4096-os és a támogatott 2048-as értéket is megnevezi. A 2K választható, az ajánlás
  legfeljebb 2K.
- **AC10:** Az érintéses útmutatóban látható „Az érintéses irányítás hamarosan érkezik.”,
  a billentyűzetesben nem.
- **AC11:** A méretekhez rögzített verzió megegyezik az `earth-assets.lock.json`
  verziójával; eltérésnél a teszt sikertelen. 320 × 568 képpontos ablakban nincs
  vízszintes görgetés, és az indítógomb görgetéssel elérhető.
- **AC12:** A felsorolt dokumentumok angolul leírják a méretek forrását és frissítését, a
  tiltás indoklását, az útmutatókat és a joystick megjegyzésének törlését. A `lint`, a
  `typecheck`, a `format:check` és az érintett tesztek sikeresek.

## Kézi ellenőrzés

A fejlesztő végzi el, automatikus teszt nem pótolja:

- A fókuszsorrend és a látható fókuszjelzés a teljes képernyőn.
- Valódi érintőkijelzős laptopon a billentyűzetes útmutató és az érintéses indítás.

## Graphify queries

- `graphify query "loading screen earth quality recommendation start flight"`
- `graphify query "control scheme detection touch keyboard guide"`
- `graphify explain "chooseResolution()"`
- `graphify explain "selectResolution()"`
- `graphify path "main.ts" "deviceDetection.ts"`
