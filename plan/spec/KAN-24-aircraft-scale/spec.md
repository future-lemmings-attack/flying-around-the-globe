# KAN-24: A repülőgép és a Föld méretaránya

## Cél

A repülőgép fele akkora lesz, a Föld sugara nem változik. A kamera, a repülési
magasság, a felhők, a csíkok, a füst és a hurok vele együtt méreteződik. A gép
a képernyőn ugyanakkorának látszik, a Föld viszont nagyobbnak hat. Az
irányítás és a szögsebesség nem változik.

## Kizárások

- A Föld sugarának módosítása, a Föld részletesebb kirajzolása (külön story).
- Teljesen valósághű méretarány.
- A gépmodell alakjának és arányainak módosítása.
- A repülés, a fordulás és a felhősodródás szögsebességének módosítása.
- A `dissipateClouds()` algoritmusának módosítása; csak a neki átadott
  szögtávolság változik.

## Döntések

- **A 0,2-es scale a mérvadó.** A jegy 1:64-es és 1:80-as aránya a KAN-26
  előtti modellből számolt. A mostani modell 1,01 × 0,96 egység, ezért 0,2-es
  scale mellett a szárnyfesztáv kb. 1:50, a törzshossz kb. 1:52.
- **Az eloszlatás szögtávolsága 0,012 rad.** Ez a jegyben szereplő érték. A
  kódban most 0,025 rad van; a csökkentés arányos a géppel és a felhőkkel.
- **A füst és a hurok is feleződik**, bár a jegy nem említi. Különben a géphez
  képest kétszer akkorának látszanának.
- **A felhők elhelyezése is feleződik.** Ez eltér a jegy „változatlan
  szögkoordináták” megkötésétől. Az 1,6-os kamera kb. negyedakkora felszínt
  lát, ezért változatlan elhelyezéssel gyakran egy felhő sem lenne a képen. A
  felhők száma, a kiosztás módja és a véletlen sorozat nem változik.
- **Központi fájl:** az új `src/scale.ts`. Elvetett lehetőségek: konstansok a
  `main.ts`-ben (indulási mellékhatásai miatt nehezen tesztelhető) és
  modulonkénti konstansok (nem központi).

## Érintett komponensek

| Komponens                            | Változás                                                     |
| ------------------------------------ | ------------------------------------------------------------ |
| `src/scale.ts` (új)                  | `RADIUS`, az arányok és a belőlük számolt méretek            |
| `src/main.ts`, `start()`             | gép, kamera, célpont, felhőmagasság, eloszlatás konstansból  |
| `src/plane.ts`, `createPlane()`      | a modell scale értéke; ebből következnek a csík kezdőpontjai |
| `src/clouds.ts`, `createClouds()`    | felhőméret, csoportszórás, legkisebb köz, `REGION_*`         |
| `src/trail.ts`, `createTrails()`     | a csík szélessége                                            |
| `src/smoke.ts`, `createSmoke()`      | pamacsméret, köz, érintési távolság, sodródás, készlet       |
| `src/maneuvers.ts`                   | `LOOP_RADIUS`                                                |
| `src/flight.ts`, `dissipateClouds()` | nem változik                                                 |
| `docs/aircraft.md`, `docs/clouds.md` | az új értékek                                                |
| `docs/scale.md` (új)                 | arányok, összefüggések, hangolás, kézi ellenőrzés            |

A jegyben szereplő `makePlane()` helyett ma a `createPlane()` létezik. Hajtómű
mögötti csík nincs: a két csík a szárnyvégekről indul, a farokból a füst jön.

## Értékek

A `src/scale.ts` minden távolságot `RADIUS × arány` alakban ad meg. A táblázat
az eredményt mutatja `RADIUS = 10` mellett.

