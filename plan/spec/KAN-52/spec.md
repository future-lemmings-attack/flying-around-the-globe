# KAN-52: minőség igazítása a képkockaidőkhöz

Függ ettől: KAN-51, KAN-48. Referencia: `docs/ideas/06-fold-betoltes.md`, V2 minőségváltás.
A fejlesztő kérésére mindenhol az ajánlott megoldás került be.

## Cél

Automatikus módban a tartósan lassú repülés egy szinttel alacsonyabb térképre vált, a stabilan gyors repülés pedig
felajánlja a következő szintet. Rövid megakadás, háttérben töltött idő és kézi mód mellett nem történik semmi.

## Nem cél

A kézi minőség felülírása, automatikus mód visszakapcsolása a repülés közbeni panelen, a víz kikapcsolása, a
pixelarány csökkentése, a felajánlás elfogadása a játékos helyett.

## Mérések és a belőlük vett értékek

Források: KAN-48 (`docs/performance-baseline.md`) és új, 60 másodperces mérések ezen a gépen. Az új méréseket a
mérőoldal ismételhetővé teszi (`suite=adaptive`).

| Mérés                                  | Eredmény                                                |
| -------------------------------------- | ------------------------------------------------------- |
| gyors eszközök leglassabb átlaga / P95 | 17,5 / 21,0 ms (KAN-48, Intel, 4K vízzel)               |
| NVIDIA, 5 s-os ablakok                 | medián 16,7 ms, P95 legfeljebb 16,8 ms, minden ablakban |
| ugyanott egyetlen megakadás            | akár 1483 ms, az ablak mediánja így is 16,7 ms          |
| szoftveres rajzolás, 1 s-os ablakok    | medián 167–483 ms                                       |
| szoftveres rajzolás, 5 s-os ablakok    | medián 267–367 ms                                       |
| egy szintváltás ideje                  | 68–359 ms az NVIDIA kártyán, 1,3–4,4 s szoftveresen     |
| zavar a váltás után                    | legfeljebb 5,3 s                                        |
| indulás utáni zavar                    | az első másodperc                                       |
| víz hatása szoftveresen                | 1K: 325 → 298 ms, 4K: 348 → 315 ms nélküle              |
| szint hatása szoftveresen, vízzel      | 4K: 348 ms, 1K: 325 ms                                  |

| Érték                | Beállítás                         | Indok                                                                             |
| -------------------- | --------------------------------- | --------------------------------------------------------------------------------- |
| lassú ablak          | medián 40 ms felett (25 FPS)      | 2,3-szerese a leglassabb gyors eszköznek; a lassú minden ablaka jóval felette van |
| gyors ablak          | medián ≤ 20 ms és P95 ≤ 34 ms     | a 4K induláskori határa; minden gyors eszköz teljesítette repülés közben is       |
| ablak                | 5 s                               | az 1 s-os ablakok mediánja háromszoros, az 5 s-osé 1,4-szeres sávban ingadozott   |
| csökkentés           | 2 egymás utáni lassú ablak (10 s) | a KAN-48 repüléseinek hossza                                                      |
| felajánlás           | 6 egymás utáni gyors ablak (30 s) | óvatosabb, mert letöltéssel jár, és nem sürgős                                    |
| indulás utáni várás  | 5 s                               | hosszabb az indulás zavaránál                                                     |
| váltások közti várás | 30 s                              | több mint ötszöröse a leghosszabb mért zavarnak                                   |
| egy képkocka súlya   | legfeljebb 250 ms                 | egy megakadás nem tölthet ki egy ablakot                                          |

A 17,5 és a 267 ms között nem volt mérhető eszköz, ezért a 25 FPS-es határ pontos helye feltételezés marad.

## Döntések

- **Döntési logika:** külön, DOM nélküli modul, amely csak képkockaidőket kap. A várakozást is a kapott időből
  számolja, ezért a háttérben töltött idő sehol nem számít. Elvetve: falióra (a háttérben is telne) és a
  mozgóátlag (egy nagy megakadás elrontja).
- **Automatikus mód:** ha a repülés az „Automatic” választással vagy a mentett `auto` móddal indult. A panelen
  választott szint a repülés végéig kézi módra vált, a jelenlegi szint választása is.
