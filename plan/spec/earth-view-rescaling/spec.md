# Earth View Rescaling: a Föld nézetéhez igazított arányok

## Cél

A játékos magasabbról, tisztán felismerhető kontinensek felett repüljön. A kamera, a
sebesség, a gép magassága, a felhők, az árnyékok, a csík és a füst egymáshoz és a Földhöz is
illeszkedjen.

Előzmények: KAN-24 (a mostani arányok), KAN-37 (a térképekből rajzolt Föld).

## Miért pixeles most a Föld?

A kamera 1,6 egység magasról a 4K térképnek is csak kb. 80 képpontját látja a kép
magasságában. A méretek átírása ezen nem segít, csak a távolabbi kamera:

| Kamera | Látható földív (magasság) | Egy térképpont 1080p-n: 4K / 2K / 1K |
| ------ | ------------------------- | ------------------------------------ |
| 1,6    | 7°                        | 13,5 / 27 / 54 képernyőpont          |
| 4,8    | 22°                       | 4,5 / 9 / 18 képernyőpont            |

A kép így háromszor részletesebb, de közelről nézve 4K-ban is kissé lágy marad, 1K-ban pedig
láthatóan pixeles. Ezen csak nagyobb (8K) térképcsomag segítene.

## Kizárások

- A partok külön simítása és a 8K térképcsomag (a fejlesztő döntése).
- A Föld sugara és a gépmodell alakja.
- Domborzat (KAN-38) és animált víz (KAN-40).
- Állítható kameramagasság vagy nagyítás.
- A felhők rajzolatának és számának módosítása.

## Döntések

- **Kamera: 4,8 egység** (a fejlesztő döntése). A 3,2-es közelebbi kamera kipróbálva
  lágyabb Földet adott, ezért nem a kamera jön közelebb, hanem a gép lesz nagyobb.
- **A gép kétszer akkora** (a fejlesztő döntése): scale értéke 0,2 helyett 0,4. A képen
  1080p-n kb. 133 képpont széles, a mostani kb. 190 helyett. A hurok, a csík szélessége és a
  füst méretei vele együtt duplázódnak.
- **A felhők a géppel egy magasságban vannak** (a fejlesztő döntése), mindkettő 0,52-n. A
  gép belerepül a felhőbe: a felhő lapja a gép alsó részét takarja, a felsőt nem.
- **Sebesség: a korábbi 43%-a** (a fejlesztő döntése; az első, harmadnyi érték lassú volt). A Föld megkerülése utazósebességgel
  70 másodperc helyett kb. 2 perc 40 másodperc. A kijelzett 160, 240 és 400 km/h nem változik.
- **A fordulás is ugyanennyivel lassabb**, így a kanyar íve a Földön ugyanakkora marad, és a gép
  nem pörög helyben. Egy teljes kör kb. 10 másodperc. A bedőlés szöge nem változik, ezért
  függetlenedik a fordulás sebességétől.
- **A felhők 2,5-szer nagyobbak**, a számuk marad. A kamera jóval nagyobb területet lát;
  mostani mérettel a felhőzet nagyon megritkulna, több felhő pedig lassítaná a rajzolást.
- **A közös magasság 0,52**, mert a kétszer akkora géphez kétszer akkora magasság illik. A
  gép és a felhők árnyéka is kb. 0,3 egységgel tolódik el, a gépé háromnegyed fesztávnyira.
- **Széles képernyőn a látómező szűkül.** 16:9-nél szélesebb ablakban a vízszintes látómező
  a 16:9-es értéken marad. Így 21:9-en sem látszik ki az űr a sarkokban, és a felhők sem
  jelennek meg vagy tűnnek el a kép szélén. A felhők területe ezért véges maradhat.
- **A csík tovább él**, különben a lassabb gép mögött a felénél is rövidebb lenne.
- **A füst élettartama marad**, a méretei és a köze a géppel duplázódnak.

## Értékek

`RADIUS = 10` mellett. A távolságok továbbra is `RADIUS × arány` alakúak.

| Méret                                | Most          | Új            |
| ------------------------------------ | ------------- | ------------- |
| Kamera a felszín felett              | 1,6           | 4,8           |
| Felhők a felszín felett (`ALTITUDE`) | 0,07          | 0,52          |
| Gép a felszín felett                 | 0,11          | 0,52          |
| Árnyékok a felszín felett            | 0,08          | 0,08          |
| Felhő szélessége                     | 0,198–0,396   | 0,495–0,99    |
| Felhő magassága (a lap másik oldala) | 0,162–0,414   | 0,405–1,035   |
| Csoport szórása (alapérték)          | 0,2           | 0,5           |
| Legkisebb köz a csoportban           | 0,0225        | 0,05625       |
| Meglökött felhő sebessége (egység/s) | 0,5           | 0,3           |
| Csík félszélessége, eleje / vége     | 0,002 / 0,007 | 0,006 / 0,021 |
| Gép scale értéke                     | 0,2           | 0,4           |
| Hurok sugara                         | 0,15          | 0,3           |
| Füstpamacs mérete, eleje / vége      | 0,1 / 0,3     | 0,2 / 0,6     |
| Füst köze / érintési távolsága       | 0,03 / 0,09   | 0,06 / 0,18   |
| Érintett pamacs sebessége (egység/s) | 0,25          | 0,5           |

