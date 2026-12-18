# KAN-23.2: Változatos felhőformák

## Cél és hatókör

A felhőcsomók továbbra is egymást részben fedő, külön eloszlatható elemekből
álljanak, de az elemek változó arányú, enyhén szabálytalan ellipszoidok
legyenek. A csomók mérete és visszafogott színe változzon. A felhők kövessék
a bolygó görbületét, és az utánpótlás a repülőtől távol jelenjen meg.

A [KAN-23 specifikáció](../KAN-23/spec.md) egyéb szabályai érvényben maradnak.
Kivétel az utánpótlás repülőpozíciótól való függetlensége és a közelben
megjelenő új felhők elfogadása: ezeket e specifikáció távolsági szabálya
felváltja. Nem cél új vezérlés, időjárási adat, folyamatos szél vagy a
repülés mechanikájának megváltoztatása.

## Érintett komponensek és megközelítések

- [CloudSystem és Cloud](../../../src/clouds.ts): csomók létrehozása,
  példányhelyek újrahasznosítása, animációk, szél és utánpótlás.
- [createCloudRenderer()](../../../src/cloud-renderer.ts): az ellipszoidok,
  példányonkénti szín és alfa, valamint a felületi geometria megjelenítése.
- [start()](../../../src/main.ts): a repülő aktuális irányának átadása az
  utánpótlás ellenőrzéséhez, és a modell és renderer összekapcsolása.
- [Felhőrendszer](../../../docs/clouds.md), a felhőtesztek és a
  [teljesítményteszt](../../../bench/cloud-performance.e2e.ts): a változás
  dokumentálása és ellenőrzése.

Lehetséges megoldás egy közös, zajjal deformált geometria példányonkénti
formával és színnel, vagy több közös geometriacsoport használata. Az első
kevesebb renderelési erőforrást igényel, a második változatosabb felületet
adhat több rajzolási költséggel. Kiinduló javaslat az első; a konkrét
megoldást és annak igazolását a megvalósítási terv rögzíti. Indokolatlanul
sok különálló mesh nem hozható létre.

## Adatok és működés

- A logikai életciklus és a geometriai/renderelési reprezentáció különüljön
  el. A csomóméret, az elemek arányai, lokális eltolása és színe a
  létrehozáskor rögzül; képkockánként ne véletlenüljön újra. A szükséges
  adatokat a szabad példányhely újrafelhasználásakor felül kell írni.
- Normál működésben a véletlenforrás továbbra sem fix seedű; injektálható
  forrás és azonos bemenetek mellett a teljes generálás, beleértve a zajt,
  az alakot, a színt és az utánpótlást, reprodukálható.
- A kezdeti 75 hat elemű csomó, köztük a repülő kezdőpontjához közeli első
  öt, megmarad. Az utánpótlás 3–8 szimulációs másodpercenként próbálkozik,
  3–6 elemes teljes csomóval és legfeljebb 450 példányhellyel.
- Az egy csomóhoz tartozó elemek színe egy előre meghatározott, alacsony
  kontrasztú palettából származik. A paletta fehér, törtfehér, világosszürke
  és enyhén kékesszürke árnyalatot is tartalmaz; a konkrét értékeket a terv
  és a tesztek rögzítik.
- A felületet térbeli, folytonos, visszafogott zaj módosítja. A deformáció
  nem változtatja az elem logikai pozícióját, eloszlási állapotát vagy
  példányhelyét. A gömbfelszínhez igazított elemek az eloszlás és megjelenés
  során is megőrzik létrehozáskori arányaikat.