- **Csökkentés:** magától történik, rövid angol üzenettel. **Emelés:** csak a játékos elfogadása után.
- **Felajánlható szint:** legfeljebb az a szint, amelyet az automatikus mód az eszköz jelei alapján induláskor
  megengedne. Így telefonon vagy adattakarékos kapcsolaton nem ajánl nagyobb letöltést. A panelen továbbra is minden
  `MAX_TEXTURE_SIZE` szerint támogatott szint választható.
- **„Not now”:** ugyanazt a szintet ebben a repülésben nem ajánlja újra.
- **Mentett mód:** az automatikus váltás nem írja át, `auto` marad.
- **Folyamatban lévő váltás:** közben nem gyűlik minta, a várakozás a váltás végétől indul, hiba után is.
- **Vízeffektek:** a mérés tárgyai, a játék nem kapcsolja ki őket.

## Érintett komponensek

- új `src/earth/adaptiveQuality.ts`: ablakok, várakozás és döntés
- új `src/automaticQuality.ts`: képkockák gyűjtése, üzenet és felajánlás a képernyőn
- `src/earth/quality.ts`, `recommendResolution()`: a közös határok és az eszköz szerinti legmagasabb szint
- `src/qualityPanel.ts`, `createQualityPanel()`: jelzi a kézi választást, nyitáskor a látható szintet jelöli
- `src/main.ts`, `selectResolution()` és `start()`; `src/qualityScreen.ts`, `chooseResolution()`: a mód átadása
- `index.html`, `src/style.css`
- `e2e/benchmark/`: `suite=adaptive`; `docs/`

## Interfészek és adatok

- `createFrameJudge()`: `add(frameMs)` → „slow”, „fast” vagy semmi; `restart()` eldobja a mintákat; `wait(ms)`
  várakozást indít.
- `createAdaptiveQuality({ quality, highest, onOffer, onChange, onError })`: `addFrame(ms)`, `interrupt()`, `accept()`,
  `decline()`, `stop()`.
- A smoke állapot új mezője: `automatic`.

## Szélső esetek

- **Legalacsonyabb szint:** tartós lassulásnál nincs letöltés és üzenet.
- **Sikertelen letöltés:** a régi látvány marad; magától csak a várakozás és új megfigyelés után próbálkozik. 429
  esetén a várakozás legalább a szerver által kért idő.
- **Kézi választás futó automatikus váltás közben:** az automatikus leáll, a választott szint töltődik.
- **Felajánlás közben tartós lassulás:** a felajánlás eltűnik.
- **Csomag nélküli build:** nincs mérés és felajánlás.

## Elfogadási feltételek

- **AC1** – A `docs/performance-baseline.md` a mérési eredményekkel együtt közli a küszöböket, a megfigyelési időt és a
  várakozást, és ezek egyeznek a kód állandóival.
- **AC2** – Automatikus módban 10 s tartós, 40 ms feletti medián után pontosan egy szinttel csökken a minőség, a négy
  térkép letöltésével. 1K-n nincs letöltés.
- **AC3** – 30 s stabil, gyors futás után a játék felajánlja a következő megengedett szintet a méretével; letöltés csak
  elfogadás után indul. A legmagasabb megengedett szinten nincs felajánlás. „Not now” után nem tér vissza.
- **AC4** – Egyetlen lassú képkocka, a háttérben töltött idő, és a várakozáson belüli újabb jelzés nem indít letöltést.
- **AC5** – Kézi módban (kézi indulás vagy panelen választott szint) ugyanaz a mintasor nem vált és nem ajánl.
- **AC6** – Ismételt oda-vissza váltás után a textúrák és geometriák száma az induló érték. A mérőoldal ezt kiírja, és
  a képkockaablakokat vízzel és víz nélkül is méri.
- **AC7** – Csökkentéskor angol üzenet jelenik meg. Az üzenet és a felajánlás 320×568 és 568×320 méretben kifér, nem
  takarja az irányítást, a gombjai legalább 40 képpont magasak, billentyűzettel elérhetők.
- **AC8** – Sikertelen automatikus letöltés után a régi látvány marad, a repülés folytatódik, és a várakozás végéig
  nincs új kérés.
- **AC9** – Az angol fejlesztői dokumentáció leírja a működést, a mérőoldal új részét és az állandók forrását.

## Graphify queries

- `graphify explain "createQualitySwitch()"`
- `graphify explain "createQualityPanel()"`
- `graphify explain "chooseResolution()"`
- `graphify query "frame time measurement benchmark quality"`
- `graphify query "benchmark flight measureFlight resources water"`
