# Feature Specification: Repülés a Föld körül

**Feature Branch**: nincs előírva

**Created**: 2026-12-10

**Status**: Draft

**Input**: Egyszerű, böngészőben futó repülés a Föld körül, A–W–D vezérléssel, követőkamerával és a repülő útjában feloszló felhőkkel.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Repülés a Föld körül (Priority: P1)

A játékos megnyitja az alkalmazást és a repülővel szabadon, megszakítás nélkül körberepülheti a Földet.

**Why this priority**: Ez az alkalmazás alapvető és egyetlen játéktevékenysége.

**Independent Test**: A játékos a W billentyűt nyomva tartva halad, az A és D billentyűkkel fordul, miközben a kamera követi.

**Acceptance Scenarios**:

1. **Given** a betöltött alkalmazás, **When** a játékos lenyomja a W billentyűt, **Then** a repülő előrehalad a Föld felett.
2. **Given** mozgásban lévő repülő, **When** a játékos az A vagy D billentyűt lenyomja, **Then** a repülő balra, illetve jobbra fordul, és a követőkamera a közelében tartja.
3. **Given** folyamatos előrehaladás, **When** a repülő áthalad a dátumválasztón vagy egy póluson, **Then** útja látható megszakítás nélkül folytatódik.

### User Story 2 - Felhőkön átrepülés (Priority: P2)

A játékos a világban látható felhőn átrepülve látja, hogy az átrepülés helyén a felhő feloszlik.

**Why this priority**: A felhőkkel való egyszerű kölcsönhatás kifejezett része az élménynek.

**Independent Test**: Egy felhő felé repülve az érintett rész eltűnik, de a távoli felhők változatlanok maradnak.

**Acceptance Scenarios**:

1. **Given** egy felhő a repülő útjában, **When** a repülő áthalad rajta, **Then** a keresztezett rész láthatóan feloszlik.
2. **Given** egy távoli felhő, **When** a repülő másik felhőn halad át, **Then** a távoli felhő változatlan marad.

### User Story 3 - Könnyen indítható és áttekinthető projekt (Priority: P3)

A felhasználó rövid leírás alapján elindíthatja az alkalmazást, és külön dokumentumban áttekintheti a projekt fájljait.

**Why this priority**: Az alkalmazás használhatóságához és fenntarthatóságához szükséges.

**Independent Test**: A felhasználó a rövid indítási leírást követve elindítja a projektet, és megtalálja a fájlok részletes leírását.

**Acceptance Scenarios**:

1. **Given** a projekt forrása, **When** a felhasználó elolvassa a rövid leírást, **Then** megtalálja az indítás lépéseit.
2. **Given** a projekt forrása, **When** a felhasználó a részletes fájlleírást keresi, **Then** külön dokumentumban megtalálja azt.

### Edge Cases

- Egyszerre lenyomott A és D esetén a fordulási parancsok kioltják egymást.
- A böngésző fókuszának elvesztésekor a korábban nyomva tartott billentyűk nem maradhatnak beragadva.
- A felhő többszöri érintése nem okozhat hibát vagy nem kívánt távoli felhőeltűnést.
- Az alkalmazás erőforrásának betöltési hibája esetén látható hibaüzenet jelenik meg.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Az alkalmazás egy repülőt és felismerhető szárazföldeket és óceánokat megjelenítő Földet mutat.
- **FR-002**: A W nyomva tartására a repülő előre mozog; elengedésekor az előrehaladás megszűnik.
- **FR-003**: Az A balra, a D jobbra fordít; a W-vel együtt is működnek.
- **FR-004**: A repülés gömbfelület mentén, határok és látható ugrások nélkül körbefuthatja a Földet.
- **FR-005**: A kamera folyamatosan követi a repülőt, amely a képen látható marad.
- **FR-006**: A nézet felülről mutatja a repülőt, a földfelszínt és az elszórt fehér felhőket, a csatolt kép hangulatához hasonlóan.
- **FR-007**: A repülő által érintett felhőrész eltűnik, az érintetlen felhők megmaradnak.
- **FR-008**: Az alkalmazás nem tartalmaz fiókot, pontozást, küldetéseket, többjátékos módot vagy további játékmeneti funkciókat.
- **FR-009**: A README kizárólag rövid projektleírást és indítási útmutatót tartalmaz; a description.md külön, részletes fájlleírást ad.
- **FR-010**: Betöltési vagy megjelenítési hiba esetén a felhasználó látható hibaüzenetet kap.

### Key Entities

- **Repülő**: helyzet, haladási irány és a játékos billentyűparancsai.
- **Föld**: összefüggő gömb alakú felszín szárazföldekkel és óceánokkal.
- **Felhőrész**: a Föld fölött látható, érintésre eltűnő rész.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Egy új felhasználó a betöltés után 10 másodpercen belül képes elindulni és mindkét irányba fordulni.
- **SC-002**: Egy teljes körön át a repülő és a követőkamera nem ugrik láthatóan a dátumválasztón vagy a pólusnál.
- **SC-003**: Tíz egymástól különálló felhőérintésből tíznél eltűnik az érintett rész, miközben a távoli felhők megmaradnak.
- **SC-004**: 1280×720-as ablakban egy átlagos, hardveres gyorsítású asztali számítógépen egyperces repülés során az átlagos képfrissítés eléri a 30 képkockát másodpercenként.
- **SC-005**: A megadott indítási lépések követésével az alkalmazás öt percen belül megnyitható.

## Assumptions

- Az alkalmazás billentyűzetes asztali használatra készül; érintővezérlés nem követelmény.
- A repülő mindig állandó magasságban repül, nincs sebesség-, magasság- vagy ütközésszimuláció.
- A felhőfeloszlás a munkamenet időtartamára szól; mentésre nincs szükség.
- Az alkalmazás futtatásához és a szükséges csomagok beszerzéséhez hálózati kapcsolat szükséges lehet.
