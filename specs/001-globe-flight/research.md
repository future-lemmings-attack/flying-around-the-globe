# Research

## Megjelenítés

- **Döntés**: Three.js WebGL renderer és Vite fejlesztői kiszolgáló.
- **Indok**: A Three.js megfelel a kifejezett technológiai preferenciának, WebGL széles körben elérhető és nem követel WebGPU-t.
- **Alternatíva**: WebGPU; támogatottsága szűkebb, és a kis jelenethez nem szükséges.

## Repülés és kamera

- **Döntés**: Normalizált helyzet- és haladási vektorokkal gömbi mozgás, a lokális felszíni normális körüli fordulás, simított követőkamera.
- **Indok**: A pólusok és a dátumválasztó nem jelentenek külön koordináta-határt.
- **Alternatíva**: szélességi és hosszúsági szögek közvetlen módosítása; a pólusoknál különleges kezelés kell.

## Felhők és teljesítmény

- **Döntés**: kevés, statikus egyszerű fehér felhőrész; csak a repülő közvetlen közelében lévők tűnnek el.
- **Indok**: elkerüli a drága térfogati effekteket, és a helyi kölcsönhatás jól tesztelhető.
- **Alternatíva**: térfogati ray marching; aránytalan költség a kért egyszerűséghez.
