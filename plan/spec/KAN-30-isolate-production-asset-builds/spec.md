# KAN-30: Isolate Production Asset Builds

## Cél

Előnézet, helyi build vagy tesztfutás ne használhasson éles Föld-adatokat. Az
éles (`remote`) forrást csak az engedélyezett `main` kiadási build választhatja.

Forrás: `docs/ideas/06-fold-betoltes.md`, 01.5. Függ: KAN-28. Blokkolja: KAN-31.

## Kizárások

- Az `EARTH_RELEASE_ENABLED` repóváltozó éles bekapcsolása.
- A Worker `/earth` útvonala, az R2-kötés és a Worker-próba.
- A böngészős betöltőmodul. A játék kódja ma nem olvassa a `VITE_EARTH_*`
  változókat, ezért a kapcsoló önmagában még nem változtatja meg a képet.
- A teljes Föld-csomag letöltése a CI-ban.

## Döntések

- **Kettős védelem:** a CI választja ki az éles értékeket, a `checkSource()` pedig
  a build előtt újra ellenőrzi a feltételt. Így egy elrontott workflow vagy egy
  helyi beállítás sem elég az éles forráshoz.
- **Egy build lépés:** a feltétel csak a build változóit választja ki, külön éles
  build lépés nincs.
- **Biztonságos alapérték:** hiányzó vagy kikapcsolt kapcsolónál a forrás `local`.

## Érintett komponensek

- `.github/workflows/ci.yml`, `checks` job: lockfájl-ellenőrzés, az éles értékek
  kiválasztása és átadása a build lépésnek.
- `.github/workflows/deploy.yml`: várhatóan nem változik. Már ma is a feltöltött
  `dist` artifactot telepíti, ezt a tesztek rögzítik.
- `scripts/earth-server.ts`: a `checkSource()` és a hívása az `earthAssets()`
  pluginban.
- Tesztek: `tests/deployment-workflow.test.ts`, `tests/earth-server.test.ts`.
- Fejlesztői dokumentáció, angolul: `docs/ci.md`, `docs/earth-assets.md`.

Új függőség nem kell.

## Interfészek és adatok

### A kiadási feltétel

Mindhárom feltételnek egyszerre kell teljesülnie:

| Adat             | Elvárt érték      | A CI-ban                     | A `checkSource()`-ban   |
| ---------------- | ----------------- | ---------------------------- | ----------------------- |
| esemény          | `push`            | `github.event_name`          | `GITHUB_EVENT_NAME`     |
| ref              | `refs/heads/main` | `github.ref`                 | `GITHUB_REF`            |
| kiadási kapcsoló | `true`            | `vars.EARTH_RELEASE_ENABLED` | `EARTH_RELEASE_ENABLED` |

A `checkSource()` ezeket csak a folyamat környezetéből olvassa, `.env` fájlból
nem. A `GITHUB_*` értékeket a GitHub runner állítja be.

### A `checks` job lépései

1. `npm ci`
2. **Új:** `npm run check:earth:lock`
3. `npm run lint`, `npm run format:check`, `npm test`
4. **Új:** az éles értékek kiválasztása. Csak a kiadási feltétel mellett fut, és a
   lépés kimeneteként adja át az értékeket.
5. `npm run build` az alábbi változókkal
6. A `dist` feltöltése, a coverage mérése és a coverage-küszöb ellenőrzése,
   változatlanul

A build lépés változói:

| Változó                     | Kiadási build | Minden más futás     |
| --------------------------- | ------------- | -------------------- |
| `VITE_EARTH_ASSET_SOURCE`   | `remote`      | `local`              |
| `VITE_EARTH_ASSET_BASE_URL` | `/earth`      | üres                 |
| `VITE_EARTH_RESOLUTION`     | `4k`          | üres                 |
| `VITE_EARTH_DEBUG`          | `false`       | üres (kikapcsolva)   |
| `EARTH_RELEASE_ENABLED`     | `true`        | a repóváltozó értéke |

Ezeket csak a build lépés kapja meg, a workflow, a job és a többi lépés nem.

### A `checkSource()` viselkedése

| Forrás            | Parancs             | Eredmény                                   |
| ----------------- | ------------------- | ------------------------------------------ |
| üres vagy `local` | bármelyik           | elfogadja                                  |
| `remote`          | build               | csak a kiadási feltétel mellett fogadja el |
| `remote`          | dev, smoke, preview | mindig hiba                                |
| bármely más érték | bármelyik           | mindig hiba                                |

A hiba a szerver indulása és a build előtt keletkezik, így egyetlen kérés sem
indul. Az üzenet megnevezi a változót, a kapott értéket és a kiadási feltételt.

### Felelősségek

- **Build (`checks`):** ellenőriz, kiválasztja a forrást és futásonként egy `dist`
  csomagot készít. Cloudflare- vagy R2-hitelesítő adatot nem kap.
