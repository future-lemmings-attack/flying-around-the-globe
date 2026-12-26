# KAN-28: Validate Earth Asset Packages

## Cél

A fejlesztő még az indítás előtt megtalálja a sérült, hiányos vagy más
verzióból származó Föld-adatfájlokat. Külön ellenőrizheti a verziórögzítést
(a lockfájlt) és a teljes helyi csomagot.

Forrás: `docs/ideas/06-fold-betoltes.md`, 01.2–01.4. Blokkolja: KAN-29, KAN-30.

## Kizárások

- Csomaggyártás, feltöltés, letöltés és automatikus lockfrissítés.
- A `vite.config.ts` kiszolgálója, a `preview` parancs, a CI-lépés és a
  betöltőmodul (01.1., 01.5. és 02. feladat).
- A `vite build` a `public/` tartalmát a `dist/` mappába másolja, így egy
  helyi build a `public/assets/` alatti csomagot is átviszi. Ezt a jegy nem
  változtatja meg, a kiszolgálás feladatánál kell kezelni.

## Döntések

- **Felépítés:** egyetlen `scripts/check-earth.mjs`, új függőség nélkül, a
  `check-coverage-ratchet.mjs` mintájára. A tesztek külön folyamatként
  futtatják, ideiglenes mappában.
- **Csomag helye:** az első nem üres érték számít:
  1. az `EARTH_LOCAL_DIR` környezeti változó,
  2. az `EARTH_LOCAL_DIR` a `.env.development.local` fájlban,
  3. `public/assets/earth-<lock version>`.

  A relatív útvonal a projekt gyökeréhez viszonyul. Az alapérték eltér a
  forrásdokumentum `docs/stories/...` útvonalától, mert a csomag a jegy szerint
  a `public/assets/` alatt van.

- **Szükséges rétegek (16 fájl):** az `1k`, `2k` és `4k` mappában a `land.webp`,
  `ocean.webp`, `surface.png` és `lakes.png`, valamint a `terrain.bin`,
  `wave-a.png`, `wave-b.png` és `noise.png`. A többi réteg kihagyható a
  manifestből, de ha szerepel benne, a fájlját ugyanúgy ellenőrizzük.

## Érintett komponensek

- Új `earth-assets.lock.json`, `scripts/check-earth.mjs`,
  `tests/earth-assets.test.ts`.
- `package.json` `scripts`: két új parancs.
- Új `docs/earth-assets.md` és a `README.md` „Checks” szakasza, angolul.

## Interfészek és adatok

`earth-assets.lock.json` (Gitben követett):

```json
{
  "version": "v1.3.0",
  "manifestSha256": "2b6659ea05d1fa3b5fac49e705900de44579ba6c73a1707adc55b5e411750935"
}
```

| npm parancs        | Futtatott parancs                          |
| ------------------ | ------------------------------------------ |
| `check:earth`      | `node scripts/check-earth.mjs --local`     |
| `check:earth:lock` | `node scripts/check-earth.mjs --lock-only` |

A szkript a munkakönyvtárat tekinti projektgyökérnek (az npm ezt állítja be).
Pontosan egy kapcsolót vár. A siker a stdoutra, a hiba a stderrre kerül.
A kilépési kód sikernél 0, hibánál 1. Fájlt soha nem ír, hálózatot nem használ.

**`--lock-only`:** csak a két mező formátumát vizsgálja. A `version` alakja
`v<szám>.<szám>.<szám>`, a `manifestSha256` 64 kisbetűs hexadecimális karakter.
A csomag könyvtárát nem oldja fel és nem olvassa.

**`--local`:** a lépések sorrendje kötött:

1. A lockfájl formátuma.
2. A nyers `manifest.json` bájtjainak SHA-256 értéke. Eltérésnél a JSON
   értelmezése előtt leáll.
3. A manifest `version` mezője egyezik a lockkal, a `schemaVersion` értéke
   pontosan `1`, a `files` tömb.
4. Minden bejegyzésnél egyedi, csomagon belüli relatív `path`, nemnegatív egész
   `bytes` és érvényes `sha256`. A 16 szükséges fájl szerepel, a `terrain.bin`
   bejegyzett mérete 263 682 bájt (513 × 257 × 2).
5. Minden felsorolt fájl létezése, mérete, majd SHA-256 értéke.
6. Sikernél az ellenőrzött fájlok száma és felbontásonként a négy térkép és a
   `terrain.bin` összmérete bájtban.

