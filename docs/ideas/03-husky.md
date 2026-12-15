# Husky bevezetése

Állapot: ötlet, nincs megvalósítva.

## Cél

A hibák kerüljenek elő már commit előtt, ne csak a CI-ban. A Husky git hookokat köt a repóhoz, amelyek `npm install` után automatikusan települnek minden fejlesztőnek.

## Telepítés (vázlat)

```bash
npm install --save-dev husky lint-staged
npx husky init
```

A `prepare` script (`"prepare": "husky"`) gondoskodik a hookok telepítéséről. A hookok a `.husky/` mappában vannak, verziókezelve.

## Javasolt hookok

| Hook         | Mit futtat                                                  | Miért                                                       |
| ------------ | ----------------------------------------------------------- | ----------------------------------------------------------- |
| `pre-commit` | `lint-staged` (ESLint, Prettier csak a módosított fájlokon) | gyors, másodpercek alatt lefut                              |
| `commit-msg` | `commitlint` (opcionális)                                   | Conventional Commits, ha a `release-please` mellett döntünk |
| `pre-push`   | `npm test` (és TS esetén `npm run typecheck`)               | lassabb ellenőrzés ritkábban                                |

Alapelv: a pre-commit legyen gyors, különben a fejlesztők `--no-verify`-val megkerülik. A nehéz ellenőrzés menjen pre-push-ra vagy CI-ba.

## lint-staged minta

```json
{
  "lint-staged": {
    "*.{js,ts}": ["eslint --fix", "prettier --write"],
    "*.{json,md,css}": ["prettier --write"]
  }
}
```

## Alternatívák

- **lefthook:** egyetlen binárisban fut, párhuzamos végrehajtás, YAML konfig; nem kell hozzá npm életciklus
- **simple-git-hooks:** minimális, szinte nulla konfiguráció
- **Saját `core.hooksPath`:** nulla függőség, de manuális beállítás kell

## Fontos szempontok

- a hook **nem helyettesíti a CI-t**, mert megkerülhető (`--no-verify`); a CI marad a végső kapu
- a `.husky/` mappa legyen commitolva
- CI-ban a hookok ne fussanak: `HUSKY=0` környezeti változó, vagy `npm ci --ignore-scripts`, ha nem szükséges a `prepare`
- Windows és Linux kompatibilitás: a README PowerShellt említ, ezért a hook scriptek maradjanak egyszerű, POSIX shell parancsok (a Husky Git Bash-sel fut Windowson)

## Kapcsolódás

- lint és formázás lépései: [01-cicd-github-actions.md](01-cicd-github-actions.md)
- típusellenőrzés: [02-typescript.md](02-typescript.md)

## Nyitott kérdések

- Husky vagy lefthook?
- kell-e commit üzenet szabály?
- pre-push mennyi ideig futhat elfogadhatóan?