| Méret                                | Most          | Új            | Új / RADIUS     |
| ------------------------------------ | ------------- | ------------- | --------------- |
| Gép scale értéke                     | 0,4           | 0,2           | 0,02            |
| Szárnyfesztáv (következmény)         | 0,404         | 0,202         | kb. 1:50        |
| Törzshossz (következmény)            | 0,384         | 0,192         | kb. 1:52        |
| Kamera a felszín felett              | 3,2           | 1,6           | 0,16            |
| Felhők magassága (`ALTITUDE`)        | 0,14          | 0,07          | 0,007           |
| Gép a felhők felett                  | 0,08          | 0,04          | 0,004           |
| Gép a felszín felett (összesen)      | 0,22          | 0,11          | 0,011           |
| Felhő szélessége                     | 0,40–0,79     | 0,20–0,40     | 0,020–0,040     |
| Felhő magassága (a lap másik oldala) | 0,32–0,83     | 0,16–0,41     | 0,016–0,041     |
| Csoport szórása (alapérték)          | 0,4           | 0,2           | 0,02            |
| Legkisebb köz a csoportban           | 0,045         | 0,0225        | 0,00225         |
| Csík félszélessége, eleje és vége    | 0,004 / 0,014 | 0,002 / 0,007 | 0,0002 / 0,0007 |
| Hurok sugara                         | 0,3           | 0,15          | 0,015           |
| Füstpamacs mérete, kezdő és végső    | 0,2 / 0,6     | 0,1 / 0,3     | 0,01 / 0,03     |
| Füstpamacsok köze                    | 0,06          | 0,03          | 0,003           |
| Füst érintési távolsága              | 0,18          | 0,09          | 0,009           |
| Füst szétsodródása (egység/s)        | 0,5           | 0,25          | 0,025           |

Szögek és darabszámok, amelyek nem függnek a `RADIUS` értékétől:

| Érték                    | Most         | Új            |
| ------------------------ | ------------ | ------------- |
| Eloszlatás szögtávolsága | 0,025 rad    | 0,012 rad     |
| `REGION_ENTRY`           | 0,5–0,58 rad | 0,25–0,29 rad |
| `REGION_EXIT`            | 0,66 rad     | 0,33 rad      |
| `MAX_PUFFS`              | 240          | 480           |

A gép és a kamera távolsága 2,98-ról 1,49-re, pontosan a felére csökken, ezért
a gép látszó mérete nem változik.

## Interfészek

- A `src/scale.ts` csak névvel ellátott, megjegyzéssel ellátott konstansokat
  exportál, mellékhatás és Three.js-függőség nélkül.
- A `createClouds()`, `createTrails()`, `createSmoke()`, `createPlane()` és
  `dissipateClouds()` szignatúrája nem változik.
- A scale továbbra is a `plane.model` csoporton van, nem a `plane.group`-on,
  mert a manőverek eltolása nem méreteződhet a modellel. A jegy
  „`group.scale` ≈ 0,2” feltétele ezért a `model.scale`-re vonatkozik.
- Adatmentés és felhasználói beállítás nincs, migráció nem kell.

## Szélső esetek

- **Teljes füstkészlet:** a fele akkora köz kétszer annyi pamacsot jelent. A
  480-as készlet a leggyorsabb repülés és folyamatos hurok mellett is elég
  6 másodpercre, így a régi pamacsok nem tűnnek el idő előtt.
- **Széles képernyő:** 16:9-es és 21:9-es képen a `REGION_ENTRY` a képernyőn
  kívül marad. 32:9-es képen a sarok a sáv belső széle elé kerülhet; ott a
  mostani kamerával is látszik a terület széle.
- **Hurok:** a gép a tetején sem éri el a kamerát, és alul sem megy a felszín
  alá.
- **Átfordulás és orsó:** az oldalára fordult gép szárnyvége (0,101) nem ér a
  felszínbe (0,11).
- **Meglökött felhő:** a lökés sebessége a `dissipateClouds()`-ban változatlan,
  ezért a felhő a képernyőn a mostaninál gyorsabban sodródik el.

## Elfogadási kritériumok

Repülőgép és konstansok:

- **AC1** A `RADIUS` értéke 10.
- **AC2** A `createPlane()` modelljének scale értéke mindhárom tengelyen 0,2.
- **AC3** A modell befoglaló mérete alapján a szárnyfesztáv a `RADIUS`
  1/50-e, a törzshossz a `RADIUS` 1/52-e, legfeljebb 3% eltéréssel.
- **AC4** Az „Értékek” első táblázatának minden alapmérete a `src/scale.ts`-ből
  jön, `RADIUS`-szal szorzott arányként. Az érintett modulokban nem marad
  ezekből szám szerinti másolat.

