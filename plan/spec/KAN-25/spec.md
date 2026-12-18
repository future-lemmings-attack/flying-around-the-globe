# KAN-25: Dinamikus iránytű HUD

## Cél

A képernyő jobb alsó sarkában egy kör alakú, folyamatosan forgó iránytű
mutatja, hogy a repülőgép a földrajzi égtájakhoz képest merre halad. A
játékos így tájékozódni tud anélkül, hogy a repülés, a kamera vagy a
billenés működése megváltozna.

## Kizárások

- Az aktuális irányszög külön számkijelzése, egyéb HUD elemek.
- A kamera, a repülési mechanika (`advanceFlight()`, `turnRate()`) és a
  billenés (`updateBank()`) bármilyen módosítása. A képernyő teteje
  továbbra is a haladási irány, nem az észak.
- Lokalizált égtájjelölés: mindig `N`, `E`, `S`, `W`.
- Interaktivitás (kattintás, hover, beállítás).

## Döntések

- **Megközelítés:** inline SVG overlay a Three.js canvas fölött, CSS
  `position: fixed` és `transform: rotate()`. A logika egy új
  `src/compass.ts` modulban van, a szögszámítás a `src/flight.ts`-ben.
- **Simított kijelzés:** a kijelzett szög a rövidebb úton, exponenciálisan
  közelít a számított irányhoz (ugyanaz a minta, mint az `updateBank()`).
  Ez kezeli a 359°→0° átmenetet és a pólusátlépéskor fizikailag szükséges
  180°-os irányváltást is, ugrás nélkül.

## Földrajzi tájolás (ellenőrizve)

- A `start()` a kezdőpontot `(cos lat·cos lon, sin lat, −cos lat·sin lon)`
  alakban számolja. Ez megegyezik a Three.js `SphereGeometry` UV-kiosztásával:
  `u = 0.5` → `lon = 0` → `+X`; `u = 0.75` → `lon = +90°` → `−Z`;
  `v = 1` → `+Y`.
- A `public/earth.png` 1920 × 960-as equirectangular kép: észak felül,
  a greenwichi meridián középen. Így **+Y = földrajzi észak**, és a
  `(−30°, 26°)` kezdőpont Dél-Afrikára esik.
- A kamera kívülről néz a gömbre, `up = flight.heading` beállítással. A
  képernyő jobbra mutató iránya `heading × position`. Északi haladásnál ez
  kelet, vagyis a kép nincs tükrözve, és a szokásos, óramutató szerinti
  N→E→S→W rózsa a helyes.

## Érintett komponensek

- `flight.ts`: `Flight` (érintetlen marad), új `computeBearing()` és
  `latLonToVector()`.
- `main.ts` / `start()`: a kezdőpont az új `latLonToVector()`-ból jön. A
  `renderer.setAnimationLoop` ciklusban az `advanceFlight()` után meghívódik
  a `compass.update()`.
- Új `src/compass.ts`: `smoothAngle()`, `createCompass()`.
- `index.html`: `#compass` SVG elem.
- `src/style.css`: `#compass` megjelenés és pozíció.
- `tests/flight.test.ts`, új `tests/compass.test.ts`, `e2e/smoke.e2e.ts`.
- `docs/compass.md` (új fejlesztői dokumentáció).

## Interfészek

