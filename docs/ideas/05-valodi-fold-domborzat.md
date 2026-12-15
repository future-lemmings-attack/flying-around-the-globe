# Valódi Föld: domborzat, kiemelt országok, nem csak PNG

Állapot: ötlet és vizsgálat, nincs megvalósítva.

## Jelenlegi helyzet

- [src/main.ts](../../src/main.ts): a Föld egy `SphereGeometry(RADIUS=10, 96, 64)`, `MeshBasicMaterial`-lal, a `public/earth.png` (1920×960, NASA Blue Marble) textúrával.
- A víz színét betöltéskor egy canvas pixelhack írja át (kék pixelek újraszínezése). Ez törékeny, és nem lesz szükség rá, ha a víz külön réteg.
- A `MeshBasicMaterial` nem reagál fényre, ezért a domborzat árnyalása sem látszana. Anyagcsere kell.
- A repülés magassága állandó: `ALTITUDE = 0.14`, a gép `RADIUS + ALTITUDE + 0.08` sugarú gömbön mozog, a kamera és a kondenzcsík is erre épül.

## Vizsgálat: three-map-terrain

Forrás: [GitHub](https://github.com/whidrubeld/three-map-terrain), [dokumentáció](https://whidrubeld.github.io/three-map-terrain/). Csak a README-t és a főoldalt olvastuk át, a `sources` és `large-areas` oldalt nem.

- Valódi domborzat térképcsempékből (AWS Terrain Tiles, Mapterhorn, Mapbox, MapTiler vagy saját forrás), képréteggel, épületekkel, utakkal, vízzel, exporttal.
- MIT licenc, `three >= 0.152` (nálunk 0.187), típusok és futásidejű függőségek nélkül.
- **Síkbeli:** a terep az XY síkban fekszik (`camera.up = (0,0,1)`), egy hely vagy csempe-téglalap körül épül. Gömbről, görbületről, pólusról, dátumválasztó vonalról nincs szó.
- **Következtetés: közvetlenül nem használható** a teljes Föld körberepüléséhez. Egy síkbeli kisebb régió (pl. néhány száz km) bejárására jó lenne, de ez más játék.
- Ami átvehető: a magassági csempék dekódolása, a csempék letöltése és gyorsítótárazása, a LOD-ötletek.

## Megközelítések

### A) Gömb + magasságtérkép (displacement/normal map) — ajánlott kezdés

- Marad a gömb, de `MeshStandardMaterial` `map` + `displacementMap` + `normalMap` (vagy csak `bumpMap`) réteggel.
- Adat: globális magasságkép (ETOPO, NASA/SRTM-alapú, vagy a Blue Marble Next Generation topográfia-változata). Egyetlen, kb. 4096×2048-as szürkeárnyalatos PNG bőven elég.
- A gömb felbontását növelni kell (most 96×64), különben a displacement nem látszik. Kb. 512×256 szegmens, 130k csúcs, még olcsó.
- Előny: kevés kód, nincs hálózati függés, a meglévő játékmenet marad.
- Hátrány: fix felbontás, közelről (a gép alacsonyan repül) elmosódik.

### B) Gömb + csempe-alapú LOD

- A gömb negyedfa-csempékre bontva, a kamera körül finomodó magasság- és képcsempékkel (három-map-terrain-szerű adatforrások, de gömbi vetítéssel).
- Előny: éles közelről, valódi adat. Hátrány: nagy fejlesztés, hálózat, API-kulcs lehet (Mapbox, MapTiler), a szélek és pólusok kezelése. Csak akkor, ha az A) nem elég.

### C) Kész könyvtár: [three-globe](https://github.com/vasturiano/three-globe)

- Kész gömb, sokszög-réteg GeoJSON-ból, ívek, pontok. Alapból nem domborzat-központú, a sokszögek csak `Polygon`/`MultiPolygon` típusúak lehetnek.
- Az országkiemeléshez hasznos lehet, de egy kész függőség, ami más jelenet- és anyagfelépítést vár.

## Országok halvány kiemelése

