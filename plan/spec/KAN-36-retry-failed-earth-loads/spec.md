# KAN-36: Retry Failed Earth Loads

## Cél

A játékos oldalfrissítés nélkül folytathassa a megszakadt indítást: lássa, melyik fájl
hibás, és a hiba megszűnése után indíthassa újra a betöltést.

Források: a KAN-36 jegy és `docs/ideas/06-fold-betoltes.md`, 03.4. Függ: KAN-35.
Blokkolja: KAN-37, KAN-47.

## Kizárások

- Automatikus forrásváltás és automatikus újrapróbálás.
- Az opcionális rétegek (`loadWater()`) miatti indítási hiba.
- Újrapróbálás kontextusvesztés, túl gyenge grafika vagy hibás `VITE_` beállítás után.
  Ezeken egy új letöltés nem segít, ezért a mostani `#error` üzenet marad.
- A Worker és a kéréskorlát értéke.

## Kiindulási állapot

- A `loadFiles()` hiba esetén már leállítja a többi kérést, felszabadítja a kész
  rétegeket, és a késve érkező eredményt eldobja. Az `EarthAssetError` tartalmazza a
  fájlt és a HTTP-státuszt.
- Időkorlát nincs: egy elakadt kérés örökre a betöltőn tartja a játékost.
- Letöltési hiba után az `#error` üzenet látszik, a fájl neve nélkül. Csak
  oldalfrissítéssel lehet továbbmenni.
- Ha az `earth.png` hibázik, a csomag letöltése a háttérben tovább fut.

## Döntések

- **Csak a letöltés ismétlődik.** A `start()` a letöltésnél várakozik. A renderer, a
  jelenet és a játékciklus egyszer jön létre, ezért nem keletkezhet második ciklus.
- **Egy próbálkozás egyetlen, megszakítható művelet**, amelybe az öt fájl és az
  `earth.png` is beletartozik. Az első hiba mindent leállít.
- **Újrapróbáláskor minden fájl kérése újraindul**, a számláló 0-ról indul. A már
  letöltött fájlokat a böngésző gyorsítótára adhatja vissza.
- **A betöltő (`createEarthLoader()`) és a felbontás egyszer dől el**, minden próbálkozás
  ezeket használja.
- **Időtúllépés (a fejlesztő döntése): 20 másodperc új adat nélkül**, fájlonként. A
  lassú, de haladó letöltés nem szakad meg. A dekódolás ideje nem számít bele.
- **429 (a fejlesztő döntése): a gomb a várakozás végéig letiltott.** Utána aktív lesz,
  de új kérés csak kattintásra indul.
- **A várakozás hossza a `Retry-After` fejlécből jön**, amely másodperc vagy dátum lehet.
  Hiányzó vagy hibás érték esetén 30 másodperc, a felső határ 5 perc.
- **Az új feliratok angolok**, ezért a gomb felirata „Retry”, nem „Újrapróbálás”.
- **A hiba a betöltőképernyőn jelenik meg**, nem az `#error` elemben.

## Érintett komponensek

- `src/earth/assets.ts`: `loadFiles()`, `loadFile()`, `EarthAssetError`. Időkorlát, a hiba
  oka és a várakozási idő. A `loadWater()` ugyanezt az időkorlátot kapja.
- `src/loadingScreen.ts`, `createLoadingScreen()`: hibaállapot és várakozás a gombra.
- `src/main.ts`: `start()`, `loadEarthPackage()`, `showError()`, `hasFailed()`.
- `index.html`, `src/style.css`: a hibaüzenet és a gomb a `#loading` elemen belül.
- Tesztek: `tests/earth-assets.test.ts`, `e2e/loading.e2e.ts`. A „KAN-35: a failed file…”
  teszt módosul, mert a hiba helye megváltozik.
- Fejlesztői dokumentáció, angolul: `docs/loading-screen.md`, `docs/earth-assets.md`,
  `docs/architecture.md`.

Új függőség nem kell.

## Interfészek és adatok

Az `EarthAssetError` a `file` és a `status` mellett megadja, hogy időtúllépés történt-e, és
429 esetén a várakozás másodperceit.

