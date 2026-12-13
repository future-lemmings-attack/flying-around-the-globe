# Data Model: Graphify ágváltás

## Checkout esemény

- Előző és új commitazonosító; ezek egyezése nem zárja ki az ágváltást.
- Típus: ágváltás vagy fájlszintű visszaállítás.

## Munkakönyvtár és gráf

- A munkakönyvtár a frissítés bemenete az esemény után.
- A helyi gráf és manifest a frissítés kimenete; a már eltűnt kódforrások nem maradhatnak a kódgráfban.
- Állapotok: nem indított → folyamatban → sikeres vagy sikertelen. Fájlszintű checkoutnál nincs állapotváltás.