| Szög, sebesség, idő               | Most               | Új                    |
| --------------------------------- | ------------------ | --------------------- |
| Sebességszintek (rad/s)           | 0,06 / 0,09 / 0,15 | 0,026 / 0,039 / 0,065 |
| Teljes fordulás (rad/s)           | 1,4                | 0,61                  |
| Legnagyobb bedőlés (rad)          | 0,448              | 0,448                 |
| Felhők sodródása (rad/s)          | 0,005              | 0,0017                |
| Eloszlatás szögtávolsága (rad)    | 0,012              | 0,03                  |
| `REGION_ENTRY` (rad)              | 0,25–0,29          | 0,67–0,73             |
| `REGION_EXIT` (rad)               | 0,33               | 0,79                  |
| Csík élettartama, mintavétele (s) | 0,9 / 0,025        | 2,7 / 0,0375          |
| Csík mintáinak száma              | 40                 | 80                    |

A 16:9-es kép sarka a felszínen 0,485 radiánra van. Egy csoport a felhőivel legfeljebb kb.
0,13, az árnyékaival kb. 0,16 radiánt nyúlik ki, ezért a 0,67-nél belépő csoport még az
árnyékával együtt is a képen kívül van.

## Érintett komponensek

- `src/scale.ts`: az új arányok; ide kerül az árnyékok magassága és a felhők lökése is.
- `src/flight.ts`: sebességszintek, `turnRate()`, `advanceFlight()`, `updateBank()`,
  `dissipateClouds()` lökési sebessége.
- `src/clouds.ts`, `createClouds()`: `REGION_ENTRY`, `REGION_EXIT`, sodródás.
- `src/shadows.ts`: `SHADOW_CONFIG.surfaceOffset` a `scale.ts`-ből. A
  `createCloudShadows()` és a `createAircraftShadow()` logikája nem változik.
- `src/trail.ts`, `createTrails()`: élettartam, mintavétel, szélesség.
- `src/main.ts`, `start()`: a látómező induláskor és átméretezéskor.
- `src/camera.ts` (új): a függőleges látómező kiszámítása a képarányból.
- `src/earth/graphicsProbe.ts`, `createProbeScene()`: ugyanez a látómező, hogy a mérés a
  valódi nézetet kövesse. A `CAMERA_ALTITUDE` változását már most is átveszi.
- `src/plane.ts`, `src/smoke.ts`, `src/maneuvers.ts`: a kódjuk nem változik, az új
  méreteket a `scale.ts`-ből veszik át.
- `src/speed.ts`, `src/controls/`: nem változik.
- Tesztek: `tests/scale.test.ts`, `tests/clouds.test.ts`, `tests/aircraft.test.ts`,
  `tests/trail.test.ts`, `tests/flight.test.ts`, `e2e/scale.e2e.ts`,
  `e2e/mobile-controls.e2e.ts`, és ahol a régi szám szerepel.
- Fejlesztői dokumentáció, angolul: `docs/scale.md`, `docs/aircraft.md`,
  `docs/clouds.md`, `docs/shadows.md`, `docs/architecture.md`, `docs/graphics-quality.md`,
  `docs/earth-surface.md`, ahol érintett.

Új függőség és adatmentés nincs.

## Interfészek

- A látómező függvénye tiszta: bemenete a szélesség és a magasság aránya, eredménye a
  függőleges látómező fokban. 16:9-ig 42, efölött annyi, hogy a vízszintes szög ne nőjön.
- A `__flightSmoke()` megkapja a kamera látómezejét (`cameraFov`).
- A meglévő exportált függvények hívási módja nem változik.

## Szélső esetek

- **Álló telefon:** a függőleges látómező 42 fok marad, oldalt kevesebb látszik.
- **Átméretezés 21:9-re és vissza:** a látómező azonnal követi az ablakot.
- **Hurok és orsó:** a gép egyetlen pontja sem kerül a felszín alá, és a hurok teteje is
  messze marad a kamerától.
- **Gép a felhőben:** a felhő eleje vagy hátulja a gépen átvágva látszhat, mert a felhő sík
  lap. Ha a gép a felhő közepéhez ér (0,03 radián), a felhő oszlani kezd. Ennél távolabb a
  gép belelóghat egy nagy felhő szélébe anélkül, hogy meglökné.
- **Dőlt gép a felhőben:** az egyik szárny a felhő fölött, a másik alatta van.
- **Hurok lassabb haladásnál:** felülnézetből a gép a hurok tetején rövid ideig hátrafelé
  mozog, mint egy valódi huroknál. Ez várt viselkedés.
