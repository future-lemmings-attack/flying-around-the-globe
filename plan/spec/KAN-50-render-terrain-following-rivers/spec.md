# KAN-50: a terepet követő folyók megjelenítése

Státusz: a fejlesztő előre jóváhagyta az ajánlott megoldásokat (távollétében készült).

## Cél

A játékos közelről és távolról is követni tudja a Dunát és a többi folyót. A vonalak a terepen fekszenek, a
szélességük a folyó adataihoz és a nézethez igazodik, és nem villognak.

## Nem cél

Új folyóadatok, a tavakon átvezető szakaszok pótlása, folyónevek, vízmozgás a folyókon, a kapcsoló mentése, zoom.

## Döntések

- **Szalag:** a KAN-49 pontjaiból egyetlen közös geometria készül, folyónként két csúcssorral. A csúcs a folyó
  középvonalán, a felszínen van; oldalra a vertex shader tolja ki, így a szélesség kameramozgáskor nem igényel új
  geometriát. Elvetve: `Line2` (minden szakasz külön példány, a töréseknél illesztés nélkül) és a földtextúrára
  rajzolás (közelről elmosódik).
- **Szélesség:** a nagyobb a kettő közül: a `width` szerinti méret a jelenetben (közelről nő), és egy `width`
  szerinti legkisebb képpontszám (távolról is látható marad).
- **Villogás:** a vonal helye pontosan a felszín, de a mélységértéke egy kevéssel közelebbi. Elvetve: a vonal
  megemelése (oldalról elcsúszna a medertől) és a mélységvizsgálat kikapcsolása (átlátszana a hegyeken).
- **Horizont:** a folyók a Föld széle felé elhalványulnak, különben ott képpontnyi vonalak remegnének.
- **Egyszerűsítés:** nincs. Mind a 37 940 forráspont megmarad; a költséget az AC4 mérése mutatja meg.
- **Kapcsoló:** „Show rivers” jelölőnégyzet a Destination panelen, alapból bekapcsolva (a felhasználó döntése). Az
  adat (1,1 MB) az első képkocka után töltődik le, így nem késlelteti az indulást. Elvetve: új gomb a képernyőn
  (kis kijelzőn nincs hely). A `window.__rivers` fejlesztői elérés megszűnik.
- **Mérés:** `suite=rivers` a meglévő mérőoldalon. Felváltva repül be- és kikapcsolt réteggel ugyanazon az útvonalon,
  amely Budapest mellett halad el.

## Érintett komponensek

- új `src/earth/riverMesh.ts` és `src/earth/shaders/river.vert.glsl`, `river.frag.glsl`: a szalag és az anyaga
- `src/earth/rivers.ts`, `createRiverLayer()`: a réteg `group` objektuma a jelenethez
- új `src/riverSwitch.ts`, `index.html`, `src/style.css`: a kapcsoló
- `src/scale.ts`: a folyók szélessége és mélységi előnye
- `src/main.ts`, `start()`: bekötés, a mérés kezdőpontja
- `e2e/benchmark/`: a be- és kikapcsolt réteg összehasonlítása
- `docs/` (angolul)

## Interfészek és adatok

- `createRiverMesh(lines)` → `Mesh`; attribútumok: `position` (középvonal), `offset` (irány oldalra, a végeken
  kifelé is), `width` (a folyó adata).
- `createRiverLayer(...)`: új `group`; `setEnabled()` és `lines` nem változik.
- `createRiverSwitch(layer)`: a jelölőnégyzet és az állapotüzenet.
- Smoke állapot: `rivers` (a látható vonalak száma).
- Mérőoldal: `suite=rivers`; a játék `from=<lat>,<lon>` paramétere csak `npm run benchmark` alatt él.

## Szélső esetek

- **Azonos szomszédos pontok:** kimaradnak; egyetlen különböző pontból nem készül szalag.
- **Éles kanyar:** az illesztés legfeljebb kétszeres hosszú, így nem nő tüske.
- **Szakaszok találkozása:** a vég fél szélességgel túlnyúlik, így nincs rés.
- **Átméretezés:** a szélesség a rajzfelület aktuális magasságából számolódik.
- **Hiányzó adat:** a jelölőnégyzet kikapcsol, üzenet látszik, a repülés folytatódik, újra bekapcsolható.
- **Kikapcsolás letöltés közben:** nem jelenik meg semmi, hibaüzenet sincs.
- **Csomag nélküli build:** nincs kapcsoló és nincs réteg.

## Elfogadási feltételek

- **AC1** – Budapest 1°-os környezetében a Duna középvonalának minden pontja látszik 2 és 12 egység közötti
  kameratávolságoknál, minden képkockán, dombos és a valódi terepen is. A középvonal a felszínen van.
- **AC2** – A fájl minden folyója ugyanabban a hálóban, ugyanazzal az anyaggal jelenik meg, név nélküliek is.
- **AC3** – Közelről a szélesebb adatú folyó arányosan szélesebb, és közeledve nő; távolról egyik sem vékonyabb a
  `width` szerinti legkisebb képpontszámnál.
- **AC4** – A `suite=rivers` mérés azonos útvonalon, felváltva repül be- és kikapcsolt réteggel, és összehasonlító
  táblázatot ír a képkockaidőkről. Egy valódi mérés bekerül a dokumentációba.
- **AC5** – A folyók alapból látszanak: az első képkocka után egyetlen kérés tölti be őket, az indulást nem
  késleltetik. A „Show rivers” kikapcsolása eltünteti, a bekapcsolása új kérés nélkül megjeleníti őket.
- **AC6** – Hiányzó adatnál a kapcsoló kikapcsol, érthető angol üzenet látszik, a repülés folytatódik, és az újabb
  bekapcsolás betölti a folyókat.
- **AC7** – Folyó nem látszik át a Föld túloldaláról és a mélységi előnynél jóval magasabb hegyen.
- **AC8** – A panel 320×568 és 568×320 méretben is használható, a kapcsoló sora legalább 40 képpont magas.
- **AC9** – Az angol fejlesztői dokumentáció leírja a szalagot, a szélességet, a mélységi előnyt, a kapcsolót és a
  mérést.

## Graphify queries

- `graphify explain "createRiverLayer()"`
- `graphify explain "createCityNameLayer()"`
- `graphify explain "cameraPlace()"`
- `graphify query "benchmark measureFlight formatBenchmark"`