## Szélsőesetek és hibakezelés

- Hiányzó vagy nem értelmezhető lockfájl: a hiba megnevezi a fájlt és az okot.
- Hiányzó csomag vagy manifest: a hiba kiírja a feloldott útvonalat és az
  `EARTH_LOCAL_DIR` beállítást.
- Elutasított `path`: üres, abszolút, `..` vagy `.` szegmenst, dupla perjelt
  vagy fordított perjelt tartalmaz. A csomagból kimutató szimbolikus link is hiba.
- Az 1–4. lépés hibája azonnal leállítja a futást. Az 5. lépés minden hibás
  fájlt összegyűjt, és együtt írja ki őket.
- A hibaüzenet tartalmazza az elvárt és a tényleges értéket, ha ismert.
- A manifestben nem szereplő fájlok a mappában nem okoznak hibát.
- Hiányzó, ismeretlen vagy egyszerre több kapcsoló: használati üzenet, 1-es kód.

## Elfogadási kritériumok

A tesztek helye a `tests/earth-assets.test.ts`. A valódi csomag nincs a Gitben,
ezért a rá vonatkozó állításokat az `npm run check:earth` helyi futtatása igazolja.

- **AC1:** Az `earth-assets.lock.json` értéke `v1.3.0` és a fenti hash, amely a
  kicsomagolt `manifest.json` eredeti bájtjainak SHA-256 értéke. _(teszt + helyi
  futtatás)_
- **AC2:** A `--lock-only` csomag nélkül, érvényes lockkal 0-val lép ki.
  Hiányzó lock, hibás JSON, illetve hiányzó vagy hibás formátumú `version` vagy
  `manifestSha256` esetén nem 0-val lép ki, és megnevezi a hibás fájlt vagy mezőt.
- **AC3:** A `--local` nem 0-val lép ki és megnevezi az okot, ha
  a manifest egy bájtja eltér, a `version` más, a `schemaVersion` nem 1, egy
  `path` duplikált vagy kimutat a csomagból, illetve egy szükséges réteg hiányzik.
  A valódi csomagnál 22 ellenőrzött fájlt jelez. _(teszt + helyi futtatás)_
- **AC4:** Ha a manifest a `terrain.bin` méretét nem 263 682 bájtnak adja meg, a
  `--local` hibát ad az elvárt és a tényleges értékkel. A valódi csomag megfelel.
  _(teszt + helyi futtatás)_
- **AC5:** Sikeres futás kiírja az öt induló fájl összméretét felbontásonként. A
  valódi csomagnál: `1k` 662 042, `2k` 1 519 264, `4k` 4 300 449 bájt. _(teszt a
  mintacsomag összegeivel + helyi futtatás)_
- **AC6:** Hiányzó fájl, eltérő méret és azonos méretű, módosított tartalom
  esetén a hiba megnevezi a fájlt, méret- és hash-eltérésnél az elvárt és a
  tényleges értéket is. A kilépési kód nem 0, a lockfájl bájtjai nem változnak.
  Két hibás fájlnál mindkettő neve megjelenik.
- **AC7:** Érvényes csomagnál a `--local` kilépési kódja 0. _(teszt + helyi
  futtatás)_
- **AC8:** A csomag helyénél a környezeti változó megelőzi a
  `.env.development.local` értékét, az pedig a `public/assets/earth-<version>`
  alapértéket. Hiányzó csomagnál a hiba kiírja az útvonalat és az
  `EARTH_LOCAL_DIR` nevet.
- **AC9:** A `--local` letiltott hálózati hívásokkal is sikeres.
- **AC10:** Hiányzó, ismeretlen vagy több kapcsolónál a szkript használati
  üzenetet ír, és nem 0-val lép ki.
- **AC11:** A `package.json` tartalmazza a két parancsot. A `README.md` és a
  `docs/earth-assets.md` angolul leírja a használatukat, a csomag helyének
  feloldását és a kézi verzióváltást. A `lint`, a `typecheck` és a
  `format:check` sikeres.

## Graphify queries

- `graphify query "earth assets manifest lock validation check script"`
- `graphify explain "06-fold-betoltes"`
- `graphify explain "coverage-ratchet.test.ts"`
- `graphify query "npm scripts vitest config eslint CI workflow"`
