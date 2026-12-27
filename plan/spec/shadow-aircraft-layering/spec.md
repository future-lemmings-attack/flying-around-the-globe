# A repülő, árnyéka és a felhők helyes takarása

## Cél

A repülő árnyéka fordulás és az E billentyűvel indított manőverek közben se
jelenjen meg a repülő előtt. A felhő és a repülő árnyéka közötti jelenlegi,
helyes takarás maradjon meg.

## Megközelítések

- **Javasolt:** a repülő, az árnyék és a felhők rajzolási és mélységi
  kapcsolatának célzott javítása a ténylegesen reprodukált hiba alapján.
  Ez lehetőséget ad az árnyék meglévő alakjának és mozgásának megtartására.

A kiváltó okot a javítás előtt reprodukálni és ellenőrizni kell; a
rajzolási sorrend értékei önmagukban nem bizonyítják a helyes képi eredményt.

## Hatókör és érintett részek

- `createAircraftShadow()`: a repülő árnyéka, anyaga és frissítése.
- `createPlane()`: a repülő törzse, átlátszó kabinteteje és légcsavarja.
- `createClouds()`: az árnyékot takaró felhők.
- `createManeuvers()` és a vezérlés: fordulás, hurok és orsó vizsgálata.
- A kapcsolódó böngészős képi tesztek és fejlesztői dokumentáció.

Nem cél az irányítás, a manőverek pályája, a kamera, a felhők alakja, a
felhőárnyékok vagy a repülő megjelenésének áttervezése.

## Interfészek, adatok és szélső esetek

A nyilvános interfészeket és a meglévő árnyéksziluettet, -eltolást,
-átlátszóságot és manőverkövetést lehetőség szerint meg kell őrizni. A
szükséges változtatás ne okozzon látható eltűnést, felvillanást vagy
helytelen árnyékrészeket.

Az átlátszó repülőalkatrészeken keresztül a mögöttük lévő jelenet a meglévő
átlátszóságnak megfelelően látható maradhat; az árnyék nem rajzolódhat
ezek elé. Az árnyékból kizárt alkatrészek továbbra se vessenek árnyékot,
az eredeti repülő láthatósága ne változzon. A tartalék árnyék és a
hibás bemenetek meglévő kezelése ne romoljon.

## Elfogadási feltételek

- **AC1:** Amikor a repülő törzse és árnyéka a képen átfedi egymást, a
  törzs eltakarja a mögötte lévő árnyékot; a nem átfedő árnyékrészek
  láthatók maradnak.
- **AC2:** Az AC1 teljesül egyenes repülésnél, balra és jobbra fordulásnál,
  valamint az E billentyűvel indított hurok és orsó elején, több köztes
  állapotában és végén is.
- **AC3:** Ha felhő és repülőárnyék fedik egymást, a felhő továbbra is az
  árnyék előtt jelenik meg; ez a repülővel való egyidejű képi átfedésnél is
  teljesül. A korábbi felhő–árnyék képi tesztek továbbra is sikeresek.
- **AC4:** Az átlátszó kabintető és légcsavar megőrzi az átlátszóságát:
  az árnyék csak mögöttük, a tényleges áttetszőségnek megfelelő
  összekeveréssel látszhat, nem rajzolódhat a repülőalkatrész elé.
- **AC5:** A repülő árnyéka követi a repülő meglévő elfordulását és
  manővermozgását; origója a konfigurált felszínmagasságnál marad, és a
  felhőn vagy repülőn kívül is látható, ha a felszín látható.
- **AC6:** A kizárt repülőalkatrészek nem jelennek meg az árnyékban, az
  eredeti repülő részei változatlanul láthatók. Az üres repülőcsoporthoz
  létrehozott tartalék árnyék és a meglévő hibajelzések működése megmarad.
- **AC7:** A törzs, az átlátszó alkatrészek, az árnyék és a felhő tényleges
  pixel-összetételét ellenőrző célzott böngészőtesztek reprodukálják az
  eredeti hibát a javítás előtt, majd sikeresek utána. A teszt ellenőrzi a
  nem üres átfedést és a nem takart árnyékrészt is, nem kizárólag a
  rajzolási sorrend vagy az anyag beállításait.
- **AC8:** Az érintett meglévő viselkedést ellenőrző tesztek, valamint a
  módosított fájlokra vonatkozó lint-, formázási és típusellenőrzés sikeres.

## Graphify queries

```text
graphify query "aircraft shadow appears above airplane maneuver clouds renderOrder depthWrite"
graphify path "createAircraftShadow" "createPlane" --undirected
graphify explain "createAircraftShadow"
graphify explain "createClouds"
graphify explain "createManeuvers"
```
