# KAN-002: A böngészős tesztek (`browser-smoke`) shardolása és időkorlátja

## Cél

A `browser-smoke` job ma egy gépen, 2 workerrel futtatja a teljes Playwright-csomagot
(337 teszt, kb. 26 perc). A cél, hogy a PR visszajelzése gyorsabb legyen (várhatóan
8–10 perc), és egy elakadt futás ne foglaljon órákig gépet.

## Nem cél

- A tesztek szűkítése, törlése vagy átírása.
- A workerek számának növelése egy gépen.
- A `checks` és a `deploy` job működésének módosítása.
- A GitHub rulesetek módosítása.

## Megközelítések

|                    | Megoldás                        | Becsült idő | Hátrány                                   |
| ------------------ | ------------------------------- | ----------- | ----------------------------------------- |
| **A (választott)** | 4 shard + `fullyParallel: true` | 8–10 perc   | Egy fájl tesztjei is párhuzamosan futnak. |
| B                  | 4 shard, fájlonkénti elosztás   | 13–15 perc  | Egyenetlen (128/100/54/70 teszt).         |
| C                  | 4 shard, nagy fájlok szétvágva  | 9–11 perc   | Sok átírás, az egyensúly újra elromlik.   |

## Érintett komponensek

- `.github/workflows/ci.yml`: `smoke` job
- `playwright.config.ts` (a `playwright.perf.config.ts` örökli, de ott `workers: 1` marad)
- `tests/deployment-workflow.test.ts`
- `e2e/earth.e2e.ts` (a build parancsa)
- `docs/ci.md`, `docs/browser-tests.md`

## Interfész- és adatváltozások

- A `smoke` job mátrixot kap: `shard: [1, 2, 3, 4]`, `fail-fast: false`.
- A job neve `browser-smoke (<shard>)`, a job azonosítója marad `smoke`.
- A tesztlépés: `npm run test:smoke -- --shard=<shard>/4`.
- A job `timeout-minutes: 30` korlátot kap (shardonként érvényes, a telepítéssel együtt).
- A `playwright.config.ts` kap egy `fullyParallel: true` beállítást. Ez helyben is érvényes.

## Szélső esetek és hibakezelés

- Ha egy shard elbukik, a többi végigfut; a `needs.smoke.result` ekkor `failure`, nincs deploy.
- Ha egy shard túllépi a 30 percet, a GitHub megszakítja, és nincs deploy.
- Új commit a PR-en: a meglévő `concurrency` mind a 4 shardot megszakítja.
- A ruleset kötelező checkjei (`checks`, `check-source-branch`) nem változnak, ezért
  összefogó `browser-smoke` job nem kell.
- Saját szervert vagy buildet indító tesztcsoportok (`flight-report`, `startup-report`,
  `earth`) workerenként futtathatják a `beforeAll`-t. A szerverek szabad portot kérnek, a
  buildek külön ideiglenes mappába írnak. A Vite viszont projektenként egy buildet enged,
  ezért minden tesztből indított build `--bypass-lock` kapcsolót kap (az
  `e2e/earth.e2e.ts`-ben ez hiányzott, és párhuzamos futásban elbukott).
- Ha a párhuzamosítás ingadozó tesztet hoz felszínre, azt külön jelezni kell; a teszt
  kikapcsolása vagy `retries` bevezetése nem része ennek a feladatnak.

## Elfogadási kritériumok

- **AC1:** A `ci.yml` `smoke` jobja 4 elemű `shard` mátrixot használ `fail-fast: false`
  beállítással, és a neve tartalmazza a shard sorszámát.
- **AC2:** A tesztlépés `--shard=<shard>/N` kapcsolóval fut, ahol `N` megegyezik a mátrix
  elemszámával, a mátrix elemei pedig pontosan `1..N`.
- **AC3:** A `smoke` jobnak `timeout-minutes: 30` korlátja van.
- **AC4:** A `playwright.config.ts` exportált konfigurációjában `fullyParallel` értéke `true`.
- **AC5:** A `smoke` job feltétele változatlan (PR `develop`/`main` felé fut, push-ra nem),
  a `needs: checks` megmarad, és a `deploy` csak sikeres `smoke` eredménnyel indul PR-en.
- **AC6:** A `docs/ci.md` leírja a shardingot és az időkorlátot, a `docs/browser-tests.md`
  a párhuzamos futást és egy shard helyi futtatását.
- **AC7 (a PR CI-futásán ellenőrizhető):** mind a 4 shard sikeres, együtt ugyanannyi
  tesztet futtatnak, mint a teljes csomag, és a leglassabb shard 15 percen belül végez.

## Graphify queries

- `graphify query "CI workflow browser smoke job checks deploy"`
- `graphify query "deployment workflow test ciJob smoke condition"`
- `graphify explain "browser-tests.md"`
- `graphify query "playwright config dev server startVite"`
