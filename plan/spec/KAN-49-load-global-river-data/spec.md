# KAN-49: a globális folyóadatok betöltése

Státusz: a fejlesztő előre jóváhagyta az ajánlott megoldásokat (távollétében készült).

## Cél

A folyók terepet követő vonalai egyetlen adatkészletből, a `rivers/global.geojson` fájlból készülnek. A Duna
ugyanúgy, a többi folyóval együtt kerül feldolgozásra.

## Nem cél

- Nézetfüggő szélesség és megjelenítés: a vonalak kirajzolása, színe, felszín feletti emelése (KAN-50).
- Játékosnak szóló kapcsoló és a beállítás mentése. Kirajzolás nélkül a kapcsoló semmit sem mutatna.

## Döntések

- **Bekapcsolás:** a réteg alapból ki van kapcsolva, és `setEnabled()` kapcsolja. Amíg nincs kirajzolás, csak a
  fejlesztői szerveren érhető el, a `window.__rivers` objektumon át; a buildekből kimarad. Elvetve: jelölőnégyzet a
  Destination panelen (láthatatlan eredményű kapcsoló) és egyszerű 1 képpontos vonal (a KAN-50 feladata).
- **Sűrítés:** a forrás leghosszabb szakasza 0,72°, a terep egy cellája 0,70°. Csak a forráspontokat igazítva a vonal
  átvágna a hegyeken, ezért a szakaszok legfeljebb negyed cellányi (0,176°) lépésekre oszlanak, a főkör mentén.
  Elvetve: csak a forráspontok (pontatlan) és a háromszögek éleivel való metszés (összetett, a nyereség nem látszik).
- **Felszín:** a pontok pontosan a `surfaceRadius()` sugarára kerülnek, nem a repülés simított felszínére.
- **Hibás fájl:** egyetlen hibás elem esetén az egész fájl elutasítva, ahogy a városlistánál.
- **Duna-minta:** a csomag `rivers/danube.geojson` fájljának változatlan másolata a `tests/fixtures/` mappában. Így a
  CI-ban is van valódi budapesti szakasz. Az adat közkincs (Natural Earth).

## Érintett komponensek

- új `src/earth/rivers.ts`: ellenőrzés, vetítés a terepre, a réteg állapota
- `src/earth/assets.ts`, `createEarthLoader()`: új `loadRivers()`
- `src/earth/terrain.ts`, `raiseTerrain()`: nem változik, a `SurfaceRadius` függvényét használjuk
- `src/flight.ts`, `latLonToVector()`: nem változik, ez a meglévő gömbi leképezés
- `src/main.ts`, `start()`: a réteg létrehozása a fejlesztői szerveren
- `docs/` (angolul)

## Interfészek és adatok

- `River`: `id`, `name` (lehet `null`), `width` (térképi súly, nem méter), `coordinates` (`[lon, lat]` fokban).
- `RiverLine`: `id`, `name`, `width`, `points` (`Float32Array`, x, y, z egymás után, a jelenet egységében).
- `parseRivers(data)`, `projectRivers(rivers, surfaceRadius)`,
  `createRiverLayer(load, surfaceRadius)` → `setEnabled(on)`, `lines`.
- `loader.loadRivers(options)`: egyetlen kérés, a többi opcionális fájllal azonos hibakezeléssel.

## Szélső esetek

- **Kikapcsolás letöltés közben:** a letöltés befejeződik, de a réteg üres marad; újra bekapcsolva nincs új kérés.
- **Többszöri bekapcsolás:** egyszerre és siker után is legfeljebb egy kérés.
- **Hiányzó vagy hibás fájl:** figyelmeztetés a konzolon, a réteg üres, a repülés folytatódik. Az újbóli bekapcsolás
  újra próbálkozik.
- **Név nélküli folyók:** 20 ilyen van, érvényesek.
- **Dátumvonal:** a csomag a vonalakat ±180°-nál elvágja; a főkör menti sűrítés enélkül is helyes.
- **Csomag nélküli build:** nincs réteg és nincs kérés.

## Elfogadási feltételek

- **AC1** – Kikapcsolt folyórétegnél (alapállapot) nincs GeoJSON-kérés, repülés közben sem.
- **AC2** – Bekapcsoláskor a csomagból egyedül a `rivers/global.geojson` érkezik, egyszer. A Duna vonalai is ebből
  készülnek.
- **AC3** – A `danube.geojson` kizárólag tesztminta: sem a játék, sem a szkriptek nem hivatkoznak rá, és a minta
  bájtra azonos a csomag fájljával.
- **AC4** – Budapest 0,5°-os környezetében a geometria egymást követő, megszakítás nélküli Duna-pontokat tartalmaz a
  várostól északra és délre is, és mindegyik a felszín sugarán van.
- **AC5** – Hiányzó vagy hibás folyóadat mellett a repülés folytatódik, nincs hibaképernyő, és az újbóli bekapcsolás
  betölti a folyókat.
- **AC6** – Minden forráspont megmarad, a szomszédos pontok távolsága legfeljebb negyed terepcella, és a valódi
  terepen a vonal a pontok között sem tér el a felszíntől 0,02 egységnél többel.
- **AC7** – Kikapcsoláskor a réteg üres; újra bekapcsolva kérés nélkül visszatér.
- **AC8** – Az angol fejlesztői dokumentáció leírja az adatforrást, a vetítést, a kapcsolást és a tesztmintát.

## Graphify queries

- `graphify explain "createEarthLoader()"`
- `graphify explain "raiseTerrain()"`
- `graphify query "decodeTerrain parseCities loadFiles"`
- `graphify explain "latLonToVector()"`
