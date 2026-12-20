# KAN-26: Repülőgép-irányítás, manőverek és új megjelenés

## Cél

A repülőgép élethű, légcsavaros műrepülőgép lesz, három sebességszinttel.
Hasra tud fordulni, hurkot és orsót hajt végre, közben is irányítható, és
kapcsolható rózsaszín füstöt húz. A sebességet HUD elem mutatja. Minden mozgás
sima, a renderelési többletköltség kicsi és felülről korlátos.

## Kizárások

- Szélhatás és a szél okozta bedöntés.
- Külső 3D modell (GLB, OBJ stb.) és új képfájl. A festést és a tükröződést a
  kód állítja elő. A referenciakép sem kerül a projektbe.
- Kondenzcsík és utánégető láng: légcsavaros gépnek nincs.
- Valós fizikai sebességszimuláció, új kamerakezelés, érintőképernyős
  vezérlés.

## Döntések

- **Bedőlés:** a kanyarodáskor meglévő finom bedőlés megmarad, új nem készül.
- **Nincs automatikus körözés:** lenyomott gomb nélkül a gép egyenesen
  repül. A `turnRate()` 0,4-es alapértéke megszűnik.
- **Csak a látvány forog:** az átfordulás és a manőver a gép modelljére hat.
  A `Flight` pozícióját, irányát és a kamerát nem módosítja.
- **Manőver közben minden irányítás működik:** kormányzás, sebesség, F és G.
  Egyedül újabb manőver nem indítható, az ekkor lenyomott E elvész.
- **Három sebességszint:** S a lassú, gomb nélkül a közepes, W a gyors felé
  közelít. A közelítés exponenciális, ezért lágy és képkockafüggetlen. A
  fordulás szögsebessége ugyanígy, lágyan áll be.
- **W és S együtt** kioltja egymást: a sebesség a közepes felé tart.
- **F átfordulás közben** megfordítja az animációt, ugrás nélkül.
- **E átfordulás közben** elindítja a manővert, az átfordulás közben
  befejeződik.
- **Modell:** kódból épített, sima felületű geometria. A test, az átlátszó
  kabintető és a légcsavar egy-egy rajzolási hívás.
- **Festés:** kóddal előállított textúra (`DataTexture`), mert az íves
  csíkokhoz a lapszínezés durva lenne. A fényes lakk és a króm egy szintén
  generált égboltot tükröz.
- **Füst:** saját, fix méretű `InstancedMesh`, egy rajzolási hívás. A
  felhőrendszer nem változik.
- **Referencia:** sárga–sötétkék–fehér, háromlapátos, fix futóműves
  műrepülőgép, de egyenes szárnyvégekkel és pilóta nélkül. Ez váltja a korábbi vadászgépeket.
- **Két csík, egy rajzolási hívás:** csak a szárnyvégekről indul.
- **A csíkok és a füst a látható géptől indulnak**, ezért a hurkot és az orsót
  is kirajzolják.

## Kiinduló értékek

Névvel ellátott konstansok, kipróbálás után hangolhatók.

| Érték                       | Kiindulás                          |
| --------------------------- | ---------------------------------- |
| Lassú / közepes / gyors     | 0,06 / 0,09 / 0,15 rad/s           |
| Kijelzett sebesség          | 160 / 240 / 400 km/h               |
| Sebesség beállása           | 1,5 1/s (kb. 2 s alatt 95%)        |
| Fordulás beállása           | 6 1/s (kb. 0,5 s alatt 95%)        |
| Átfordulás                  | 0,5 s                              |
| Hurok / orsó                | 2,2 s / 1,4 s                      |
| Szárnyvégi csík élettartama | 0,9 s                              |
| Füstpamacs élettartama      | 6 s, érintés után legfeljebb 0,6 s |
| Füstpamacsok maximuma       | 240                                |

A 6 másodperces füst szándékos: egy teljes kör kb. 4,5 s, ennél rövidebb
élettartamnál a gép nem érné el a saját füstjét.

## Érintett komponensek

- `src/flight.ts`: `Controls`, `Flight`, `createFlight()`, `turnRate()`,
  `advanceFlight()`, új sebességlogika. Az `updateBank()` képlete és a
  `dissipateClouds()` változatlan.
