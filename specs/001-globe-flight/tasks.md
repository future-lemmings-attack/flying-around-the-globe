# Tasks: Repülés a Föld körül

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [interaction.md](contracts/interaction.md)

## Phase 1: Setup

- [X] T001 Inicializáld a Vite és Three.js függőségeket a `package.json` fájlban.

## Phase 2: Foundational

- [X] T002 Készíts alkalmazásindítást és hibaüzenetet az `index.html` és `src/style.css` fájlban.

## Phase 3: User Story 1 - Repülés (P1, MVP)

**Goal**: Szabad gömbi repülés és repülőkövető kamera.
**Independent Test**: W-vel előre, A/D-vel fordulva a repülő látható marad és át tud kelni a póluson.

- [X] T003 [US1] Valósítsd meg a gömbi mozgást és fordulást a `src/flight.js` fájlban.
- [X] T004 [US1] Készíts Földet, repülőt, billentyűvezérlést és követőkamerát a `src/main.js` fájlban.
- [X] T005 [US1] Ellenőrizd a körberepülés és billentyűállapot határeseteit a `tests/flight.test.js` fájlban.

## Phase 4: User Story 2 - Felhők (P2)

**Goal**: Helyileg eltűnő felhőrészek.
**Independent Test**: Repülj keresztül egy felhőn; a távoli felhők változatlanok.

- [X] T006 [US2] Készíts könnyű felhőket és helyi feloszlást a `src/main.js` fájlban.
- [X] T007 [US2] Ellenőrizd az érintési határt a `tests/flight.test.js` fájlban.

## Phase 5: User Story 3 - Dokumentáció (P3)

**Goal**: Rövid indítási és külön részletes fájldokumentáció.
**Independent Test**: A leírásból elindítható az alkalmazás és megtalálható a fájlok szerepe.

- [X] T008 [P] [US3] Írd meg a rövid `README.md` fájlt.
- [X] T009 [P] [US3] Írd meg a részletes `description.md` fájlt.

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T010 Futtasd a `specs/001-globe-flight/quickstart.md` ellenőrzéseit, beleértve a buildet, teszteket és a böngészős működést.
- [X] T011 Frissítsd a `graphify-out/graph.json` gráfot, ha a Graphify erre képes.

## Dependencies & Execution Order

T001 → T002 → T003 → T004; T005 követi T003-at; T006 követi T004-et; T007 követi T006-ot; T008–T009 párhuzamosak; T010 az implementációt követi; T011 a kódmódosításokat követi. MVP: T001–T005.

## Parallel Examples

US1: a `tests/flight.test.js` ellenőrzései a jelenet kialakításától függetlenül készülhetnek. US2: a felhőellenőrzés önállóan tesztelhető. US3: a `README.md` és a `description.md` külön fájl.

## Implementation Strategy

Először a repülési MVP, utána a felhők, végül dokumentáció és célzott ellenőrzés.
