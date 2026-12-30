# KAN-58: A privát Föld-csomag kiszolgálása a játék Workerén keresztül

Referencia: [06-fold-betoltes.md, 15.1–15.2. feladat](../../../docs/ideas/06-fold-betoltes.md#kiadas)

## Cél

Üzemeltetőként a játék saját címén szeretném kiszolgálni az ellenőrzött csomagot. A játék a
saját eredetéről, a `/earth/*` útvonalon olvassa az engedélyezett fájlokat a privát
`flying-around-the-globe-assets` R2-tárolóból (kiadási előtag: `earth/v1.3.0/`). A többi
útvonalon a statikus játék változatlanul elérhető.

## Nem cél

- Feltöltés, törlés vagy bármilyen író útvonal. A Worker csak olvas.
- A tároló létrehozása, beállítása és nyilvános címeinek lezárása.
- Az éles forrás aktiválása (`EARTH_RELEASE_ENABLED`) és az éles próba (KAN-59, KAN-60).
- A böngészős betöltő módosítása. A 429-et és a `Retry-After` fejlécet már kezeli.
- CORS, külön Worker, aldomain, saját CDN-gyorsítótár-szabály, `ETag`, tartománykérés.

## Megközelítések

| Lehetőség                                    | Előny                                       | Hátrány                                                    |
| -------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------- |
| **A) Beépített kéréskorlát-kötés** (ez lett) | Kevés kód, egyszerűen helyettesíthető teszt | Cloudflare-helyszínenként és csak közelítően számol        |
| B) Saját számláló Durable Objectben          | Pontos határ                                | Több kód, tárolt állapot, migráció, plusz hívás és költség |

Az A azért, mert a cél a visszaélés fékezése, nem a pontos elszámolás.

## Érintett komponensek

- `worker/index.ts` (új): a Worker belépési pontja.
- `wrangler.jsonc`: `main`, statikus kötés, R2- és kéréskorlát-kötés.
- `tests/earth-worker.test.ts` (új).
- `tsconfig.json` és `vitest.config.ts`: a `worker/` kerüljön a típusellenőrzésbe és a
  lefedettség-mérésbe.
- `docs/ci.md` („Cloudflare deployment”) és `docs/earth-assets.md`: a Worker útvonala,
  válaszai, kötései és korlátja. A „csak statikus fájlokat szolgál ki” mondat elavul.
- A `createEarthLoader()` (`src/earth/assets.ts`) nem változik, ő a kliens.

## Interfészek

### `wrangler.jsonc`

- `main`: `worker/index.ts`.
- `assets`: `directory` marad `./dist`, `binding`: `ASSETS`, `run_worker_first`:
  `["/earth/*"]`.
- Felső szintű (éles) kötések:
  - `r2_buckets`: `EARTH_BUCKET` → `flying-around-the-globe-assets`;
  - `ratelimits`: `RATE_LIMITER`, `limit: 300`, `period: 60`.
- `previews`: nincs `r2_buckets`. Van `ratelimits` ugyanezekkel az értékekkel, **más**
  `namespace_id` értékkel. A felső szintű kötések ide nem öröklődnek.

### A `/earth/*` kérés feldolgozása, ebben a sorrendben

| #   | Feltétel                                                | Válasz                            | R2-olvasás |
| --- | ------------------------------------------------------- | --------------------------------- | ---------- |
| 1   | A metódus nem `GET` és nem `HEAD`                       | `405`, `Allow: GET, HEAD`         | 0          |
| 2   | A `Sec-Fetch-Site` hiányzik vagy nem `same-origin`      | `403`                             | 0          |
| 3   | A kéréskorlát az IP-címre nemet mond                    | `429`, `Retry-After: 60`          | 0          |
| 4   | Az útvonal nem engedélyezett, vagy nincs `EARTH_BUCKET` | `404`                             | 0          |
| 5   | Az objektum hiányzik                                    | `404`                             | 1          |
| 6   | Az objektum létezik                                     | `200`, `HEAD` esetén törzs nélkül | 1          |

- Az objektumkulcs az URL útvonala a kezdő perjel nélkül. A lekérdezési rész nem számít.
- `GET` az objektumot olvassa, `HEAD` csak a metaadatait.
- Siker esetén `Content-Type` a tárolt érték, `Cache-Control:
public, max-age=31536000, immutable`.
- Minden hibaválasz `Cache-Control: no-store` fejlécet kap, hogy a böngésző ne őrizze meg.
- A kéréskorlát kulcsa a `CF-Connecting-IP` fejléc értéke. A 405-ös és 403-as kérések nem
  fogyasztják a keretet.

### Engedélyezett útvonalak

`earth/v<szám>.<szám>.<szám>/` előtag, utána pontosan az egyik:

- `manifest.json`, `terrain.bin`, `wave-a.png`, `wave-b.png`, `noise.png`;
- `1k/`, `2k/` vagy `4k/` alatt `land.webp`, `ocean.webp`, `surface.png`, `lakes.png`;
- `rivers/global.geojson`, `rivers/danube.geojson`, `cities/cities.json`, `night/lights.jpg`;
- `LICENSE`, `ATTRIBUTIONS.md`.

