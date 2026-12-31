# KAN-46: A vezérlés ellenőrzése több eszközön

## Cél

A tesztelő reprodukálhatóan megtalálja a hibás eszközválasztást és a beragadt vezérlést. Az
automatikus tesztek minden eszköztípust lefednek, a valódi eszközök próbájához pedig
kitölthető jegyzőkönyv tartozik.

Forrás: `docs/ideas/07-mobil-iranyitas.md`, 03. Függ ettől: KAN-34, KAN-45 (kész).

## Kiinduló állapot

| Jegy AC | Már lefedve                                                      | Hiányzik                                     |
| ------- | ---------------------------------------------------------------- | -------------------------------------------- |
| AC1     | telefon és érintőkijelzős laptop, választott és mentett módokkal | tablet, sima laptop, asztali gép             |
| AC2     | átméretezés és érintés után a felismert mód billentyűzet marad   | ugyanott a joystick és a gombok hiánya       |
| AC3     | F, E és G; a W, S, A és D több tesztben, részben                 | mind a hét billentyű hatása egy helyen       |
| AC4     | második ujj, a joystick elengedése, szimulált háttérbe váltás    | igazi alkalmazásváltás, csak valódi eszközön |
| AC5     | –                                                                | a kézi próba és a jegyzőkönyve               |

## Kizárások

- Új beviteli módok, és az eszközfelismerés szabályainak módosítása.
- A már lefedett esetek megismétlése új tesztben.
- Firefox és WebKit futtatása a CI-ban.
- A kézi próba elvégzése: ez a fejlesztő feladata, valódi eszközökkel.

## Döntések

- **Hiánypótlás.** A meglévő tesztfájlok bővülnek, közös regressziós fájl nem készül, mert
  ismételné a meglévőket, és lassítaná a CI-t.
- **Külön context.** Minden eszközprofil saját browser contextet kap, így az egyik mentett
  beállítása nem juthat át a másikhoz.
- **Csak a vezérlést hasonlítjuk.** Az `auto` mentés felbontása a gép sebességétől függ,
  ezért arra nincs elvárás.
- **Laptop és asztali gép.** A böngésző jelei alapján a kettő alig különbözik. A két profil
  platformban és ablakméretben tér el.
- **A jegyzőkönyv a repóban van**, mert így a próbák eredménye a kóddal együtt követhető.
  Személyes adatot, eszközazonosítót nem tartalmaz.

## Érintett komponensek

- `e2e/device-detection.e2e.ts`: az öt eszközprofil, és az érintőkijelzős laptop tesztje. Az
  `emulate()` és a `setDevice()` meglévő segédfüggvény.
- `e2e/aircraft.e2e.ts`: a hét billentyű tesztje.
- `e2e/mobile-controls.e2e.ts`: nem változik, az AC4-et már bizonyítja.
- Új `docs/device-checks.md`, valamint `docs/controls.md` és `docs/browser-tests.md`, angolul.
- `playwright.config.ts`, `e2e/compass.e2e.ts`, `src/`: várhatóan nem változik. Ha egy új
  teszt hibát talál a játékban, a javítás előtt a fejlesztő dönt.

## Interfészek és adatok

Új függvény, adat vagy függőség a játékban nincs. A tesztek a `window.__flightSmoke()`
meglévő `controlScheme`, `controls`, `speed`, `bank`, `flip`, `maneuver` és `smoke` értékét
olvassák.

### Eszközprofilok

| Profil                | Érintés | Elvárt vezérlés |
| --------------------- | ------- | --------------- |
| telefon               | igen    | joystick        |
| tablet                | igen    | joystick        |
| laptop                | nem     | billentyűzet    |
| érintőkijelzős laptop | igen    | billentyűzet    |
| asztali gép           | nem     | billentyűzet    |

### Jegyzőkönyv

A `docs/device-checks.md` tartalma:

- a játék megnyitása valódi eszközről a helyi hálózaton, WSL alatt is;
- a próba számozott lépései telefonra és tabletre, illetve érintőkijelzős laptopra. A
  `docs/controls.md` mostani kézi próbái ide kerülnek, ott hivatkozás marad;
- a táblázat oszlopai: dátum, commit, eszköz és rendszer, böngésző és verzió, tájolás,
  mentett mód, eredmény, eltérés;
- mit kell feljegyezni hibás eszközválasztásnál (a böngésző jelei).

A telefonos és tabletes próbához, álló és fekvő nézethez, valamint az érintőkijelzős
laptophoz külön, kitöltetlen sor készül, „not tested” eredménnyel. Eredményt csak az ír be,
aki a próbát elvégezte.

## Szélső esetek

- **Sikertelen `auto` mérés:** a játék ekkor is elindul, a vezérlés nem változhat.
- **Mentett szint, amelyet az eszköz nem támogat:** a minőségválasztó jelenik meg. A
  tesztkörnyezet mind a négy módot támogatja, ezt a `loading` tesztjei fedik le.
- **Időzítés:** a szoftveres renderelés lassú, ezért a tesztek állapotra várnak, nem időre.

## Elfogadási kritériumok

Az AC1–AC5 a jegy számozását követi, az AC6 kiegészítés.

- **AC1:** Mind az öt profil külön browser contextben ötször indul: mentés nélkül, majd
  `auto`, `1k`, `2k` és `4k` mentéssel. A `controlScheme` mind az öt indításnál a fenti
  táblázat szerinti. Mentett módnál a repülés a minőségválasztó nélkül indul.
- **AC2:** Emulált érintőkijelzős laptopon repülés közben az ablakot 390×700-asra, majd
  vissza méretezve, és a képernyőt a joystick és a gombok helyén megérintve a joystick és a
  gombok végig rejtettek, a `controlScheme` értéke `keyboard`, és minden `controls` mező
  hamis.
- **AC3:** Asztali profillal a W nyomva tartva növeli, az S csökkenti a `speed` értékét. Az A
  nyomva tartva csak a `left`, a D csak a `right` mezőt állítja, és a `bank` ellentétes
  előjelű. Az F után a `flip` π, újabb F után 0. Az első E hurkot, a következő orsót indít. A
  G bekapcsolja, majd kikapcsolja a füstöt. A tartott billentyűk felengedése után minden
  `controls` mező hamis.
- **AC4:** Emulált telefonon, balra fordulás közben a második ujj felengedése után a
  `controls.left` igaz marad. A joystick elengedése, illetve ettől külön a háttérbe váltás
  minden mezőt hamisra állít. Ezt az `e2e/mobile-controls.e2e.ts` meglévő AC3, AC5 és AC6
  tesztje bizonyítja.
- **AC5:** A `docs/device-checks.md` jegyzőkönyvében egy valódi telefon és egy valódi tablet
  álló és fekvő nézetben is „pass” eredményű: a joystick és mindhárom gomb használható, és
  az alkalmazásváltás megszünteti a fordulást. Egy valódi érintőkijelzős laptopon „pass”,
  hogy csak a billentyűzetes útmutató látszik. **Kézi kritérium:** a fejlesztő próbája
  nélkül nem ellenőrzött.
- **AC6:** A `docs/device-checks.md` tartalmazza a fenti lépéseket és az öt sort minden
  oszloppal. A `docs/controls.md` és a `docs/browser-tests.md` hivatkozik rá. Az érintett
  meglévő tesztek, a `lint`, a `typecheck` és a módosított fájlok formázása sikeres.

## Graphify queries

- `graphify query "device detection saved graphics mode control scheme regression test"`
- `graphify query "keyboard W S A D F E G flight controls browser test"`
- `graphify explain "emulate()"`
- `graphify explain "setDevice()"`
- `graphify explain "createInput()"`