- **Füst és teljes kör:** egy kör kb. 10 másodperc, a füst 6 másodpercig él, ezért körözve a
  gép már nem éri el a saját füstjét, csak hurokban.
- **Füst saját magával:** a gép a hurok végén nem fújja szét az 1 másodpercnél fiatalabb
  pamacsokat, ahogy eddig sem.

## Elfogadási kritériumok

Nézet:

- **AC1** – A kamera célmagassága 4,8, a Föld sugara 10, a gépmodell scale értéke 0,4.
  1920 × 1080-as ablakban a gép fesztávja a képen 125 és 140 képpont közé esik.
- **AC2** – 1920 × 1080-as ablakban a képernyő közepén a 4K térkép egy képpontja legfeljebb
  4,6 képernyőpont.
- **AC3** – A látómező 9:19,5, 4:3 és 16:9 képaránynál 42 fok. 21:9 és 32:9 esetén a
  vízszintes szög megegyezik a 16:9-essel. A játék átméretezéskor is ezt használja.
- **AC4** – 16:9-es és 21:9-es ablakban a kép mind a négy sarkában a Föld látszik.

Repülés:

- **AC5** – A sebességszintek 0,026, 0,039 és 0,065 rad/s. A kijelző 160, 240 és 400 km/h-t
  mutat. Utazósebességgel egy teljes kör 155 és 170 másodperc közé esik.
- **AC6** – A teljes fordulás 0,61 rad/s, a bedőlés 0,448 radiánhoz tart. Utazósebességnél a
  kanyar sugara a Földön a mostanitól legfeljebb 5%-kal tér el.
- **AC7** – A gép és a felhők egyaránt 0,52 egységre vannak a felszíntől. Hurok, orsó és
  átfordulás közben a gép egyetlen pontja sem kerül a felszín alá. A hurok sugara 0,3, az
  ideje 2,2 másodperc marad.

Felhők és árnyékok:

- **AC8** – 240 felhő van. A méretük az Értékek táblázat határai közé esik, és legfeljebb
  0,675 egységre vannak a csoportjuk közepétől.
- **AC9** – Az új és az áthelyezett csoportok 0,67–0,73 radiánra lépnek be, 0,79-nél
  távoznak. 16:9-es képen a belépő csoport egyetlen felhője és felhőárnyéka sem látszik.
- **AC10** – A gép 0,029 radiánról meglöki a felhőt, 0,031 radiánról nem. A meglökött felhő
  0,3 egység/s sebességgel indul, elhalványul és eltűnik; 23 eltűnt felhő után új csoport jön.
- **AC11** – Az árnyékok 0,08 egységre vannak a felszíntől, az érték a `scale.ts`-ből jön.
  Vízszintes repülésben a gép árnyéka 0,3 egységgel (± 0,02) tolódik el.
- **AC17** – A felhő közepén, vízszintesen repülő gép felső része a felhő fölött látszik: a
  törzs és a szárny felhő fölötti képpontjain a felhő nem változtat, az alatta lévőkön igen.

Csík és füst:

- **AC12** – A csík a szárnyvégeken kezdődik, 0,006-ról 0,021-re szélesedik, és 2,7
  másodpercig él. Utazósebességnél legalább 0,95 egység hosszú.
- **AC13** – A pamacsok 0,2-ről 0,6-ra nőnek, a közük 0,06, a gép 0,18-nál közelebb érinti
  őket, és 6 másodpercig élnek. A leggyorsabb, folyamatosan hurkoló gép pamacsai is
  beleférnek a 480-as készletbe.

Egész játék:

- **AC14** – A rajzolási hívások száma nem nő. A meglévő, memóriafoglalást vizsgáló tesztek
  zöldek.
- **AC15** – A grafikai mérés ugyanazt a kameramagasságot és látómezőt használja, mint a
  játék.
- **AC16** – Az angol fejlesztői dokumentáció az új értékeket, a képaránykorlátot és a
  térképfelbontás és a kameramagasság összefüggését írja le.

## Kézi ellenőrzés

Valódi csomaggal, 4K-ban, 16:9-es és 21:9-es ablakban, valamint telefonon:

1. A kontinensek és a tavak felismerhetők, a gép jól látszik.
2. A sebesség és a kanyarodás kényelmes, a kamera simán követ.
3. A felhők nem jelennek meg és nem tűnnek el a képen belül, és nagyjából olyan felhős a
   kép, mint most.
4. A gép és a felhők árnyéka elválik tőlük, kanyarban és hurokban is.

A sebesség, a fordulás és a felhőméret egy-egy konstans, a próba után könnyen hangolható.

## Graphify queries

- `graphify query "scale RADIUS camera altitude plane size clouds shadows speed"`
- `graphify explain "CAMERA_ALTITUDE"`
- `graphify query "SHADOW_CONFIG surfaceOffset calculateShadowOffset CloudShadowSystem"`
- `graphify explain "graphicsProbe.ts"`
- `graphify query "turnRate advanceFlight updateBank dissipateClouds"`
