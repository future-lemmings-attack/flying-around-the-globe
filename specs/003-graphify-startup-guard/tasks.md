# Tasks: Graphify indítási feltétel

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [contracts/startup.md](contracts/startup.md)

## Phase 1: Setup

- [X] T001 Ellenőrizd a meglévő indítási útvonalat a `start.sh` és `package.json` fájlban.

## Phase 2: Foundational

- [X] T002 Rögzítsd az indítási szerződést a `specs/003-graphify-startup-guard/contracts/startup.md` fájlban.

## Phase 3: User Story 1 - Hiányzó előfeltétel felismerése (P1, MVP)

**Goal**: Graphify hiányában az alkalmazás ne induljon el.
**Independent Test**: Elszigetelt környezetben a hiányzó parancs hibát és útmutatást eredményez.

- [X] T003 [US1] Ellenőrizd a Graphify elérhetőségét és hiba esetén állítsd le az indítást a `start.sh` fájlban.
- [X] T004 [US1] Teszteld a hiányzó parancs esetét a `tests/start.test.js` fájlban.

## Phase 4: User Story 2 - Indítás telepítés után (P2)

**Goal**: Elérhető Graphify mellett az eredeti indítás és az argumentumok megmaradnak.
**Independent Test**: Az elszigetelt indítás eljut a fejlesztői szerverig, változatlan argumentumokkal.

- [X] T005 [US2] Ellenőrizd a sikeres indítást és argumentumtovábbítást a `tests/start.test.js` fájlban.
- [X] T006 [US2] Dokumentáld a telepítési előfeltételt a `README.md` fájlban.

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T007 Futtasd a célzott és meglévő teszteket a `specs/003-graphify-startup-guard/quickstart.md` szerint.
- [X] T008 Frissítsd a `graphify-out/graph.json` gráfot a kódmódosítások után.

## Dependencies & Execution Order

T001 és T002 után T003–T004 képezi az MVP-t; T005 a sikeres útvonalat ellenőrzi, T006 attól függetlenül dokumentálható. T007 és T008 a módosításokat követi.

## Parallel Examples

T006 a `README.md` fájlban párhuzamosan végezhető a `start.sh` és `tests/start.test.js` módosításával.

## Implementation Strategy

Először a hiányzó előfeltételt kell blokkolni, majd a sikeres ágat, az útmutatót és a regressziókat kell ellenőrizni.

## Phase 6: Convergence

- [X] T009 Frissítsd és ellenőrizd a `graphify-out/graph.json` gráfot, miután a Graphify újraépítési zárolása megszerezhető (T008, partial).
