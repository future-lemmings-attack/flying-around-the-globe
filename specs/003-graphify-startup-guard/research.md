# Research: Graphify indítási feltétel

## Előfeltétel ellenőrzése

**Decision**: Az indítószkript `command -v graphify` keresést használ még az nvm ellenőrzése előtt.

**Rationale**: A cél a tényleges indítási környezetben elérhető parancs, nem a gráf kimeneti fájljainak létezése. Így a hiba azonnal és hálózat nélkül felismerhető.

**Alternatives considered**: A gráfkimenet meglétének vizsgálata nem bizonyítja a telepítést; automatikus telepítés hálózati és környezeti mellékhatásokat okozna.

## Ellenőrzés

**Decision**: Izolált tesztek szimulálják a hiányzó, illetve elérhető parancsot és az indítás további függőségeit.

**Rationale**: Így nem a fejlesztő gépének telepítése dönti el a teszt eredményét, és az argumentumtovábbítás is ellenőrizhető.

**Alternatives considered**: A valódi fejlesztői szerver elindítása önmagában nem fedi le megbízhatóan a hiányzó függőség esetét.
