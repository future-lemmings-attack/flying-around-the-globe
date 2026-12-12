# Implementation Plan: Egységes commitüzenetek

**Branch**: `feature/KAN-8-conventional-commits-szabvany-implementalasa-husky-hasznalataval` | **Date**: 2026-12-12 | **Spec**: [spec.md](spec.md)

## Summary

A meglévő Husky telepítés commit-msg hookot kap, amely a Commitlint conventional konfigurációjával ellenőrzi a commitüzenetet. A meglévő hookok változatlanok, a README ismerteti a szabályokat. Izolált Git-repozitóriumban végzett teszt ellenőrzi a commitok létrejöttét és blokkolását.

## Technical Context

**Language/Version**: Node.js 24, ECMAScript modul, POSIX shell

**Primary Dependencies**: meglévő Husky 9, új @commitlint/cli és @commitlint/config-conventional

**Storage**: Git commitüzenetek és konfigurációs fájlok

**Testing**: Vitest és izolált Git-repozitóriumban futtatott integrációs tesztek

**Target Platform**: a projekt Node.js és Git alapú fejlesztői környezete

**Project Type**: böngészős alkalmazás fejlesztői eszközei

**Performance Goals**: helyi ellenőrzés, hálózati elérés nélkül

**Constraints**: meglévő pre-commit és pre-push hookok változatlanok; az install aktiválja a hookokat

**Scale/Scope**: helyi commitüzenetek, nem szerveroldali kikényszerítés

## Constitution Check

Az alkotmány kitöltetlen sablon, nincs ellenőrizhető projektkapu. Az egyszerű integráció a tervezés után is megfelel.

## Project Structure

### Documentation (this feature)

```text
specs/004-conventional-commits/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── contracts/commit-message.md
├── quickstart.md
└── tasks.md
```

### Source Code (repository root)

```text
.husky/commit-msg
.husky/pre-commit
.husky/pre-push
commitlint.config.js
package.json
package-lock.json
README.md
tests/
```

**Structure Decision**: A meglévő Husky 9 és npm konfiguráció kiegészítése, új alkalmazáskód nélkül.
