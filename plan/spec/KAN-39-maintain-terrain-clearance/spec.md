# KAN-39: Maintain Terrain Clearance

## Cél

A pilóta hegyvidéken is a felszín felett repüljön. Sem a gép, sem a mögötte maradó nyomvonal
ne kerüljön a felszín alá.

Források: a KAN-39 jegy és `docs/ideas/06-fold-betoltes.md`, 05. feladat. Függ: KAN-38.
Blokkolja: KAN-48, KAN-49, KAN-51, KAN-53, KAN-56.

## Kizárások

- Új repülési fizika és ütközés. A gép orra emelkedéskor sem billen, a sebesség nem változik.
- A hegyek, a felhők és az árnyékok magassága.
- Állítható repülési magasság.

## Kiindulási állapot

- A `start()` a gépet mindig 0,52 egységre teszi a gömb sugarától. A Himalája felett ezért
  csak 0,28 marad a talajig.
- A `createTrails()` a csík pontjait a keletkezésük helyén, világkoordinátában őrzi. A korábbi
  pontok tehát nem mozognak a géppel, ezt meg kell tartani.
- A KAN-38 `raiseTerrain()` függvénye megadja a kirajzolt felszín sugarát bármely irányban.

## Döntések

A fejlesztő kérésére mindenhol az ajánlott megoldás került be.

- **Térbeli simítás.** A repülési magasság alapja a gép körüli, 0,4 egység sugarú kör súlyozott
  átlagmagassága. A valódi rácson, a legnagyobb sebességgel mérve:

  | Módszer               | Legkisebb távolság a talajtól | Leggyorsabb emelkedés |
  | --------------------- | ----------------------------- | --------------------- |
  | Közvetlen követés     | 0,52                          | 2,08 egység/s         |
  | Időbeli simítás       | 0,41                          | 0,47 egység/s         |
  | Térbeli simítás (0,4) | 0,40                          | 0,39 egység/s         |

  Elvetve: a közvetlen követés, mert a gép rángatna; az időbeli simítás, mert állapotot tárol,
  és csak a hegynél kezd emelkedni.

- **A magasság csak a helytől függ.** Ugyanott mindig ugyanakkora, bármilyen irányból és
  képkockasebességgel érkezik a gép. Így a varraton sem lehet ugrás.
- **A kamera magassága 4,8 marad a gömb sugarától,** mert a felhők területe és a térkép élessége
  ehhez igazodik. A kamera a gépre néz, ezért a gép a kép közepén marad. Magas hegy felett a gép
  legfeljebb kb. 6%-kal nagyobbnak látszik.
- **A csík és a füst kódja nem változik.** A gépből indulnak, ezért a saját helyük terepéhez
  igazodó magasságban keletkeznek, és ott is maradnak.

## Érintett komponensek

- `src/earth/terrain.ts`: új, simított felszínsugár a `SurfaceRadius` alapján.
- `src/main.ts`, `start()`: a `plane.group.position` és a kamera célpontja.
- `src/trail.ts`, `createTrails()`: csak megjegyzés.
- `src/scale.ts`: a `FLIGHT_ALTITUDE` leírása és a simítás sugara.
- Tesztek: `tests/terrain-flight.test.ts` (új), `tests/aircraft-alloc.test.ts`,
  `tests/docs.test.ts`, `e2e/terrain.e2e.ts`.
- Fejlesztői dokumentáció, angolul: `docs/terrain.md`, `docs/scale.md`, `docs/aircraft.md`,
  `docs/architecture.md`.

Új függőség nincs. A `__flightSmoke()` új mezője (`planeOffset`) azt adja meg, milyen messze van a
gép a kép közepétől. Éles buildben nem létezik.

## Interfészek

- A simítás bemenete egy `SurfaceRadius`, eredménye is az. A gép sugara ennek az értéke plusz
  `FLIGHT_ALTITUDE`. Képkockánként hívható, nem foglal memóriát.

## Szélső esetek

- **Keskeny gerinc:** az átlag alacsonyabb a csúcsnál, ezért a gép itt közelebb van a talajhoz.
- **Part:** a gép már a víz felett emelkedni kezd, legfeljebb 0,4 egységre a szárazföldtől.
- **Pólusok, varrat:** a simítás ott is folytonos.
- **Hegy felett a felhők:** a gép a felhőréteg fölé kerül, mert a felhők magassága állandó.
- **Csomag nélküli build:** a gömb sima, a magasság mindenhol 0,52.

## Elfogadási kritériumok

AC1–AC4 a jegyből származik, a pontosításokkal együtt.

- **AC1** – A valódi Himaláján és egy 0,24 magas szintetikus gerincen átvezető út minden
  mintáján a gép közepe legalább 0,35 egységgel van a helyi felszín fölött. Vízszintes
  repülésben, hurokban és orsóban a gép minden csúcsa a saját helyének felszíne felett van.
- **AC2** – A parttól 0,4 egységnél távolabb, óceán felett a magasság mindenhol 0,52. Egy 0,11
  magas fennsíkon 0,63.
- **AC3** – A csík minden kirajzolt csúcsa a saját helyének felszíne felett marad, vízszintes
  repülésben legalább 0,3 egységgel. Ez akkor is igaz, amikor a gép már elhagyta a gerincet; a
  gerinc felett hagyott pontok közben nem mozdulnak el.
- **AC4** – A varraton, a pólusokon és bárhol máshol, a legnagyobb sebességgel, 60 képkocka/s
  mellett a magasság két képkocka között legfeljebb 0,01 egységet változik. Ez a varraton
  átívelő hegyre is igaz.
- **AC5** – A játékban a gép a terephez igazodik, a kamera magassága 4,8 marad, és a gép a kép
  közepén látszik hegy felett is.
- **AC6** – A hurok alakja változatlan: fennsík felett a csík a tenger feletti hurokétól csak a
  fennsík magasságával tér el.
- **AC7** – A magasság kiszámítása képkockánként nem foglal memóriát.
- **AC8** – Csomag nélküli buildben a gép 0,52 magasan repül, a játék úgy indul, mint eddig.
- **AC9** – Az angol fejlesztői dokumentáció leírja a simítást, a hangolását, a kamera
  viselkedését és a csíkpontok szabályát.

## Kézi ellenőrzés

Valódi csomaggal: repülés a Himalája gerincén át, egy partvonal felett, valamint hurok és orsó a
hegyek felett. A gép nem rángat, a csík nem tűnik el a hegyben.

## Graphify queries

- `graphify explain "raiseTerrain()"`
- `graphify explain "createTrails()"`
- `graphify query "FLIGHT_ALTITUDE SurfaceRadius plane.ts trail.ts"`
- `graphify query "aircraft-alloc.test.ts createTrails createPlane"`
