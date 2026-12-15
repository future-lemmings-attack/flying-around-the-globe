# CI/CD bevezetése GitHub Actions alapon

Állapot: ötlet, nincs megvalósítva. A repóban jelenleg nincs `.github/workflows`.

## Kiindulási helyzet

- Vite + three.js, TypeScript (ES modulok)
- Tesztek: `npm test` (Vitest, a `tests/` mappában)
- Build: `npm run build` (statikus `dist/`)
- Node 24 az előírt verzió (`.nvmrc`)

## 1. fázis: alap CI

Trigger: `pull_request` és `push` a `main` ágra.

Lépések: `actions/checkout`, `actions/setup-node` (npm cache), `npm ci`, `npm test`, `npm run build`, majd a `dist/` feltöltése artifactként.

Érdemes beállítani:

- `concurrency` + `cancel-in-progress`, hogy ne fussanak a felesleges régi futások
- `permissions: contents: read` alapértelmezésnek, csak ott bővítve, ahol kell
- a Node verzió egy helyen legyen (`.nvmrc` vagy `engines`), a workflow `node-version-file`-ból olvassa
- branch protection: a `main` csak zöld CI-jal merge-elhető

## 2. fázis: minőségi kapuk

| Kapu         | Eszköz                         | Megjegyzés                                              |
| ------------ | ------------------------------ | ------------------------------------------------------- |
| Lint         | ESLint                         | `eslint:recommended` elég kezdésnek                     |
| Formázás     | Prettier `--check`             | vagy Biome, ha egy eszköz kell                          |
| Coverage     | Vitest coverage és küszöbök    | küszöb csak a tiszta logikára (`flight.ts`, `trail.ts`) |
| Bundle méret | `size-limit`                   | a three.js miatt fontos                                 |
| Asset méret  | egyszerű script                | az `earth.png` ne nőjön kontroll nélkül                 |
| Függőségek   | Dependabot vagy Renovate       | three és vite külön csoportban                          |
| Biztonság    | `npm audit --omit=dev`, CodeQL | ütemezve is (heti)                                      |

### Coverage küszöb részletesen

Kiindulás: a tesztelhető logika kicsi (`src/flight.ts`, `src/trail.ts`, ezekhez van teszt). A `src/main.ts` a three.js jelenetet, a DOM-ot és a bemenetet köti össze, ezt egységtesztekkel nem érdemes mérni.

Elvek:

1. **Csak a logikára szabunk küszöböt**, a `main.ts` kimarad a mérésből. Ha az egész `src` benne van, a `main.ts` miatt a szám félrevezető lenne, és a küszöb vagy értelmetlenül alacsony, vagy folyton piros lenne.
2. **Soronként és ágankénti küszöb külön.** Javaslat a logikai fájlokra: sor 90%, ág 80%. Ilyen kis fájloknál a 100% is elérhető, de nem cél: az utolsó néhány százalék gyakran csak mesterséges tesztet hoz.
3. **A küszöb csak lefelé védjen (ratchet).** Az induló érték az aktuális mért érték kicsit lefelé kerekítve, majd csak felfelé emeljük. Így a coverage nem romolhat, de nem kell hozzá egyszerre sok új tesztet írni.
4. **Ne a szám legyen a cél.** A küszöb a regressziót fogja meg. A tényleges minőséget a tesztek tartalma adja (határesetek: nulla sebesség, a Föld körüli átfordulás, üres nyom).
5. **Új fájl, új teszt:** amikor a `src` alá új logikai modul kerül, kerüljön be a mért fájlok közé is.

Szigorúság szintjei:

| Szint                  | Beállítás                                          | Mikor                                        |
| ---------------------- | -------------------------------------------------- | -------------------------------------------- |
| Laza                   | csak riport, nincs bukás                           | első bevezetéskor, amíg megnézzük a számokat |
| Közepes (**javasolt**) | logikai fájlokon sor 90% / ág 80%, ratchet         | a jelenlegi méretű projektnek                |
| Szigorú                | 100% a logikára, plusz diff-coverage az új sorokra | csak ha a logika jelentősen nő               |

