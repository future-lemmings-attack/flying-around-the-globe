# KAN-45: Mobilvezérlők a betöltés után, mobilos HUD

## Cél

Telefonon és tableten a játékos két kézzel irányít, és közben mindkét tájolásban látja a
gépet, a sebességmérőt és az iránytűt. A vezérlők csak a kész képkockától aktívak.

Forrás: `docs/ideas/07-mobil-iranyitas.md`, 02. és `docs/ideas/06-fold-betoltes.md`, 03.
Függ ettől: KAN-35, KAN-43, KAN-44 (kész). Blokkolja: KAN-46.

## Kiinduló állapot

A jegy nagy részét a KAN-43 és a KAN-44 már megvalósította:

- a `start()` az első képkocka után hozza létre a billentyűzet, a joystick és a gombok
  kezelőit, a két utóbbit csak joystick módban;
- látható gomboknál az iránytű a gombok fölött van;
- a füst fordulás közben is kapcsolható.

Ami hiányzik:

- **Alacsony fekvő ablak.** A CSS képleteiből számolva kb. 297 képpontnál kisebb magasságnál
  az iránytű a „Change quality” gombra, kb. 273 képpont alatt a sebességmérő sávja a
  joystickéra csúszik. Fekvő telefonon a böngésző sávjai miatt ez előfordulhat. A meglévő
  tesztek 320 képpontig mérnek.
- **Célválasztó panel.** 568×232-es ablakban a városlistának nem marad hely, ezért nem lehet
  várost választani. A megvalósítás közben, méréssel derült ki.
- **Tesztek** a kész képkocka előtti bemenetre és a kétujjas használat közbeni elforgatásra.

## Kizárások

- Az eszközfelismerés szabályai és új funkciógombok.
- A joystick, a gombok és a billentyűzet működésének módosítása.
- A HUD módosítása legalább 320 képpont magas ablakban vagy billentyűzetes módban.
- Az 568×232 képpontnál kisebb fekvő ablak.
- A megnyitott célválasztó panel alatti elemek szabadon hagyása.

## Döntések

- **Nincs módosztály.** A jegy a módhoz rendelt CSS osztályt javasol. A meglévő `:has()`
  feltétel (látszanak a funkciógombok) ugyanazt fejezi ki, ezért ez marad, és az új
  szabályok is erre épülnek. Így a „Change quality” gomb betöltés közben sem mozdul el.
- **Áthelyezés, nem kicsinyítés.** A gombok 48 képpontos legkisebb mérete megmarad, ezért
  kevés helynél a többi elem mozdul el.

## Érintett komponensek

- `src/style.css`: az alacsony fekvő nézet szabályai.
- `e2e/mobile-controls.e2e.ts`, `e2e/device-detection.e2e.ts`: új tesztek.
- `docs/controls.md`, `docs/compass.md`: az elrendezés leírása, angolul.
- `src/main.ts` (`start()`), `createJoystick()`, `createActionButtons()`, `createInput()`,
  `index.html`: várhatóan nem változik. Ha egy új teszt hibát talál bennük, a javítás a jegy
  része.

## Interfészek és adatok

Új függvény, adat vagy függőség nincs. Az alábbi elrendezés akkor érvényes, ha a
funkciógombok látszanak, az ablak 320 képpontnál alacsonyabb és legalább 560 képpont széles:

| Elem                            | Hely                                                            |
| ------------------------------- | --------------------------------------------------------------- |
| Iránytű és a három gomb         | változatlanul a jobb oszlopban, más elem nincs ott              |
| „Change quality”                | felül, a „Destination” gomb mellett jobbra                      |
| Sebességmérő                    | alul, a joystick mellett jobbra                                 |
| Célnyíl és a megérkezés üzenete | felül, a „Change quality” gomb és a jobb oszlop között          |
| Joystick, „Destination” gomb    | változatlan                                                     |
| Célválasztó panel               | változatlan helyen; az egész panel görgethető, nem csak a lista |

Ha a build nem tartalmaz városlistát, a „Destination” gomb rejtett; a „Change quality”
ekkor is a helyén marad.

## Szélső esetek

- **Lenyomott ujj az első képkocka előtt:** a vezérlők megjelenése után sem irányít, új
  érintés kell.
- **Nyomva tartott billentyű az első képkocka előtt:** a billentyű ismétlődő eseménye a
  repülés kezdetétől fordíthat. Ez a jelenlegi működés, megmarad.