Bármelyik verzió olvasható, így a korábbi ellenőrzött verzióra vissza lehet állni. Új fájltípus
esetén a listát is bővíteni kell.

### Minden más útvonal

A Worker változtatás nélkül az `ASSETS` kötésnek adja tovább (`/`, `/earth`, `/earth.png`).

## Kéréskorlát: 300 kérés 60 másodpercenként

A [KAN-48 mérése](../../../docs/performance-baseline.md#request-limit) szerint egy indulás
legrosszabb esetben 15, az automatikus minőségváltással az első percben 23 kérés. Tíz, egy IP
mögül egyszerre induló játékos így 230 kérést küld, a 300 erre hagy tartalékot. A tíz játékos
feltevés, nem mérés. A kiadás után a valós forgalommal ellenőrizni kell.

## Szélső esetek és hibakezelés

- Az R2-olvasás vagy a kéréskorlát hívása hibát dob: `503`, `no-store`, belső részletek nélkül.
- Nincs `CF-Connecting-IP` (helyi futás): a kérések egy közös kulcson osztoznak.
- Az objektumnak nincs tárolt `Content-Type` értéke: a válasz sem találja ki.
- `..` az útvonalban: az URL feldolgozása feloldja. Ha az eredmény a `/earth/` alatt marad, a
  lista dönt, különben statikus kérés. Kódolt karaktert a Worker nem fejt vissza, az `404`.
- Előnézet: nincs tároló, ezért az ellenőrzéseken átjutó `/earth/*` kérés `404`. Az előnézet a
  `local` forrással épül.
- Amelyik böngésző nem küld `Sec-Fetch-Site` fejlécet (például a 16.4-nél régebbi Safari), az
  `403`-at kap, és ott a Föld nem töltődik be. Ezt elfogadjuk.
- A `Sec-Fetch-Site` böngészőn kívül hamisítható, és a letöltött fájlok mentését nem
  akadályozza meg.

## Függőségek

- Előzmény: KAN-48 (kész mérés).
- Kiadási előfeltétel: a kiválasztott mérföldkő összes záró jegye és az ellenőrzött privát
  R2-csomag.
- Ettől függ: KAN-59.

## Elfogadási kritériumok

A tesztek helyi mintákkal és helyettesített `ASSETS`, `EARTH_BUCKET`, `RATE_LIMITER` kötéssel
futnak.

1. **AC1:** A `wrangler.jsonc` `run_worker_first` értéke pontosan `["/earth/*"]`, a `main` a
   Worker. A `/` kérés a Workeren át az `ASSETS` válaszát adja, R2-olvasás és
   kéréskorlát-hívás nélkül.
2. **AC2:** Az `EARTH_BUCKET` csak a felső szintű (éles) beállításban szerepel, a `previews`
   alatt nincs R2-kötés. A tesztek helyettesített kötéssel futnak, Cloudflare-hitelesítés
   nélkül.
3. **AC3:** `GET /earth/v1.3.0/4k/land.webp`, `Sec-Fetch-Site: same-origin`, `Origin` nélkül:
   `200` és az `earth/v1.3.0/4k/land.webp` objektum bájtjai. Ugyanez `HEAD` metódussal: `200`,
   üres törzs.
4. **AC4:** Az AC3 mindkét válaszában a `Content-Type` a tárolt érték, a `Cache-Control`
   pedig `public, max-age=31536000, immutable`.
5. **AC5:** Engedélyezett, de a tárolóból hiányzó objektum: `404`.
6. **AC6:** `POST`, `PUT`, `DELETE`, `PATCH`, `OPTIONS`: `405`, `Allow: GET, HEAD`, nulla
   R2-olvasás.
7. **AC7:** Hiányzó `Sec-Fetch-Site`, illetve `cross-site`, `same-site`, `none` érték: `403`,
   nulla R2-olvasás.
8. **AC8:** Ha a kéréskorlát az IP-címre nemet mond: `429`, `Retry-After: 60`, nulla
   R2-olvasás. A beállított érték 300 kérés 60 másodpercenként, az éles és az előnézeti
   beállításban is, eltérő `namespace_id` mellett. Ebbe belefér az öt induló kérés, az
   opcionális rétegek és az újrapróbálás.
9. **AC9:** A listán nem szereplő útvonal (például `/earth/v1.3.0/secret.txt`,
   `/earth/connection-test/hello.txt`, `/earth/v1.3.0/`): `404`, nulla R2-olvasás.
10. **AC10:** A 403, 404, 405, 429 és 503 válasz `Cache-Control: no-store` fejlécet kap. Ha az
    R2 vagy a kéréskorlát hibát dob: `503`. `EARTH_BUCKET` nélkül az engedélyezett kérés `404`.

## Graphify queries

- `graphify explain "createEarthLoader()"`
- `graphify query "createHandler earth-server same-origin Sec-Fetch-Site headers"`
- `graphify query "Cloudflare deployment wrangler deploy preview Earth release switch"`
- `graphify query "Earth asset manifest package files resolutions"`
