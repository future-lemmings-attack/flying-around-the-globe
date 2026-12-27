# KAN-32: Recommend Graphics Quality

## Cél

A játékos minden indításkor, még a Föld képeinek letöltése előtt, az eszközéhez
igazított felbontást kapjon ajánlásként. Az ajánlást elfogadhatja, vagy kézzel
választhat másikat.

Forrás: `docs/ideas/06-fold-betoltes.md`, 03.2. Függ: KAN-31. Blokkolja: KAN-33.

## Kizárások

- Repülés közbeni adaptív váltás.
- A választás mentése. Amíg nincs mentés, minden indítás új ajánlást készít. A
  mentett `auto` indítás később ugyanezt a felmérést hívja.
- A Föld-csomag letöltése és megjelenítése. A játék az indítás után továbbra is az
  `earth.png` képpel repül, a választott felbontásnak még nincs látható hatása. A
  KAN-31 specje a betöltő bekötését erre a jegyre tette; ez későbbi jegybe kerül.
- Folyamatjelző, „Újrapróbálás” gomb és adatméretek a választóban.
- Hálózati sebességmérés.

## Döntések

- **A játék renderere mér.** A próba a játék WebGL-környezetében, a tényleges
  rajzfelületen és pixelaránnyal rajzol. Nem készül második WebGL-környezet.
- **A mérés és a döntés külön van.** A próba csak képkockaidőket ad vissza. Az
  ajánlást tiszta függvény számolja, ezért szimulált adatokkal tesztelhető.
- **Az értékek ideiglenesek.** A KAN-48 mérései még nem készültek el. Az időkeret és
  a határértékek névvel ellátott konstansok, hogy később egy helyen módosíthatók
  legyenek.
- **A kijelző feltétele az ablak mérete.** A jelenlegi kameraállásnál a képernyő
  magasságára 4K-ban is csak kb. 80 texel jut, ezért a texelsűrűség nem választja
  szét a kijelzőket. A 600 képpontos határ a telefonokat zárja ki a 4K-ból.

## Érintett komponensek

- Új `src/earth/quality.ts`: konstansok, támogatott szintek és ajánlás. DOM és WebGL
  nélkül működik.
- Új `src/earth/graphicsProbe.ts`: a tesztjelenet, a mintavétel és a felszabadítás.
- Új `src/qualityScreen.ts`: a választó kezelése.
- `src/main.ts`, `start()`: a választó az `earth.png` betöltése elé kerül. Az
  átméretezés kezelése már a próba előtt aktív.
- `index.html`, `src/style.css`: a választó elemei és megjelenése.
- `src/earth/assets.ts`: nem változik, az `EarthResolution` típusát használjuk.
- Tesztek: új `tests/quality.test.ts` és `e2e/loading.e2e.ts`. A játékot megnyitó
  meglévő e2e tesztek közös segédfüggvénnyel lépnek át a választón.
- `vitest.config.ts`: a `src/earth/quality.ts` bekerül a coverage-mérésbe.
- Fejlesztői dokumentáció, angolul: új `docs/graphics-quality.md`, frissített
  `docs/architecture.md`, `docs/browser-tests.md`, `docs/COVERAGE.md` és `README.md`.

Új függőség nem kell.

## Interfészek és adatok

### Mérés

- **Bemenet:** a játék renderere és egy `AbortSignal`.
- **Eredmény:** a mért képkockaidők listája ezredmásodpercben.
- A jelenet egy, a játék kameraállásából nézett gömb, helyben generált textúrákkal.
- Az első 5 képkockaköz bemelegítés, nem számít mintának.
- A mérés 60 mintánál vagy 2000 ms elteltével ér véget. Az időkorlát akkor is lejár,
  ha a böngésző egyetlen képkockát sem rajzol.
- A háttérben töltött időt érintő képkockaköz kimarad, a visszatérés utáni első köz
  is. Az időkorlát a háttérben is telik.
- A jelenet geometriája, anyaga és textúrái minden kimenetnél felszabadulnak: siker,
  időtúllépés, megszakítás és hiba után is.

### Ajánlás

