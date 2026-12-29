# KAN-48: Benchmark Earth Rendering

## Cél

A grafikai ajánlás és a kéréskorlát mérésekre épül. Repülés közben a fejlesztő 5 másodpercenként
összesítést lát a terminálban, és egy paranccsal bármely eszközön megismételheti ugyanazt a mérést.

Források: a KAN-48 jegy és `docs/ideas/06-fold-betoltes.md`, 14.2. Függ: KAN-47, KAN-39, KAN-41.
Blokkolja: KAN-52, KAN-58.

## Kizárások

- A Worker konfigurálása, az éles Worker és az R2 használata, éles terheléses teszt.
- Mérőfelület a játékban. A mérőoldal külön, fejlesztői lap, és nincs benne a buildben.
- A grafikus memória bájtban: a böngésző nem adja meg.

## Kiindulási állapot

- A KAN-47 óta `VITE_EARTH_DEBUG=true` mellett egy indulási riport megy a terminálba.
- A grafikai próba küszöbei ideiglenesek, a `quality.ts` erre a jegyre vár.
- A minőségváltás újratölti a lapot, ezért futás közben nincs textúracsere.
- A repülés Dél-Afrikából indul észak felé, ott alig látszik víz, tehát a vízeffektek ára nem mérhető.

## Döntések

A fejlesztő kérésére az ajánlott megoldások kerültek be.

- **A repülési mérő a KAN-47 modulja mellett, ugyanazzal a feltétellel töltődik be.** Saját képkocka-
  figyelője van, így a játék ciklusa nem változik. Elvetve: hívás a `drawFrame()`-ben.
- **Fix méretű puffer, 2048 minta.** Ez 5 másodpercre 400 Hz-ig elég. Afölött a legrégebbi minta
  íródik felül. Az FPS és az átlag ekkor is minden képkockából számol.
- **Az ablakok az aktív repülés idejéhez igazodnak** (5, 10, 15 s…), ezért nem csúsznak el. A háttérben
  töltött idő nem számít.
- **Külön mérőoldal, amely a változatlan játékot egy keretben futtatja** (`npm run benchmark`). A
  képkockákat kívülről méri, ezért kikapcsolt diagnosztikával is ugyanaz a mérőeszköz. Telefonon is
  csak egy címet kell megnyitni. Elvetve: csak Playwright, mert a szoftveres rajzolás nem valódi eszköz.
- **Mérési módban a repülés a Mozambiki-csatornánál indul,** ahol a képen szárazföld, part és óceán is van.
- **A vízeffektek nélküli mérésnél a mérőszerver nem adja oda a három víztextúrát.** A játék kódja így
  nem tud a mérésről.
- **A küszöbök csak több eszköz alapján válnak véglegessé.** Az asztali eredmények most készülnek el, a
  telefon mérését a fejlesztő végzi. Addig a dokumentum jelöli a hiányzó sort, és a küszöbök ideiglenesek.
- **A kéréskorlát javaslat,** a mért legsűrűbb ablakból és egy leírt feltevésből (hány játékos lehet egy
  IP mögött). A beállítása KAN-58.

## A repülési riport mezői

- `resolution`, `activeSeconds` (az aktív repülés eddigi ideje), `frames`.
- `fps`, `averageMs`, `p95Ms`: képkockaszám osztva az aktív idővel, átlag, és a legközelebbi rang szerinti 95. percentilis.
- `samples`, `capacity`: a tárolt minták száma és a puffer mérete.
- `drawCalls`, `triangles`: az ablak utolsó képkockájából.
- `textures`, `geometries`: darabszám, nem memória.
- `memory`: módszer és bájt (`performance.memory.usedJSHeapSize`), vagy `null`, ha nem elérhető.

## A mérőoldal

- **Indulás:** szintenként hideg és meleg, ismételve: az első Föld-kéréstől a HUD megjelenéséig.
- **Repülés:** szintenként vízeffektekkel és nélkülük, 3 másodperc bemelegítés után 10 másodperc.
- **Újrapróbálás:** egy hibás fájl, Retry, majd az erőforrások száma a hibátlan indításéval együtt.
- **Kérések:** az öt induló, a három vízi, a városlista és az újrapróbálás időpontja, a legsűrűbb
  1, 10 és 60 másodperc.