- **Deploy:** ugyanannak a futásnak a `dist` csomagját telepíti. Nem épít újra,
  és nem dönt a forrásról. Csak ez kap Cloudflare hitelesítő adatot.

## Szélső esetek és hibakezelés

- **Hibás vagy hiányzó lockfájl:** a `checks` leáll a lint előtt. Nem készül
  `dist`, a smoke és a deploy nem indul el.
- **A kapcsoló más írásmódja (`TRUE`):** a GitHub kifejezései nem különböztetik meg
  a kis- és nagybetűt, a `checkSource()` viszont pontosan `true` értéket vár. Ilyenkor
  a build érthető hibával leáll, és nincs telepítés.
- **Egyéb kapcsolóérték (`false`, `1`, `yes`, üres):** kikapcsoltnak számít.
- **Forkból nyitott PR:** a repóváltozó hiányozhat; a forrás ekkor is `local`.
- **A kapcsoló átállítása:** nem indít buildet. A következő `main` push vagy egy
  újrafuttatott `main` futás használja az új értéket.
- **Szándékos helyi megkerülés:** aki mindhárom környezeti változót kézzel beállítja,
  helyben is készíthet `remote` buildet. Ez hitelesítő adatot nem ad, és nem telepít.

## Elfogadási kritériumok

Az AC1–AC10 a jegy számozását követi, az AC11–AC12 kiegészítés.

- **AC1:** A `checks` jobban a `check:earth:lock` közvetlenül az `npm ci` után, a
  build előtt fut, és a hibája nincs elnyomva. Hibás lockfájlnál a parancs nem nulla
  kóddal lép ki. Sikertelen `checks` mellett a deploy feltétele hamis.
- **AC2:** A lint, a formázás, a tesztek, a build, a coverage és a coverage-küszöb
  lépései megmaradnak. A `browser-smoke` továbbra is a `develop` és a `main` ágra
  nyitott PR-nál fut, a `checks` után.
- **AC3:** `develop` push, valamint `develop` és `main` ágra nyitott PR esetén a
  build `local` forrást kap hiányzó, `false` és `true` kapcsolóval is.
- **AC4:** A PR smoke próbája `smoke` módban, az `e2e/fixtures/earth/` mintával fut.
  `VITE_EARTH_ASSET_SOURCE=remote` mellett PR-környezetben a build és a smoke szerver
  is a változót megnevező hibával leáll, mielőtt kérést szolgálna ki vagy indítana.
- **AC5:** `main` push esetén hiányzó vagy `false` kapcsolóval a build `local`
  forrást kap, sikeres, és a kimenetben ott van a változatlan `earth.png`.
- **AC6:** `main` push és `EARTH_RELEASE_ENABLED=true` esetén a build pontosan a
  `remote`, `/earth`, `4k` és `false` értékeket kapja, és a `checkSource()`
  elfogadja őket. Az eseménymátrix egyetlen más esete sem kap `remote` értéket.
- **AC7:** A workflow-k a kapcsolót csak a `vars.EARTH_RELEASE_ENABLED` értékéből
  olvassák, nem állítják be, és nincs bekapcsolt alapértéke. A `docs/ci.md` leírja,
  hogy a sikeres Worker-próbáig kikapcsolva marad. Kézi ellenőrzés: a repóváltozó
  hiányzik vagy `false`.
- **AC8:** A `ci.yml` pontosan egy `npm run build` lépést és egy `dist` feltöltést
  tartalmaz, a `deploy.yml` egyet sem.
- **AC9:** A deploy a `dist` nevű artifactot tölti le a `dist` mappába, és nem futtat
  telepítő vagy build npm-parancsot.
- **AC10:** A `ci.yml` workflow-szintű `env` blokkja, valamint a `checks` és a `smoke`
  job nem hivatkozik `secrets` értékre, Cloudflare hitelesítő adatra vagy R2-kulcsra.
- **AC11:** A `checkSource()` a `remote` buildet elutasítja, ha a három feltétel
  bármelyike hiányzik vagy eltér, production módban is. `.env` fájlba írt feltételek
  nem engedélyezik. A dev, a smoke és a preview teljesülő feltételek mellett is
  elutasítja.
- **AC12:** A `docs/ci.md` angolul leírja az új lépéseket, az eseménymátrixot, a
  kapcsolót, valamint a build és a deploy felelősségét. A `docs/earth-assets.md`
  „Asset source” része az új szabályt írja le. A `lint`, a `typecheck` és a
  `format:check` sikeres.

A „futásonként egy build” a telepíthető `dist` csomagra vonatkozik. A
`build-env.test.ts` és az `earth-server.test.ts` ideiglenes mappába készülő
próbabuildjei megmaradnak.

## Graphify queries

- `graphify explain "deployment-workflow.test.ts"`
- `graphify explain "checkSource()"`
- `graphify explain "earth-server.test.ts"`
- `graphify query "deployment workflow test CI build production earth asset source"`
- `graphify explain "Asset source"`