- **Bemenet:** a minták, a `MAX_TEXTURE_SIZE`, az ablak rövidebb oldala
  CSS-képpontban, a `VITE_EARTH_RESOLUTION`, valamint ha elérhető, a logikai
  processzorok száma, a memória és a hálózat jelzése.
- **Eredmény:** `1k`, `2k` vagy `4k`; ha az 1K sem támogatott, nincs ajánlás.

Először a mérés ad egy szintet, az első teljesülő sor szerint:

| Sorrend | Feltétel                                                                              | Szint |
| ------- | ------------------------------------------------------------------------------------- | ----- |
| 1       | Legalább 5 minta, és a medián 40 ms felett                                            | 1K    |
| 2       | Legalább 20 minta, és a 95. percentilis 80 ms felett                                  | 1K    |
| 3       | Mind a 60 minta megvan, a medián legfeljebb 20 ms, a 95. percentilis legfeljebb 34 ms | 4K    |
| 4       | Minden más, a kevés minta és az időtúllépés is                                        | 2K    |

A 95. percentilis a legközelebbi rang szerinti érték: a növekvő sorrend
`⌈0,95 · n⌉`-edik eleme. Kevés mintánál ez a legnagyobb elem, ezért kell hozzá
legalább 20 minta.

Ezután a szintet a következő felső határok közül a legalacsonyabb korlátozza:

| Jelzés                                                  | Felső határ      |
| ------------------------------------------------------- | ---------------- |
| `MAX_TEXTURE_SIZE` 4096 alatt / 2048 alatt              | 2K / 1K          |
| `VITE_EARTH_RESOLUTION`                                 | a megadott szint |
| Az ablak rövidebb oldala 600 CSS-képpont alatt          | 2K               |
| Legfeljebb 2 logikai processzor                         | 2K               |
| 4 GB alatti `deviceMemory`                              | 2K               |
| Adattakarékos mód, vagy `effectiveType` értéke nem `4g` | 2K               |
| Hiányzó processzor-, memória- vagy hálózati jelzés      | nincs hatása     |

A `VITE_EARTH_RESOLUTION` üresen `4k`. Más érték, mint `1k`, `2k` vagy `4k`, a változót
megnevező hibával állítja le az indulást. Csak az automatikus ajánlást korlátozza, a
kézi választást nem.

### Választó

```text
Grafikai minőség

◉ Automatikus – ajánlott 2K
○ Alacsony – 1K
○ Közepes – 2K
○ Magas – 4K (ezen az eszközön nem támogatott)

[ Repülés indítása ]
```

- Induláskor azonnal megjelenik, az Automatikus van kijelölve. A mérés alatt „A
  grafikai teljesítmény felmérése…” felirat látszik, amelyet a képernyőolvasó is
  jelez.
- A kézi szintek a mérés alatt is választhatók. A `MAX_TEXTURE_SIZE` miatt kizárt
  szint le van tiltva, indoklással.
- Automatikus módban az indítógomb az ajánlás elkészültéig le van tiltva. Kézi
  választással azonnal használható, és megszakítja a futó mérést.
- Az ajánlás csak az Automatikus feliratát módosítja, a kijelölést soha.
- Billentyűzettel és érintéssel is működik. Amíg látható, a HUD takarva van, és a
  repülés nem indul el.
- Az indításkor érvényes szint a `start()` függvényhez kerül. Smoke módban a
  `__flightSmoke()` `resolution` mezője mutatja.

## Szélső esetek és hibakezelés

- **1024 alatti `MAX_TEXTURE_SIZE`:** a meglévő `#error` elemben ez jelenik meg: „Az
  eszköz grafikája nem támogatja a játékhoz szükséges legkisebb (1K) felbontást.” A
  mérés, a választó és a letöltés nem indul el.
- **Hiba a próba közben:** a konzolra kerül, az ajánlás legfeljebb 2K, a választó
  használható marad.
- **Elveszett WebGL-környezet:** a meglévő hibaüzenet jelenik meg, a mérés megszakad.
- **Háttérben megnyitott lap:** kevés vagy nulla minta gyűlik, az ajánlás legfeljebb 2K.
- **Késve befejeződő mérés:** indítás után nem módosít semmit.
- **30 Hz-es kijelző vagy energiatakarékos mód:** kb. 33 ms-os képkockák, 2K ajánlás.
- **Nagyon lassú eszköz:** ha 2 s alatt 5 minta sem gyűlik össze, az ajánlás 2K. Ez
  ismert korlát, a játékos kézzel 1K-t választhat.