Technikai megvalósítás: a Vitesthez coverage-szolgáltatót és a két logikai fájlra vonatkozó küszöböket kell beállítani. A pontos számokat az első futás után kell meghatározni a ténylegesen mért értékek alapján. A PR-ban a riport (összefoglaló a job summary-ban) segít a reviewernek, külső szolgáltatás (Codecov) nem kell.

## 3. fázis: deploy

A kimenet statikus, ezért több egyszerű út van.

| Opció                                 | Előny                              | Hátrány                                                            |
| ------------------------------------- | ---------------------------------- | ------------------------------------------------------------------ |
| GitHub Pages (`actions/deploy-pages`) | nincs külső szolgáltatás, ingyenes | nincs PR-onkénti preview; a Vite `base` útvonalat be kell állítani |
| Cloudflare Pages                      | PR preview URL, gyors CDN          | külső fiók, token kezelés                                          |
| Netlify / Vercel                      | PR preview, egyszerű               | külső fiók                                                         |

Vizuális appnál a PR preview URL a legnagyobb nyereség: a reviewer kipróbálja a repülést, nem csak a diffet olvassa.

**Döntés: Vercel.** A PR preview igény megvan, és a Vercel ezt alapból adja, így nincs jobb alternatíva a követelményekre. A Cloudflare Pages egyenértékű opció (szabadabb ingyenes keret), de nincs ok váltani.

Vercel beállítás (döntés: a deploy a CI sikeréhez kötött, ezért **GitHub Actionből deployolunk**):

- A Vercel projektben a **Git auto-deploy kikapcsolva** (`vercel.json`: `"git": {"deploymentEnabled": false}`), különben a Vercel a CI-tól függetlenül is építene.
- A workflow a tesztek és a build után hívja a `vercel` CLI-t: PR-ra **preview** deploy, `main`-re **production** deploy (`--prod`). A deploy job `needs: test-build`, így piros CI mellett nincs deploy.
- A PR-ba a preview URL-t a workflow kommentben visszaírja (vagy GitHub `environment` deployment státuszként jelenik meg).
- Szükséges titkok (GitHub Secrets): `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` (az utóbbi kettő a `vercel link` után a `.vercel/project.json`-ban van). A `.vercel/` mappa ne kerüljön a repóba.
- Fork PR-oknál a titkok nem elérhetők, ott a preview deploy kimaradna. Fork PR-ok nem várhatók, ezért ez nem kezelendő.
- Framework preset: Vite, build parancs `npm run build`, kimenet `dist`.

Alternatíva, ha a workflow karbantartása sok lenne: a Vercel Git integráció maradjon be, és a Vercel **Deployment Checks** funkciója tartsa vissza a production promotiont a GitHub check sikeréig. Ez csak a productiont védi (a preview ettől még elkészül), és a csomagszint-elérhetőségét a bevezetés előtt ellenőrizni kell.

- Bázis útvonal: a Vercel gyökéren szolgál, ezért a `vite.config` nélkül is jó (a `main.js` a `import.meta.env.BASE_URL`-t használja a textúrához, ami gyökéren `/`). Ha mégis GitHub Pages-re váltanánk, a `base` beállítás kell.
- Hobbi, nem kereskedelmi használatra az ingyenes (Hobby) csomag elég. Kereskedelmi projektnél a feltételeket ellenőrizni kell.

## 4. fázis: release

- `v*` tagre GitHub Release a `dist.zip`-pel
- verziókezelés: `release-please` vagy `changesets` (Conventional Commits alapon)

## 5. fázis: böngészős tesztek (opcionális)

