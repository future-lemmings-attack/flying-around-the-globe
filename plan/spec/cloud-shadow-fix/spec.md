# A felhőárnyék ne kerüljön a repülő fölé

## Cél

A felhők árnyéka soha ne rajzolódjon a repülőre. Jelenleg forduláskor a
lelógó szárnyon is megjelenik.

## Valószínű ok

A felhőárnyékok 0,08 egységgel a felszín felett vannak, a repülő 0,11
magasan repül. Teljes bedőlésnél a gép legalacsonyabb pontja számítás szerint
kb. 0,066, orsó közben kb. 0,026, tehát az árnyék síkja alá kerül. A kamera
felülről néz, így az árnyék a szárny elé rajzolódik. Az okot a javítás előtt
képi reprodukcióval kell igazolni.

## Megközelítések

- **Választott:** az árnyékok lejjebb helyezése, mert minden felhőárnyék látszó
  helyét módosítaná, de a repülő, repülő árnyék és felhő elhelyezkedése maradjon egymáshoz viszonyítva ugyanaz
- Elvetve: a repülési magasság vagy a bedőlés módosítása, mert a repülés
  látványát változtatná meg.

## Hatókör és érintett részek

- `createCloudShadows()`: a felhőárnyékok anyaga.
- `AIRCRAFT_STENCIL_BIT`: a repülő törzsének meglévő jelölése; értéke és
  jelentése nem változik.
- `createPlane()` és `createAircraftShadow()`: csak ellenőrzendő, nem
  módosítandó.
- Célzott képi teszt és a `docs/shadows.md` dokumentáció.

Nem cél a felhőárnyékok helyének, alakjának, színének vagy átlátszóságának, a
felhők megjelenésének, a repülő saját árnyékának, az irányításnak, a
manővereknek vagy a kamerának a módosítása. A játékban nem használt
`createSurfaceShadows()` sem változik.

## Interfészek és adatok

A `createCloudShadows()` interfésze és a `SHADOW_CONFIG` értékei
változatlanok. A felhőárnyék csak olvassa a repülő jelölését, a stencil
puffert nem írja, így nem zavarja a repülőárnyék saját jelölését.

## Szélső esetek

- Az újrahasznosított felhőárnyékokra ugyanaz a szabály vonatkozik, mint az
  újonnan létrehozottakra.
- Az áttetsző kabintető és légcsavar nem kap jelölést. Ezek az árnyék után
  rajzolódnak, és ez a sorrend megmarad: ahol nincs mögöttük átlátszatlan
  repülőrész, az árnyék továbbra is átlátszhat rajtuk.
- Ha a repülő nem látszik, a felhőárnyék teljes egészében megjelenik.
- A meglévő hibajelzések és az erőforrások felszabadítása változatlanok.

## Elfogadási feltételek

- **AC1:** Teljes balra és jobbra bedőlésnél, a szárny fölé eső felhőárnyék
  mellett a repülő átlátszatlan részeinek belső képpontjai
  RGB-csatornánként legfeljebb 2 értékkel térnek el a felhőárnyék nélkül
  rajzolt képtől. A teszt igazolja, hogy a szárny és a felhőárnyék átfedése nem
  üres, és a javítás előtt ezen az eltérésen bukik.
- **AC2:** Az AC1 eltérési határa egyenes repülésnél, valamint az E-vel
  indított hurok és orsó több köztes állapotában is teljesül.
- **AC3:** A repülőn kívül a felhőárnyék képpontjai RGB-csatornánként
  legfeljebb 2 értékkel térnek el a maszkolás nélküli referenciától, és a
  vizsgált területen látható árnyék van. Az árnyék helye, mérete és tájolása
  változatlan.
- **AC4:** Egy eltűnt, majd más felhőhöz újrahasznosított felhőárnyékra is
  teljesül az AC1 és az AC3.
- **AC5:** A felhők továbbra is a repülőárnyék előtt jelennek meg, a
  repülőárnyék egyszeres árnyalata megmarad, és az áttetsző alkatrészek
  színkeverése nem változik. A `shadow-cloud-occlusion.e2e.ts`, a
  `shadow-aircraft-layering.e2e.ts` és a `uniform-aircraft-shadow.e2e.ts`
  tesztjei sikeresek.
- **AC6:** A felhőárnyékok meglévő tesztjei, valamint a módosított fájlok
  lint-, formázási és típusellenőrzése sikeres.

## Graphify queries

```text
graphify query "cloud shadow over aircraft wing depth renderOrder transparent occlusion"
graphify explain "createCloudShadows"
graphify explain "AIRCRAFT_STENCIL_BIT"
graphify query "shadow-aircraft-layering.e2e.ts measureLayering shadow-cloud-occlusion.e2e.ts renderCase"
```
