# Repülés a Föld körül

Egyszerű böngészős repülés a Föld felett, követőkamerával és átrepüléskor feloszló felhőkkel.

## Indítás

Az indításhoz Bash, nvm, Node.js 24 és a PATH-ban elérhető Graphify szükséges.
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

## Branchkezelés

A `main` és a `develop` branchekre közvetlenül nem szabad commitolni. Fejlesztéshez használj `feature/<név>` vagy `bugfix/<név>` nevű branchet; a prefix után nem üres név szükséges. Például: `feature/user-authentication`, `bugfix/PROJ-456-validation`.

Az `npm install` telepíti a Husky hookokat. A `pre-commit` hook commit előtt ellenőrzi a branch nevét, majd érvényes branch esetén futtatja a meglévő `lint-staged` ellenőrzést. Detached HEAD állapotban a commit szintén tiltott. A hook helyi védelem, megkerülhető, ezért önmagában nem helyettesíti a szerveroldali branchvédelmet.
