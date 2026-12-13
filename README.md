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

Az `npm install` a Husky Git hookokat is aktiválja. Commit előtt a `lint-staged` ellenőrzi és formázza a stage-elt fájlokat, majd az `npm run lint` a teljes projektet ellenőrzi. Hiba esetén a commit leáll; javítás után ismételd meg. Push előtt az `npm test` és az `npm run typecheck` fut le; sikertelen ellenőrzés esetén a push leáll.

Ezek a helyi ellenőrzések megkerülhetők, ezért a távoli repository védelméhez szerveroldali ellenőrzések is szükségesek.