- Playwright smoke teszt: betölt az oldal, van canvas, nincs konzolhiba, a W/A/D billentyűre változik az állapot
- A headless Chromium WebGL-je SwiftShaderrel fut CI-ban, ezért működik
- Screenshot-összehasonlítás csak fix kamerával és fix seeddel, különben zajos
- Lighthouse CI a betöltési idő követésére

## Mintaváz (1. fázis)

```yaml
name: CI
on:
  pull_request:
  push:
    branches: [main]
concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true
permissions:
  contents: read
jobs:
  test-build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc
          cache: npm
      - run: npm ci
      - run: npm test
      - run: npm run build
      - uses: actions/upload-artifact@v4
        with:
          name: dist
          path: dist
```

## Javasolt sorrend

1. Alap CI
2. Deploy (Pages vagy Cloudflare)
3. ESLint, Prettier, Dependabot
4. Playwright smoke teszt

## Döntések

- **Deploy:** Vercel. Alternatíva (Cloudflare Pages) nem szükséges.
- **Deploy a CI-hoz kötve:** igen. A deploy GitHub Actionből fut (`needs: test-build`), a Vercel Git auto-deploy ki van kapcsolva.
- **PR preview:** igen, a CI-ból indított preview deploy adja, az URL a PR-ba visszaíródik.
- **`.nvmrc`:** igen, Node 24, lásd lent.
- **Fork PR-ok:** nem várhatók, ezért a titkokat használó preview deploy minden PR-ra működik.
- **Coverage:** közepes szigor, csak a logikai fájlokra (`flight.js`, `trail.js`), sor 90% / ág 80%, ratchet jelleggel, a Node 24 beépített küszöbkapcsolóival (`c8` nélkül). Az első futás mért értéke alapján finomítandó.
- **`.env`:** nem kerül a CI-ba és a buildbe. Ellenőrizve: a `src`, `tests` és `index.html` nem használ `process.env`-et vagy egyedi `import.meta.env` változót, csak a beépített `import.meta.env.BASE_URL`-t. Ha később titkok vagy környezeti változók kellenek, akkor GitHub Secrets (CI) és Vercel Environment Variables (deploy) a hely, a `.env` pedig maradjon lokális és gitignore-olt. A kliensoldali kódba kerülő `VITE_` változók nyilvánosak, ide titok nem kerülhet.

## Node verzió: `.nvmrc`

Döntés: **Node 24**, `.nvmrc`-ben, a CI `node-version-file: .nvmrc`-ből olvassa.

Teendők:

- `.nvmrc` a repó gyökerében, egyetlen sor: `24`
- `package.json`: `"engines": { "node": ">=24" }`
- Vercel: a projekt Node beállítása 24.x legyen. **A Vercel nem olvassa az `.nvmrc`-t**, ott az `engines` mező vagy a projekt beállítása számít, ezért a három helyen ugyanazt a főverziót kell tartani.
- README: a "Node.js 20.19 vagy újabb" mondat átírása 24-re, hogy ne mondjon ellent az `.nvmrc`-nek
- A gépen most Node 20.20 van, a fejlesztőknek `nvm use` (vagy `fnm`, `mise`) kell. A `npm ci` az `engines` miatt figyelmeztet, ha a verzió nem egyezik.

Következmény: a Node 24 megfelel a Vite követelményeinek, a beépített coverage küszöb használható (nincs `c8`), és a Node 20 megszűnt támogatásával sincs gond.

## Nyitott kérdések

- A coverage küszöb pontos értéke az első futás mért számai alapján.
- A Node 24 beépített coverage kapcsolóinak ellenőrzése az első bevezetéskor.

## Kiegészítés (2026-12-11 17:09): hogyan tovább a `main` / `develop` modellel

Jelenlegi állapot: `.github/workflows/ci.yml` (lint, typecheck, test, build) és `protect-main.yml` (main-be csak a `develop` ágról jöhet PR) létezik, a `develop`-ra ruleset van. Az 1. fázis tehát nagyrészt megvan, de eltér a mintavázlattól.

