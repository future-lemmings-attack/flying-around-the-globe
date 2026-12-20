# KAN-16: Dependabot

## Cél

A Dependabot a közvetlen npm-függőségeket és a GitHub Actions verzióit a
meglévő ellenőrzési és jóváhagyási folyamaton keresztül frissíti.

## Kizárások

- Automatikus merge, ruleset-kivétel és biztonsági frissítések letiltása.
- A tranzitív npm-függőségek külön ütemezett verziófrissítése.

## Érintett komponensek

`.github/dependabot.yml`, npm-függőségek és lockfile, a `CI`, `PR title` és
`Protect main` workflow, valamint a GitHub rulesetek.

## Követelmények

- **AC1:** A `.github/dependabot.yml` érvényes Dependabot-konfiguráció.
- **AC2:** Az npm- és a GitHub Actions-frissítés a gyökérkönyvtárban
  konfigurált, verziófrissítési PR-jaik célja `develop`.
- **AC3:** Az npm ellenőrzése heti, `allow: dependency-type: direct` mellett.
- **AC4:** A `three` és a `vite` külön frissítési csoportba tartozik.
- **AC5:** A két ecosystem commit- és PR-címelőtagja érvényes Conventional
  Commits típus.
- **AC6:** A meglévő CI, PR-címellenőrzés és jóváhagyási követelmények alól
  a Dependabot nem kap kivételt.
- **AC7:** A security updates nincs letiltva; a GitHub alapértelmezett ágára
  célzó biztonsági PR-ok és a tranzitív biztonsági frissítések saját
  működését nem korlátozzuk.
- **AC8:** A konfiguráció és a biztonsági PR-ok ágazási sajátossága
  fejlesztői dokumentációban szerepel.

## Külső feltételek

A rulesetek, a security updates tényleges bekapcsolása és az éles PR-futások
állapota kizárólag GitHub-hozzáféréssel igazolható. Ha az alapértelmezett ág
`main`, az oda érkező biztonsági PR-t a meglévő `Protect main` szabály
blokkolhatja; kivétel nélkül a javítás `develop` ágon vezethető át.

## Graphify queries

```text
graphify query "Dependabot npm github-actions CI pull request develop"
graphify query "vitest npm project dependencies github workflow CI documentation"
graphify explain "pr-title.yml"
```
