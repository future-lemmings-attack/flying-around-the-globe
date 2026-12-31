# KAN-43: Steer with a Virtual Joystick

## Cél

Telefonon és tableten a játékos egy ujjal, a bal alsó sarokban lévő joystickkal fordul és
változtatja a sebességet, átlós húzással egyszerre is.

Forrás: `docs/ideas/07-mobil-iranyitas.md`, 02. Függ ettől: KAN-42 (kész). Blokkolja:
KAN-45.

## Kizárások

- Analóg irányítás: a kitérés mértéke nem számít, csak az iránya.
- A jobb oldali funkciógombok, és az iránytű áthelyezése föléjük (KAN-44).
- Lebegő joystick, amely az ujj alatt jelenik meg.
- A billentyűzet, a vezérlés felismerése és a repülési modell módosítása.

## Döntések

- **Rögzített hely.** A joystick mindig látszik, a középpontja állandó. Csak a körén
  kezdett érintés irányít.
- **Közös `Controls`.** A joystick a `createInput()` által visszaadott objektumba ír,
  ugyanazokba a mezőkbe, mint a W, A, S és D. Ha valaki egyszerre használ billentyűzetet
  és joystickot, az utolsó esemény dönt.
- **Nyolc irány.** A holtjátékon kívül nyolc egyforma, 45 fokos tartomány van. Így egy
  kissé ferde oldalirányú húzás nem változtat a sebességen.

A jegy az `src/input.ts` és az `src/flight.ts` fájlt is érintettnek jelöli. A közös
`Controls` miatt egyiket sem kell módosítani: az utazósebességhez való visszatérést az
`updateSpeed()` már ma is elvégzi, ha egyik mező sem aktív.

## Érintett komponensek

- Új `src/controls/virtualJoystick.ts`: az irány kiszámítása és a mutató követése, két
  külön függvényben.
- `src/main.ts`, `start()`: joystick módban az első képkocka után, a `createInput()`
  hívását követően köti be a joystickot.
- `index.html`, `src/style.css`: a joystick a `#hud` elemen belül, és a kezdőképernyő
  érintéses útmutatójának megjegyzése.
- `src/input.ts`, `src/flight.ts`, `src/controls/deviceDetection.ts`: nem változik.
- Tesztek: új `tests/virtualJoystick.test.ts` és `e2e/mobile-controls.e2e.ts`, frissített
  `e2e/device-detection.e2e.ts`.
- `vitest.config.ts`: az új modul bekerül a coverage-mérésbe.
- Fejlesztői dokumentáció, angolul: `docs/controls.md`, `docs/architecture.md`,
  `docs/browser-tests.md`, `docs/COVERAGE.md`.

Új függőség nem kell.

## Interfészek és adatok

### Az irány

Tiszta függvény. Bemenete az ujj elmozdulása a joystick közepétől és a kör sugara,
eredménye a négy `Controls` mező.

- **Holtjáték:** a sugár 25%-áig, a határt is beleértve, minden mező hamis.
- Azon kívül az elmozdulás iránya dönt:

| Húzás          | Aktív mezők           | Billentyűk |
| -------------- | --------------------- | ---------- |
| fel            | `accelerate`          | W          |
| jobbra felfelé | `accelerate`, `right` | W, D       |
| jobbra         | `right`               | D          |
| jobbra lefelé  | `brake`, `right`      | S, D       |
| le             | `brake`               | S          |
| balra lefelé   | `brake`, `left`       | S, A       |
| balra          | `left`                | A          |
| balra felfelé  | `accelerate`, `left`  | W, A       |

A tartományok közepe a megnevezett irány, a határuk ettől 22,5 fokra van.

### A mutató követése

- A körön kezdett első érintés lesz a joystick mutatója. A joystick megjegyzi az
  azonosítóját (`pointerId`), és rögzíti a mutatót, így a körön kívülre húzva is irányít.
- Már a lenyomás helye is számít: a kör szélén kezdett érintés azonnal irányít.
- Más azonosítójú mutató eseményei nem változtatnak semmit.
- Egyetlen közös visszaállítás fut le ezeknél: a saját mutató `pointerup`,
  `pointercancel` és `lostpointercapture` eseménye, a lap háttérbe kerülése
  (`visibilitychange`), valamint az ablak `blur` eseménye. Hamisra állítja a négy mezőt,
  középre teszi a joystick gombját, és elfelejti a mutatót.
- A visszaállítás csak akkor ír a `Controls` mezőibe, ha a joysticknak van mutatója.

### Megjelenés

