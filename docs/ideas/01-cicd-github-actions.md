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
