# KAN-38: Render Terrain Elevation

## Cél

A játékos térben lássa a hegyvonulatokat: a hegyek emelkedjenek ki a gömbből és kapjanak
árnyalást, a nyílt óceán magassága maradjon állandó.

Források: a KAN-38 jegy és `docs/ideas/06-fold-betoltes.md`, 05. feladat. Függ: KAN-37.
Blokkolja: KAN-39.

## Kizárások

- A gép és a nyomvonal pozicionálása (KAN-39). A gép továbbra is a gömb sugarához képest
  repül, de a kiemelés mértéke miatt vízszintes repülésben és orsóban így sem ér hegyhez.
- A kamera döntése: a felülnézet marad.
- Napszakok és valódi napfény (10. feladat), animált víz (KAN-40).
- Az árnyékok ráfektetése a lejtőkre: az árnyékok sík lapok maradnak.
- Az `earth.png`-t rajzoló, csomag nélküli build: ott nincs magasságadat, a gömb sima marad.

## Kiindulási állapot

- A `decodeTerrain()` már kész: `DataView`-val, little-endian módon olvas, és a hibás
  hosszúságú fájlt a dekódolás előtt elutasítja. A `load()` visszaadja a mintákat
  (`terrain`), de a játék nem használja őket.
- A `createEarth()` sima, 96 × 64 szegmensű gömböt épít, a shader nem használ fényt.
- A kamera pontosan felülről néz, ezért árnyalás nélkül a kiemelkedés alig látszana.
- Az árnyékok függvényen át kérdezik le a felszín sugarát, ez most mindig `RADIUS`.

A v1.3.0 csomag rácsán mért értékek:

- A nyílt óceán értéke pontosan 0. A legnagyobb érték 52 672 (28,8° É, 84,4° K).
- A varrat két széle mind a 257 sorban egyenlő. Az északi pólus sora végig 0, a délié 35 034.
- Az értékek nem méterek és nem is arányosak vele, ezért relatív magasságként kezeljük őket.

## Döntések

- **Finom domborzati árnyalás, változatlan kamerával** (a fejlesztő döntése). A lejtők a
  fény felé világosabbak, az ellenkező oldalon sötétebbek. A fény mindenhol a gép és a
  felhők árnyékának irányával egyezik. A vízszintes felszín, az óceán és a tavak színe
  pontosan a KAN-37 szerinti marad.
- **Közepes kiemelés** (a fejlesztő döntése): a 65 535-ös érték 0,3 egység, a skála lineáris.

  | Hely                       | Magasság (egység) |
  | -------------------------- | ----------------- |
  | Legmagasabb pont, Himalája | 0,24              |
  | Kezdőpont, 30° D 26° K     | 0,11              |
  | Nyílt óceán                | 0                 |
  | A gép repülési magassága   | 0,52              |

- **CPU-n épített háló, háromszöges lekérdezés** (a fejlesztő döntése). A magasság
  lekérdezése ugyanazon a rácsháromszögön interpolál, amelyet a kártya kirajzol. Próbamérésen
  a legnagyobb eltérés 0,0022 egység. Elvetve: a bilineáris lekérdezés (0,038 eltérés) és a
  vertex shaderben végzett kiemelés (a háló normálvektorai nem frissülnének).
- **A varrat és a pólusok akkor is zártak, ha az adat hibás:** a keleti szélső oszlop a
  nyugati értékét, egy pólus minden csúcsa a sor első értékét kapja. Az egybeeső csúcsok közös
  normálvektort kapnak, különben a varraton akár 51°-os törés látszana.
- **Az árnyékok a domborzat felszínéhez igazodnak.** Erre szükség van: a kezdőpont 0,11
  magasan van, a 0,08-on lévő árnyékok ott eltűnnének a föld alatt.
- **A grafikai mérés gömbje is 512 × 256 szegmensű lesz**, hogy a mérés a valódi terhelést
  kövesse. A háromszögek száma 12 ezerről 261 ezerre nő.

## Érintett komponensek

- `src/earth/terrain.ts` (új): a csúcsok kiemelése, a normálvektorok és a magasság lekérdezése.
- `src/earth/createEarth.ts`, `createEarth()`: 512 × 256 szegmensű gömb.
- `src/earth/material.ts`, `src/earth/shaders/`: az árnyalás és a fény iránya.
- `src/scale.ts`: a legnagyobb terepmagasság konstansa.
- `src/main.ts`, `start()`: a háló a „Shaping the terrain…” szakaszban készül; a
  `createCloudShadows()` és a `createAircraftShadow()` a valódi felszínsugarat kapja.
- `src/earth/graphicsProbe.ts`, `createProbeScene()`: szegmensszám.
- `src/earth/assets.ts` és `src/shadows.ts` működése nem változik.
- Tesztek: `tests/terrain.test.ts` (új), `e2e/earth.e2e.ts`, `e2e/loading.e2e.ts`.
- Fejlesztői dokumentáció, angolul: `docs/terrain.md` (új), továbbá
  `docs/earth-surface.md`, `docs/scale.md`, `docs/shadows.md`, `docs/loading-screen.md`,
  `docs/graphics-quality.md`, `docs/architecture.md`, ahol érintett.

Új függőség nem kell.

## Interfészek és adatok

- **Terep:** bemenete a 131 841 minta. Tudja a hálót, és egy egységvektor irányában visszaadja
  a kirajzolt felszín sugarát. A lekérdezés képkockánként hívható, nem foglal memóriát, a
  bemenetét nem módosítja. Ezt használja majd a KAN-39 is.
