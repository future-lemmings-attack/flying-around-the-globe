# Feature Specification: Graphify indítási feltétel

**Feature Branch**: nincs előírva

**Created**: 2026-12-11

**Status**: Draft

**Input**: Az alkalmazás ne induljon el, amíg a Graphify nincs telepítve a környezetben.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Hiányzó előfeltétel felismerése (Priority: P1)

Az alkalmazást indító felhasználó egyértelmű tájékoztatást kap, ha a Graphify nem érhető el, és az alkalmazás nem indul el.

**Why this priority**: A kért előfeltétel csak akkor érvényesül, ha a hiányzó eszköz minden támogatott indításnál megállítja a folyamatot.

**Independent Test**: Graphify nélkül indítva az alkalmazás nem indul el, a folyamat hibával zárul és telepítési útmutatást ad.

**Acceptance Scenarios**:

1. **Given** a Graphify nem érhető el az indítási környezetben, **When** a felhasználó elindítja az alkalmazást, **Then** a folyamat hibával leáll, mielőtt az alkalmazás elindulna.
2. **Given** a Graphify hiányzik, **When** az indítás leáll, **Then** az üzenet megnevezi a hiányzó előfeltételt és útmutatást ad a telepítéséhez.

### User Story 2 - Indítás telepítés után (Priority: P2)

A felhasználó telepíti a hiányzó előfeltételt, majd a szokásos módon használhatja az alkalmazást.

**Why this priority**: Az ellenőrzés ne akadályozza a helyesen előkészített környezet használatát.

**Independent Test**: Elérhető Graphify mellett az alkalmazás a meglévő indítási feltételek teljesülésekor változatlanul elindul.

**Acceptance Scenarios**:

1. **Given** a Graphify elérhető és a többi indítási feltétel teljesül, **When** a felhasználó elindítja az alkalmazást, **Then** az a korábbi módon elindul.
2. **Given** egy korábbi indítás a Graphify hiánya miatt meghiúsult, **When** a felhasználó telepíti az eszközt és újraindítja az alkalmazást, **Then** az indítás folytatódik.

### Edge Cases

- Ha az eszköz telepítve van, de az indító környezetben nem érhető el, az indítás sikertelen, és a felhasználó tájékoztatást kap.
- Az indítási ellenőrzés nem telepít vagy frissít automatikusan semmit.
- A már meglévő egyéb indítási ellenőrzések és az indítási argumentumok továbbítása megmaradnak.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Az alkalmazás támogatott fejlesztői indítása előtt ellenőrizni kell, hogy a Graphify elérhető-e az indító környezetben.
- **FR-002**: Ha a Graphify nem érhető el, az indítás nem indíthatja el az alkalmazást, és sikertelen állapottal kell végződnie.
- **FR-003**: Sikertelen ellenőrzéskor a felhasználó a hiányzó eszközt és a telepítéshez vagy elérhetővé tételéhez szükséges teendőt megnevező üzenetet kap.
- **FR-004**: Elérhető Graphify esetén a meglévő indítási viselkedés és a további előfeltételek változatlanok maradnak.
- **FR-005**: Az indítási útmutató ismerteti a Graphify előfeltételt és a hiányzó eszköz telepítését.
- **FR-006**: Az ellenőrzés önmagában nem telepít, frissít vagy módosít rendszerösszetevőket.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A hiányzó eszközzel végzett indítási próbák 100%-ában az alkalmazás nem indul el és a folyamat hibát jelez.
- **SC-002**: Az elérhető eszközzel és teljesített egyéb előfeltételekkel végzett indítási próbák 100%-ában az alkalmazás elindul.
- **SC-003**: A hiányra vonatkozó üzenet minden sikertelen próbában megnevezi az előfeltételt és tartalmaz megoldási útmutatást.

## Assumptions

- Az előfeltétel az alkalmazás dokumentált fejlesztői indítására vonatkozik; a böngészőben már futó alkalmazás működését nem változtatja.
- A telepítésről a felhasználó gondoskodik; elegendő, ha az indító környezet megtalálja az eszközt.
- A fordítás, tesztelés és az alkalmazásfunkciók megváltoztatása nem cél.
