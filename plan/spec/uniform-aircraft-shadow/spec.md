# A repülőgép árnyékának egységes árnyalata

## Cél

A repülőgép árnyékának ne legyen a pilótafülkénél sötétebb, kettősnek
látszó része: az árnyék minden belső pontján egyszeres, egységes árnyalat
jelenjen meg. Más viselkedés vagy megjelenés ne változzon.

## Megközelítések

- **Javasolt:** az árnyék egymásra rajzolódó részeinek egységes
  összetételét biztosítani, úgy, hogy a teljes meglévő sziluett megmaradjon.
  Ez a pilótafülkén kívüli esetleges átfedéseket is kezeli.

A hiba okát képi reprodukcióval kell igazolni; az alkatrészek átfedése
lehetséges ok, de nem tekinthető bizonyítottnak a teszt előtt.

## Hatókör és érintett részek

- `createAircraftShadow()`: az árnyék geometriája, anyaga és kirajzolása.
- `createPlane()`: a törzs és a pilótafülke árnyékot adó geometriája.
- `start()`: a tényleges játékbeli árnyék létrehozása.
- Az árnyékhoz kapcsolódó célzott képi tesztek és fejlesztői dokumentáció.

Nem cél az árnyék helyének, alakjának, méretének, mozgásának vagy meglévő
egyszeres árnyalatának módosítása. A repülő, a kamera, a felhők, a
felhőárnyékok, a vezérlés és a manőverek működése sem változhat.

## Interfészek, adatok és szélső esetek

A `createAircraftShadow()` meglévő interfésze és a kifejezetten kizárt
alkatrészek kezelése maradjon kompatibilis. A javítás ne tüntesse el az
árnyékból a sziluetthez szükséges részeket akkor sem, ha a pilótafülke
fordulásnál vagy manővernél kilátszik a törzs mögül.

Az egységes árnyalat az árnyék saját színére és fedésére vonatkozik. A
változó felszín és az áttetsző felhők természetes színkeverése, valamint az
élsimítás miatt a képen eltérő színek jelenhetnek meg; ezeket nem kell
egységes háttérszínűvé alakítani. A meglévő hiba- és erőforráskezelés
maradjon változatlan.

## Elfogadási feltételek

- **AC1:** Egyszínű felszín, felhő nélküli és az árnyékot nem takaró
  tesztjelenet esetén a törzs és a pilótafülke árnyékának belsejében a
  képpontok ugyanazt az egyszeres árnyalatot adják. A pilótafülkénél nem
  jelenik meg második, sötétebb folt.
- **AC2:** Ha több árnyékrész vagy ugyanazon rész több felülete ugyanarra a
  képpontra vetül, az eredmény az egyszeres árnyékolásnak felel meg, nem
  többszörös sötétítésnek. A képi teszt igazolja, hogy valóban van nem üres
  geometriai átfedés.
- **AC3:** Az AC1 és AC2 egyenes repülés, balra és jobbra fordulás, valamint
  az E-vel indított hurok és orsó több köztes állapota esetén is teljesül.
- **AC4:** Az árnyék megtartja a jelenlegi alkatrészek egyesített
  sziluettjét, helyzetét, méretét és a repülő mozgásának követését. A
  pilótafülke kizárólag akkor maradhat ki, ha azt a hívó kifejezetten
  kizárta.
- **AC5:** Az árnyék továbbra is a felhők és a repülő törzse mögött jelenik
  meg; az áttetsző repülőalkatrészek és a felhők meglévő színkeverése
  megmarad. A korábbi célzott takarási tesztek sikeresek.
- **AC6:** A tényleges játékban használt, külön kizárás nélkül létrehozott
  repülőárnyékot böngészős pixelteszt ellenőrzi. Az egyszeres árnyalatot
  egy azonos háttéren egyszer kirajzolt referencia adja; a teljesen fedett
  belső pixelek RGB-csatornánként legfeljebb 2 értékkel térhetnek el tőle.
  A teszt a javítás előtt a tényleges hibán bukik, utána sikeres.
- **AC7:** A tartalék árnyék és a kifejezett kizárások meglévő viselkedése
  megmarad; az érintett tesztek, valamint a módosított fájlok lint-,
  formázási és típusellenőrzése sikeres.

## Graphify queries

```text
graphify query "aircraft shadow canopy cockpit duplicate overlapping silhouette opacity MeshBasicMaterial excludedObjects"
graphify path "createAircraftShadow" "createPlane" --undirected
graphify explain "createAircraftShadow"
graphify query "shadow-aircraft-layering.e2e.ts createAircraftShadow canopy"
```
