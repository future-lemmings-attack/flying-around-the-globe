# Tasks: Graphify szinkronizálása ágváltáskor

**Input**: [spec.md](./spec.md), [plan.md](./plan.md), [research.md](./research.md), [checkout szerződés](./contracts/checkout.md)

## Phase 1: Setup

A meglévő Husky, Git és Vitest infrastruktúra rendelkezésre áll; új függőség nem szükséges.

## Phase 2: Foundational

A Git eseményének és a Graphify parancsnak a szerződését a tervezési dokumentumok rögzítik; külön alapozó módosítás nem szükséges.

## Phase 3: User Story 1 - Naprakész gráf ágváltás után (P1)

**Cél**: Ágváltáskor automatikus frissítés.
**Független teszt**: Izolált Git-repóban checkout, switch, új és azonos commitú ág váltásakor pontosan egy frissítés történik; valós Graphify esetén a törölt forrás eltűnik.

- [x] T001 [US1] Készíts izolált Git/Husky integrációs teszteket checkout, switch, új és azonos commitú ág ellenőrzésére a `tests/post-checkout.test.ts` fájlban.
- [x] T002 [US1] Implementáld az ágváltás alapján indított Graphify frissítést a `.husky/post-checkout` fájlban.
- [x] T003 [US1] Ellenőrizd a gráf tényleges tartalmát különböző forrású ágak között, és rögzítsd az eredményt a `specs/005-graphify-branch-sync/quickstart.md` fájlban.

## Phase 4: User Story 2 - Kiszámítható és látható működés (P2)

**Cél**: Fájlszintű checkout kihagyása és egyértelmű állapotjelzések.
**Független teszt**: Izolált fájl-checkoutnál nulla futtatás; sikernél indítási és sikerüzenet, hibánál hibaüzenet és nem nulla kód.

- [x] T004 [US2] Fedd le a fájl-checkoutot, a hiányzó parancsot és a sikertelen frissítést a `tests/post-checkout.test.ts` fájlban.
- [x] T005 [US2] Implementáld a kihagyást és az indítási, sikeres és sikertelen állapotjelzést a `.husky/post-checkout` fájlban.

## Phase 5: User Story 3 - Meglévő munkafolyamat megőrzése (P3)

**Cél**: Dokumentált használat és meglévő validációk megőrzése.
**Független teszt**: Meglévő commitvalidációk futtatása és a README alapján a működés ellenőrzése.

- [x] T006 [P] [US3] Dokumentáld a működést, előfeltételeket, hibát és korlátokat a `README.md` fájlban.
- [x] T007 [US3] Ellenőrizd változtatás nélkül a meglévő Husky validációkat a `tests/commit-message.test.ts` teszttel.

## Final Phase: Polish

- [x] T008 Futtasd a releváns teszteket és típusellenőrzést, és frissítsd a `specs/005-graphify-branch-sync/quickstart.md` ellenőrzési eredményeit.
- [x] T009 Frissítsd a Graphify gráfot a `graphify-out/` könyvtárban.

## Dependencies & Execution Order

US1 adja a hook alapját; US2 erre épít. US3 dokumentációja a fejlesztéssel párhuzamosan készíthető, validációja a hook elkészülte után történik. A végső ellenőrzés és gráffrissítés az implementáció után következik.

**Parallel example**: T006 a T001–T005 feladatoktól független fájlban végezhető.

## Implementation Strategy

Először a US1 adja az MVP-t; ezt a US2 hiba- és szűrési esetei, majd a US3 dokumentáció és regressziós ellenőrzés egészíti ki.

## Phase 6: Convergence

- [x] T010 Javítsd a `README.md` kezdeti gráfra vonatkozó előfeltételét a ténylegesen ellenőrzött működés szerint, FR-008 (partial).
- [x] T011 Egészítsd ki a `tests/post-checkout.test.ts` tesztet két már létező, azonos commitra mutató ág közötti átváltás ellenőrzésével, US1/AC2 és T001 (partial).