- Új `src/maneuvers.ts`: átfordulás és manőverek állapota, Three.js-jelenet
  nélkül tesztelhetően.
- Új `src/plane.ts`: a `makePlane()` helyét veszi át; modell, kabintető,
  légcsavar.
- Új `src/livery.ts`: a festés, a fényesség és az égbolt generált textúrái.
- Új `src/smoke.ts`: füstpamacsok.
- Új `src/speed.ts`: km/h átszámítás és HUD frissítése.
- `src/trail.ts`: rövidebb élettartam, kevesebb képkockánkénti foglalás.
- `src/main.ts`: billentyűk és animációs ciklus.
- `index.html`, `src/style.css`: `#speed` elem.
- `tests/`, `e2e/smoke.e2e.ts`, új `docs/aircraft.md`.

## Interfészek

```ts
// src/flight.ts
export const MIN_SPEED = 0.06;
export const CRUISE_SPEED = 0.09;
export const MAX_SPEED = 0.15;

export interface Controls {
  accelerate: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
}

export interface Flight {
  position: Vector3;
  heading: Vector3;
  speed: number; // rad/s
  turn: number; // a fordulás pillanatnyi szögsebessége, rad/s
}
```

Az `advanceFlight()` a `flight.speed` értékkel halad, a külön `speed`
paramétere megszűnik. A `forward` mező mindenhonnan eltűnik.

| Billentyű | Funkció                                 |
| --------- | --------------------------------------- |
| W / S     | Gyorsítás / lassítás (nyomva tartva)    |
| A / D     | Balra / jobbra fordulás (nyomva tartva) |
| F         | Hasra fordulás és vissza                |
| E         | Következő manőver: hurok, orsó, hurok…  |
| G         | Füst be / ki                            |

## Szélső esetek

- Nyomva tartott F, E vagy G ismétlődő `keydown` eseménye nem vált újra.
- Ctrl, Alt vagy Meta melletti gombnyomás a böngészőé (pl. Ctrl+F).
- Fókuszvesztéskor minden nyomva tartott vezérlő elenged. A füst, az
  átfordulás és a futó manőver megmarad.
- Hosszú képkocka: a ciklus meglévő 0,05 s-os korlátja érvényes, az
  animáció pontosan a végállapotban áll meg.
- Megtelt füstkészletnél a legrégebbi pamacs helye íródik felül.
- A frissen kibocsátott pamacsot a gép nem oszlatja el azonnal.
- Átfordítva indított manőver után a gép átfordítva marad.

## Elfogadási kritériumok

### Sebesség és irányítás

1. **AC1** – `MIN_SPEED` < `CRUISE_SPEED` < `MAX_SPEED`; a közepes lassabb a
   korábbi alapnál (0,12), a gyors a korábbi maximum (0,36) felénél. Az új
   `Flight` sebessége `CRUISE_SPEED`.
2. **AC2** – W nyomva tartására a sebesség ugrás nélkül `MAX_SPEED`-re áll be.
3. **AC3** – S nyomva tartására ugrás nélkül `MIN_SPEED`-re áll be.
4. **AC4** – Elengedett vagy együtt lenyomott W/S mellett, lassabbról és
   gyorsabbról is, ugrás nélkül `CRUISE_SPEED`-re áll vissza.
5. **AC5** – Azonos idő alatt 30 és 120 FPS-sel a sebesség, az átfordulás és
   a manőver állapota egyezik (1e-6 tűrés).
6. **AC6** – A/D alatt a fordulás lágyan indul, elengedve lágyan megszűnik, a
   beállt szögsebessége nem függ a haladási sebességtől.
7. **AC7** – Lenyomott gomb nélkül a `turnRate()` 0, és a gép főkörön,
   egyenesen halad.
8. **AC8** – A/D alatt a gép a fordulás irányába dől, elengedés után
   kisimul.

### Hasra fordulás

9. **AC9** – F után 0,5 s alatt a hossztengely körüli szög folyamatosan
   0-ról π-re ér; újabb F után vissza 0-ra.
10. **AC10** – Átfordulás közbeni F irányt vált, szögugrás nélkül.
11. **AC11** – Átfordítva az A/D iránya, a pályahaladás és a kamera
    változatlan; a bedőlés az átfordulástól független szög.

