# TypeScript bevezetése

Állapot: megvalósítva. Az alkalmazás és a tesztek TypeScriptre váltottak; a típusellenőrzés `npm run typecheck`, a tesztfuttatás `npm test`.

Az alábbiak a bevezetés előtti megfontolásokat rögzítik.

## Miért érdemes

- a repülési logika (`flight.js`, `trail.js`) számokkal, vektorokkal, állapottal dolgozik, itt fogja meg a típus a legtöbb hibát
- a three.js hivatalos típusai a `@types/three` csomagban vannak, jó szerkesztői támogatás
- a Vite kezeli a TS-t natívan, külön build lépés nem kell

## Megközelítések

### A) Azonnali átállás

Minden `.js` fájl `.ts` lesz, `strict: true`.

- Előny: tiszta állapot, nincs vegyes kódbázis
- Hátrány: nagy egyszeri változtatás, a tesztek futtatását is át kell állítani

### B) Fokozatos átállás (ajánlott)

1. `tsconfig.json` `allowJs: true` és `checkJs: false` beállítással
2. `@types/three` és `typescript` devDependency, `npm run typecheck` script (`tsc --noEmit`)
3. Fájlonként átnevezés `.ts`-re, a tiszta logikával kezdve: `trail.js`, `flight.js`, végül `main.js`
4. Ha minden átállt: `strict: true`, `allowJs` kikapcsolása

### C) JSDoc típusok (TS nélkül)

`// @ts-check` és JSDoc annotációk a JS fájlokban, `tsc --noEmit --checkJs` ellenőrzéssel.

- Előny: nincs átnevezés, nincs build változás
- Hátrány: bőbeszédű, kevésbé kényelmes, mint a valódi TS

## Teendők a választástól függetlenül

- **Vite:** a TS-t transzpilálja, de típusellenőrzést nem végez, ezért `tsc --noEmit` kell külön lépésként
- **Teszt futtatás:** a `node --test` a `.ts` fájlokat Node 22.6+ alatt tudja futtatni type stripping-gel (a verzió ellenőrizendő; a projekt Node 20.19+-ot ír elő). Alternatíva: `tsx` vagy `vitest`. A `vitest` illik a Vite-hoz, de új függőség.
- **Importok:** a relatív importok kiterjesztése (`./flight.js` vs `./flight.ts`) függ a `moduleResolution` beállítástól; `"moduleResolution": "bundler"` Vite mellett a megszokott
- **Minta `tsconfig`:**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "noEmit": true,
    "allowJs": true,
    "skipLibCheck": true,
    "lib": ["ES2022", "DOM"]
  },
  "include": ["src", "tests"]
}
```

## Kapcsolódás a többi ötlethez

- CI: `npm run typecheck` külön lépés a tesztek előtt ([01-cicd-github-actions.md](01-cicd-github-actions.md))
- Husky: a pre-commit hookba csak gyors ellenőrzés kerüljön, a teljes `tsc` inkább CI-ba vagy pre-push-ra ([03-husky.md](03-husky.md))

## Kockázatok

- a csapat TS tapasztalata: a fokozatos út csökkenti a belépési küszöböt
- a `strict` bekapcsolása sok javítást hozhat, ezért legyen az utolsó lépés
- plusz függőségek és konfiguráció karbantartása

## Döntések

- **Teljes TypeScript**, a JSDoc (C) megközelítés elvetve.
- **Tesztfuttató: `vitest`** (a `node --test` lecserélődik; a tesztek átírása `vitest` API-ra, `npm test` → `vitest run`).
- **Node minimum: 24** (`engines`, `.nvmrc`, CI mátrix ennek megfelelően). A `vitest` miatt a Node natív type stripping-je nem szükséges a tesztekhez.

## Nyitott kérdések

- Azonnali átállás valósult meg, szigorú típusellenőrzéssel.
