# KAN-34: Remember Graphics Preferences

## Cél

A visszatérő játékos elmentheti a grafikai módját, így a következő indításkor kihagyja a
választót. A döntését később bármikor módosíthatja.

Forrás: `docs/ideas/06-fold-betoltes.md`, 03.3. Függ: KAN-33. Blokkolja: KAN-37, KAN-46,
KAN-47.

## Kizárások

- A vezérlési mód mentése.
- A minőség cseréje újraindítás nélkül, repülés közben (ötletdokumentum, 09. feladat).
- Az `/earth/` csomag letöltése. A „betöltés” ebben a jegyben továbbra is az `earth.png`
  betöltése.
- Folyamatjelző és „Újrapróbálás” gomb.

## Döntések

- **A módosítás újraindít.** A gomb újratölti az oldalt, és a választót nyitja meg. A
  repülés elölről indul, viszont nem kell futó játékot leállítani és felszabadítani.
- **A választó megnyitását az URL jelzi.** A gomb a `#choose-quality` jelölést teszi az
  URL végére. Ez tiltott tárolásnál is működik, és a mentést nem módosítja. A választó
  megjelenésekor a jelölés eltűnik, így a következő frissítés már a mentést követi.
- **Mentés indításkor, törlés azonnal.** A mód a „Start flight” megnyomásakor mentődik. A
  jelölés törlése rögtön eltávolítja a mentést, akkor is, ha a játékos nem indít.
- **A mód mentődik, nem az ajánlás.** Automatikus módnál az érték `auto`, ezért minden
  indításkor új mérés készül.
- **Minden új szöveg angol**, a jegy magyar feliratai helyett.

| A jegyben               | A játékban           |
| ----------------------- | -------------------- |
| Beállítások megjegyzése | `Remember my choice` |
| Minőség módosítása      | `Change quality`     |

## Érintett komponensek

- `src/earth/quality.ts`: a módok típusa és az olvasott érték ellenőrzése, DOM és tároló
  nélkül.
- Új `src/qualityStorage.ts`: a mentés olvasása, írása és törlése, saját hibakezeléssel.
- `src/qualityScreen.ts`, `chooseResolution()`: a jelölőnégyzet és az előre kijelölt mód.
- `src/main.ts`, `selectResolution()`: döntés a választó és a közvetlen indítás között. A
  `detectControlScheme()` hívása előtte marad.
- `index.html`, `src/style.css`: a jelölőnégyzet, a mérés képernyője és a gomb.
- `src/earth/graphicsProbe.ts`, `src/controls/deviceDetection.ts`: nem változik.
- Tesztek: `tests/quality.test.ts`, új `tests/qualityStorage.test.ts`,
  `e2e/loading.e2e.ts`, `e2e/device-detection.e2e.ts`.
- `vitest.config.ts`: az új modul bekerül a coverage-mérésbe.
- Fejlesztői dokumentáció, angolul: `docs/graphics-quality.md`, `docs/architecture.md`,
  `docs/browser-tests.md`, `docs/controls.md` és `docs/COVERAGE.md`.

Új függőség nem kell.

### Meglévő tesztek módosítása

A jelölőnégyzet szándékosan megváltoztat két korábbi elvárást:

- A billentyűzetes indításnál a rádiógombok és az indítógomb közé egy új fókuszhely
  kerül, ezért eggyel több Tab kell (KAN-32 AC11, KAN-33 AC6).
- A választóban megjelenik egy jelölőnégyzet (KAN-33 AC8). A teszt továbbra is
  ellenőrzi, hogy vezérlésválasztó nincs.

## Interfészek és adatok

### Mentés

- Kulcs: `earth-quality`. Érték: `auto`, `1k`, `2k` vagy `4k`, más adat nélkül.
- Érvényes érték csak a négy szöveg egyike, pontos egyezéssel.
- Az olvasás érvényes módot vagy „nincs mentés” eredményt ad. Az olvasás, az írás és a
  törlés hibája a konzolra kerül figyelmeztetésként, és nem jut tovább a hívóhoz.

### Indulás

Az első teljesülő sor dönt. A vezérlés felismerése előtte mindig lefut.

| Sorrend | Állapot                                  | Eredmény                                                                 |
| ------- | ---------------------------------------- | ------------------------------------------------------------------------ |
| 1       | Az 1K sem támogatott                     | a meglévő hibaüzenet                                                     |
| 2       | `#choose-quality` az URL végén           | választó                                                                 |
| 3       | Nincs mentés, vagy hibás                 | választó                                                                 |
| 4       | Mentett `1k`, `2k`, `4k`, támogatott     | mérés nélkül indul a betöltés, akkor is, ha az ajánlás alacsonyabb lenne |
| 5       | Mentett `1k`, `2k`, `4k`, nem támogatott | választó                                                                 |
| 6       | Mentett `auto`                           | új mérés, majd az ajánlott szinttel indul a betöltés                     |

Mentett `auto` mérése alatt a választó helyén a „Measuring graphics performance…”
állapotjelzés látszik, amelyet a képernyőolvasó is jelez.

### Választó

```text
◉ Automatic – recommended: 4K
○ Low – 1K · 0.63 MiB
○ Medium – 2K · 1.45 MiB
○ High – 4K · 4.10 MiB

Data package size: 4.10 MiB

☐ Remember my choice

(vezérlési útmutató)

[ Start flight ]
```