- Félig átlátszó kör, benne az ujjat követő gomb, amely legfeljebb a kör széléig mozdul.
- Bal alsó sarok, átmérője 112 és 160 képpont közötti, a kijelzőhöz igazodik.
- Csak joystick módban és csak az első játszható képkockától látható.
- A körön kezdett érintés nem görget, nem nagyít és nem jelöl ki szöveget.
- Nem kap fókuszt, és a sebességmérőhöz és az iránytűhöz hasonlóan a képernyőolvasók
  elől rejtett.

### Az útmutató

A „Touch controls are coming soon.” megjegyzés helyére a „The right buttons are coming
soon.” kerül, mert a joystick már működik. Ezt a KAN-44 törli.

## Szélső esetek

- **Második ujj a joysticken:** nem veszi át az irányítást, az első ujj elengedése után
  sem. Újra le kell tenni.
- **Visszatérés a háttérből letett ujjal:** a gép egyenesen repül, az irányításhoz új
  érintés kell.
- **Elforgatás vagy átméretezés húzás közben:** a következő mozdulat már az új
  középponthoz viszonyít.
- **Billentyűzet joystick módban:** működik. Ha a joysticknak nincs mutatója, az egyéb
  érintések és a háttérbe váltás kezelése a joystick részéről nem nyúl a billentyűk
  állapotához.
- **Sikertelen rögzítés** (a mutató már megszűnt): nem okoz hibát, és nem marad aktív
  irány.

## Elfogadási kritériumok

Az AC1–AC6 a jegy számozását követi, az AC7–AC11 kiegészítés.

- **AC1:** Emulált telefonon a joystick a képernyő bal alsó negyedében van. Balra húzva a
  futó játék `controls.left` mezője igaz, a másik három hamis, és a gép balra dől.
- **AC2:** Balra, jobbra, fel és le húzva rendre csak a `left`, `right`, `accelerate` és
  `brake` aktív. Felfelé húzva a sebesség az utazósebesség fölé, lefelé húzva alá megy.
- **AC3:** Balra felfelé húzva egyszerre aktív a `left` és az `accelerate`, a másik kettő
  hamis. A többi három átló a táblázat szerint működik. A vízszintestől 20 fokkal eltérő
  húzás csak fordít, a 25 fokkal eltérő már a sebességet is változtatja.
- **AC4:** A sugár 25%-án belülre visszahúzva, illetve az ujjat elengedve mind a négy mező
  hamis. A gép dőlése nullához, a sebessége 0,09 rad/s-hoz tér vissza.
- **AC5:** Balra felfelé húzás közben külön-külön kiváltva a saját mutató
  `pointercancel`, a `lostpointercapture`, a háttérbe váltás és a `blur` után mind a négy
  mező hamis, és a joystick gombja középen áll. Ugyanannak az ujjnak a további mozgása
  nem indít új irányt.
- **AC6:** Bal oldali fordulás közben egy második ujj letétele, mozgatása, felengedése és
  megszakítása után a `left` igaz marad, a képernyő más részén és magán a joysticken is.
  Az első ujj ezután is tud irányt váltani.
- **AC7:** Billentyűzetes módban, érintőkijelzős laptopon is, a joystick nem látható.
  Joystick módban a kezdő- és a betöltőképernyőn nem látható, az első képkocka után igen.
- **AC8:** A körön kívülre húzott ujj tovább irányít, és a gomb nem hagyja el a kört.
- **AC9:** 320×568-as, 568×320-as, valamint álló és fekvő tabletméretű ablakban a joystick
  teljesen látszik, és nem fedi a sebességmérőt, az iránytűt, a „Change quality” gombot és
  a képernyő közepén lévő gépet.
- **AC10:** Joystick módban a lenyomott `A` billentyű fordít, és egy joysticken kívüli
  érintés felengedése nem szakítja meg. A meglévő tesztek sikeresek.
- **AC11:** Az érintéses útmutató az új megjegyzést mutatja, a régit nem. A felsorolt
  dokumentumok frissülnek. A `lint`, a `typecheck`, a `format:check` és az érintett tesztek
  sikeresek, a coverage-küszöbök teljesülnek.

## Kézi ellenőrzés

Valódi iPhone-on és Android-telefonon a fejlesztő ellenőrzi az átlós irányítást két ujjal,
az alkalmazásváltást húzás közben, és hogy a joystick érintése nem görget és nem nagyít.
Ezt az emuláció nem bizonyítja.

## Graphify queries

- `graphify query "Controls createInput updateSpeed turnRate NO_CONTROLS"`
- `graphify explain "createInput()"`
- `graphify explain "src_main_start"`
- `graphify query "device detection e2e emulate phone startGame touchGuide comingSoon"`
- `graphify path "createInput()" "updateSpeed()"`
