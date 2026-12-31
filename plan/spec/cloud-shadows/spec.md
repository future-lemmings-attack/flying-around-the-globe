# Felhőárnyék a felszín közelében

## Cél

A felhők árnyéka láthatóan különüljön el a felhőktől, és egy cserélhető
felszínmagasság-lekérdezéshez igazodjon. A jelenlegi felszín gömb.

## Nem cél

Valódi domborzat vagy általános árnyékvető motor készítése. A sugárirányú
felszínlekérdezés nem támogat túlnyúló alakzatokat.

## Érintett komponensek és interfész

- `createCloudShadows()`: kap egy `(direction: THREE.Vector3) => number`
  függvényt, amely a gömbközéptől a felszínig mért távolságot adja meg az
  egységvektor irányában.
- `start()`: a jelenlegi gömbhöz a `RADIUS` értéket adó függvényt biztosítja.
- `clouds.test.ts` és `docs/clouds.md`: ellenőrzés és dokumentáció.

Az árnyék a felhő irányától oldalra tolva, a lekérdezett sugárnál kissé
magasabban jelenik meg. A lekérdezés minden frissítéskor az árnyék új irányára
történik. Az eltűnés és utánpótlás meglévő működése megmarad.

## Szélső esetek

A pólusok és az oldalirányhoz párhuzamos pozíciók is érvényes irányt adnak.
A nem véges vagy nem pozitív felszínsugár hibát jelez, nem eredményez csendes
alapértéket.

## Elfogadási kritériumok

- AC1: Frissítés után egy látható felhő árnyéka legalább 0,1 egységgel
  oldalirányban elválik a felhőtől, és legfeljebb 0,02 egységgel van a
  megadott gömbfelszín felett.
- AC2: Ha a felszínlekérdezés visszatérési értéke két frissítés között
  változik, az árnyék távolsága a középponttól követi az új értéket.
- AC3: A póluson és a választott oldalirányon lévő felhő árnyéka véges
  koordinátájú és oldalirányban eltolt.
- AC4: Nullás, negatív vagy nem véges felszínsugár esetén a frissítés hibát jelez.
- AC5: Az eltűnt felhő árnyéka eltűnik, az új felhők árnyékot kapnak.

## Graphify queries

```sh
graphify query "createCloudShadows createClouds"
graphify query "start cloudShadow cloudMeshes"
graphify explain "createCloudShadows"
```