## Elfogadási kritériumok

Az AC1–AC9 a jegy számozását követi, az AC10–AC13 kiegészítés.

- **AC1:** A próba a játék renderere által rajzolt helyi gömbön mér. Az első 5
  képkockaköz nem szerepel a mintákban, akkor sem, ha kiugróan lassú. Az ajánlás a
  minták mediánjából és 95. percentiliséből készül.
- **AC2:** A mérés közben háttérbe kerülő, majd visszatérő lapnál a háttérben töltött
  időt tartalmazó képkockaköz és a visszatérés utáni első köz nincs a minták között.
- **AC3:** Az oldal megnyitása után, az indítógomb megnyomásáig nem indul kérés sem az
  `earth.png`, sem az `/earth/` fájljaira, és a próba semmilyen kérést nem küld. A
  mérés legkésőbb 2 s után véget ér. Siker, időtúllépés, megszakítás és hiba után is a
  renderer geometria- és textúraszáma a próba előtti értékre áll vissza.
- **AC4:** Megfelelő kijelzőnél és korlátozás nélkül: 60 darab 16,7 ms-os minta → 4K;
  60 darab 30 ms-os → 2K; 60 darab 50 ms-os → 1K; 16,7 ms-os medián 100 ms-os 95.
  percentilissel → 1K; 30 darab 16,7 ms-os vagy nulla minta → 2K. Az első sorozat 599
  képpontos rövidebb oldalnál → 2K, 600-nál → 4K.
- **AC5:** Hiányzó processzor-, memória- és hálózati adattal a gyors sorozat ajánlása
  4K, és nincs hiba. 2 processzor, 2 GB memória, adattakarékos mód vagy `3g` külön-külön
  is 2K-ra korlátozza.
- **AC6:** Gyors sorozat mellett az ajánlás a hardver és a `VITE_EARTH_RESOLUTION` közül
  az alacsonyabb: 4096 és `2k` → 2K; 2048 és `4k` → 2K; 4096 és `1k` → 1K; 4096 és üres
  → 4K. Érvénytelen értéknél a hiba megnevezi a változót.
- **AC7:** 2048-as `MAX_TEXTURE_SIZE` mellett az ajánlás legfeljebb 2K, és a 4K a
  választóban indoklással le van tiltva.
- **AC8:** 1023-as `MAX_TEXTURE_SIZE` mellett a fenti hibaüzenet látható, a választó
  nem, és nem indul kérés a Föld képeire. 1024-nél az 1K az ajánlás.
- **AC9:** Ha a böngésző nem ad képkockát, az időkorlát után a választó ajánlása 2K, az
  indítógomb aktív, a kézi szintek választhatók, és a játék elindítható.
- **AC10:** A mérés alatt kiválasztott 1K a mérés befejezése után is kijelölt marad.
  Mérés közbeni indításnál a játék 1K szinttel indul, és a későbbi eredmény ezt nem
  módosítja.
- **AC11:** A választó csak billentyűzettel is végigvihető. Az indításig a repülés
  képkockaszámlálója nem nő, utána a választó eltűnik, és a gép irányítható.
- **AC12:** Újratöltés után új mérés és új ajánlás készül.
- **AC13:** A `docs/graphics-quality.md` angolul leírja a mérést, a konstansokat, a
  döntési szabályokat, a hibákat és a küszöbök módosítását. A többi felsorolt
  dokumentum frissül. A meglévő e2e tesztek a választóval is sikeresek. A `lint`, a
  `typecheck`, a `format:check` és az érintett tesztek sikeresek, a coverage-küszöbök
  teljesülnek.

## Graphify queries

- `graphify query "earth resolution quality recommendation auto MAX_TEXTURE_SIZE"`
- `graphify query "resolution selector loading start screen"`
- `graphify explain "src_main_start"`
- `graphify explain "EarthResolution"`
- `graphify path "main.ts" "scale.ts"`