```ts
// src/flight.ts
/** Földrajzi szélesség/hosszúság (radián) → egységvektor (+Y = észak, lon +90° = −Z). */
export function latLonToVector(lat: number, lon: number): Vector3;

/**
 * Haladási irány (bearing) radiánban, [0, 2π), északtól óramutató szerint
 * (0 = É, π/2 = K, π = D, 3π/2 = Ny).
 * north = Y vetítve a position érintősíkjára; east = north × position;
 * bearing = atan2(heading·east, heading·north).
 * Ha |north| < POLE_EPSILON (a pólusokon), a `fallback`-et adja vissza.
 * Tiszta függvény: nem módosítja a bemeneteit, és soha nem ad NaN-t.
 */
export function computeBearing(
  position: Vector3,
  heading: Vector3,
  fallback?: number, // alapértelmezés: 0
): number;

// src/compass.ts
/**
 * A current szöget a rövidebb úton (−π, π] közelíti a target felé:
 * current + diff · (1 − e^(−rate·delta)). Folytonos értéket ad (nem
 * normalizál), így a kijelzett forgás nem ugrik.
 */
export function smoothAngle(
  current: number,
  target: number,
  delta: number,
  rate?: number,
): number;

/**
 * Az iránytű-HUD vezérlője. Az update() minden képkockán kiszámolja a
 * bearinget (az előző értékkel mint pólus-fallbackkel), simítja, és a rózsa
 * elemre rotate(−szög) transzformációt ír. Az első hívás simítás nélkül
 * közvetlenül a célra áll.
 */
export function createCompass(rose: SVGElement | HTMLElement): {
  update(flight: Flight, delta: number): void;
};
```

A `Flight` típus és a meglévő függvények szignatúrája nem változik.

## Megjelenés

- `#compass`: `position: fixed; right: 50px; bottom: 50px; width/height:
100px; pointer-events: none`. Félig átlátszó sötétkék kör (a
  `#051d31`/`#102b3b` palettához illeszkedik), fehér betűk, `system-ui`.
- Forgó rész (`#compass-rose`): a kör és az `N`, `E`, `S`, `W` betűk.
  `N` felül, `E` jobbra, `S` lent, `W` balra (0° forgatásnál).
- Rögzített rész (`#compass-marker`): kis háromszög a kör tetején. A
  forgáskor nem változik.
- Az 50 px és a 100 px kiinduló értékek, CSS változóként később
  hangolhatók.

## Szélsőesetek

- **Pólus:** `|north| < POLE_EPSILON` → `fallback` (az előző bearing),
  NaN nélkül. Pólusátlépéskor a cél 180°-ot vált, a simítás ezt kb. 0,3 s
  alatt fordítja át.
- **Szöghatár (359°↔0°):** a `smoothAngle()` a rövidebb irányba forog.
- **delta = 0 (első képkocka):** az első `update()` közvetlenül a célra áll.
- **Nem érintősíkbeli heading:** a `computeBearing()` csak a
  north/east komponenseket használja, ezért kis numerikus eltérés esetén is
  értelmes szöget ad.
- **Hiányzó `#compass` elem:** a `requiredElement()` hibát dob, ezt a
  meglévő `showError()` jeleníti meg.

## Elfogadási kritériumok

Megjelenés (Playwright smoke, `e2e/smoke.e2e.ts`):

- **AC1:** Betöltés után a `#compass` látható. A jobb széle a viewport
  jobb szélétől, az alsó széle az aljától 50 ± 5 px-re van.
- **AC2:** A `#compass` bounding boxa legfeljebb 100 × 100 px (+ 2 px
  tűrés).
- **AC3:** A `#compass` négy égtájjelölése pontosan `N`, `E`, `S`, `W`.
- **AC4:** A `#compass` és minden gyereke `pointer-events: none`. A
  `#compass` közepére küldött `elementFromPoint` nem a `#compass` valamelyik
  elemét adja vissza.
- **AC5:** A viewport átméretezése után (például 1280×720 → 800×600) AC1
  továbbra is teljesül.
- **AC6:** A `#compass-marker` bounding boxa nem változik, miközben a D
  lenyomva van és a `#compass-rose` transzformációja változik.
- **AC23:** A skálán 30°-onként fokszám áll (30, 60, 120, 150, 210, 240, 300,
  330), mindegyik a saját irányszögénél, északtól óramutató szerint. A 0, 90,
  180 és 270 helyén az égtáj betűje van.
- **AC24:** Az `N` piros (`#ff5252`), a többi égtáj fehér, a
  `#compass-marker` sárga (`#ffb347`).

Szögszámítás (Vitest, `tests/flight.test.ts`):

- **AC7:** A `latLonToVector(π/2, 0)` értéke ≈ `(0, 1, 0)`, a
  `latLonToVector(0, π/2)` értéke ≈ `(0, 0, −1)`, és a pont egyezik a
  `SphereGeometry` `uv = (0.75, 0.5)` csúcsának irányával. Ez bizonyítja,
  hogy +Y a textúra északja.
