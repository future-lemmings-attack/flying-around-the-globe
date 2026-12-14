# Feature Specification: Graphify szinkronizálása ágváltáskor

**Feature Branch**: `feature/KAN-8-conventional-commits-szabvany-implementalasa-husky-hasznalataval`

**Created**: 2026-12-13

**Status**: Draft

**Input**: A Graphify gráf automatikus frissítése minden ágváltás után, a meglévő Husky validációk megőrzésével.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Naprakész gráf ágváltás után (Priority: P1)

Fejlesztőként azt szeretném, hogy ágváltás után automatikusan az aktuális munkakönyvtár forráskódját tükrözze a gráf, külön parancs nélkül.

**Why this priority**: A gráf helyessége az alapvető cél.

**Independent Test**: Különböző forrásokat tartalmazó ágak között váltva ellenőrizhető a frissítés és a gráf tartalma.

**Acceptance Scenarios**:

1. **Given** két eltérő forráskódú ág, **When** a fejlesztő checkout vagy switch paranccsal átvált, **Then** automatikusan elindul a frissítés, és siker esetén a célág forrásai szerepelnek a gráfban.
2. **Given** két azonos commitra mutató ág, **When** a fejlesztő átvált közöttük, **Then** a frissítés akkor is elindul.
3. **Given** egy létező ág, **When** a fejlesztő új ágat hoz létre és arra vált, **Then** a frissítés automatikusan elindul.

### User Story 2 - Kiszámítható és látható működés (Priority: P2)

Fejlesztőként szeretném látni a frissítés állapotát és hibáit, miközben egyetlen fájl visszaállítása nem indít szükségtelen frissítést.

**Why this priority**: A megbízható visszajelzés és a felesleges munka elkerülése támogatja a mindennapi használatot.

**Independent Test**: Fájlszintű checkout és szándékosan sikertelen frissítés eredményének vizsgálata.

**Acceptance Scenarios**:

1. **Given** egy fájlszintű checkout, **When** a fejlesztő visszaállít egy fájlt, **Then** nem indul gráffrissítés.
2. **Given** sikeres ágváltás, **When** a frissítés elindul és befejeződik, **Then** mindkét eseményről tájékoztató üzenet jelenik meg.
3. **Given** sikertelen frissítés, **When** az ágváltás megtörtént, **Then** egyértelmű hibaüzenet jelenik meg, és a rendszer nem állítja, hogy a frissítés sikerült.

### User Story 3 - Meglévő munkafolyamat megőrzése (Priority: P3)

Fejlesztőként szeretném, hogy a meglévő ellenőrzések változatlanul működjenek, és a működés dokumentálva legyen.

**Why this priority**: Az új automatizmus nem törheti el a bevált munkafolyamatokat.

**Independent Test**: A meglévő validációs tesztek futtatásával és a projekt README áttekintésével ellenőrizhető.

**Acceptance Scenarios**:

1. **Given** a meglévő ellenőrzések, **When** a fejlesztő a szokásos műveleteket végzi, **Then** az ellenőrzések továbbra is az eredeti szabályok szerint működnek.
2. **Given** egy új fejlesztő, **When** elolvassa a README-t, **Then** megtalálja az automatikus frissítés működését, előfeltételeit és a hibák kezelését.

### Edge Cases

- Azonos commitra mutató ágak között is szükséges a frissítés.
- Fájlszintű checkout esetén nincs frissítés.
- Hiányzó frissítőeszköz vagy sikertelen frissítés esetén a hiba látható; az addigra végrehajtott ágváltást a rendszer nem vonja vissza.
- Nem commitolt módosítások esetén a gráf a sikeres átváltást követő tényleges munkakönyvtárat tükrözi.
- Sikertelen ágváltás után nem kell sikeres gráffrissítést jelezni.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: A rendszer automatikusan indítsa el a gráf frissítését minden sikeres ágváltás után, checkout és switch használatával egyaránt.
- **FR-002**: Új ág létrehozásával egybekötött ágváltás és azonos commitra mutató ágak közötti váltás is indítson frissítést.
- **FR-003**: A sikeresen frissített gráf az ágváltás utáni munkakönyvtár forráskódját tükrözze, beleértve a már nem létező források eltávolítását is.
- **FR-004**: A fájlszintű checkout ne indítson gráffrissítést.
- **FR-005**: A rendszer jelezze a frissítés elindítását, sikeres befejezését és sikertelenségét; hiba esetén ne jelenítsen meg sikerüzenetet.
- **FR-006**: A frissítés sikertelensége egyértelműen legyen észlelhető, és ne vonja vissza a már megtörtént ágváltást.
- **FR-007**: A meglévő fejlesztői validációk viselkedése maradjon változatlan.
- **FR-008**: A projekt README írja le az automatizmus működését, előfeltételeit és a hibák elhárítását.
- **FR-009**: Az automatizmus a projekt meglévő Husky hookrendszerébe illeszkedjen, post-checkout hook használatával.

### Key Entities _(include if feature involves data)_

- **Munkakönyvtár**: Az átváltás után ténylegesen rendelkezésre álló forrásfájlok összessége.
- **Gráf**: A munkakönyvtár forrásairól generált, fejlesztők által használt reprezentáció.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A vizsgált checkout, switch, újág-létrehozás és azonos commitú ágak közötti váltás mindegyikénél pontosan egyszer elindul az automatikus frissítés, manuális parancs nélkül.
- **SC-002**: A vizsgált fájlszintű checkout műveletek 100%-a elkerüli a frissítés indítását.
- **SC-003**: Eltérő forrásokat tartalmazó két ág közötti mindkét irányú váltás után a sikeres frissítés eredménye megfelel az aktuális munkakönyvtárnak.
- **SC-004**: A vizsgált sikeres frissítések 100%-a indítási és befejezési üzenetet, a sikertelenek 100%-a hibaüzenetet ad.
- **SC-005**: A meglévő validációs tesztek továbbra is sikeresek, és a dokumentáció alapján külön útmutatás nélkül megállapítható a működés és a hibaelhárítás módja.

## Assumptions

- A fejlesztő telepítette és engedélyezte a projekt szokásos fejlesztői eszközeit és hookjait.
- A frissítőeszköz rendelkezésre állása a sikeres frissítés előfeltétele; hiánya látható hibát eredményez.
- A funkció helyi fejlesztői munkakörnyezetre vonatkozik; távoli ágváltások szinkronizálása nem része a hatókörnek.
