# KAN-51: felbontás váltása repülés közben

Függ ettől: KAN-39. Blokkolja: KAN-52. Referencia: `docs/ideas/06-fold-betoltes.md`, 09. feladat.
A fejlesztő kérésére mindenhol az ajánlott megoldás került be.

## Cél

A játékos repülés közben, újraindítás nélkül válthat 1K, 2K és 4K között. Ha az új készlet nem tölthető be, az
előző látvány megmarad, és a repülés folytatódik.

## Nem cél

Automatikus, FPS-alapú váltás (KAN-52), automatikus mód a repülés közbeni panelen, a csomag nélküli build
(`earth.png`) felbontása, a hullámok, a hab, a folyók és a domborzat újratöltése.

## Döntések

- **Panel:** a „Change quality” gomb az első képkocka után kis panelt nyit a három szinttel; a repülés közben
  folytatódik. Elvetve: a teljes képernyős választó újrahasznosítása (eltakarná a repülést, és az indításhoz kötött).
- **Teljes választó:** a panel „Restart with the quality screen” gombja a régi, újratöltő utat nyitja meg. Így az
  automatikus mód, a „Remember my choice” és az irányítási útmutató elérhető marad. Az első képkocka előtt és a
  csomag nélküli buildben a „Change quality” változatlanul ezt teszi.
- **Csere:** a négy térkép átmeneti készletbe töltődik, képkockánként egy kerül a grafikus kártyára (hogy ne legyen
  egyetlen nagy akadás), majd egy lépésben cserélődik a négy uniform, és csak ezután szabadul fel a régi készlet.
  Elvetve: rétegenkénti csere (vegyes látvány) és új anyag létrehozása (a víz állapota elveszne).
- **Memória:** a csere alatt rövid ideig mindkét készlet a memóriában van; ez az ára annak, hogy a régi megmaradjon.
- **Új választás töltés közben:** az előző töltés leáll. A jelenlegi szint választása csak leállít.
- **Mentett mód:** sikeres váltás csak akkor írja át a mentett módot, ha már volt mentett; a hiba semmit nem ment.

## Érintett komponensek

- `src/earth/assets.ts`, `createEarthLoader()`: új `loadMaps()`; a `load()` viselkedése nem változik
- `src/earth/material.ts`, `createEarthMaterial()`: a térképek előkészítése és együttes cseréje
- új `src/earth/qualitySwitch.ts`: a csere, DOM és WebGL nélkül
- új `src/qualityPanel.ts`, `index.html`, `src/style.css`: a panel
- `src/earth/quality.ts`: a négy térkép mérete, a domborzat nélkül
- `src/main.ts`, `start()`; `src/destinationPanel.ts`: a két panel nem lehet egyszerre nyitva
- `docs/graphics-quality.md`, `docs/earth-assets.md`, `docs/earth-surface.md`, `docs/architecture.md`, `docs/controls.md`

## Interfészek és adatok

- `loader.loadMaps(resolution, options)`: `land`, `ocean`, `surface`, `lakes`, `dispose()`; négy kérés.
- `createQualitySwitch(...)`: `resolution` és `change(level, onProgress)`; az eredmény „changed” vagy „cancelled”,
  hibánál elutasít.
- A smoke állapot `globe` mezője a most látható szintet adja, a `resolution` az induláskor választottat.

## Szélső esetek

- **Nem támogatott szint:** a gombja le van tiltva, az ok olvasható.
- **429:** az üzenet megmondja, hány másodperc múlva érdemes újrapróbálni. Automatikus újrapróbálás nincs.
- **Bezárt panel:** a töltés folytatódik. Hibánál a panel az üzenettel kinyílik, siker után bezárul.
- **Elveszett WebGL-környezet:** a töltés leáll, a megszokott hibaüzenet látszik.
- **Hiba a feltöltésnél:** ugyanaz, mint a letöltési hiba.

## Elfogadási feltételek

- **AC1** – Repülés közben a „Change quality” a panelt nyitja meg a három szinttel és a jelenlegi jelölésével. Az
  oldal nem töltődik újra, a repülés és az irányítás működik. Az `Escape` és a gomb bezárja.
- **AC2** – Kézi szintnél 30 másodpercnyi, 100 ms-os képkocka után sincs új térképkérés, és a szint változatlan.
- **AC3** – Amíg a négy új térkép bármelyike hiányzik, mind a négy régi látszik; utána egy lépésben mind a négy új.
- **AC4** – A váltás pontosan a négy új térképet kéri le. A domborzat, a hullámok és a hab nem töltődik újra, a víz
  mozgása nem kezdődik elölről.
- **AC5** – Siker után a régi négy textúra és képe felszabadul; a textúrák száma ugyanannyi, mint a váltás előtt.
- **AC6** – Ha egy új réteg hibás, az előző teljes készlet látszik, és érthető angol üzenet jelenik meg.
- **AC7** – Hiba után a félkész készlet minden képe felszabadul, a repülés folytatódik, és az újabb próbálkozás sikerül.
- **AC8** – Töltés közben új szint választása leállítja az előzőt, és csak az új jelenik meg; a jelenlegi szint
  választása leállítja a töltést.
- **AC9** – Mentett módnál a sikeres váltás az új szintet menti, mentés nélkül semmit; hiba után a mentett mód
  változatlan. A „Restart with the quality screen” a teljes választót nyitja meg.
- **AC10** – A panel 320×568 és 568×320 méretben kifér, a gombjai legalább 40 képpont magasak, és a Destination
  panellel nincs egyszerre nyitva. A nem támogatott szint le van tiltva.
- **AC11** – Az angol fejlesztői dokumentáció leírja a panelt, a cserét, a felszabadítást és a hibát.

## Graphify queries

- `graphify explain "createEarthMaterial()"`
- `graphify explain "createEarthLoader()"`
- `graphify query "change quality resolution switch maps texture material dispose"`
- `graphify explain "createDestinationPanel()"`