- **Elforgatás érintés közben:** ha a böngésző megszakítja az érintést, a joystick és a
  gomb feloldódik. Ha nem, a joystick a kör új közepéhez mér. A füst egyik esetben sem
  kapcsol át újra.
- **Átméretezés a 320 képpontos határon át:** az elrendezés újratöltés nélkül vált.
- **Hosszú városnév a célnyílnál:** a név rövidül, a távolság nem.

## Elfogadási kritériumok

Az AC1–AC6 a jegy számozását követi, az AC7–AC9 kiegészítés.

- **AC1:** Emulált telefonon a választó, majd a visszatartott betöltés alatt a joystick és a
  gombok nem láthatók. Az ekkor lenyomott és felengedett A, W, F, E és G billentyű, valamint
  a joystick és a gombok későbbi helyének érintése hatástalan: az első képkocka után minden
  `controls` mező hamis, a `flip` 0, a `maneuver` null, a `smoke` hamis.
- **AC2:** Emulált telefonon és tableten a betöltés végén, legalább egy kirajzolt képkocka
  után a joystick a képernyő bal, a három gomb a jobb felén látható.
- **AC3:** 320×568, 568×320, 844×340, 740×280, 667×260, 568×232, 834×1194 és 1194×834
  képpontos ablakban az iránytű, a három gomb, a joystick, a sebességmérő, a „Destination”
  és a „Change quality” gomb teljesen az ablakban van. Nem fedik egymást, sem a kép közepén
  lévő gépet (a rövidebb oldal 30%-a széles négyzet). Az iránytű alja a felső gomb fölött
  van. A gombok átmérője legalább 48 képpont.
- **AC4:** Joystickkal tartott balra fordulás közben a füst gombja be-, majd kikapcsolja a
  füstöt, és a `controls.left` végig igaz.
- **AC5:** Laptopon és asztali gépen, érintőkijelzővel is, repülés közben a joystick és a
  gombok nem láthatók. 740×280-as ablakban az iránytű a jobb alsó sarokban, a sebességmérő
  bal oldalt középen, a „Change quality” a jobb felső sarokban marad.
- **AC6:** Emulált érintőkijelzős laptopon a négy minőségi szint közül a támogatottak, a
  „Remember my choice” és a „Start flight” koppintással működik: a koppintott szint
  kijelölődik, a jelölőnégyzet átvált, a repülés billentyűzetes módban elindul.
- **AC7:** Emulált telefonon egyik ujjal balra fordulva, a másikkal a füst gombját nyomva az
  ablak álló nézetből fekvőbe, majd vissza vált. A füst közben egyszer sem kapcsol át újra.
  A két ujj felengedése után minden `controls` mező hamis, és egy gomb sem látszik
  lenyomva. Az új helyükön a joystick és a füst gombja a következő érintésre működik.
- **AC8:** 740×280-as és 568×232-es ablakban kiválasztott célvárosnál a célnyíl teljesen az
  ablakban van, a távolság nincs levágva, és az AC3 egyetlen elemét és a gépet sem fedi. A
  törlőgombja koppintással működik.
- **AC9:** A `docs/controls.md` és a `docs/compass.md` leírja az alacsony fekvő nézetet. A
  meglévő `compass`, `aircraft`, `guide`, `destination`, `device-detection` és
  `mobile-controls` böngészős tesztek, a `lint`, a `typecheck`, a `format:check` és a build
  sikeres.

## Ellenőrzés

- A megvalósítás előtt meg kell mérni a HUD-ot böngészőben, mert a fenti határértékek
  számítottak. Ha a mérés mást mutat, a 320 képpontos határ módosulhat, az AC3 nem.
- A böngészős tesztekhez a Chromium rendszerkönyvtárai kellenek
  (`npx playwright install-deps chromium`).
- Kézi próba valódi iPhone-on és Android-telefonon: a telefon elforgatása kétujjas
  használat közben, és fekvő nézet látható böngészősávval. Ezt az emuláció nem bizonyítja.

## Graphify queries

- `graphify query "compass speedometer HUD layout orientation device mode"`
- `graphify query "mobile virtual joystick controls mounted after loading first playable frame"`
- `graphify query "destination panel river switch HUD overlap action buttons compass"`
- `graphify explain "createActionButtons()"`
- `graphify explain "Compass HUD"`
