# Tasks: Egységes commitüzenetek

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contract](contracts/commit-message.md)

## Phase 1: Setup

- [x] T001 Ellenőrizd a meglévő Husky-konfigurációt és hookokat: `package.json`, `.husky/pre-commit`, `.husky/pre-push`.

## Phase 2: Foundational

- [x] T002 Telepítsd a kért Commitlint fejlesztői függőségeket: `package.json`, `package-lock.json`.

## Phase 3: User Story 1 - Üzenetek ellenőrzése (P1, MVP)

**Cél**: érvényes üzenetek elfogadása, érvénytelen üzenetek blokkolása.
**Önálló teszt**: a példák és valós izolált Git-commitok elfogadási/hibás kilépési eredményei.

- [x] T003 [US1] Írj integrációs teszteket a felsorolt érvényes és érvénytelen példákra, scope-ra, breaking jelölésre és üzenethibára: `tests/commit-message.test.ts`.
- [x] T004 [US1] Konfiguráld a conventional szabályokat és a kivételek kikapcsolását: `commitlint.config.js`.
- [x] T005 [US1] Kapcsold a Git üzenetfájlját a Commitlint ellenőrzéséhez: `.husky/commit-msg`.

## Phase 4: User Story 2 - Meglévő munkafolyamat megőrzése (P2)

**Cél**: automatikus aktiválás a telepítéskor, változatlan korábbi hookok.
**Önálló teszt**: telepítés utáni izolált commit és a korábbi hookok változatlan parancsai.

- [x] T006 [US2] Ellenőrizd az automatikus aktiválást és a változatlan meglévő hookokat: `package.json`, `.husky/pre-commit`, `.husky/pre-push`, `tests/commit-message.test.ts`.

## Phase 5: User Story 3 - Dokumentáció (P3)

**Cél**: érthető szabályok és példák a fejlesztőknek.
**Önálló teszt**: a dokumentáció tartalmazza mind a 11 típust, a scope-ot, breaking jelölést és mindkét példakategóriát.

- [x] T007 [P] [US3] Dokumentáld a formátumot, típusokat, breaking change-et és példákat: `README.md`.

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T008 Futtasd a célzott integrációs teszteket és a releváns projektellenőrzéseket: `tests/commit-message.test.ts`, `package.json`.
- [x] T009 Frissítsd a projekt tudásgráfját a kódmódosítások után: `graphify-out/graph.json`.

## Dependencies & Execution Order

T001 → T002 → T003 → T004/T005 → T006 → T008 → T009. A T007 a T002 után a többi történettől függetlenül elkészíthető, T008 előtt.

## Parallel Examples

- US1: a konfiguráció és a hook külön fájlban készül, miután a tesztek megíródtak.
- US2: a meglévő hookok áttekintése párhuzamosítható a dokumentációval.
- US3: a README módosítása párhuzamosítható az US1 megvalósításával.

## Implementation Strategy

Először az US1 a működő MVP, majd az automatikus aktiválás és a regressziók igazolása, végül dokumentáció és ellenőrzés.
