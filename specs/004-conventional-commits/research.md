# Research: Commitüzenetek ellenőrzése

## Meglévő hookok

- **Döntés**: A meglévő Husky 9 `prepare` script és a `pre-commit`, `pre-push` hookok változatlanok maradnak; csak `commit-msg` kerül hozzá.
- **Indok**: A projekt már automatikusan aktiválja a hookokat, és a két meglévő ellenőrzési pont külön feladatot lát el.
- **Alternatíva**: Új hookkezelő vagy a meglévő hookok átírása szükségtelen és regressziós kockázat.

## Üzenetszabályok

- **Döntés**: `@commitlint/config-conventional` és `@commitlint/cli`, az alapértelmezett kivételek kikapcsolásával.
- **Indok**: A kért típusokat és breaking change szintaxist a conventional konfiguráció támogatja; a kivételek kikapcsolása biztosítja, hogy az automatikusan felismert üzenetek se kerüljék meg a helyi ellenőrzést.
- **Alternatíva**: Egyéni reguláris kifejezés nem kezeli megbízhatóan a szabvány több soros szerkezetét.

## Ellenőrzés

- **Döntés**: Valódi Git-commitok külön ideiglenes repozitóriumban, a projekt hookjaival, valamint az üzenetpéldák célzott vizsgálata.
- **Indok**: Egy önálló parancsteszt nem bizonyítja a telepítés és a Git hook összekötését.
- **Alternatíva**: Csak konfigurációs egységtesztek nem igazolják a commit blokkolását.