- **AC8:** Az Egyenlítőn (`lat 0, lon 0`) az északi, keleti, déli és nyugati
  heading bearingje 0, π/2, π, 3π/2 (1e-9 tűréssel).
- **AC9:** Ugyanez az északi (`lat +60°`) és a déli féltekén
  (`lat −45°`), különböző hosszúságokon (`lon 26°`, `lon −120°`).
- **AC10:** Pontosan a pólusokon (`(0, ±1, 0)`) a `computeBearing()` a
  megadott `fallback`-et adja vissza (fallback nélkül 0-t), és az eredmény
  véges szám.
- **AC11:** 89,9999°-os szélességen a bearing véges, és a 4 égtáj helyes.
- **AC12:** A `computeBearing()` nem módosítja a bemeneti vektorokat.
- **AC13:** Jobbra fordulás (`advanceFlight` a `right` vezérléssel, kis
  delta) után a bearing nő, balra fordulás után csökken (a 2π-n átfordulást
  figyelembe véve).

Animáció (Vitest, új `tests/compass.test.ts`):

- **AC14:** A `smoothAngle(350°, 10°, …)` a +20°-os rövidebb úton halad
  (az eredmény > 350°, nem < 350°). A `smoothAngle(10°, 350°, …)` a −20°-os
  úton halad.
- **AC15:** A `smoothAngle()` delta = 0-ra a current értéket, nagy deltára
  (≈ 1 s) a targettől < 1°-ra lévő értéket ad. Egy képkocka (delta ≤ 0,05)
  alatt soha nem lép többet, mint a szögkülönbség.
- **AC16:** A `createCompass()` egy DOM-elemen (jsdom/happy-dom vagy fake
  elem): az első `update()` a rózsát `rotate(−bearing)`-re állítja. Keleti
  haladásnál `rotate(−90deg)` lesz, így `E` kerül felülre (É/D/Ny
  ugyanígy: 0, −180, −270 mod 360).
- **AC17:** Pólusátlépést szimuláló sorozatban (`advanceFlight` egy
  meridiánon át a póluson, 60 fps) két egymást követő képkocka kijelzett
  szöge között soha nincs 30°-nál nagyobb különbség, és nincs NaN.
- **AC18:** Jobbra forduló sorozatban (D) a kijelzett CSS-szög csökken
  (a rózsa az óramutatóval ellentétesen forog), balra fordulásnál (A) nő.

Integráció és regresszió:

- **AC19:** A smoke tesztben a D nyomva tartása alatt a `#compass-rose`
  forgásszöge legalább két mintavétel között változik. Ez igazolja a
  képkockánkénti frissítést.
- **AC20:** A meglévő `tests/flight.test.ts`, `tests/trail.test.ts` és
  `e2e/smoke.e2e.ts` tesztek (W/A/D vezérlés, billenés) változtatás nélkül
  lefutnak. Az `advanceFlight()`, `turnRate()`, `updateBank()` és a kamera
  kódja nem változik (ezt diff-review ellenőrzi).
- **AC21 (teljesítmény):** A `compass.update()` képkockánként csak
  egyetlen style-írást végez, és nem hoz létre új `Vector3`-at (az előre
  lefoglalt segédvektorokat újrahasznosítja). Ezt teszt ellenőrzi, például
  hívásszámlálással vagy a `Vector3` konstruktor kémlelésével. A smoke
  tesztben a képkockaszám a meglévő teszttel azonos ütemben nő.
- **AC22:** A `docs/compass.md` leírja az iránytű működését, a bearing
  képletét, a +Y = észak bizonyítását, a pólus-fallbacket, a simítást, a
  pozíciót és a méretet. A `typecheck`, a `lint` és a `format:check` lefut.

## Graphify queries

- `graphify query "Flight heading position advanceFlight"`
- `graphify explain "start()"`
- `graphify path "start()" "advanceFlight()"`
- `graphify query "smoke test playwright"`
- `graphify explain "flight.test.ts"`
