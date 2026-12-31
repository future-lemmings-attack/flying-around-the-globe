# KAN-47: Measure Earth Startup Time

## Cél

A fejlesztő a terminálban látja, mennyi ideig tartott a grafikai felmérés és a Föld betöltése az első
irányítható képkockáig.

Források: a KAN-47 jegy és `docs/ideas/06-fold-betoltes.md`, 14.1. Függ: KAN-34, KAN-36.
Blokkolja: KAN-48.

## Kizárások

- Végleges FPS-küszöbök, repülés közbeni mérés (KAN-48) és éles forgalom mérése.
- Mérőfelület vagy debug overlay a játékban. A betöltőképernyő nem változik.
- A normál CI-futás nem indít teljesítménymérést.

## Kiindulási állapot

- A `VITE_EARTH_DEBUG` változót a CI már kitölti (`false` vagy üres), de semmi nem olvassa.
- A helyi szerver `Cache-Control: no-cache` fejlécet küld ETag nélkül, ezért a böngésző minden
  indításkor mindent újra letölt: a meleg gyorsítótár ma nem mérhető.
- A CI-ban csak a mintacsomag van meg, a valódi v1.3.0 csomag nincs.

## Döntések

A fejlesztő kérésére mindenhol az ajánlott megoldás került be.

- **Külön, dinamikusan betöltött diagnosztikai modul.** Csak akkor töltődik be, ha a Vite fejlesztői
  kapcsolata él (`import.meta.hot`) és a változó pontosan `true`. A `vite build` az `import.meta.hot`
  értékét mindig kiüti, `NODE_ENV=development` mellett is, ezért ez erősebb feltétel, mint az
  `import.meta.env.DEV`. Elvetve: mindig futó mérés kikapcsolható kiírással, mert az AC9-et sérti.
- **A riport a Vite meglévő WebSocketjén megy a terminálba,** egy kis Vite pluginhoz. Elvetve: külön
  HTTP-végpont, mert új címet nyitna.
- **A teljesítménymérés külön parancs** (`npm run test:perf`), saját Playwright-beállítással. CI-ban
  kézzel indítható workflow futtatja. Ugyanazt a riportot olvassa, mint amit a terminál kap.
- **A valódi csomagot méri, ha megvan, különben a mintacsomagot,** és kiírja, melyiket.
- **ETag a helyi Föld-szerverben.** A `no-cache` marad, tehát a kicserélt csomag továbbra is azonnal
  látszik, de a változatlan fájlra 304 a válasz. A meleg gyorsítótár így mérhető, és a Cloudflare
  alapbeállításához hasonlóan működik. Elvetve: `max-age`, mert régi fájlokat hagyna a böngészőben.
- **Újrapróbálásnál a sikeres kísérlet számít.** A betöltési idő annak indításától fut, így a Retry
  gombra várás, ami szintén a játékos ideje, kimarad. A riport közli a kísérletek számát.
- **A megszakított felmérésnek nincs ideje.** Ha a játékos a felmérés vége előtt indít, az idő a
  döntésétől függne, ezért a riport `cancelled` állapotot ír idő nélkül.

## Mért szakaszok

| Szakasz                | Kezdete                                 | Vége                                              |
| ---------------------- | --------------------------------------- | ------------------------------------------------- |
| `probeMs`              | a grafikai próba indítása               | a próba utolsó mintája vagy időkorlátja           |
| `loadToControllableMs` | a sikeres kísérlet letöltésének kezdete | az első képkocka kirajzolva, az irányítás bekötve |

A választó a két szakasz között van. Ha a próba előbb végez, a további várakozás egyikbe sem számít.

## A riport mezői

- `version`, `resolution`: a csomag verziója és az elindított szint.
- `probe`: `completed`, `cancelled`, `failed` vagy `skipped`; `probeMs`: idő, vagy `null`, ha nem
  `completed`.
- `loadToControllableMs`, `attempts`.
- `cache`: `cold` (mind az öt fájl teljesen letöltődött), `warm` (egyik sem), `mixed`, vagy `unknown`,
  ha a böngésző nem adott adatot.
- `networkBytes`: a hálózaton átment adat; `fileBytes`: az öt fájl mérete. Ismeretlenül `null`.
- `requests`: fájlonként a kérés kezdete a betöltés kezdetéhez képest, az időtartam, a hálózati
  adat, a méret és a forrás.
