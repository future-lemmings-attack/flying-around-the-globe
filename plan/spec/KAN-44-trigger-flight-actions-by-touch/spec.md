# KAN-44: Trigger Flight Actions by Touch

## Cél

Telefonon és tableten a játékos a jobb hüvelykujjával, egyetlen érintéssel indíthat háton
repülést, műrepülést vagy füstöt, akkor is, ha közben a bal kezével a joystickkal fordul.

Forrás: `docs/ideas/07-mobil-iranyitas.md`, 02. Függ ettől: KAN-42 (kész). A KAN-43
joystickjára épül (kész). Blokkolja: KAN-45.

## Kizárások

- A manőverek és a füst működésének, látványának módosítása.
- A bekapcsolt füst vagy a háton repülés kijelzése a gombokon.
- A joystick viselkedésének és a billentyűzetnek a módosítása.
- Új gombok, a gombok áthelyezése vagy átméretezése a játékos által.

## Döntések

- **Lenyomáskor indul.** A művelet a `pointerdown` eseményre fut le, ahogy a billentyűnél
  is a lenyomás számít. A `click` nem használható: a böngésző koppintásból képzi, ezért nem
  számíthatunk rá, ha közben egy másik ujj a joysticken van.
- **Közös műveletek.** A billentyűzet és a gombok ugyanazt az objektumot kapják, így nem
  térhetnek el egymástól.
- **Külön modul.** A gombok nem a joystick moduljába kerülnek. A két vezérlő nem ismeri
  egymást.
- **Ikonok.** A gombokon rajz van, felirat nincs. A jelentésüket a kezdőképernyő érintéses
  útmutatója mutatja meg, ugyanazokkal a rajzokkal.
- **Függőleges oszlop.** Egy sor a legkeskenyebb telefonon alig férne el a joystick mellett.

## Érintett komponensek

- Új `src/controls/actionButtons.ts`: a gombok mutatóinak követése.
- `src/main.ts`, `start()`: a `createInput()` számára átadott műveletek közös objektumba
  kerülnek; joystick módban ezt kapják a gombok is.
- `index.html`: a gombok a `#hud` elemen belül, és az érintéses útmutató.
- `src/style.css`: a gombok, és joystick módban az iránytű helye.
- `src/input.ts`, `src/controls/virtualJoystick.ts`, `createManeuvers()`, `createSmoke()`:
  nem változik.
- Új `tests/actionButtons.test.ts`, bővített `e2e/mobile-controls.e2e.ts`.
- A „coming soon” megjegyzéshez kötött meglévő ellenőrzések módosulnak:
  `e2e/device-detection.e2e.ts`, `tests/virtualJoystick.test.ts`, `tests/quality.test.ts`.
- `vitest.config.ts`: az új modul bekerül a coverage-mérésbe.
- Fejlesztői dokumentáció, angolul: `docs/controls.md`, `docs/architecture.md`,
  `docs/browser-tests.md`, `docs/compass.md`, `docs/COVERAGE.md`.

Új függőség nem kell. A jegy az `src/input.ts` és a `virtualJoystick.ts` fájlt is
érintettnek jelöli, de a közös objektum és a külön modul miatt ezek változatlanok.

## Interfészek és adatok

### A gombok

| Gomb felülről lefelé | Billentyű | Művelet                      |
| -------------------- | --------- | ---------------------------- |
| háton repülés        | F         | `toggleFlip()` a manővereken |
| műrepülés            | E         | `start()` a manővereken      |
| füst                 | G         | `toggle()` a füstön          |

A modul egyetlen függvénye a gombokat tartalmazó elemet és a billentyűkódok szerinti
műveleteket kapja meg. Minden gomb a saját billentyűkódját hordozza.

### Egy érintés

1. A gombra lerakott ujj egyszer lefuttatja a műveletet. A gomb megjegyzi a mutató
   azonosítóját, rögzíti a mutatót, és lenyomottnak látszik.
2. Amíg az ujj lent van, nem történik több művelet, akkor sem, ha mozog vagy lecsúszik a
   gombról. Ugyanerre a gombra tett másik ujj sem indít semmit.
3. A saját mutató `pointerup`, `pointercancel` vagy `lostpointercapture` eseménye, a lap
   háttérbe kerülése (`visibilitychange`) és az ablak `blur` eseménye ugyanazzal a közös
   visszaállítással oldja fel a gombot. A feloldás nem indít műveletet.

A gombok állapota egymástól és a joysticktól is független. A `Controls` mezőihez a gombok
nem nyúlnak.

### Megjelenés

- Három kerek gomb a jobb alsó sarokban, egymás alatt. Az átmérőjük 48 és 64 képpont
  közötti, a kijelzőhöz igazodik, köztük legalább 8 képpont hely van.
- Joystick módban az iránytű a gombok fölé kerül, a mérete nem változik. Billentyűzetes
  módban a helye is változatlan.