- Adat: [Natural Earth](https://www.naturalearthdata.com/) országhatárok (közkincs), GeoJSON vagy TopoJSON. A TopoJSON-nal a megosztott ívekből külön lehet választani a partvonalat és az országhatárt.
- **Vonal-réteg:** halvány határvonalak a gömbön. A vonalakat ≤1°-os szakaszokra kell bontani, hogy kövessék a görbületet, és kicsit a felszín fölé kell emelni (z-fighting).
- **Maszk/ID-textúra:** országonként egy azonosító-szín egy 2D képen, a shader ezt olvassa, így lehet országot halványan megvilágítani vagy a határt a shaderben rajzolni. Rugalmasabb (pl. az ország, amely felett a gép repül, kicsit világosabb), de egy előfeldolgozó lépés kell hozzá.
- A halvány kiemelés: alacsony alfa, a tengeri partvonalnál erősebb, a szárazföldi határnál gyengébb.

## Szabad felhasználású adatok és eszközök

Cél: minden a repóba csomagolható, korlátozás és hálózat nélkül. A licenceket letöltéskor ellenőrizni kell, és a forrásoldal szövegét érdemes a repóba menteni (`docs/licenses.md`).

| Mire            | Forrás                                                   | Licenc                                                             |
| --------------- | -------------------------------------------------------- | ------------------------------------------------------------------ |
| Magasságkép (A) | **ETOPO 2022** (NOAA), szárazföld és óceánmélység egyben | Közkincs (US kormányzati adat)                                     |
| Alternatíva     | **SRTM** (NASA/USGS)                                     | Közkincs, de csak ±60° szélességig, a pólusoknál nincs adat        |
| Színtextúra     | **NASA Blue Marble** (a jelenlegi `earth.png`)           | NASA-képek általában közkincsek, a pontos fájl oldalán ellenőrizni |
| Országhatárok   | **Natural Earth**                                        | Közkincs, attribúció nélkül is használható                         |
| Kód             | **three.js**, three-map-terrain, three-globe             | MIT                                                                |

Kerülendő vagy feltételes:

- **Mapbox, MapTiler:** API-kulcs és szolgáltatási feltételek, a csempék mentése és újraterjesztése korlátozott.
- **Google Earth, Cesium ion:** zárt szolgáltatások.
- **AWS Terrain Tiles:** szabadon elérhető, de több forrásból áll, mindegyiknek külön attribúciós előírása van.
- **Copernicus DEM, GEBCO:** szabadon használhatók, de attribúciót kérnek.

Javasolt csomag: ETOPO 2022 + Blue Marble + Natural Earth + three.js. Egy egyszeri előfeldolgozó szkript (`scripts/`) tölti le és alakítja át az ETOPO-t 4096×2048-as szürkeárnyalatos PNG-vé (a tengerszint alatti értékeket 0-ra vágva, vagy külön kezelve, hogy az óceán sík maradjon).

## Megvalósítás three.js-ben (vázlat)

Nem kell külső könyvtár, a három lépés beépített funkciókra épül.

### 1. Magasságkép → domborzat a gömbön

A `MeshStandardMaterial` vertex shadere a gömb minden csúcsát a normálvektora mentén kitolja a magasságkép pixelének fényessége szerint. Ezért kell a sűrű gömb: a displacement csak a csúcsokat mozgatja.

```js
const geo = new THREE.SphereGeometry(RADIUS, 512, 256);
const mat = new THREE.MeshStandardMaterial({
  map: colorTex, // Blue Marble
  displacementMap: heightTex, // ETOPO szürkeárnyalatos PNG
  displacementScale: 0.4, // a túlzás mértéke, hangolandó
  displacementBias: 0, // tengerszint igazítása
  bumpMap: heightTex, // finom árnyalás a csúcsok között
  bumpScale: 2,
});
scene.add(new THREE.Mesh(geo, mat));
```

### 2. Országhatárok → vonalak a gömbön

A Natural Earth GeoJSON koordinátáit (hosszúság, szélesség) gömbi pontokká alakítjuk, és `LineSegments`-be tesszük.

```js
function toVec3(lon, lat, r) {
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lon + 180);
  return new THREE.Vector3(
    -r * Math.sin(phi) * Math.cos(theta),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(theta),
  );
}
```

- A vonalakat ≤1°-os szakaszokra kell bontani, hogy kövessék a görbületet.
- A sugarat kicsit meg kell növelni, hogy a domborzat ne takarja el őket.
- Halvány hatás: `LineBasicMaterial` `transparent: true, opacity: 0.25`.

### 3. A gép magassága a terep fölött

A domborzat a GPU-n számolódik, ezért a CPU-oldali `flight.js` nem látja. Két lehetőség:

- **Mintavétel (ajánlott):** a magasságképet betöltéskor egy canvasra rajzoljuk, és a gép hosszúságán és szélességén kiolvassuk a pixelt. `terepmagasság = pixel * displacementScale`, a gép sugara ez plusz a repülési magasság. A számítás a tiszta logikába kerül, ezért tesztelhető.
- **Tartalék:** a gép állandó, a legmagasabb csúcs fölötti sugáron repül. Egyszerűbb, de a síkvidék fölött "lebeg".

A displacement fix felbontású, közelről elmosódik. A prototípushoz elég, csak akkor érdemes a csempés LOD-ra (B) váltani, ha a kép nem elég éles.

## Technikai kockázatok

- test

- **Méretarány:** a Föld sugara 6371 km, az Everest 8,8 km, tehát a valódi domborzat a gömb sugarának ~0,14%-a, vagyis RADIUS=10 mellett kb. 0,014 egység. Ez láthatatlan, ezért túlzás kell (kb. 20–60×, kipróbálandó). A túlzott hegycsúcs akár 0,3–0,8 egység, ami **meghaladja az `ALTITUDE = 0.14`-et**, a gép belemenne a hegybe.
- **Repülési magasság:** a gép és a kamera sugarát a terep magasságához kell kötni (a magasságkép mintavétele a pozíción), vagy az alap-magasságot a legmagasabb csúcs fölé emelni. Ez a [src/flight.ts](../../src/flight.ts) tiszta logikáját is érinti, ezért tesztelendő.
- **Anyag és fény:** a `MeshBasicMaterial` helyett fényérzékeny anyag kell, az `HemisphereLight` + `DirectionalLight` már megvan. A kinézet megváltozik (árnyékos oldal).
- **Víz:** a pixelhackre nincs szükség, ha van szárazföld/víz maszk (a magasságkép tengerszint alatti része). Külön, esetleg animált vízanyag.
- **Teljesítmény:** nagy textúrák (4096×2048 sRGB, mipmap), nagyobb csúcsszám. Gyengébb gépen mérni kell.
- **Pólusok:** az egyenlőtávolságú (equirectangular) kép a pólusoknál torzít, a displacement ott "összehúzódik".

## Kérdések, amiket el kell dönteni

1. **Mit jelent az "animált Föld"?** Több lehetőség, kombinálhatók: (a) lassan forgó Föld, (b) mozgó felhőréteg a Föld felett, (c) hullámzó/csillogó víz, (d) nappal-éjszaka határ és éjjeli fények. Jelenleg a gép mozog, a Föld áll, ez marad-e?
2. **Mennyire legyen valósághű a domborzat?** Erősen túlzott (játékszerű) vagy mérsékelt? Ez dönti el a repülési magasság kezelését.
3. **Online adat engedett?** Csempék futás közben (B), vagy minden fájl a repóban/buildben (A)? Az offline működés követelmény?
4. **Mekkora fájlméret fér bele?** Jelenleg az `earth.png` 1,4 MB. 4096×2048-as kép és magasságkép együtt több MB.
5. **Országkiemelés:** csak a határvonal, vagy az ország, ami felett a gép van, világosodjon? Kell-e országnév a képernyőn?
6. **Mennyire fontos az éles közelkép?** Ha a gép alacsonyan repül a hegyek között, az A) nem lesz elég és a B) kell.
7. **Hova kerüljön a gép magassága a hegyekhez képest?** Átrepül fölöttük, vagy kikerüli/ütközik?

## Javasolt lépések

1. Prototípus az A) megközelítéssel egy külön ágon: 4096×2048 szín- + magasságkép, `MeshStandardMaterial`, nagyobb gömbfelbontás, a gép sugara a terepre igazítva.
2. Natural Earth határok TopoJSON-ból, halvány vonal-réteg a gömbön.
3. Ha az élesség vagy a méret nem elég, értékelni a B) csempés változatot (itt érdemes megnézni a three-map-terrain `sources` és `large-areas` oldalát is).
4. Utána jöhet az animáció (felhők, víz, nap).

## Nyitott ellenőrizni valók

- A magasságkép forrása és licence (ETOPO 2022 és Natural Earth közkincs, de a pontos fájl letöltésekor ellenőrizni, és rögzíteni a `docs/licenses.md`-ben).
- A canvas-alapú magasságmintavétel pontossága és sebessége a `flight.js`-ben (a pólusoknál torzít az equirectangular kép).
- A three-map-terrain API-kulcs igénye az egyes forrásokra (a dokumentáció `sources` oldala).
- A displacement + normal map együttes kinézete a pólusoknál.
