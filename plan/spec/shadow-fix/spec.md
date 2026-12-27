# A repülő árnyéka a felhők alatt

## Cél

A repülő árnyékát a felhők takarják, egyenes repülés, fordulás és az
E billentyűvel indított manőverek teljes időtartama alatt is.

## Megközelítések

- Javasolt: a jelenlegi árnyék és a felhők rajzolási, illetve mélységi
  kapcsolatának javítása, amennyiben a hibát ennek vizsgálata igazolja.
  Ez megőrzi a meglévő árnyékmodellt.

Az okot a javítás előtt reprodukcióval kell igazolni. A végleges műszaki
megoldást az eredmény alapján kell kiválasztani.

## Érintett részek és hatókör

- `createAircraftShadow()` és az árnyék anyagai.
- `createClouds()` felhőmegjelenítése, ha a reprodukált hiba ezt indokolja.
- A repülő manőverei és a kapcsolódó megjelenítési tesztek.
- A fejlesztői árnyékdokumentáció.

Nem cél az irányítás, a manőverek, a felhők alakja, illetve a felhőárnyékok
viselkedésének megváltoztatása.

## Interfészek, adatok és szélső esetek

A nyilvános interfészeket és a meglévő árnyéksziluettet lehetőség szerint
meg kell őrizni. A kizárt repülőalkatrészek továbbra sem vetnek árnyékot.
Az átlátszó felhők és a takarásukban lévő árnyék helyes összhatását kell
ellenőrizni; a felhőn kívüli árnyékrészek maradjanak láthatók.
Az üres repülőcsoporthoz létrehozott tartalék árnyékot is kezelni kell.

## Elfogadási feltételek

- **AC1:** Amikor egy felhő és az árnyék a képen átfedi egymást, a felhő a
  repülő árnyéka előtt jelenik meg; a felhőn kívüli árnyék látható marad.
- **AC2:** Az AC1 teljesül irányítás közbeni fordulásnál és az E-vel indított
  hurok és orsó több köztes állapotában is.
- **AC3:** Az árnyék továbbra is követi a repülő meglévő mozgását és
  manővereit, és eredete a konfigurált felszínmagasságnál marad.
- **AC4:** A kizárt alkatrészek továbbra sem jelennek meg az árnyékban, az
  eredeti repülő láthatósága pedig változatlan.
- **AC5:** A tartalék árnyék és a felhők kapcsolatára is teljesül az AC1,
  amennyiben a tartalék árnyék látható.
- **AC6:** A megjelenítési eredményt olyan célzott teszt igazolja, amely
  tényleges képi takarást ellenőriz, nem csupán a rajzolási sorrend értékét.
  Az érintett viselkedés célzott tesztjei mellett a módosított fájlokra
  vonatkozó lint- és formázásellenőrzés is sikeres.

## Graphify queries

```text
graphify query "aircraft plane shadow clouds rotation E key rendering"
graphify query "createClouds cloud shader material depthWrite transparent renderOrder aircraft shadow maneuver flip"
graphify explain "createAircraftShadow"
graphify explain "createClouds"
```
