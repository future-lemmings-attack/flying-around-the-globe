# KAN-35: Show Loading Progress

## Cél

A játékos lássa, mikor veheti át a gép irányítását. A játék állapotjelzése kísérje végig
az indítást az első irányítható képkockáig.

Források: a KAN-35 jegy és `docs/ideas/06-fold-betoltes.md`, 03.4. Függ: KAN-33.
Blokkolja: KAN-36, KAN-45.

Ez a leírás a jegy szövegét rögzíti. Az elfogadási kritériumok a jegyből származnak; a
„Döntések” a megvalósítás közben születtek.

## Kizárások

- Hiba utáni újraindítás (KAN-36).
- A gömb shadere (KAN-37). A gömb továbbra is az `earth.png` képpel készül.

## Döntések

- **Az öt fájl és az első render külön állapot.** Az 5/5 még nem jelenti azt, hogy a gép
  irányítható.
- **A feliratok angolok**, ezért a betöltő `lang="en"` jelölést kap.
- **Nincs áttűnés.** Az ideas dokumentum rövid áttűnése elmarad, a jegy nem kéri.
- **A csomag csak ott kötelező, ahol elérhető:** a fejlesztői szerveren és a `remote`
  buildben. A többi build, így a PR-előnézet is, a `docs/ci.md` szerint az `earth.png`
  képpel indul, számláló nélkül.
- **A dekódolt rétegek azonnal felszabadulnak**, mert a KAN-37 előtt semmi nem használja
  őket.
- **Kontextusvesztés után nem folytatódik az indítás.** A hibaüzenet marad a képernyőn.

## Érintett komponensek

- `index.html`, `src/style.css`: a `#loading` betöltő és az alapból rejtett `#hud`.
- `src/loadingScreen.ts` (új): `createLoadingScreen()`.
- `src/main.ts`: `start()`, `showError()` és az új `loadEarthPackage()`.
- `src/earth/assets.ts`, `src/input.ts`: nem változik.
- Tesztek: `e2e/loading.e2e.ts`, `e2e/compass.e2e.ts`.
- Fejlesztői dokumentáció, angolul: `docs/loading-screen.md` és a kapcsolódó fájlok.

Új függőség nem kell.

## Állapotok

| Felirat                    | Művelet                                                     |
| -------------------------- | ----------------------------------------------------------- |
| Preparing the game…        | A script és a WebGL indul; a felirat már a HTML-ben ott van |
| Loading the Earth…         | Az öt fájl és az `earth.png` töltődik                       |
| Preparing the surface…     | A gömb textúrája készül                                     |
| Shaping the terrain…       | A gömb hálója készül                                        |
| Getting ready for takeoff… | A jelenet, a shaderek és az első képkocka készül            |

A számláló formája: `2K · 3 of 5 files ready`. A letöltés után is látható marad.

## Elfogadási kritériumok

- **AC1** – A betöltőfelület az első térképválasz előtt megjelenik. A képernyőolvasó
  jelzi a választott felbontást és a kész fájlok számát 0-tól 5-ig.
- **AC2** – Csökkentett mozgásnál nincs animáció vagy áttűnés.
- **AC3** – Az állapotváltásokat az előkészítés, letöltés, felszín, domborzat és
  felszállás tényleges műveletei vezérlik, mesterséges késleltetés nélkül.
- **AC4** – A választó alatt, visszatartott `terrain.bin` esetén és 5/5 után az első
  renderig áll a játékidő, a műszerek rejtettek, a vezérlés inaktív.
- **AC5** – Az első kész képkockánál eltűnik a betöltő, a vezérlés aktív és egyetlen
  játékciklus fut.

## Szélső esetek és hibakezelés

- Hiányzó kötelező fájl: a hibaüzenet leváltja a betöltőt, a játék nem indul el.
- Kontextusvesztés az indítás bármely pontján: a hibaüzenet marad, a betöltő nem tér
  vissza, a műszerek rejtettek, és nem indul játékciklus (AC4).

## Kézi ellenőrzés

Képernyőolvasó, csökkentett mozgás és gyorsítótárazott indulás.

## Graphify queries

- `graphify query "createLoadingScreen loadEarthPackage start showError"`
- `graphify path "loadEarthPackage()" "createEarthLoader()"`