### Az `ci.yml` finomítása (kis, biztos nyereségek)

- **Dupla futás:** `on: push` + `pull_request` minden PR-ra kétszer fut (az ágra és a PR-ra is). Javaslat: `push` csak `main` és `develop` ágra, `pull_request` marad.
- `npm install` helyett **`npm ci`** (reprodukálható, a lockfile-t nem módosítja).
- `setup-node`: `node-version-file: .nvmrc` és `cache: npm` (a `.nvmrc` már létezik, a `24` beégetés helyett abból olvasson).
- `concurrency` + `cancel-in-progress`, `permissions: contents: read` (lásd a mintavázat).
- **Prettier `--check`** lépés: a husky/lint-staged csak lokálisan véd, a CI-ban `HUSKY: 0`, tehát a formázást most semmi nem ellenőrzi szerveroldalon. Kell hozzá egy `format:check` script.
- `dist/` artifact feltöltés a build után (a deploy job ezt használhatja újra).
- **A job neve (`checks`) lesz a required status check neve** a rulesetekben. Ha átnevezzük, a ruleset elakad, ezért előbb döntsük el a nevet, és ne változtassuk.

### Rulesetek összehangolása

| Ág        | Szabály                                                                                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `develop` | PR kötelező, required check: `checks`, force-push és törlés tiltva, branch up to date, a feature ágak ide mennek (squash merge)                                           |
| `main`    | PR kötelező, required checkek: `checks` és `check-source-branch`, csak `develop`-ból; merge commit (hogy a develop és main története ne csússzon szét), force-push tiltva |

- A `protect-main.yml` csak akkor véd, ha a **required checkek közé fel van véve**. Ez a ruleset-ben ellenőrizendő, különben csak piros X, de merge-elhető.
- A `protect-main` triggere `edited` is, ez jó (a base ág átállítását is elkapja).
- A `develop`-ra is lehet egy kis workflow, ami a feature ágak elnevezését vagy a PR címét (Conventional Commits) ellenőrzi, ha a release-please-t bevezetjük.

### Új workflow-k, javasolt sorrendben

