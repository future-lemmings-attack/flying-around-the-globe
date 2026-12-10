# Tasks: Folyamatos, látványos repülés

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [contracts/interaction.md](contracts/interaction.md)

## Phase 1: Setup

- [X] T001 Ellenőrizd a meglévő függőségeket a `package.json` fájlban és a specifikáció ellenőrzőlistáját a `specs/002-continuous-flight/checklists/requirements.md` fájlban.

## Phase 2: Foundational

- [X] T002 Ellenőrizd a meglévő repülési és felhőviselkedést a `src/flight.js` és `src/main.js` fájlban.

## Phase 3: User Story 1 - Folyamatos repülés (P1, MVP)

**Goal**: Folyamatos mozgás, tétlen körözés és kézi vezérlés.
**Independent Test**: Üres bemenettel a repülő teljes kört tesz meg, W/A/D parancsokra azonnal reagál.

- [X] T003 [US1] Módosítsd a gömbi repülés és automatikus körözés logikáját a `src/flight.js` fájlban.
- [X] T004 [US1] Ellenőrizd a kör bezáródását, az irányváltásokat és az A+D esetet a `tests/flight.test.js` fájlban.

## Phase 4: User Story 2 - Repülési reakciók (P2)

**Goal**: Simított bedőlés és korlátos, halványuló kondenzcsík.
**Independent Test**: Forduláskor a modell bedől és a csík követi a pályát, majd eltűnik.

- [X] T005 [US2] Készíts korlátos, világkoordinátás, halványuló csíkot a `src/trail.js` fájlban.
- [X] T006 [US2] Kösd be a csíkot és a simított bedőlést a `src/main.js` fájlban.
- [X] T007 [US2] Ellenőrizd a bedőlés irányát és a csík idő- és méretkorlátját a `tests/flight.test.js` és `tests/trail.test.js` fájlban.

## Phase 5: User Story 3 - Felhőkezelés (P3)

**Goal**: A korábbi felhőkezelés csak bizonyított gyorsulás esetén módosul.
**Independent Test**: A felhőfeloszlás tovább működik; bizonyíték nélküli optimalizálás nem kerül be.

- [X] T008 [US3] Rögzítsd a felhőkezelési döntést a `specs/002-continuous-flight/research.md` fájlban és őrizd meg a `src/main.js` meglévő felhőit.

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T009 Frissítsd a kezelést és fájlleírásokat a `README.md` és `description.md` fájlban.
- [X] T010 Futtasd a `specs/002-continuous-flight/quickstart.md` ellenőrzéseit, beleértve a böngészős mérést.
- [X] T011 Frissítsd a `graphify-out/graph.json` gráfot a kódmódosítások után.

## Dependencies & Execution Order

T001 → T002 → T003 → T004 és T006; T005 önálló, T006 követi T003 és T005 feladatokat; T007 követi T005–T006-ot; T008 az eredeti felhők megőrzése; T009–T011 az implementáció után. MVP: T001–T004.

## Parallel Examples

US1: a bemeneti esetek tesztjei önállóan előkészíthetők. US2: a `src/trail.js` és a mozgáslogika külön fájl. US3: a `research.md` vizsgálata nem igényli a csíkot.

## Implementation Strategy

Először az önálló körözés, majd a fordulási látvány, végül a teljesítmény és az eredeti felhők ellenőrzése.