- **Próba:** a játék saját próbája ismételve, a mediánnal, a P95-tel és az ajánlott szinttel.
- Nézet: teljes ablak, vagy telefon méretű keret.
- Az eredmény Markdown-táblázat a szerver termináljában.

## Érintett komponensek

- `src/diagnostics/flightReport.ts`, `flightRecorder.ts` (új), `startupRecorder.ts`.
- `scripts/diagnostics-server.ts`: a repülési riport kiírása; `scripts/benchmark-server.ts` (új).
- `src/main.ts`, `start()`: mérési módban más kezdőpont és olvasható renderer.
- `e2e/benchmark/` (új): a mérőoldal és az eredmények összesítése.
- `src/earth/quality.ts`, `package.json`, `vite.config.ts`, `e2e/startup.perf.ts`.
- Dokumentáció angolul: `docs/performance.md`, `docs/performance-baseline.md` (új) és a kapcsolódók.

Új függőség nincs.

## Hibakezelés és határesetek

- 5 másodpercnél hosszabb kihagyásnál egy riport készül, nem több egyszerre.
- Elveszett WebGL-kapcsolat után nincs több riport.
- A kapott üzenetet a szerver a KAN-47 szabályai szerint szűri.
- A mérőoldal elakadt indításnál 60 másodperc után hibát ír a terminálba.

## Elfogadási feltételek

1. **AC1:** Azonos útvonalon asztali és mobil eszközről is van mérés az 1K, 2K és 4K szintről,
   vízeffektekkel és nélkülük, a `docs/performance-baseline.md` fájlban.
2. **AC2:** A mérőoldal táblázataiban szerepel az indulási idő (hideg, meleg), az átlagos és P95
   képkockaidő, a memória, és az újrapróbálás utáni textúra- és geometriaszám.
3. **AC3:** Több eszköz mérései alapján dokumentált a próba időkerete és a szintek küszöbe.
4. **AC4:** Az ajánlást eszközönként legalább öt ismételt próba ellenőrzi, és az eredmény dokumentált.
5. **AC5:** A mért időbeli eloszlásból dokumentált javaslat van az IP-nkénti korlátra és időablakra. A
   számítás csak a `/earth/` kéréseket veszi figyelembe.
6. **AC6:** Tesztórával 15 másodperc aktív repülés alatt pontosan három repülési és egy indulási riport
   jelenik meg a terminálban, és pontosan ennyi diagnosztikai üzenet megy ki.
7. **AC7:** A riport szövege tartalmazza az összes fenti mezőt mértékegységgel. Memóriaadat nélkül azt
   írja, hogy nem elérhető.
8. **AC8:** Több ablak után a tárolt minták száma legfeljebb a puffer mérete. Újrapróbálás és
   minőségváltás után a textúrák és geometriák száma megegyezik az egyenes indításéval.
9. **AC9:** Azonos eszközön és útvonalon a mérőoldal rögzíti az indulási idő, az átlagos és a P95
   képkockaidő eltérését be- és kikapcsolt diagnosztikával, és az eredmény dokumentált.
10. **AC10:** Kikapcsolt diagnosztikával 15 másodperc aktív repülés alatt nulla diagnosztikai üzenet és
    kérés keletkezik, és az automatikus ajánlás elkészül.
11. **AC11:** A buildben nincs repülési mérő, mérőoldal vagy mérési mód, bekapcsolt változókkal sem.
12. **AC12:** Az angol leírás tartalmazza a mezőket, a mértékegységeket és az összehasonlító mérés
    menetét telefonon is.

## Graphify queries

- `graphify explain "createStartupRecorder()"`
- `graphify explain "startupReports()"`
- `graphify explain "measureFrameTimes()"`
- `graphify query "startup recorder diagnostics report frame loop renderer info"`
- `graphify path "main.ts" "createStartupRecorder()"`
