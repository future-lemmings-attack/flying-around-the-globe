# Repülés a Föld körül

Egyszerű böngészős repülés a Föld felett, követőkamerával és átrepüléskor feloszló felhőkkel.

## Indítás

Az indításhoz Bash, nvm, Node.js 24 és a PATH-ban elérhető Graphify szükséges.
Use Node.js 24.x for local development and deployments; the package requires Node.js 24 or newer. See [CI and deployment setup](docs/ci.md) for Vercel configuration.
Telepítsd a Graphify eszközt például a [pipx](https://pipx.pypa.io/stable/installation/) segítségével:

```bash
pipx install graphifyy
graphify --help
```

Ha a `graphify` parancs nem található, tedd elérhetővé a pipx parancskönyvtárát a PATH-ban (`pipx ensurepath`), majd indíts új terminált. Az alkalmazás Graphify nélkül nem indul el; az indítószkript nem telepíti automatikusan.

```bash
npm install
npm run dev
```

Nyisd meg a terminálban megjelenő címet. A repülő magától köröz; a **W** egyenes repülésre vált, az **A** és **D** balra, illetve jobbra fordít.

## Ellenőrzés

Az alkalmazás és a tesztek TypeScriptben készültek. A típusok ellenőrzése: `npm run typecheck`, a tesztek futtatása: `npm test`. Az `npm run build` típusellenőrzés után készíti el az éles buildet.

Az `npm install` a Husky Git hookokat is aktiválja. Commit előtt a `lint-staged` ellenőrzi és formázza a stage-elt fájlokat, majd az `npm run lint` a teljes projektet ellenőrzi. Hiba esetén a commit leáll; javítás után ismételd meg. Push előtt az `npm test` és az `npm run typecheck` fut le; sikertelen ellenőrzés esetén a push leáll.

For the complete English guide, see [Git hooks and Husky](docs/HUSKY.md).

Commit csak `feature/<név>` vagy `bugfix/<név>` nevű ágon engedélyezett, nem üres névvel. A `main`, `develop` és a detached HEAD állapot tiltott. A commitüzenetet a Commitlint ellenőrzi a Conventional Commits szabályai szerint, például `feat: új funkció` vagy `fix(api): hibajavítás`. Az automatikus merge- és revertüzenetekre is érvényes az ellenőrzés.

Ágváltás után a Graphify hook automatikusan futtatja a `graphify update . --force` parancsot; egyes fájlok checkoutja nem indítja el. Hiba esetén az ágváltás már megtörtént: ellenőrizd a Graphify telepítését és a PATH-ot, majd futtasd újra a parancsot.

Ezek a helyi ellenőrzések megkerülhetők, ezért a távoli repository védelméhez szerveroldali ellenőrzések is szükségesek.

## Branchkezelés

A `main` és a `develop` branchekre közvetlenül nem szabad commitolni. Fejlesztéshez használj `feature/<név>` vagy `bugfix/<név>` nevű branchet; a prefix után nem üres név szükséges. Például: `feature/user-authentication`, `bugfix/PROJ-456-validation`.

Az `npm install` telepíti a Husky hookokat. A `pre-commit` hook commit előtt ellenőrzi a branch nevét, majd érvényes branch esetén futtatja a meglévő `lint-staged` ellenőrzést. Detached HEAD állapotban a commit szintén tiltott. A hook helyi védelem, megkerülhető, ezért önmagában nem helyettesíti a szerveroldali branchvédelmet.

## Kiadás

A verziót kézzel kell meghatározni; azt a commitok típusa nem befolyásolja. A kiadási workflow csak a `vX.Y.Z` formátumú, a `package.json` verziójával egyező tageket fogadja el.

1. A `develop` ágra szánt változtatásban állítsd be a kívánt verziót a `package.json`-ban, majd futtasd az `npm install --package-lock-only` parancsot a lockfile szinkronizálásához. Commitold és merge-öld a változtatást a `develop` ágra.
2. Sikeres ellenőrzések után merge-öld a `develop` → `main` PR-t.
3. Frissítsd a helyi `main` ágat, és hozz létre a kiadandó commiton a verzióval megegyező taget. Példa `1.2.3` verzióra:

   ```bash
   git switch main
   git pull --ff-only origin main
   git tag v1.2.3
   git push origin v1.2.3
   ```

4. Ellenőrizd a GitHub Actions Release workflow eredményét, majd a GitHub Releases oldalon a generált release notes és a letölthető `dist.zip` fájl meglétét.

A workflow `npm ci` után teszteli és buildeli a taget, majd csak siker esetén publikálja a release-t. A release nem indít külön Vercel deploymentet.

## Graphify ágváltáskor

Az `npm install` által aktivált Husky post-checkout hook minden ágváltás után automatikusan futtatja a `graphify update . --force` parancsot. Ez a `git checkout` és `git switch` használatakor, új ág létrehozásakor és azonos commitra mutató ágak között is megtörténik; egyes fájlok checkoutja nem indít frissítést. A `--force` a törölt források miatt kisebb gráf mentését is megengedi.

A hookhoz a Graphify parancsnak a hook környezetében is elérhetőnek kell lennie. A frissítés a helyi munkakönyvtár kódját AST-alapon dolgozza fel, és szükség esetén létrehozza a kódgráfot; a dokumentumok és képek szemantikus újrafeldolgozásához külön Graphify-frissítés szükséges. A hook jelzi a kezdést, a sikert és a hibát. Hiba esetén az ágváltás már megtörtént: ellenőrizd a Graphify telepítését, a PATH-ot és a hibaüzenetet, majd javítás után futtasd a `graphify update . --force` parancsot.

## Commitüzenetek

Az `npm install` automatikusan aktiválja a Husky hookokat. Commitoláskor a Commitlint ellenőrzi az üzenetet a [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/) alapján; hiba esetén a commit nem jön létre, és az ellenőrző megjeleníti a hiba okát. A meglévő commit és push előtti ellenőrzések továbbra is működnek.

A GitHub által generált merge commit üzeneteket a Commitlint kihagyja az ellenőrzésből. A feature ágakról a `develop` ágra nyitott PR-ok címét a `PR title` workflow ellenőrzi; squash merge esetén ez a cím lesz a commit üzenete. A `develop` rulesetben a `PR title` checket kötelező státuszellenőrzésként kell beállítani, hogy hibás cím ne legyen merge-elhető. A `main` rulesetben a `checks` CI-jobnak és a Protect main workflow `check-source-branch` jobjának kell kötelezőnek lennie; a PR-cím workflow nem fut a `develop` → `main` PR-okra.

A fejléc formátuma: `<type>(<opcionális scope>): <description>`. A scope elhagyható, a leírás nem lehet üres. A megengedett típusok:

- `feat`: új funkció; `fix`: hibajavítás
- `refactor`: refaktorálás; `docs`: dokumentáció; `style`: formázás
- `test`: teszt; `chore`: karbantartás; `perf`: teljesítmény
- `ci`: CI/CD; `build`: build; `revert`: visszavonás

Breaking change esetén a típus vagy a scope után `!` állhat, illetve a többsoros üzenet láblécében `BREAKING CHANGE: leírás` használható. A conventional Commitlint konfiguráció további fejléc- és formázási szabályokat is ellenőriz.

Érvényes példák:

```text
feat(auth): implement login functionality
fix(api): handle invalid response
chore: configure husky and commitlint
feat(api)!: update response structure
```

Érvénytelen példák: `bugfix`, `updated code`, `feature: add login`, `fix:`.