Kamera és magasság:

- **AC5** A kamera célmagassága 1,6, a gép távolsága tőle 1,49 egység. A gép
  látszó szögmérete a mostanitól legfeljebb 2%-kal tér el.
- **AC6** A gép 0,11, a felhők 0,07 egységgel vannak a felszín felett.
- **AC7** Hurok közben a gép közepe legalább 1 egységre marad a kamera
  célhelyétől, és egyetlen pontja sem kerül a felszín alá. Ez átfordulás és
  orsó közben is igaz.
- **AC8** A sebességszintek (0,06, 0,09 és 0,15 rad/s), a fordulás és a
  bedőlés értékei változatlanok; a meglévő irányítási tesztek módosítás nélkül
  sikeresek.
- **AC9** A kamera ugyanazzal a simítással követi a gépet, mint most, és nem
  ugrik (kézi ellenőrzés).

Felhők:

- **AC10** Minden felhő szélessége 0,198 és 0,396, magassága 0,162 és 0,414
  egység között van.
- **AC11** Az induló elrendezés felhőszáma ugyanannyi, mint most (240), és
  minden felhő legfeljebb 0,27 egységre van a csoportja közepétől.
- **AC12** A pótolt és áthelyezett csoportok közepe a kép közepétől 0,25–0,29
  radiánra jelenik meg; a 0,33 radiánon túl került csoport áthelyeződik.
- **AC13** A játék 0,012 radiánt ad át a `dissipateClouds()`-nak. Ekkora
  értékkel a 0,011 radiánra lévő felhő meglökődik, a 0,013 radiánra lévő nem.
- **AC14** Az elhalványulás, a törlés és a 23 törölt felhő utáni pótlás
  változatlanul működik.

Csík, füst és hurok:

- **AC15** A csíkok eleje minden képkockában a két szárnyvégen van, a félszélességük
  0,002-ről 0,007-re nő.
- **AC16** A füst a gép farkából indul, a pamacsok köze 0,03, a méretük 0,1-ről
  0,3-ra nő. A gép 0,09 egységnél közelebb kerülve fújja szét őket.
- **AC17** 0,15 rad/s sebességnél, folyamatos hurok mellett az élő pamacsok
  száma nem éri el a 480-at, és minden érintetlen pamacs kitölti a 6 s-ot.
- **AC18** A hurok sugara 0,15, az időtartama változatlan.

Teljesítmény, tesztek, dokumentáció:

- **AC19** A gép továbbra is három, a két csík együtt egy, a füst egy rajzolási
  hívás, a felhők száma nem nő. A képkockánkénti frissítés nem hoz létre új
  Three.js objektumot ott, ahol ezt ma teszt védi.
- **AC20** A teljes tesztkészlet, a lint és a formátumellenőrzés sikeres. A
  régi méreteket rögzítő tesztek az új értékekre frissülnek.
- **AC21** A `docs/scale.md` leírja az arányokat, az összefüggéseiket, a
  hangolást és a kézi ellenőrzés lépéseit; a `docs/aircraft.md` és a
  `docs/clouds.md` az új értékeket tartalmazza.

## Kézi ellenőrzés

`npm run dev` után, a változtatás előtti változattal összehasonlítva:

1. A gép ugyanakkorának látszik, a Föld nagyobbnak hat (AC5).
2. A gép a felhők szintje körül repül, a felhők mérete illik hozzá, és a kép
   nagyjából ugyanolyan felhős (AC6, AC10, AC12).
3. A W, A, S és D ugyanúgy irányít, a kamera simán követ (AC8, AC9).
4. A csíkok a szárnyvégekhez, a füst a farokhoz illeszkedik, kanyarban, hasra
   fordulva és hurok közben is (AC15, AC16, AC18).
5. A felhők akkor oszlanak szét, amikor a gép láthatóan eléri őket (AC13).
6. Bekapcsolt füsttel a böngésző Performance panelje szerint a képkockasebesség
   nem rosszabb, mint a változtatás előtt (AC19).

## Graphify-lekérdezések

- `graphify query "plane altitude camera cloud trail"`
- `graphify explain "createPlane()"`
- `graphify explain "createClouds()"`
- `graphify explain "dissipateClouds()"`
- `graphify explain "createTrails()"`