A hibaállapot kinézete:

```text
Loading failed
Could not load 2k/lakes.png (HTTP 404).
[ Retry ]
```

| Eset                      | Üzenet                                                                             |
| ------------------------- | ---------------------------------------------------------------------------------- |
| 403, 404 és más HTTP-hiba | `Could not load 2k/lakes.png (HTTP 404).`                                          |
| Időtúllépés               | `Could not load 2k/lakes.png (no data for 20 seconds).`                            |
| Hálózati vagy sérült adat | `Could not load 2k/lakes.png.`                                                     |
| 429                       | `The server is busy: 2k/lakes.png (HTTP 429). Please wait 30 seconds, then retry.` |
| 429, a várakozás letelt   | `You can retry now.`                                                               |

A képernyőolvasó a hibát és a várakozás végét felolvassa, a hátralévő másodperceket nem.
Hibaállapotban a számláló rejtett, a rajz áll.

## Szélső esetek és hibakezelés

- **Több fájl hibázik egyszerre:** az első hiba látszik.
- **Újabb hiba újrapróbálás után:** a hibaállapot az új fájllal és okkal tér vissza.
- **Dupla kattintás a gombra:** egyetlen új próbálkozás indul.
- **Kontextusvesztés letöltés közben vagy a hibaállapotban:** a letöltés leáll, az `#error`
  üzenet látszik, a „Retry” gomb eltűnik.
- **Csomag nélküli build:** az `earth.png` hibája ugyanígy újrapróbálható.
- **Hiányzó helyi csomag a fejlesztői szerveren (HTTP 500):** a csomag pótlása után a
  „Retry” a szerver újraindítása nélkül működik.

## Elfogadási kritériumok

AC1–AC4 a jegyből származik, a többi a fenti döntéseket teszi ellenőrizhetővé.

- **AC1** – Hiányzó `lakes.png` (404), 403 és időtúllépés esetén látható a hibás fájl neve
  és a „Retry” gomb. 320 × 480 képpontos kijelzőn a gomb teljes egészében elérhető és
  érintéssel működik.
- **AC2** – 429 esetén a felület várakozást kér, és a gomb letiltott. A várakozás alatt és
  után sem indul kérés magától; a várakozás leteltével a gomb aktív.
- **AC3** – A fájl pótlása után a „Retry” oldalfrissítés nélkül elindítja a repülést. Az új
  kérések címe megegyezik az első próbálkozáséival (azonos forrás, verzió és felbontás), és
  mind a játék saját címére megy.
- **AC4** – A sikertelen próbálkozás visszatartott válasza az újrapróbálás alatt megérkezve
  nem növeli az új számlálót. A megszakított próbálkozás minden kész textúrája
  felszabadul. Két sikertelen próbálkozás után is egyetlen játékciklus fut.
- **AC5** – Ha egy fájlhoz 20 másodpercig nem érkezik új adat, a betöltés időtúllépéssel
  megáll. Ha 20 másodpercnél rövidebb szünetekkel, de összesen tovább tart, sikerül.
- **AC6** – A `Retry-After: 5` öt másodperces, a hiányzó vagy hibás fejléc 30 másodperces,
  az 5 percnél hosszabb érték 5 perces várakozást ad.
- **AC7** – Az `earth.png` hibája leállítja a csomag futó kéréseit, és ugyanígy
  újrapróbálható.
- **AC8** – Kontextusvesztés a hibaállapotban: csak az `#error` üzenet látszik, a „Retry”
  gomb nem érhető el, és nem indul új kérés.
- **AC9** – A fejlesztői dokumentáció angolul leírja a hibaállapotot, az időkorlátot és a
  429 kezelését.

## Kézi ellenőrzés

Képernyőolvasóval a hiba és a várakozás végének felolvasása, valamint a gomb elérése
billentyűzettel.

## Graphify queries

- `graphify query "createEarthLoader loadFiles loadFile EarthAssetError"`
- `graphify query "createLoadingScreen loadEarthPackage start showError"`
- `graphify path "loadEarthPackage()" "createEarthLoader()"`
- `graphify query "openGated holdRequests startGame"`