1. **`deploy.yml` (Vercel)**: `pull_request` a `develop`/`main` ellen → preview deploy + URL komment; `push` a `main`-re → `--prod`. `needs` a CI-ra (vagy `workflow_run`). Opcionálisan a `develop` push egy stabil staging aliasra megy, így a `develop` mindig kipróbálható. Titkok: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`.
2. **`dependabot.yml`** (nem workflow, de a `.github/` része): npm heti, `target-branch: develop`, three és vite külön csoport, GitHub Actions verziók is frissüljenek.
3. **`codeql.yml` + heti `npm audit --omit=dev`** ütemezve (`schedule`), nem blokkoló a PR-ban, hanem issue/riport.
4. **Coverage** a `ci.yml`-be (közepes szint, a fenti terv szerint), job summary-val.
5. **`release.yml`**: a `develop → main` merge után `release-please` (vagy tag + GitHub Release `dist.zip`-pel). A release PR a `main`-en keletkezik, ezért a `protect-main` szabálya kivételt igényel (a release-please ága nem `develop`), vagy a release-please a `develop`-ra célozzon, és a verziólépés a normál `develop → main` PR-ral menjen. Ez döntést kér.
6. **Back-merge `main → develop`** release után (automatikus PR), hogy a verziócommit és a merge commit ne hiányozzon a `develop`-ból. Ez csak akkor kell, ha a release commit közvetlenül a `main`-re kerül.
7. **Playwright smoke** (opcionális, 5. fázis) külön job, `needs: checks`, csak `main`/`develop` PR-on.

### Kisebb higiéniai ötletek

- `.github/pull_request_template.md` (mi változott, hogyan próbáltam ki, képernyőkép/preview link) és `CODEOWNERS`.
- Automatikus ágtörlés merge után (repo beállítás, nem workflow).
- `actions/*` verziók pinelése (legalább major, később SHA) és a Dependabot frissítse őket.
- `timeout-minutes` minden jobra (pl. 10), hogy egy beragadt futás ne égesse a perceket.
- Releasenél a `HUSKY=0` env megmarad, de a `prepare` script miatt ellenőrizni, hogy `npm ci` a CI-ban nem próbál hookot telepíteni (a `HUSKY=0` ezt kezeli).

### Nyitott döntések (új)

- ~~A release-please vagy kézi tag legyen?~~ Eldőntve: kézi tag, lásd lent.
- ~~Kell-e staging a `develop`-ra, vagy elég a PR preview?~~ Eldőntve: elég a PR preview, lásd lent.
- ~~A `main`-re merge commit vagy squash legyen?~~ Eldőntve: `develop → main` merge commit, feature → `develop` squash, lásd lent.
- ~~Kell-e legalább 1 jóváhagyás a `develop` PR-okhoz?~~ Eldőntve: igen, 1 jóváhagyás kötelező, lásd lent.

### Javaslat a következő lépésre

Először az `ci.yml` finomítása (dupla futás, `npm ci`, `.nvmrc`, concurrency, prettier check), mert ez kicsi és minden további ezen épül. Utána a `deploy.yml` a PR preview-val, majd a `dependabot.yml`.

## Döntés (2026-12-11 17:15): release és Conventional Commits

**Release: kézi tag (C variáns).** `develop → main` merge után a `vX.Y.Z` tag kézzel készül (parancssorból vagy a GitHub Release felületén). A `v*` tagre egy workflow buildel, feltölti a `dist.zip`-et, és `generate_release_notes: true`-val a GitHub a merge-elt PR-okból release notes-t ír. Nincs release PR, nincs külön token, nincs back-merge. Ha később kényelmetlen lesz, a release-please a `develop`-ra célozva (B variáns) olcsón bevezethető. Ez a konvenció-kényszerítés miatt már most előkészített.

**Conventional Commits kötelező, hibával.** Három szint, mind kell, mert mást fognak meg:

| Szint                             | Eszköz                                                          | Mit fog meg                                                               | Megkerülhető?          |
| --------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------- |
| Lokális `commit-msg` hook         | `commitlint` + husky (`.husky/commit-msg`)                      | hibás commit üzenet commitkor, azonnali visszajelzés                      | igen (`--no-verify`)   |
| CI: PR-cím ellenőrzés             | `amannn/action-semantic-pull-request` (vagy commitlint a címre) | a **squash merge után a `develop`-ra kerülő commit üzenet**, ami a PR cím | nem, ha required check |
| CI: commitok ellenőrzése a PR-ban | `commitlint --from base --to head`                              | a `develop → main` PR-ban lévő commitok                                   | nem, ha required check |

- A feature → `develop` ág squash merge-ével a PR **címe** lesz a commit üzenet, ezért a PR-cím ellenőrzés a kulcs. Ezt nem lehet megkerülni, ha required check a rulesetben.
- A `develop → main` merge commitnál a GitHub által generált „Merge pull request #N” üzenet nem konvencionális. A commitlint alapból átugorja a merge commitokat, ezt nem kell külön kezelni.
- Megengedett típusok: `feat`, `fix`, `docs`, `chore`, `refactor`, `test`, `ci`, `build`, `perf`, `style`, `revert`. A `feat` és `fix` a kötelező „látható” típus, a többi mehet, de a típus megadása mindenképp kötelező. Ha csak a `feat`/`fix` kell, a `type-enum` szűkíthető.
- Breaking change: `feat!:` vagy `BREAKING CHANGE:` a láblécben.
- A `.husky/` alatt most `pre-commit` (lint-staged) és `pre-push` (teszt, typecheck) van, a `commit-msg` hook új fájl lenne. A CI-ban `HUSKY=0` marad.

Teendők és állapot:

1. [x] Commitlint-függőségek, `commitlint.config.js` és a megengedett típusok korlátozása.
2. [x] `.husky/commit-msg`: `npx --no -- commitlint --edit "$1"`; a GitHub által generált merge commitok kivételével.
3. [x] `.github/workflows/pr-title.yml`: a `develop` PR-címeinek ellenőrzése `amannn/action-semantic-pull-request` segítségével.
4. [ ] A `PR title` és `checks` required status check beállítása a `develop` rulesetben.
5. [ ] A `main` ruleset required checkjeinek ellenőrzése és beállítása: `checks` és a Protect main workflow `check-source-branch` jobja. A 2026-12-15-i GitHub API-ellenőrzés szerint jelenleg csak a `check-source-branch` required.
6. `.github/workflows/release.yml`: `v*` tag trigger, build, `dist.zip`, GitHub Release `generate_release_notes: true`-val (itt `permissions: contents: write`)
7. README/CONTRIBUTING: néhány sor a commit formátumról és a release lépéseiről

Ez a PR-cím workflow új a korábbi javaslathoz képest, a javasolt sorrendben az `ci.yml` finomítása után jön, a deploy előtt.

## Döntés (2026-12-11 17:17): nincs staging, elég a PR preview

- A `develop`-ra **nem készül állandó staging környezet**. A Vercel preview a PR-okra fut (feature → `develop` és `develop → main` is).
- A kiadás előtti utolsó ellenőrzés a **`develop → main` PR preview-ja**, ami a `develop` teljes tartalmát mutatja.
- A `deploy.yml`-ben így csak két eset marad: PR → preview deploy (URL komment), `main` push → `--prod`.
- Ha később hiányzik, utólag olcsón hozzáadható: `push` a `develop`-ra → preview deploy, majd `vercel alias set` egy fix névre.

## Döntés (2026-12-11 17:20): merge stratégia

- **feature → `develop`: squash merge.** Egy PR egy commit, a PR címe lesz a commit üzenet (ezért kell a PR-cím ellenőrzés a Conventional Commits-hoz). A feature ág merge után törlődik.
- **`develop` → `main`: merge commit.** A `develop` tovább él, ezért az eredeti commitok hash-ének meg kell maradnia a `main` történetében. Squash esetén a következő PR-ban hamis konfliktusok és szétcsúszó történet jelentkezne. A `develop` ágat merge után **nem** töröljük.
- A GitHub nem tárol ágankénti alapértelmezett merge módot, ezért a `develop → main` PR-nál kézzel a „Create a merge commit” opciót kell választani. Ezt a README-ben vagy a PR sablonban rögzíteni kell.
- A rulesetekben mindkét merge mód engedélyezett.

## Döntés (2026-12-11 17:20): jóváhagyás a `develop` PR-okhoz

- A csapat 3 fős, ezért a `develop` rulesetben **legalább 1 jóváhagyás kötelező** a merge-höz. A szerző a saját PR-ját nem hagyhatja jóvá, így mindig egy másik embernek kell ránéznie.
- Ajánlott ruleset beállítások:
  - **Require approvals: 1**
  - **Dismiss stale approvals on new commits**: új push után a korábbi jóváhagyás érvényét veszti, így nem lehet jóváhagyás után más kódot becsempészni.
  - **Require conversation resolution**: a megválaszolatlan review kommentek blokkolják a merge-et.
  - Required status checkek: `checks` és a PR-cím ellenőrzés (lásd fent).
- A `main` ruleset: a `develop → main` PR-hoz is érdemes 1 jóváhagyást kérni, mert ez a production-be kerülés kapuja. A `protect-main` check ettől függetlenül marad.
- A Dependabot PR-ok is jóváhagyást kérnek, ez szándékos.
- Később megfontolható: `CODEOWNERS`, ha egyes részekhez (pl. `.github/`) kijelölt reviewer kell.