| Mentés a megnyitáskor       | Kijelölt mód | Jelölőnégyzet |
| --------------------------- | ------------ | ------------- |
| nincs, hibás, olvashatatlan | Automatic    | üres          |
| érvényes és támogatott      | a mentett    | bejelölt      |
| nem támogatott szint        | Automatic    | bejelölt      |

„Start flight” bejelölt négyzettel a kijelölt módot menti, üres négyzettel a mentést
törli, a hibás értéket is.

### Change quality gomb

- A jobb felső sarokban látszik mentett indításnál a mérés és a betöltés alatt, valamint
  minden repülés közben. A nyitott választó és az 1K hiánya miatti hiba mellett nem látszik.
- Egérrel, érintéssel és billentyűzettel is működik. A többi HUD-elemet nem takarja.
- A mentést önmagában nem változtatja meg.

## Szélső esetek és hibakezelés

- **Tiltott tároló:** már a `localStorage` elérése is hibát dobhat. A választó megjelenik,
  és a repülés elindítható. A jelölés ilyenkor hatástalan, a következő indítás újra a
  választót nyitja.
- **Betelt tároló:** a mentés elmarad, a repülés elindul.
- **Sikertelen vagy időtúllépő mérés mentett `auto` módnál:** a KAN-32 szerinti, legfeljebb
  2K ajánlással indul a játék.
- **WebGL-környezet elvesztése mentett `auto` mérése alatt:** a meglévő hibaüzenet jelenik
  meg, a betöltés nem indul el.
- **„Change quality” a mérés vagy a betöltés alatt:** a választó nyílik meg, a félbehagyott
  indításból nem lesz repülés.
- **Hibás `VITE_EARTH_RESOLUTION`:** mentett kézi módnál is a meglévő hibával áll le.
- **Kihagyott választó:** a vezérlési útmutató sem látszik; a gombbal újra elérhető.

## Elfogadási kritériumok

Az AC1–AC7 a jegy számozását követi, az AC8–AC9 kiegészítés.

- **AC1:** Bejelölt „Remember my choice” mellett, Automatic, 1K, 2K és 4K indítása után a
  `localStorage` egyetlen bejegyzése az `earth-quality`, értéke rendre `auto`, `1k`, `2k`,
  `4k`. Indítás előtt nincs mentés. Üres négyzettel indítva sincs.
- **AC2:** Mentett `1k`, `2k` és `4k` után az újratöltött játék a választó megjelenése és
  mérés nélkül, a mentett szinttel indul; a 4K 2K-s ajánlású eszközön is. Mentett `auto`
  után az állapotjelzés látszik, majd a választó nélkül indul az új ajánlással: 50 ms-os
  képkockáknál 1K, a következő indításkor 16 ms-osnál 4K szinttel. A mérés végéig nincs
  Föld-kérés.
- **AC3:** Hiányzó, `8k`, `4K`, üres szöveg és `{"mode":"4k"}` értéknél a választó jelenik
  meg, Automatic kijelöléssel és üres négyzettel. Mentett `4k` és 2048-as
  `MAX_TEXTURE_SIZE` mellett szintén a választó látszik, Automatic kijelöléssel, bejelölt
  négyzettel és tiltott 4K-val. A játékos döntéséig egyik esetben sincs Föld-kérés.
- **AC4:** Ha a `localStorage` elérése, olvasása, írása vagy törlése hibát dob, a választó
  megjelenik, és a repülés bejelölt és üres négyzettel is elindul. Hibaüzenet nem látszik.
- **AC5:** Mentett `1k` melletti repülés közben a „Change quality” a választót nyitja meg,
  1K kijelöléssel és bejelölt négyzettel. A 2K kiválasztása és indítása után a mentés `2k`,
  és a következő újratöltés 2K-val, választó nélkül indul. A gomb a mentett `auto` mérése
  alatt is a választót nyitja meg. Tiltott tárolónál, repülés közben is működik. Döntés
  nélküli frissítéskor a régi mentés érvényes.
- **AC6:** A jelölés törlése után, még indítás előtt nincs `earth-quality` bejegyzés, és az
  újratöltés a választót mutatja. Üres négyzettel indítva a hibás érték is eltűnik.
- **AC7:** Mentett `auto`, `1k`, `2k` és `4k` mellett is lefut az eszközfelismerés: ha két
  indítás között a jelek laptopról telefonra váltanak, a mód `joystick`, fordítva
  `keyboard`. A tárolóban nincs vezérlési adat.
- **AC8:** A jelölőnégyzet és a „Change quality” gomb billentyűzettel és érintéssel is
  használható. 320 × 568 és 1280 × 720 képpontos ablakban a gomb teljesen látszik, és nem
  fedi az iránytűt és a sebességmérőt. Nyitott választónál a gomb nem látszik.
- **AC9:** A felsorolt dokumentumok angolul leírják a kulcsot, az indulási sorrendet, a
  tárolási hibákat és a `#choose-quality` jelölést. Minden új felirat angol. A `lint`, a
  `typecheck`, a `format:check` és az érintett tesztek sikeresek, a coverage-küszöbök
  teljesülnek.

## Graphify queries

- `graphify query "quality screen startup choice saved mode localStorage"`
- `graphify explain "selectResolution()"`
- `graphify explain "chooseResolution()"`
- `graphify explain "supportedResolutions()"`
- `graphify path "main.ts" "deviceDetection.ts"`
