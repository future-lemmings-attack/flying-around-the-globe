# KAN-17: Deploy Vercel helyett Cloudflare Workersre

## Cél

A `main` ágra kerülő, a CI-n átment build a Cloudflare Workersen jelenik meg a
`https://flying-around-the-globe.<aldomain>.workers.dev` címen. A PR-ek
előnézeti URL-t kapnak, **bárki is írta a commitot**. A Vercel-konfiguráció
kikerül a repóból.

## A váltás oka

- A Vercel a csapattársak commitjainál letiltja a deployt:
  `TEAM_ACCESS_REQUIRED`, „The commit author doesn't have access to this team”.
- A későbbi funkciókhoz kellhet titkos API-kulcs, amelyet csak szerveroldali
  kód láthat. A GitHub Pages ezt nem tudja, a Workers igen.

Ez a spec a `specs/011-vercel-deployment/spec.md` és a KAN-17 korábbi, GitHub
Pages-es változatának helyébe lép.

## Kizárások

- Szerveroldali kód (`/api/...`) és futásidejű secret. A Worker most csak
  statikus fájlokat szolgál ki; a végpont később, külön specben jön.
- Saját domain, staging környezet.
- A lezárt PR-ek előnézetének törlése: az ingyenes csomag 100 előnézetet tart
  meg, és a legrégebben frissítettet magától törli.
- A Vercel projekt, a tokenek és a GitHub secretek kezelése: ezt az
  adminisztrátor végzi.
- A release workflow lépéseinek és az alkalmazás viselkedésének módosítása.
- A történeti dokumentumok (`specs/011-vercel-deployment/`, `docs/ideas/`)
  átírása.

## Döntések

- **Workers, nem Cloudflare Pages:** ugyanaz a Worker később `/api` végpontot
  és secretet is kaphat, költözés nélkül.
- **GitHub Actions deployol, nem a Cloudflare Git-integrációja:** így csak a CI-n
  átment build kerülhet ki, és egyetlen közös token dolgozik.
- **`wrangler deploy` élesre, `wrangler preview` PR-re.** A Cloudflare PR-ekhez
  a Previews funkciót ajánlja a `versions upload --preview-alias` helyett, és
  ehhez nem kell előzetes éles deploy.
- **Azt publikáljuk, amit a CI ellenőrzött:** a deploy a `checks` job `dist`
  artifactját tölti le, nem buildel újra.
- **Rögzített wrangler verzió** `npx`-szel, projektfüggőség nélkül. A tokent
  használó job nem futtat `npm ci`-t.
- **A build alapútvonala újra `/`:** a Worker a gyökéren szolgál ki, ezért a
  Pages miatt bevezetett `--base=./` és az aloldal e2e tesztje kikerül.

## Érintett komponensek

- `wrangler.jsonc` (új): név, `compatibility_date`, `workers_dev`, a `dist`
  mappa mint statikus tartalom, üres `previews` blokk.
- `.github/workflows/ci.yml`: a `deploy` job feltétele, jogai, secretjei.
- `.github/workflows/deploy.yml`: Cloudflare deploy és PR-komment.
- `package.json`: a `build` script visszaáll `vite build`-re.
- `vercel.json`, `.vercelignore`: törlés. A `.gitignore` `.vercel` sorai
  maradnak; a `.wrangler/` mappa bekerül.
- `tests/deployment-workflow.test.ts`, `tests/pages-build.test.ts`,
  `e2e/pages-build.e2e.ts`: igazítás, illetve törlés.
- `docs/ci.md`, `README.md`: fejlesztői dokumentáció (angolul).

## Interfészek

- GitHub secretek: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`. A
  `deploy.yml` (`workflow_call`) mindkettőt kötelező bemenetként kapja.
- A deploy job jogai: `contents: read`, `pull-requests: write`.
- Az előnézet neve `pr-<PR száma>`, ezért a címe a PR élete alatt állandó.
- A PR-en egyetlen előnézeti komment van, amely minden futáskor frissül.

## Hibakezelés és szélső esetek

- Sikertelen `checks` (PR-nél `browser-smoke`) után nincs deploy; az előző éles
  verzió marad kint.
- Hiányzó secret esetén a job érthető hibaüzenettel áll le.
- Forkból vagy a Dependabot által nyitott PR nem kap secretet, ezért ott a deploy
  kimarad, nem pedig elbukik.
- A deploy nem kötelező ellenőrzés, így a hibája nem akadályozza a merge-öt.
- Az előnézeti címek nyilvánosak.

## Adminisztrátori teendők (nem kód)

1. A push előtt: a Vercel projekt leválasztása a GitHub-repóról. A `vercel.json`
   tiltotta az automatikus deployt, a törlése után az újra elindulhatna.
2. Az első PR előtt: Cloudflare-fiók, `workers.dev` aldomain, API-token és a két
   GitHub secret.
3. Az első sikeres éles deploy után: a `VERCEL_*` secretek, a Vercel token és a
   Vercel projekt törlése.

## Elfogadási kritériumok

- **AC1:** `main` push és sikeres `checks` esetén éles deploy fut; sikertelen,
  megszakított vagy kihagyott `checks` esetén nem.
- **AC2:** A repó saját ágáról a `develop`-ra vagy a `main`-re nyitott PR
  előnézetet kap, ha a `checks` és a `browser-smoke` is sikeres. A feltétel nem
  függ a commit vagy a PR emberi szerzőjétől.
- **AC3:** Nincs deploy forkból vagy a Dependabot által nyitott PR-re, más célágra
  nyitott PR-re és a `main`-en kívüli ágra történő pushra.
- **AC4:** A `deploy.yml` a CI `dist` artifactját tölti le; `push` esetén
  `wrangler deploy`, PR esetén `wrangler preview --name pr-<szám>` fut. Nem
  buildel, nem futtat `npm ci`-t, és nem nyel el hibát (`continue-on-error`).
- **AC5:** Az előnézet URL-je egyetlen, futásonként frissülő PR-kommentbe kerül.
- **AC6:** Hiányzó Cloudflare secret esetén a deploy hibaüzenettel, nem nulla
  kilépési kóddal áll le, a wrangler hívása előtt.
- **AC7:** A deploy job csak a két fenti jogot kapja, és a workflow-k nem
  hivatkoznak `VERCEL_*` secretre vagy a Vercel CLI-re.
- **AC8:** A `wrangler.jsonc` beállításával a `wrangler deploy --dry-run` a
  `dist` mappából hiba nélkül lefut.
- **AC9:** A `vercel.json` és a `.vercelignore` nem létezik, a `.wrangler/`
  mappát a git figyelmen kívül hagyja.
- **AC10:** A `docs/ci.md` leírja a Cloudflare deployt, az egyszeri beállítást,
  az ellenőrzést és azt, hová kerül egy későbbi futásidejű secret; a
  `docs/ci.md` és a `README.md` nem írja le a Vercelt vagy a GitHub Pagest aktív
  deployként.
- **AC11:** A `.env` és `.env.*` fájlokat a git figyelmen kívül hagyja, és egy
  helyi `.env` fájl tartalma nem kerül be a build kimenetébe.

## Graphify queries

- `graphify query "deploy workflow ci.yml"`
- `graphify explain "ci.yml"`
- `graphify explain "deployment-workflow.test.ts"`
- `graphify explain "docs/ci.md"`
- `graphify explain "release.yml"`