- A 2–3-szoros méret összehasonlításához **B** a módosítás előtti
  felhőgenerátor 34-es seedű, 75 kezdőcsomóján mért csomóméretek mediánja.
  Egy csomó mérete a lokális érintősíkbeli befoglaló téglalap hosszabbik
  oldala, a teljes méretű elemek vetületéből, animáció és zaj nélkül mérve.
  A sík tengelyei az eredeti generátor érintő- és bitangensvektorai. A
  referenciát a módosítás előtt kell mérni és a tesztben rögzíteni. A kis,
  közepes és nagy kategória rendre `[0,75B, 1,25B)`, `[1,25B, 2B)`,
  illetve `[2B, 3B]`; a nagy csomó tehát legfeljebb háromszoros.

## Távoli utánpótlás és szélső esetek

A jelenlegi repülőpozíció az esedékes utánpótlási próbához bemenet. Egy új
csomó akkor helyezhető el, ha minden eleme középpontjának a bolygó
középpontjából mért szögtávolsága a repülő irányától legalább **0,5 radián**
a létrehozáskor. Ez az érték a „messze” konkrét, módosítható kiindulási
feltételezése. A kezdeti, repülőhöz közeli csomókra nem vonatkozik. A szél
vagy a repülő később közelebb viheti az új felhőt; ekkor az érintés
változatlanul elindíthatja az eloszlást.

Egy próbában legfeljebb 32 pozíciójelölt vizsgálható. Ha egyik sem megfelelő,
vagy nincs elegendő szabad hely a kiválasztott teljes csomóhoz, az esemény
kimarad, és a rendszer a következő rendes időpontban újrapróbálkozik. Nem
keletkezhet részleges csomó, végtelen ciklus vagy a távolsági szabályt
megkerülő alapértelmezett pozíció. Hiányzó vagy érvénytelen repülőirány és
hibás véletlenérték esetén a rendszer explicit hibát jelez a meglévő
hibakezelésen keresztül.

A Földdel való metszést a nagyobb elemek teljes, zajjal módosított felülete
alapján kell elkerülni. Ha a jelenlegi magasság ehhez nem elég, a megjelenési
magasság emelhető; a szél közben az egyes elemek magassága állandó marad.
A láthatósági határolótest a legnagyobb új felhőt is foglalja magában.

## Elfogadási kritériumok

Az alábbiakban a seedelt minták pontos bemenetét és a szükséges geometriai,
képi és teljesítménytesztek mérési módszerét a terv rögzíti.

1. **AC1 – Kezdő kapacitás:** a rendszer 75 hat elemű csomóval indul; az
   első öt a repülő kezdőpontja közelében marad, és a példányhelyek száma
   kezdetben és a teljes életciklus során pontosan 450.
2. **AC2 – Ellipszoidok:** a rögzített seedű kezdő- és utánpótlási mintában
   mindhárom tengelyméret pozitív; több elem tengelyarányai eltérnek
   egymástól, és legalább egy elem nem gömb. A teljes méretű példányok
   mátrixai ezeket az arányokat tükrözik.
3. **AC3 – Szabálytalan, összefüggő csomó:** a rögzített minták elemei
   nem azonos lokális eltolásúak, és a középpontjukat összekötő egyenes
   mentén ténylegesen átfedő elemek kapcsolati gráfja csomónként összefüggő.
   A részleges átfedés valós WebGL-képen is látható.
4. **AC4 – Csomóméret:** a rögzített, legalább 75 csomós generálási minta
   mindhárom definiált méretkategóriából tartalmaz csomót; a nagy kategória
   mérete a módosítás előtti B referencia 2–3-szorosa. A csomóméretek
   természetes arányait a lokális eltolások és elemméretek együttes
   méretezése őrzi meg.
5. **AC5 – Színek:** a seedelt mintában legalább két csomó színe eltér; az
   összes szín az előre rögzített palettából származik, a négy kért
   árnyalatcsoport szerepel a palettában, és egy csomón belül az elemek
   színei harmonizálnak. A szín az adott példány életciklusa során állandó,
   újrahasznosításkor megújulhat; a tényleges WebGL-szín is ellenőrizhető.
