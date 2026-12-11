# Implementation Plan: Graphify indítási feltétel

**Branch**: `main` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

## Summary

A dokumentált fejlesztői indítás elején a Graphify parancs elérhetőségét kell ellenőrizni. Hiány esetén hasznos üzenet és hibás kilépés szükséges; siker esetén a meglévő indítás változatlanul folytatódik.

## Technical Context

**Language/Version**: Bash, Node.js 24 az indítószkript szerint

**Primary Dependencies**: Graphify CLI, nvm, Vite

**Storage**: nincs

**Testing**: Node.js beépített tesztfuttató; izolált Bash-indítási próbák

**Target Platform**: Bash-t támogató fejlesztői környezet

**Project Type**: böngészős alkalmazás indítószkripttel

**Performance Goals**: az ellenőrzés helyi parancskeresés, hálózati hozzáférés nélkül

**Constraints**: nincs automatikus Graphify-telepítés, az argumentumok továbbítása megmarad

**Scale/Scope**: a dokumentált fejlesztői indítás és annak leírása

## Constitution Check

Az alkotmány jelenleg kitöltetlen sablon, ezért nem tartalmaz ellenőrizhető projektkapukat. Az egyszerű, függőségmentes ellenőrzés a tervezés után is megfelel ennek.

## Project Structure

### Documentation (this feature)

```text
specs/003-graphify-startup-guard/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── contracts/startup.md
├── quickstart.md
└── tasks.md
```

### Source Code (repository root)

```text
start.sh
README.md
tests/start.test.js
```

**Structure Decision**: A meglévő indítószkriptbe kerül a kapu; a viselkedést külön indítási teszt és a meglévő indítási útmutató fedi le.
