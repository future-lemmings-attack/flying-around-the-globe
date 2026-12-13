# Feature Specification: Egységes commitüzenetek

**Feature Branch**: `feature/KAN-8-conventional-commits-szabvany-implementalasa-husky-hasznalataval`

**Created**: 2026-12-12

**Status**: Draft

**Input**: Conventional Commits 1.0.0 szerinti commitüzenetek ellenőrzése és dokumentálása, a meglévő ellenőrzések megőrzésével.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - A commitüzenetek ellenőrzése (Priority: P1)

Fejlesztőként szeretném, hogy a rendszer commitoláskor ellenőrizze az üzenetet, hogy az előzmények egységesek és értelmezhetők legyenek.

**Why this priority**: Ez biztosítja a funkció alapvető értékét.

**Independent Test**: Friss telepítés után érvényes és érvénytelen üzenetekkel próbálunk commitolni, és megvizsgáljuk az eredményt.

**Acceptance Scenarios**:

1. **Given** telepített projekt, **When** a fejlesztő `feat(auth): implement login functionality` üzenettel commitol, **Then** az üzenet ellenőrzése átenged és a commit létrejön, ha minden más ellenőrzés is sikeres.
2. **Given** telepített projekt, **When** a fejlesztő `feature: add login` vagy `fix:` üzenettel commitol, **Then** a commit nem jön létre és a hiba érthetően megjelenik.
3. **Given** telepített projekt, **When** az üzenet `feat(api)!: update response structure`, **Then** a szabályellenőrzés elfogadja.

### User Story 2 - A meglévő munkafolyamat megőrzése (Priority: P2)

Fejlesztőként szeretném, hogy a függőségek telepítése aktiválja az ellenőrzést, miközben a meglévő commit és push ellenőrzések változatlanul működnek.

**Why this priority**: Az új szabály nem akadályozhatja a meglévő minőségbiztosítást.

**Independent Test**: A telepítés és a commit, illetve push előtti meglévő ellenőrzések külön ellenőrizhetők.

**Acceptance Scenarios**:

1. **Given** friss projektpéldány, **When** a fejlesztő telepíti a függőségeket, **Then** a commitüzenetek ellenőrzése külön kézi aktiválás nélkül működik.
2. **Given** a meglévő ellenőrzések, **When** a fejlesztő commitol vagy pushol, **Then** azok az eredeti feltételeik szerint továbbra is lefutnak.

### User Story 3 - A szabályok megismerése (Priority: P3)

Fejlesztőként szeretném a projekt dokumentációjában megtalálni a megengedett üzeneteket, hogy elsőre helyesen tudjak commitolni.

**Why this priority**: A világos útmutatás csökkenti a sikertelen próbálkozásokat.

**Independent Test**: A dokumentáció alapján új fejlesztő elő tud állítani érvényes és felismerni érvénytelen üzeneteket.

**Acceptance Scenarios**:

1. **Given** a projekt dokumentációja, **When** a fejlesztő a commitolási szabályokat keresi, **Then** megtalálja a formátumot, a megengedett típusokat, a scope és a breaking change jelölését, valamint példákat.

### Edge Cases

- Hiányzó típus, kettőspont vagy nem üres leírás; ismeretlen típus.
- Opcionális scope-pal vagy nélküle, illetve `!` jelöléssel írt fejléc.
- Többsoros üzenet és `BREAKING CHANGE:` lábléc a szabványnak megfelelően.
- Az ellenőrzés hibája nem eredményezhet sikeres commitot.
- A commitüzenet ellenőrzése nem helyettesíti a többi meglévő ellenőrzést.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: A rendszer minden szokásos helyi commit üzenetét ellenőrizze a commit létrehozása előtt.
- **FR-002**: A fejléc kövesse a `<type>(<optional scope>): <description>` alakot, és támogassa a típus vagy scope utáni `!` breaking change jelölést.
- **FR-003**: A megengedett típusok: `feat`, `fix`, `refactor`, `docs`, `style`, `test`, `chore`, `perf`, `ci`, `build`, `revert`.
- **FR-004**: A rendszer utasítsa el a hiányos vagy nem megengedett típusú üzenetet és jelenítse meg a hiba okát.
- **FR-005**: Az érvényes üzeneteket fogadja el, beleértve a scope nélküli és scope-os, breaking change jelölésű és szabványos többsoros üzeneteket.
- **FR-006**: A függőségek telepítése után az ellenőrzés külön aktiválási lépés nélkül működjön.
- **FR-007**: A meglévő commit és push előtti ellenőrzések parancsai és feltételei változatlanok maradjanak.
- **FR-008**: A projekt README dokumentációja ismertesse a formátumot, a teljes típuslistát, a scope és breaking change lehetőségeket, az érvényes és érvénytelen példákat.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A megadott négy érvényes példából mind a négy átmegy az üzenetellenőrzésen.
- **SC-002**: A megadott négy érvénytelen példából mind a négy blokkolva van, és a fejlesztő hibaüzenetet kap.
- **SC-003**: Friss telepítés után egy sikeres és egy blokkolt commit külön beállítás nélkül reprodukálható.
- **SC-004**: A meglévő két ellenőrzési pont továbbra is az eredeti parancsokkal működik.
- **SC-005**: A dokumentáció mind a 11 megengedett típust, a scope-ot, a breaking change jelölést és mindkét példakategóriát tartalmazza.

## Assumptions

- A helyi ellenőrzés a szokásos Git-munkafolyamatra vonatkozik; szerveroldali kikényszerítés és korábbi előzmények átírása nem része a feladatnak.
- Automatikus verziózás és changelog-generálás előkészített lehetőség, nem megvalósítandó funkció.
- A commit csak akkor jöhet létre, ha az összes többi meglévő ellenőrzés is sikeres.
