# KAN-29: Serve Earth Assets Locally

## Cél

A fejlesztő külső hálózat nélkül is kipróbálhatja a teljes Földet. Fejlesztéskor
és helyi előnézetben ugyanaz a verziózott URL ugyanazt a helyi fájlt adja vissza.

Forrás: `docs/ideas/06-fold-betoltes.md`, 01.1. és 01.4. Függ: KAN-28.
Blokkolja: KAN-31.

## Kizárások

- Éles Worker, R2-kötés és a `remote` forrás engedélyezése az éles kiadásban.
- A böngészős betöltőmodul és a Föld megjelenítése (02. feladattól).
- CI-lépések (01.5.), csomagletöltés, `Range` kérések.
- A fájlok hash-ellenőrzése kérésenként: ez az `npm run check:earth` feladata.

## Döntések

- **Alapkönyvtár:** `local-assets/earth-<lock version>`, Gitből kizárva. A
  korábbi `public/assets/...` hely tartalmát a Vite a `dist/` mappába másolná.
  Az új alapérték a KAN-28 ellenőrzőjére is érvényes.
- **Közös szabályok:** a lock, a könyvtárfeloldás és a manifest ellenőrzése egy
  közös modulba kerül. Ezt használja az ellenőrző szkript és a kiszolgáló is.
- **Hiányzó csomag:** a szerver elindul, mert a játék a csomag nélkül is
  használható. A hiba induláskor megjelenik a terminálban.
- **`remote` érték:** egyelőre minden Vite-parancs elutasítja, a build is. Az
  éles kiadás jegye fogja feltételhez kötve engedélyezni.

## Érintett komponensek

- Új `scripts/earth-package.ts`: a `check-earth.mjs` `readLock()`,
  `readEnvFileSetting()`, `resolvePackageFolder()`, `isPackagePath()`,
  `validateEntries()` és `readManifest()` függvényei, projektgyökér paraméterrel.
- Új `scripts/earth-server.ts`: a Vite-plugin és a közös middleware.
- Új `vite.config.ts`: csak a plugint kapcsolja be.
- `scripts/check-earth.mjs`: a közös modult használja. A kapcsolói, kimenete és
  hibaüzenetei nem változnak, csak az alapkönyvtár.
- `package.json`: új `"preview": "vite preview"`. A többi parancs változatlan.
- `tsconfig.json`: a `vite.config.ts` és a `scripts` is típusellenőrzést kap.
- `.gitignore`: `local-assets/`. `.prettierignore`: a smoke minta, mert az
  újraformázás megváltoztatná a manifest hashét.
- Új `e2e/fixtures/earth/`: a smoke mód kis mintacsomagja és saját lockja.
- Tesztek: `tests/earth-assets.test.ts`, `tests/build-env.test.ts`, új
  `tests/earth-server.test.ts`.
- `docs/earth-assets.md` és `README.md`, angolul.

Új függőség nem kell.

## Interfészek és adatok

### A csomag helye

Az első nem üres érték számít. A relatív útvonal a projekt gyökeréhez viszonyul.

1. `EARTH_LOCAL_DIR` a folyamat környezetében,
2. `EARTH_LOCAL_DIR` a `.env.development.local` fájlban,
3. `local-assets/earth-<lock version>`.

Az előnézet is beolvassa a `.env.development.local` fájlt, de csak ezt az egy
értéket veszi át belőle. `smoke` módban a hely mindig az `e2e/fixtures/earth/`,
az `EARTH_LOCAL_DIR` hatástalan. A minta `version` mezője egyezik a gyökérben
lévő lockkal, így az URL-ek azonosak; a manifest hashét a minta saját lockja adja.

### Kérések

A plugin az alkalmazás alapútvonala alatti `/earth/` előtagot teljes egészében
kezeli. Minden mást, például az `/earth.png` fájlt, a Vite szolgál ki.

| Kérés                                                           | Válasz                                                  |
| --------------------------------------------------------------- | ------------------------------------------------------- |
| `GET /earth/<lock version>/<felsorolt fájl vagy manifest.json>` | 200, a fájl bájtjai, `Content-Type` és `Content-Length` |
| `HEAD` ugyanerre                                                | 200, azonos fejlécek, törzs nélkül                      |
| Más verzió, nem felsorolt vagy hiányzó fájl, hibás URL          | 404, `text/plain`                                       |
| Más metódus                                                     | 405, `Allow: GET, HEAD`                                 |
| Hiányzó vagy érvénytelen csomag, hibás lock                     | 500, `text/plain`                                       |

- A lekérdezési rész (`?…`) nem számít bele a fájlnévbe.
- Minden válasz fejléce `Cache-Control: no-cache`, hogy csomagcsere után ne
  maradjon régi fájl a böngészőben.
- Típusok: `.webp` `image/webp`, `.png` `image/png`, `.jpg` `image/jpeg`, `.bin`
  `application/octet-stream`, `.geojson` `application/geo+json`, `.json`
  `application/json`, `.md` `text/markdown; charset=utf-8`, `LICENSE`
  `text/plain; charset=utf-8`, minden más `application/octet-stream`.

### Forrásválasztás

A `VITE_EARTH_ASSET_SOURCE` értéke üresen vagy hiányozva `local`. A `remote` és
minden ismeretlen érték konfigurációs hiba, mielőtt a szerver portot nyitna vagy
a build elindulna. A hiba megnevezi a változót és a kapott értéket.

## Szélsőesetek és hibakezelés