### Manőverek

12. **AC12** – Az első E hurkot, a második orsót, a harmadik ismét hurkot
    indít.
13. **AC13** – A manőver pontosan egy teljes fordulat, kezdete és vége
    ugrásmentes, a végén a modell elfordulása és eltolása nulla.
14. **AC14** – Manőver közben a W/A/S/D és az F is hat; újabb E nem indít
    manővert, amíg az előző tart.
15. **AC15** – Azonos gombnyomásokkal a `Flight` állapota manőverrel és manőver
    nélkül is ugyanaz.
16. **AC16** – Nyomva tartott F, E, G csak egyszer vált; Ctrl/Alt/Meta
    mellett egyik vezérlő sem reagál.

### Füst

17. **AC17** – G bekapcsolja, újabb G kikapcsolja a kibocsátást, manőver
    alatt is. A már kint lévő pamacsok kikapcsolás után is elhalványulnak.
18. **AC18** – Bekapcsolva rózsaszín pamacsok jelennek meg a gép mögött,
    áttetszőségük fokozatosan nő, 6 s után eltűnnek.
19. **AC19** – A gép által érintett, nem friss pamacs szétsodródik, és
    legfeljebb 0,6 s alatt eltűnik; a távoli nem változik.
20. **AC20** – Maximális sebességnél, 60 s folyamatos füst mellett sincs
    240-nél több élő pamacs, és az eltűntek helye újra felhasználódik.
21. **AC21** – A pamacsok távolsága 30 és 120 FPS-nél is egyenletes.

### Sebességmutató

22. **AC22** – `MIN_SPEED` → `160 km/h`, `CRUISE_SPEED` → `240 km/h`,
    `MAX_SPEED` → `400 km/h`, arányos, egészre kerekített érték.
23. **AC23** – A `#speed` bal oldalon, függőlegesen középen áll,
    átméretezés után is, és nem fedi az iránytűt.
24. **AC24** – A `#speed` csak a számot és a `km/h` egységet tartalmazza, nem
    fog el egérműveletet, W alatt nő, S alatt csökken, elengedés után 240-re
    áll vissza.

### Megjelenés

25. **AC25** – A modellnek háromlapátos légcsavarja, króm orrkúpja, átlátszó
    kabintetője, egyenes
    szárnyvégei, futóműve és függőleges
    vezérsíkja van, fényes lakkal, külső modellfájl nélkül.
26. **AC26** – A gép teteje túlnyomóan sárga, az alja sötétkék-fehér, íves
    csíkokkal, mindkét oldalon szimmetrikusan.
27. **AC27** – A légcsavar folyamatosan, visszaforgásnak látszó hatás nélkül
    forog. Láng nincs.
28. **AC28** – Csak a két szárnyvégtől indul csík, hajtóműtől nem. A végük
    halványul, 0,9 s-nál régebbi pont nem látszik, és orsó közben a látható
    szárnyvéget követik.

### Teljesítmény és minőség

29. **AC29** – A gép legfeljebb 3 rajzolási hívás és 12 000 háromszög; a két
    csík együtt 1 hívás; a füst legfeljebb 1 hívás, kikapcsolva és üresen 0.
30. **AC30** – A füst, a csíkok, a manőver, a gép és a HUD frissítése képkockánként
    nem hoz létre új Three.js-objektumot. A HUD szövege csak értékváltozáskor
    íródik a DOM-ba.
31. **AC31** – A meglévő tesztek a szükséges módosításokkal lefutnak, a
    felhők eloszlatása változatlan.
32. **AC32** – A `docs/aircraft.md` angolul leírja a billentyűket, a
    működést, a hangolható értékeket és a kézi ellenőrzés lépéseit.

A látványt érintő kritériumokat (AC11, AC18, AC25–AC28) képernyőképes kézi
ellenőrzés is kíséri. A simaságot valódi GPU-n a fejlesztő ellenőrzi.

## Graphify queries

- `graphify query "advanceFlight turnRate updateBank Controls Flight"`
- `graphify explain "createPlane()"`
- `graphify explain "createTrail()"`
- `graphify query "createClouds dissipateClouds CloudSystem"`
- `graphify path "start()" "advanceFlight()"`