6. **AC6 – Felületi zaj:** a rögzített geometrián legalább egy csúcs
   elmozdul az alapfelülethez képest, az elmozdulás egyetlen csúcsnál sem
   haladja meg az alapfelület helyi sugarának 10%-át. A normálisok végesek,
   és a módosított körvonal valós WebGL-képen megkülönböztethető az
   alapgeometriától.
7. **AC7 – Gömbfelszín és magasság:** az elemek lokális fel-tengelye a
   logikai pozíció radiális irányához igazodik; a renderelt középpont iránya
   egyezik a logikai pozícióval. Kezdeti és új csomóknál, pólusok közelében,
   továbbá animáció és szél alatt egyik deformált felületi pont sem kerül a
   bolygó belsejébe; a szél az egyes elemek magasságát nem változtatja.
8. **AC8 – Távoli utánpótlás:** sikeres próbánál az új csomó minden elemének
   középpontja legalább 0,5 radiánra van a próbakor megadott repülőiránytól.
   Azonos véletlensorozat mellett a repülő helyének megváltozása módosíthatja
   az elfogadott helyet. A később közel kerülő felhő rendesen érinthető.
9. **AC9 – Sikertelen próbák:** ha nincs elegendő szabad hely, vagy a 32
   jelölt egyike sem megfelelő, nem jön létre csomó és a következő próbáig
   nem történik újabb kísérlet. A helyek csak teljes eloszlás után szabadok;
   siker esetén a csomó valamennyi eleme ilyen helyet használ.
10. **AC10 – Életciklus és szél:** az egyes elemek továbbra is a 0,012
    radiános szabály szerint külön érinthetők, két fázisban 2,5 másodperc
    alatt oszlanak el, ismételt érintésre nem indulnak újra, és egy
    másodperc alatt jelennek meg. A KAN-23 szélidőzítése, közös forgatása,
    a szél alatti utánpótlás és az időalapú működés változatlan.
11. **AC11 – Reprodukálhatóság:** azonos kezdeti állapot, seed, repülési
    pozíciótörténet és szimulációs idő mellett a csomók alakja, helye,
    színe, zaja és életciklusa azonos; eltérő seedű rögzített minták
    legalább az alakban vagy színben különböznek. Normál módban a forrás nem
    fix seedű.
12. **AC12 – Erőforrások és hibák:** ismételt eloszlás és utánpótlás mellett
    a példánypufferek és renderelési erőforrások száma korlátos, a szabad
    helyek újrahasznosulnak, és a példányszám nem haladja meg a 450-et.
    Érvénytelen repülőirány vagy randomérték látható hibát okoz, nem csendes
    visszaesést.
13. **AC13 – Teljesítmény:** a módosítás előtti és utáni teljes alkalmazást
    azonos gépen, böngészővel, kamerával, viewporttal, repülési forgatókönyvvel
    és 450 kezdeti elemmel kell mérni; az új formák és animációk aktívak. A
    dokumentált KAN-23 módszer szerinti három teljes képkockaidő-p95 mediánja
    legfeljebb 10%-kal romolhat. Az alap- és jelöltmérést azonos feltételekkel,
    külön friss futásokban kell rögzíteni; 10% feletti relatív szóródás vagy
    érvénytelen mérés esetén a kritérium nem igazolt. Az eltérő forma miatt
    a két változat látható felhőgeometriája szükségszerűen eltérhet.
14. **AC14 – Tesztek és dokumentáció:** az érintett meglévő és új automatizált
    tesztek, a böngészős megjelenítési és repülési teszt sikeres; a
    [fejlesztői dokumentáció](../../../docs/clouds.md) leírja az alak- és
    színgenerálást, a távolsági szabályt és a teljesítménymérést.

## Graphify queries

```bash
graphify query "CloudSystem populateCluster respawn Cloud random"
graphify query "createCloudRenderer Cloud InstancedMesh update"
graphify query "start flight position CloudSystem update dissipate"
graphify query "cloud-performance.e2e.ts cloud-benchmark.mjs"
```