- `device`: böngésző, grafikus eszköz, processzormagok, memória, `MAX_TEXTURE_SIZE`.
- `view`: az ablak mérete és a képpontarány.

## Érintett komponensek

- `src/main.ts`: `selectResolution()`, `loadUntilReady()`, `start()`: a szakaszhatárok jelzése.
- `src/diagnostics/startupReport.ts` (új): a riport típusa, összesítése és szövege, DOM nélkül.
- `src/diagnostics/startupRecorder.ts` (új): Performance markok, eszközadatok, küldés.
- `scripts/diagnostics-server.ts` (új), `vite.config.ts`: fogadás és kiírás a terminálba.
- `scripts/earth-server.ts`, `createHandler()`: ETag és 304.
- `playwright.config.ts`, `playwright.perf.config.ts` (új), `package.json`,
  `.github/workflows/startup-performance.yml` (új).
- Fejlesztői dokumentáció angolul: `docs/startup-performance.md` (új) és a kapcsolódó leírások.

Új függőség nincs.

## Hibakezelés és határesetek

- Hibával leállt vagy meg sem kezdett indulásnál nincs riport.
- A riport az első képkocka megjelenése után készül. A diagnosztika hibája csak konzolüzenet, a
  repülést nem érinti.
- Háttérben lévő lapnál a riport a visszatéréskor készül el.
- A szerver a kapott adatot ellenőrzi, és a vezérlőkaraktereket kiszűri a terminál elől.
- A késői fájlok (hullámok, zaj, városok) nem részei a riportnak.

## Elfogadási feltételek

1. **AC1:** Az `npm run test:perf` az 1K, 2K és 4K szintet új böngészőkörnyezetben (`cold`), majd
   ugyanabban újratöltve (`warm`) indítja el. Mind a hat futás riportjában külön, pozitív `probeMs` és
   `loadToControllableMs` van, és ezek a tesztfuttató termináljában megjelennek.
2. **AC2:** Ha a játékos a próba vége után 3 másodpercet vár a választón, ez egyik szakaszban sem
   jelenik meg. Hiba után a Retry gombra várás sem.
3. **AC3:** Hideg indításnál `networkBytes >= fileBytes`. Melegnél a `fileBytes` ugyanannyi, a
   `networkBytes` pedig kisebb nála. A két érték külön sorban szerepel.
4. **AC4:** A v1.3.0 referenciaértékei 662 042, 1 519 264 és 4 300 449 bájt. A valódi csomaggal mért
   `fileBytes` szintenként pontosan ennyi.
5. **AC5:** A 2K öt fájlja legfeljebb 2 MiB, ezt a mérés ellenőrzi. Az 1K és a 4K sorában az áll, hogy
   a cél nem vonatkozik rá, és a 4K mérete nem buktatja el a mérést.
6. **AC6:** A riport tartalmazza az öt kérés kezdetét, az eszközt és a nézetet.
7. **AC7:** `VITE_EARTH_DEBUG=true` mellett egy sikeres indítás után pontosan egy riport jelenik meg a
   fejlesztői szerver termináljában, hiba és sikeres Retry után is. Hibánál maradt indításnál egy sem.
   A lapon nincs új látható elem.
8. **AC8:** A riport közli a verziót, a felbontást és a gyorsítótár állapotát. Mentett kézi szintnél
   `probe: skipped`, idő nélkül.
9. **AC9:** Üres, `false` vagy más értéknél nem töltődik be a diagnosztikai modul, nincs Performance
   mark, üzenet vagy kiírás. Az automatikus ajánlás ekkor is elkészül.
10. **AC10:** `VITE_EARTH_DEBUG=true` mellett a `vite build` kimenetében nincs diagnosztikai kód,
    `NODE_ENV=development` esetén sem. A kész játék nem nyit WebSocketet, és nem küld diagnosztikai
    kérést.
11. **AC11:** A változatlan Föld-fájlra a helyi szerver egyező ETag esetén törzs nélküli 304-et ad, a
    megváltozott fájlra 200-at és az új tartalmat.
12. **AC12:** Az angol fejlesztői dokumentáció leírja a kapcsolót, az indítást, a riport mezőit és a
    mérést, és a README hivatkozik rá.

## Graphify queries

- `graphify explain "selectResolution()"`
- `graphify explain "loadUntilReady()"`
- `graphify explain "createHandler()"`
- `graphify query "vite config earth package build env dev server plugin"`
- `graphify query "graphics probe recommend resolution loading startup first frame"`