- Csak joystick módban és csak az első játszható képkockától láthatók.
- Az érintésük nem görget, nem nagyít és nem jelöl ki semmit.
- A joystickhoz hasonlóan nem kapnak fókuszt, és a képernyőolvasók elől rejtettek. A
  billentyűzet joystick módban is működik.

### Az útmutató

A „Right buttons” sor helyére a három rajz kerül a jelentésével. A „The right buttons are
coming soon.” megjegyzés törlődik.

## Szélső esetek

- **Műrepülés futó manőver közben:** nem történik semmi, ahogy az E billentyűnél sem.
- **Két gomb egyszerre, két ujjal:** mindkét művelet egyszer lefut.
- **Billentyű és gomb együtt:** két külön művelet, mindkettő lefut.
- **Visszatérés a háttérből letett ujjal:** a gomb fel van oldva, a régi ujj további
  eseményei nem indítanak semmit. Új érintés kell.
- **Az ujj a gomb mellett ér le, és rácsúszik:** nem indít műveletet.
- **Sikertelen rögzítés** (a mutató már megszűnt): nincs hiba, a művelet egyszer lefut, és a
  gomb nem marad lenyomva.

## Elfogadási kritériumok

Az AC1–AC4 a jegy számozását követi, az AC5–AC9 kiegészítés.

- **AC1:** Emulált telefonon a felső gomb érintése után a gép hátára fordul (a `flip`
  értéke π felé tart), újabb érintésre visszafordul. A középső gomb hurkot, a következő
  alkalommal orsót indít. Az alsó gomb bekapcsolja, majd kikapcsolja a füstöt. Az F, E és G
  billentyű ugyanebben a módban ugyanezt teszi.
- **AC2:** Mindhárom gombnál rövid érintésre, valamint legalább egy másodpercig nyomva
  tartott, közben mozgatott érintésre is pontosan egy művelethívás történik. A felengedés
  nem indít újat.
- **AC3:** Két ujjal két gombot nyomva mindkét művelet egyszer lefut. Az egyik ujj
  felengedése csak a saját gombját oldja fel. Ugyanarra a gombra tett második ujj nem indít
  műveletet, és a felengedése nem oldja fel a gombot.
- **AC4:** Lenyomott gombnál külön-külön kiváltva a felengedés, a `pointercancel`, a
  `lostpointercapture`, a háttérbe váltás és a `blur` után a gomb nem látszik lenyomva, a
  hívások száma egy marad, és a következő érintés pontosan egyszer aktivál.
- **AC5:** Joystickkal tartott balra fordulás közben mindhárom gomb érintésére lefut a
  művelet, és a `controls.left` végig igaz marad, a gombok felengedése és megszakítása után
  is. A joystick elengedése nem oldja fel a lenyomott gombot.
- **AC6:** Billentyűzetes módban, érintőkijelzős laptopon is, a gombok nem láthatók, és az
  iránytű a jobb alsó sarokban marad. Joystick módban a kezdő- és a betöltőképernyőn a
  gombok nem láthatók, az első képkocka után igen.
- **AC7:** 320×568-as, 568×320-as, valamint álló és fekvő tabletméretű ablakban a három
  gomb teljesen látszik, átmérőjük 48 és 64 képpont közötti. Nem fedik egymást, a
  joystickot, az iránytűt, a sebességmérőt, a „Change quality” gombot és a képernyő közepén
  lévő gépet. Az iránytű a gombok fölött van, teljesen látszik, és a többi elemet sem fedi.
- **AC8:** Az érintéses útmutató a három rajzot mutatja a jelentésével (háton repülés,
  műrepülés, füst), „coming soon” szöveg nincs. 320×568-as ablakban a kezdőképernyő nem
  lóg ki oldalra, és az indítógomb elérhető.
- **AC9:** A felsorolt dokumentumok frissülnek, és nem állítják, hogy a gombok még nem
  léteznek. A meglévő tesztek a megjegyzéshez kötött három ellenőrzés módosításával
  sikeresek. A `lint`, a `typecheck`, a `format:check` és a build sikeres, a
  coverage-küszöbök teljesülnek.

## Kézi ellenőrzés

Valódi iPhone-on és Android-telefonon a fejlesztő ellenőrzi, hogy a gombok fordulás közben
jobb hüvelykujjal kényelmesen elérhetők, a rajzok érthetők, és a gyors dupla érintés nem
nagyít. Ezt az emuláció nem bizonyítja.

## Graphify queries

- `graphify query "createInput toggleFlip smoke toggle createManeuvers createJoystick"`
- `graphify explain "createJoystick()"`
- `graphify explain "src_main_start"`
- `graphify query "mobile-controls e2e joystick startGame comingSoon touchGuide"`
- `graphify query "compass HUD position style createCompass"`
