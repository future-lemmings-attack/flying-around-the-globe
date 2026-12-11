# Fájlok részletes leírása

## Alkalmazás

- `index.html`: a teljes képernyős alkalmazás és a látható hibaüzenet helye.
- `src/main.ts`: Three.js jelenet, Föld, repülőmodell, szárnybedőlés, kondenzcsík, felhők, billentyűk, követőkamera, animáció és hibakezelés.
- `src/flight.ts`: a folyamatos gömbi repülés, automatikus körözés, fordulás, bedőlés és helyi felhőfeloszlás tesztelhető logikája.
- `src/trail.ts`: a repülő mögötti, legfeljebb nyolc másodperces, halványuló és korlátos kondenzcsík.
- `src/style.css`: teljes képernyős vászon és hibaüzenet megjelenése.
- `public/earth.png`: a Föld textúrája. Forrás: NASA Blue Marble, [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Blue_Marble_2002.png), közkincs; a képet az alkalmazás a víz színének megjelenítéséhez átalakítja.
- `package.json`: függőségek és indítási, build-, valamint tesztparancsok.
- `tsconfig.json`: az alkalmazás és a tesztek szigorú TypeScript-ellenőrzésének beállításai.
- `package-lock.json`: a telepített csomagverziók rögzítése.
- `.gitignore`: a generált függőségek, build és naplók kizárása.

## Ellenőrzés és tervezés

- `tests/flight.test.ts`: a körberepülés, fordulás és helyi felhőfeloszlás tesztjei. Futtatás: `npm test`.
- `tests/trail.test.ts`: a kondenzcsík nyomvonalának, halványulásának és méretkorlátjának tesztjei.
- `tests/start.test.ts`: az indítási előfeltételek és az argumentumok továbbításának tesztjei.
- `specs/001-globe-flight/spec.md`: felhasználói történetek, követelmények és mérhető célok.
- `specs/001-globe-flight/plan.md`: technikai terv és fájlszerkezet.
- `specs/001-globe-flight/research.md`: technológiai döntések és alternatívák.
- `specs/001-globe-flight/data-model.md`: repülési, billentyű-, felhő- és kameraállapot.
- `specs/001-globe-flight/contracts/interaction.md`: billentyűk, felhők és hibák viselkedési szerződése.
- `specs/001-globe-flight/quickstart.md`: telepítési és ellenőrzési forgatókönyvek.
- `specs/001-globe-flight/tasks.md`: feladatok és függőségeik.
- `specs/001-globe-flight/checklists/requirements.md`: a specifikáció minőségellenőrzése.
- `specs/002-continuous-flight/`: a folyamatos repülés, kondenzcsík és bedőlés specifikációja, terve, feladatai és ellenőrzőlistája.
- `.specify/`: a specifikációs munkafolyamat sablonjai, szkriptjei és aktív funkciója.
- `.github/`, `.claude/`, `.vscode/`, `CLAUDE.md`: meglévő ügynök-, készség- és fejlesztőkörnyezet-beállítások.
- `graphify-out/`: a Graphify által generált kódgráf és jelentések.
- `node_modules/` és `dist/`: telepített függőségek, illetve generált build; nem kézzel szerkesztendők.