- **Rács:** a sor északról délre, az oszlop nyugatról keletre halad. A 0. oszlop −180°, az 512. oszlop +180°. A tájolás a `latLonToVector()` és a térképek tájolásával egyezik.
- A `createEarth()` hívása nem változik: a részletes, még sima gömböt adja vissza. A
  hegyeket egy külön lépés emeli ki belőle, így a betöltőképernyő két szakasza két valódi
  művelet marad.
- A `__flightSmoke()` új mezői: a gép alatti felszín és a gép árnyékának magassága. Éles buildben nem léteznek.

## Szélső esetek és hibakezelés

- **Hibás hosszúságú `terrain.bin`:** a meglévő elutasítás marad, a „Retry” látszik.
- **Hibás számú minta a terep létrehozásakor:** hiba, amely megmondja a várt és a kapott számot.
- **Lekérdezés pontosan a póluson vagy a ±180°-on:** véges érték, a két oldal azonos.
- **Partvonal:** a part menti lejtő a vízre is átnyúlhat, de az óceán színét nem árnyalja.
- **Pólus:** ott a fény iránya nem értelmezhető, de az eredmény itt is véges szín.
- **Árnyék meredek lejtőn:** a sík árnyékot a hegy részben eltakarhatja. Becslés szerint ez
  a gépnél a szárazföld kb. 3, a felhőknél kb. 14 százalékán fordul elő. Ismert korlát.

## Elfogadási kritériumok

AC1–AC5 a jegyből származik, a pontosításokkal együtt.

- **AC1** – A 263 682 bájtos `terrain.bin` little-endian mintáiból 512 × 256 szegmensű háló
  épül, 513 × 257 csúccsal. Szintetikus rácson, ahol egyetlen minta nem 0, csak a sorának és
  oszlopának megfelelő földrajzi helyen lévő csúcs emelkedik ki. Ez igaz egy belső, egy
  északi és egy déli, egy nyugati és egy keleti félgömbi mintára is.
- **AC2** – Egy kiemelt csúcs környezetében a normálvektorok eltérnek a sima gömbétől, és
  mind egységnyi hosszúak. A varrat két szélén és egy-egy póluson belül az egybeeső csúcsok
  helye és normálvektora azonos, olyan rácsnál is, amelynek a széle vagy a pólussora nem
  egyenletes.
- **AC3** – A valódi csomaggal a 28,8° É, 84,4° K pont 0,23 és 0,25 egység közötti magasságban
  van. A 0-s minták csúcsai pontosan `RADIUS` távolságra vannak, köztük a Csendes-óceán
  (0°, 150° Ny) és az Atlanti-óceán (30° É, 40° Ny) pontja.
- **AC4** – Egyenetlen szintetikus rácson legalább 1000, a varratot és a pólusokat is érintő
  irányban a lekérdezett sugár legfeljebb 0,003 egységgel tér el a kirajzolt háló és a
  középpontból induló sugár metszéspontjától.
- **AC5** – A betöltőképernyő a háló elkészültéig és az első képkockáig látszik. A háló a
  „Shaping the terrain…” szakaszban készül. Visszatartott `terrain.bin` mellett nem indul el a
  repülés, hibás hosszúságúnál a „Retry” látszik.
- **AC6** – Sík terepen a kirajzolt kép a KAN-37 képletét adja, csatornánként legfeljebb 2/255
  eltéréssel. Szintetikus hegynél a fény felőli lejtő világosabb, a másik oldal sötétebb a sík
  felszínnél. Teljes óceán- vagy tófedettségnél a lejtő színe sem változik.
- **AC7** – A lehetséges legnagyobb rácsértéknél, vízszintes repülésben és orsóban a gép
  egyetlen pontja sem kerül a felszín alá.
- **AC8** – Egy 0,11 magas fennsík felett a gép és a felhők árnyéka 0,08 egységgel a helyi
  felszín fölött van. A valódi csomaggal a kezdőponton a gép árnyéka látszik.
- **AC9** – A csomag nélküli build sima gömbbel, `/earth/` kérés nélkül indul, mint eddig.
- **AC10** – A grafikai mérés gömbje 512 × 256 szegmensű.
- **AC11** – Az angol fejlesztői dokumentáció leírja a rács irányait, a kiemelés mértékét és
  hangolását, a lekérdezést, a varrat és a pólusok kezelését, valamint az árnyalást.

Az AC3 és az AC8 valódi csomagot használó tesztjei a KAN-37 mintájára kimaradnak, ha nincs
helyi csomag, tehát a CI-ben is. A mechanizmust a CI-ben a szintetikus rácsok ellenőrzik.

## Kézi ellenőrzés

Valódi csomaggal, 4K-ban, számítógépen és telefonon:

1. A Himalája, az Andok és az Alpok térbelinek látszik, a síkságok színe nem változott.
2. A dátumválasztón és mindkét pólus körül súrolófényben sincs rés, csík vagy fénytörés.
3. A gép és a felhők árnyéka a kezdőponton és síkságok felett ép.
4. A képkockasebesség nem érezhetően rosszabb, mint előtte.

## Graphify queries

- `graphify explain "createEarth()"`
- `graphify query "decodeTerrain createEarthLoader terrainBytes"`
- `graphify query "createAircraftShadow createCloudShadows SHADOW_CONFIG"`
- `graphify query "latLonToVector FLIGHT_ALTITUDE SHADOW_ALTITUDE"`
- `graphify explain "graphicsProbe.ts"`
