# KAN-54: a napszakváltás vezérlése

Függ ettől: KAN-53. Blokkolja: KAN-55. Referencia: `docs/ideas/06-fold-betoltes.md`, 11. feladat.

## Cél

A játékos állandó nappal vagy állítható sebességű napszakciklus között választhat. A ciklus csak aktív játékidőben
halad, és a fény sehol nem ugrik.

## Nem cél

- Szünet funkció: a játékban nincs, és a fejlesztő döntése szerint nem is lesz.
- Új időjárási rendszer, városi fények (KAN-55), csillagok, Hold, évszakok, valós idejű óra.
- Új játékbillentyű; a választás mentése a következő indításra.

## Kiindulási állapot

- A `createDayNight()` egyetlen közös napirányt tart nyilván. A játékban a Nap a `START_SUN` felett áll, a
  `setSun()` függvényt csak a tesztek hívják.
- A `drawFrame()` egy képkockára legfeljebb 0,05 s játékidőt számol. Háttérben a böngésző nem kér képkockát.

## Döntések

- **Vezérlés:** „Time of day” gomb a repülés közbeni képernyőn. A panelen választó van (`Constant day`,
  `Day-night cycle`) és sebességcsúszka. Induláskor állandó nappal van.
- **Sebesség:** 1×–10×, egész lépésekben, alapértéke 5×. Egy teljes nap hossza 10 perc / sebesség, tehát 10 perc és
  1 perc közötti, alapértéken 2 perc. A panel kiírja a nap hosszát. A csúszka csak ciklusban használható.
- **Állandó nappal:** a Nap legfeljebb 25°-ra marad a géptől. Ezen belül áll, a határon a géppel együtt mozog.
  A képen a géptől legfeljebb 42°-ra lévő felszín látszik, a teljes fény a Naptól 69,5°-ig tart, ezért a teljes
  látható felszín nappali.
- **Ciklus:** a Nap a −15° szélességi körön nyugat felé halad. A fázis 0 és 1 közötti szám, a teljes kör végén a
  maradék megmarad, nem nullázódik. A Föld nem forog.
- **Módváltás:** a Nap legfeljebb 60°/s sebességgel, a legrövidebb íven ér az új helyére, tehát legfeljebb 3 s alatt.
  Ciklusra váltva a fázis a Nap pillanatnyi hosszúsági fokáról indul, így a Nap nem fordul vissza.
- **Sebességváltás:** a fázis megmarad, csak a haladás üteme változik.
- **Visszatérés a háttérből:** a `drawFrame()` új időmintát kezd, ezért az első képkocka játékideje 0.
- **Teszthorog:** smoke módban a `__setSun()` rögzíti a Napot a következő módválasztásig, hogy a KAN-53 tesztjei
  érvényesek maradjanak.

## Érintett komponensek

- `src/earth/dayNight.ts`: `createDayNight()` és az új napóra.
- `src/main.ts`: `start()`, `drawFrame()`, a `__flightSmoke()` és a `__setSun()` horog.
- Új: `src/dayNightPanel.ts`, a `createQualityPanel()` mintájára.
- `index.html`, `src/style.css`: gomb és panel, keskeny és alacsony kijelzőn is.
- `createQualityPanel()`, `createDestinationPanel()`: egyszerre csak egy panel lehet nyitva.
- `tests/day-night.test.ts`, `e2e/day-night.e2e.ts`, `docs/day-night.md`.
- A `src/input.ts` nem változik, mert nincs új billentyű. A shaderek sem változnak.

## Interfészek

- `createSolarTime(direction)`: a közös napirányt mozgatja. A Three.js jelenettől független, ezért tesztórával
  vizsgálható. Tagjai:
  - `mode`: `"day"` vagy `"cycle"`; `speed`: 1–10; `phase`: 0 ≤ fázis < 1.
  - `setMode(mode)`, `setSpeed(speed)`.
  - `advance(delta, position)`: a játékidő másodpercben és a gép helye; képkockánként egyszer, a `dayNight.update()`
    előtt fut.
- `createDayNightPanel(solarTime, onOpen)`: összeköti a panelt a napórával; visszaadja a bezáró függvényt.
- `__flightSmoke()` új mezői: `dayMode`, `daySpeed`, `dayPhase`, `sun` (a napirány).

## Szélső esetek

- Nem véges vagy 1–10 közé nem eső sebességre a `setSpeed()` hibát dob, a korábbi érték marad.
- Nulla játékidőnél semmi nem változik. Egy teljes körnél hosszabb lépés után is érvényes a fázis.
- Ha a Nap pontosan a géppel átellenben van, nincs egyértelmű legrövidebb ív: a Nap egy rögzített tengely körül fordul.
- A pólusok felett is működik az állandó nappal. Ciklusban ott a valósághoz hasonlóan alig változik a napmagasság.
- 20 képkocka/s alatt a játékidő, és vele a ciklus is lassabb a valós időnél.
- Gyors egymás utáni módváltás a Nap pillanatnyi helyéről folytatódik.
- Az `earth.png` gömbjével (Föld-csomag nélküli build) is elérhető a panel.

## Acceptance criteria

- **AC1** – Induláskor a mód állandó nappal. Ebben a módban, egy teljes földkörüli úton (a pólusok felett is) a gép
  fénye végig pontosan `[1, 1, 1]`, és a géptől 42°-on belül minden pont fénye teljes.
- **AC2** – Ciklusban, azonos játékidő alatt 10× sebességnél tízszer annyit változik a fázis, mint 1×-nél, és a
  napirány is nagyobb szöget tesz meg. A gép és a Föld helye ettől nem változik.
- **AC3** – Tíz percnyi háttérben töltött idő után az első képkocka fázisa és napiránya megegyezik az utolsó
  háttérbe kerülés előttivel; utána a ciklus onnan folytatódik.
- **AC4** – Visszatéréskor és a teljes kör határán két szomszédos képkocka között a napirány legfeljebb a sebességből
  és a játékidőből adódó szöggel változik. A határ után a fázis a maradék, nem 0.
- **AC5** – Éjszakából állandó nappalra váltva legfeljebb 3 s játékidő után teljes a fény. Bármelyik irányú
  módváltáskor a Nap képkockánként legfeljebb 60°/s × játékidő szöggel fordul. Sebességváltáskor a fázis nem ugrik.
- **AC6** – A panel egérrel, érintéssel és billentyűzettel kezelhető: módot vált, sebességet állít, kiírja a nap hosszát,
  Escape-re bezárul, és a fókusz a gombra kerül. Állandó nappalnál a csúszka le van tiltva. Egyszerre csak egy panel
  van nyitva, és a gomb 320 képpont széles kijelzőn sem takar más vezérlőt.
- **AC7** – Az angol nyelvű `docs/day-night.md` leírja a két módot, a sebességet, a hangolható állandókat és a
  tesztelést.

Kézi ellenőrzés: ciklus közben böngészőlap váltása, majd visszatérés; a fény nem ugrik.

## Graphify queries

- `graphify query "sun direction light day night"`
- `graphify explain "createDayNight()"`
- `graphify explain "createQualityPanel()"`
- `graphify query "HUD panel button"`
- `graphify query "visibility hidden game loop delta time"`