- A terminálban megjelenő hiba kiírja a feloldott útvonalat, a hiányzó
  manifestet és az `EARTH_LOCAL_DIR` nevet. A böngésző válaszában az útvonal nem
  szerepel, csak a beállítás neve.
- Hiba után a következő kérés újra megpróbálja beolvasni a csomagot, így a
  kicsomagolás után nem kell újraindítani a szervert.
- A csomagból kimutató szimbolikus link 404-et ad. A csomag gyökere maga lehet
  szimbolikus link.
- A Vite fejlesztéskor a projekt gyökerének fájljait közvetlen URL-en
  (`/local-assets/...`, `/@fs/...`) is kiadná. Ezért a projekten belüli
  csomagkönyvtár a `server.fs.deny` listára kerül, a Vite alapértékeinek
  megtartásával.
- A build nem olvassa a lockot és a csomagot. Ha a `public/assets/` alatt
  `earth-` kezdetű elem van, a build hibával leáll, és megadja az új helyet.
  Fájlt nem töröl és nem mozgat.
- A kiszolgáló semmilyen ágon nem indít kimenő kérést.

## Elfogadási kritériumok

Az AC1–AC10 a jegy kritériumai. A valódi csomag nincs a Gitben, ezért a tesztek
ideiglenes mintacsomagot használnak.

- **AC1:** A dev szerver és a build utáni előnézet ugyanarra az
  `/earth/v1.3.0/...` URL-re bájtra azonos tartalmat ad ugyanabból a könyvtárból.
  A `package.json` `preview` parancsa `vite preview`.
- **AC2:** Három eltérő tartalmú csomagnál a folyamat környezete megelőzi a
  `.env.development.local` értékét, az pedig a `local-assets/earth-<version>`
  alapértéket. Ez a dev szerverre, az előnézetre és a `check:earth` parancsra is
  igaz. Az előnézeti buildben a fájl más változója nem jelenik meg.
- **AC3:** Hiányzó manifestnél a szerver elindul. A terminálhiba tartalmazza az
  útvonalat és az `EARTH_LOCAL_DIR` nevet; az `/earth/` kérés 500-as, útvonal
  nélküli szöveges választ kap. A csomag pótlása után a kérés újraindítás nélkül
  200-at ad.
- **AC4:** A `GET /earth/v1.3.0/4k/land.webp` 200, `image/webp`, a helyi fájl
  bájtjaival. A `HEAD /earth/v1.3.0/terrain.bin` 200,
  `application/octet-stream`, `Content-Length: 263682`, törzs nélkül.
- **AC5:** A `manifest.json` és minden felsorolt fájl 200-at ad. A csomagból
  kimutató szimbolikus linkként szereplő, felsorolt fájl 404-et.
- **AC6:** Más verzió és felsorolt, de a lemezről hiányzó fájl esetén a válasz
  404, `text/plain`, HTML nélkül, dev és előnézeti módban is.
- **AC7:** `smoke` módban a válasz az `e2e/fixtures/earth/` tartalma, akkor is,
  ha az `EARTH_LOCAL_DIR` más csomagra mutat. A minta verziója egyezik a lockkal.
- **AC8:** `VITE_EARTH_ASSET_SOURCE=remote` mellett a dev szerver, a smoke mód,
  az előnézet és a build is a változót megnevező hibával leáll, portnyitás
  nélkül. Ismeretlen érték ugyanígy hibát ad, az üres érték nem.
- **AC9:** Az `npm run build -- --mode <mód> --outDir <mappa>` csomag és
  működő `python`/`python3` nélkül is sikeres. Beállított `EARTH_LOCAL_DIR`
  mellett a kimenet nem tartalmazza sem az útvonalat, sem a csomag fájljait.
- **AC10:** A mappában lévő, de nem felsorolt fájl, valamint a `..`, `%2e%2e`,
  `%2f` és `%5c` kódolással kifelé mutató URL 404-et ad az `/earth/` útvonalon,
  és nem szivárogtat tartalmat.
- **AC11:** Az AC1, AC4 és AC6 kérései alatt a folyamatból nem indul nem helyi
  hálózati kapcsolat; a teszt minden ilyen próbálkozást hibának vesz.
- **AC12:** Az `/earth.png` és más alkalmazásútvonal a Vite megszokott válaszát
  adja. `POST` kérés az `/earth/` alatt 405-öt kap.
- **AC13:** Dev módban a csomag fájlja a `/local-assets/...` és az `/@fs/...`
  URL-en nem olvasható, és a `.env.development.local` továbbra is tiltott.
- **AC14:** Ha a `public/assets/` alatt `earth-` kezdetű elem van, a build
  hibával leáll, és kiírja a `local-assets/` helyet.
- **AC15:** A KAN-28 tesztjei az új alapkönyvtárral sikeresek. A
  `docs/earth-assets.md` és a `README.md` angolul leírja a könyvtár feloldását, a
  mappa áthelyezését és az előnézetet. A `lint`, a `typecheck` és a
  `format:check` sikeres.

Kézi ellenőrzés a valódi csomaggal: `npm run check:earth`, majd a dev és az
előnézeti szerver GET/HEAD próbája kikapcsolt külső hálózattal.

## Graphify queries

- `graphify query "earth assets manifest lock validation check script"`
- `graphify explain "resolvePackageFolder()"`
- `graphify explain "build-env.test.ts"`
- `graphify query "playwright smoke test webServer preview start.sh"`
- `graphify explain "06-fold-betoltes"`
