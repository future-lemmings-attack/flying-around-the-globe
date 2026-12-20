# Implementation Plan: Graphify szinkronizálása ágváltáskor

**Branch**: `feature/KAN-8-conventional-commits-szabvany-implementalasa-husky-hasznalataval` | **Date**: 2026-12-13 | **Spec**: [spec.md](./spec.md)

**Input**: [spec.md](./spec.md)

## Summary

A Husky post-checkout hook a Git által közölt checkout-típus alapján ágváltáskor elindítja a Graphify lokális, AST-alapú frissítését. A működést izolált Git-integrációs tesztek és README dokumentáció kísérik.

## Technical Context

**Language/Version**: POSIX shell; TypeScript, Node.js 24.
**Primary Dependencies**: Git, Husky 9, Graphify, Vitest.
**Storage**: Helyi, ignorált `graphify-out/` gráf és manifest.
**Testing**: Vitest, izolált Git repók és szimulált Graphify; valós Graphify-ellenőrzés.
**Target Platform**: A projekt Bash/Git fejlesztői környezete.
**Project Type**: Böngészős alkalmazás fejlesztői eszközlánccal.
**Performance Goals**: Egy frissítés ágváltásonként; fájl-checkoutnál nulla.
**Constraints**: Nincs automatikus telepítés; a már végrehajtott ágváltás nem visszavonható; meglévő hookok megőrzése.
**Scale/Scope**: Egy helyi munkakönyvtár és annak gráfja.

## Constitution Check

Az alkotmány jelenleg kitöltetlen sablon, nem határoz meg alkalmazható kapukat. A tervezés után sincs azonosított ütközés.

## Project Structure

### Documentation

```text
specs/005-graphify-branch-sync/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── contracts/checkout.md
├── quickstart.md
└── tasks.md
```

### Source Code

```text
.husky/post-checkout
tests/
README.md
```

**Structure Decision**: Az új hook a meglévő Husky könyvtárba, a Git-integrációs teszt a meglévő Vitest tesztkönyvtárba kerül. A meglévő Graphify buildszkriptet nem módosítjuk: automatikus újratelepítési mellékhatása nem alkalmas a hookhoz.
