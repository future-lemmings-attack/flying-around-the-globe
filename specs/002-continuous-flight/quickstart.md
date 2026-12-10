# Quickstart

1. `npm install`, majd `npm test` és `npm run build`.
2. `npm run dev`, majd nyisd meg a kiírt címet.
3. Engedd el az összes billentyűt: a repülő körözzön. W-re haladjon egyenesen; A/D-re forduljon és dőljön az adott oldalra.
4. Figyeld meg a repülő mögött a kanyarodó, halványuló és legfeljebb 10 másodpercen belül eltűnő csíkot.
5. Repülj felhőn át; csak az érintett rész oszoljon fel.
6. Mérj egyperces folyamatos repülést 1280×720-ban; cél legalább 30 fps. A tesztgép, böngésző és megjelenítő adatait jegyezd fel.
7. Ha helyi felhőkezelés készülne, ugyanazon gépen és jelenettel, legalább három azonos hosszú alap- és módosított mérést végezz; csak 5% medián javulás esetén tartható meg.

## Mért eredmény

2026-12-10: egy perc W-vel történő repülés, 1280×720, Chrome 158 headless, Intel UHD Graphics Direct3D11, Intel Core i7-11800H: kb. 144 fps az animációs képkockák alapján. A lokális felhőkezelés nem készült el, ezért annak gyorsulására nincs mérési állítás.
