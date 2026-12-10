# Feature Specification: Folyamatos, látványos repülés

**Feature Branch**: nincs előírva

**Created**: 2026-12-10

**Status**: Draft

**Input**: Tétlenség esetén köröző repülő, forduláskor bedőlő szárnyak, kondenzcsík és kizárólag bizonyított gyorsulás esetén lokális felhőkezelés.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Folyamatos repülés (Priority: P1)

A játékos a billentyűk elengedésekor is mozgásban látja a repülőt: az önállóan köröz, amíg újra át nem veszi az irányítást.

**Why this priority**: A repülő ne álljon meg a levegőben.

**Independent Test**: Elengedett billentyűkkel a repülő helyzete folyamatosan változik, és pályája visszatér a kiindulási pont közelébe.

**Acceptance Scenarios**:

1. **Given** a betöltött alkalmazás és nincsen lenyomott vezérlőbillentyű, **When** telik az idő, **Then** a repülő folyamatosan halad és körpályát követ.
2. **Given** az önálló körözés, **When** a játékos W-t nyom, **Then** a repülő egyenesen halad tovább; A vagy D hatására az adott irányba fordul.
3. **Given** kézi irányítás, **When** a játékos minden vezérlőbillentyűt elenged, **Then** a repülő megszakítás nélkül ismét köröz.

### User Story 2 - Látható repülési reakciók (Priority: P2)

A repülő forduláskor bedől, és múló kondenzcsík jelzi a megtett útját.

**Why this priority**: A repülés iránya és mozgása vizuálisan is követhető.

**Independent Test**: A és D váltakozó nyomásakor a szárnyak ellenkező irányba dőlnek; a csík a repülő mögött követi a pályát, majd elhalványul.

**Acceptance Scenarios**:

1. **Given** a repülő halad, **When** balra vagy jobbra fordul, **Then** a szárnyak a megfelelő irányba billennek.
2. **Given** nem forduló repülő, **When** a fordulás megszűnik, **Then** a szárnyak fokozatosan vízszintes helyzetbe térnek vissza.
3. **Given** folyamatos repülés, **When** a repülő halad vagy fordul, **Then** mögötte útját követő, fokozatosan eltűnő kondenzcsík látható.

### User Story 3 - Megfontolt felhőkezelés (Priority: P3)

A felhasználó folyamatosan könnyű futást és a már megszokott, érintésre eltűnő felhőket szeretne.

**Why this priority**: A számítógép terhelése fontosabb, mint a felhők számának növelése.

**Independent Test**: Azonos körülmények között összehasonlított teljesítmény igazolja a helyi felhők kezelését; bizonyíték nélkül az eredeti módszer marad.

**Acceptance Scenarios**:

1. **Given** a felhők már létező kezelése, **When** a csak közeli felhőkre építő változat nem mutat mérhető gyorsulást, **Then** az eredeti felhőkezelés változatlan marad.
2. **Given** bármely megtartott felhő, **When** a repülő átrepül rajta, **Then** az érintett rész továbbra is feloszlik.

### Edge Cases

- A és D egyidejű lenyomása kioltja a kézi fordulást; ekkor a repülő egyenesen halad.
- A böngésző fókuszának elvesztése felengedi a vezérlést és visszaállítja a körözést.
- A kondenzcsík hossza és megőrzési ideje korlátozott, ezért hosszú futás esetén nem növekszik végtelenül.
- Pólus, dátumválasztó, lapváltás és ablakátméretezés közben a repülés és a követőkamera működőképes marad.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: A repülő állandóan előrehalad; üres vezérlés esetén folyamatos, zárt körpályán halad.
- **FR-002**: W egyenes repülést, A/D bal/jobb fordulást jelent; együtt használhatók, a billentyűk felengedése automatikus körözésre vált.
- **FR-003**: A kamera továbbra is követi és láthatóan tartja a repülőt.
- **FR-004**: A modell a tényleges fordulás irányába fokozatosan bedől és egyenes haladáskor fokozatosan visszaáll.
- **FR-005**: A repülő a megtett pálya mentén látható, folyamatosan halványodó kondenzcsíkot hagy, amely véges idő után eltűnik.
- **FR-006**: A kondenzcsík és az állapotának erőforrásigénye hosszú futás során korlátos marad.
- **FR-007**: A meglévő felhők érintésre helyileg feloszlanak.
- **FR-008**: Kizárólag akkor változik a felhők kezelése csak repülőközeli képzésre, ha az azonos környezetben, összehasonlítható futások során mérhetően csökkenti a terhelést; egyébként a meglévő kezelés marad.
- **FR-009**: Új billentyűk, menük, célok vagy más játékmeneti funkciók nem kerülnek az alkalmazásba.
- **FR-010**: Az indítási leírás és a részletes fájlleírás tükrözi a megváltozott viselkedést.

### Key Entities

- **Repülési állapot**: helyzet, irány, automatikus vagy kézi fordulás és bedőlés.
- **Kondenzcsík**: a repülő útjához tartozó időben korlátozott nyom.
- **Felhőrész**: érintésre eltűnő látható rész.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Tétlen repüléskor a gép 60 másodpercen belül befejez egy kört, és a kezdőhelyzet közelébe tér vissza.
- **SC-002**: Öt bal és öt jobb kézi fordulásból tíznél a megfelelő irányú bedőlés látható.
- **SC-003**: A csík legfeljebb 10 másodperccel a repülő áthaladása után eltűnik, és egyperces futás alatt nem nő korlátlanul.
- **SC-004**: 1280×720 felbontásban egyperces repülés átlagos frissítése eléri a 30 képkocka/másodpercet a mérésben megadott asztali számítógépen.
- **SC-005**: Ha bevezetésre kerül a helyi felhőkezelés, három azonos körülmények között végzett összehasonlító mérés mediánja legalább 5%-kal kisebb képkockánkénti terhelést mutat a korábbi módszernél.

## Assumptions

- A W a meglévő előrehaladás vezérlője marad; önmagában lenyomva kikapcsolja az automatikus körözést.
- Az automatikus körözés alapértelmezésben balra történik; külön kapcsoló nem szükséges.
- A kondenzcsík látványelem, nem befolyásolja a repülést vagy a felhők feloszlását.
- A felhők számának növelése lehetőség, nem kötelező, különösen ha az a teljesítményt rontja.
