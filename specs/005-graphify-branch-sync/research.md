# Research: Graphify ágváltás

## Checkout felismerése

**Decision**: A Git post-checkout hook harmadik argumentuma dönti el, hogy ágváltás (`1`) vagy fájlszintű checkout (`0`) történt-e.

**Rationale**: A commitazonosítók összehasonlítása tévesen kihagyná az azonos commitú ágak közötti váltást; a checkout és switch egyaránt ezt a hookot használja.

**Alternatives considered**: Commitazonosító-összehasonlítás; parancsnevek vizsgálata.

## Frissítés és hibák

**Decision**: A hook a projekt gyökeréből `graphify update . --force` parancsot futtat, világos indítási, siker- és hibaüzenetekkel; sikertelenség esetén nem nulla kóddal tér vissza.

**Rationale**: A `--force` engedi a törölt források miatt kisebb gráf mentését. A Git már elvégezte az átváltást, ezért azt a hook hibája nem vonja vissza. A rendszer nem telepít automatikusan eszközöket.

**Alternatives considered**: A meglévő `scripts/graphify-build.sh` használata: az hibás Graphify esetén automatikus újratelepítést végez, és így ágváltásnál nemkívánatos mellékhatásokkal jár.

## Ellenőrzés

**Decision**: Izolált Git-repóban, valódi Husky hookkal és helyettesített Graphify paranccsal vizsgáljuk a checkout, switch, azonos commitú és új ágakat, a fájl-checkoutot és a hibát. Külön valós Graphify-próba vizsgálja a források eltávolítását.

**Alternatives considered**: A hook közvetlen meghívása nem bizonyítja a Git és a Husky integrációját.
