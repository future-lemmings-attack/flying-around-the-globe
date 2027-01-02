# Az R2-tároló létrehozása és az éles telepítés javítása

Az éles telepítés 2027. január 2-án ezzel a hibával állt le:

```text
R2 bucket 'flying-around-the-globe-assets' not found.
```

**Az ok:** a játék Workere egy R2-tárolóból olvasná a Föld térképeit, de abban a Cloudflare-fiókban, ahová a telepítés fut, nincs ilyen nevű tároló. A kód hibátlan, a build sikerült. A sikertelen telepítés nem cserélte le a korábban kint lévő oldalt.

## Mi micsoda?

| Név                                            | Mi ez?                                        | Teendő                                                       |
| ---------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------ |
| `flying-around-the-globe` Worker               | A játék éles oldala a Cloudflare-ben          | Megmarad                                                     |
| `flying-around-the-globe-assets` **R2-tároló** | Fájltároló a Cloudflare-ben, a térképek helye | A Workerrel **azonos fiókban** kell lennie                   |
| `flying-around-the-globe-assets` **repó**      | GitHub-projekt a térképek elkészítéséhez      | Nem kell a Cloudflare-hez kötni, magától semmit sem tölt fel |

A tároló neve csak egy fiókon belül egyedi. Nem gond, ha másnak is van ugyanilyen nevű tárolója, de a Worker a másik fiókét nem tudja használni.

## Ha még nem dőlt el, ki hozza létre a tárolót

**Bárki hozza létre, használhatja ugyanezt a nevet**, akkor is, ha más fiókban már van ilyen. Így a kódhoz nem kell nyúlni, ezért ez az ajánlott.

Ha mégis más név lesz:

1. Írjátok át a `bucket_name` értékét a [`wrangler.jsonc`](../../wrangler.jsonc) fájlban. A `binding` maradjon `EARTH_BUCKET`, mert a Worker kódja ezt használja.
2. Írjátok át a nevet a [`tests/earth-worker.test.ts`](../../tests/earth-worker.test.ts) fájlban is, különben a CI megbukik, és nem települ semmi.
3. A módosítás kerüljön be a `main` ágba. A régi futás újraindítása nem elég, mert az a régi nevet használja.
4. A 3. lépés parancsában a `BUCKET` értékét is írjátok át.
5. Írjátok át a nevet a [`docs/ci.md`](../ci.md) fájlban is.

A név kisbetűket, számokat és kötőjelet tartalmazhat, és 3–63 karakter hosszú lehet. **Akárki hozza létre, a tárolónak és a Workernek egy fiókban kell lennie.**

## 1. Döntsétek el, melyik fiókot használjátok

Kérdezzétek meg az assets repó kezelőjét, hogy melyik Cloudflare-fiókba töltötte fel a térképeket.

| Helyzet                                          | Megoldás                                                                                                                                                       | Kell a `main` ágat módosítani? |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| A tároló egy másik fiókban már megvan (ajánlott) | A GitHubon a `CLOUDFLARE_ACCOUNT_ID` és a `CLOUDFLARE_API_TOKEN` titok átírása arra a fiókra. A játék `workers.dev` címe megváltozik. Folytatás a 4. lépéssel. | Nem                            |
| Sehol sincs, vagy saját tárolót szeretnétek      | A 2. lépéstől végig                                                                                                                                            | Nem                            |
| A tárolónak más a neve                           | A `bucket_name` átírása, lásd [fent](#ha-még-nem-dőlt-el-ki-hozza-létre-a-tárolót)                                                                             | Igen                           |

A tokent **Edit Cloudflare Workers** jogosultsággal kell létrehozni. Ne küldjétek el chatben, és ne kerüljön a repóba: a tulajdonos írja be közvetlenül a GitHubon, a **Settings → Secrets and variables → Actions** oldalon.

## 2. Hozd létre a tárolót

1. Nyisd meg a [Cloudflare Dashboardot](https://dash.cloudflare.com/), és válaszd azt a fiókot, ahol a `flying-around-the-globe` Worker látszik.
2. Nyisd meg az **R2 Object Storage → Overview** oldalt. Első használatkor aktiválni kell, ehhez bankkártyát kérhet.
3. Kattints a **Create bucket** gombra:
   - **Név:** `flying-around-the-globe-assets`, vagy a közösen választott másik név
   - **Location:** **Automatic**, joghatóság megadása nélkül
   - **Storage class:** **Standard**
4. A nyilvános elérést hagyd kikapcsolva, lásd [A tároló priváttá tétele](09-cloudflare-r2-privat-tarolo.md).

Ha nincs R2 menüpont vagy **Create bucket** gomb, valószínűleg nincs hozzá jogod. Ilyenkor a fiók tulajdonosa tudja létrehozni.

A „not found” hiba megszüntetéséhez az üres tároló is elég. A játék addig az `earth.png` képpel fut.

## 3. Töltsd fel a térképeket

A tárolóban minden fájl útvonala `earth/v1.3.0/` kezdetű. A helyi mappa neve ettől eltér: `local-assets/earth-v1.3.0/`. Ez a mappa nincs a Gitben, minden fejlesztőnek saját példánya van.

### A feltöltendő fájlok

Összesen 23 fájl, körülbelül 8,6 MB.

| Fájl a `earth/v1.3.0/` mappán belül | Méret (bájt) | Tartalom                                        | `Content-Type`                 |
| ----------------------------------- | -----------: | ----------------------------------------------- | ------------------------------ |
| `1k/land.webp`                      |       62 968 | A szárazföld színei                             | `image/webp`                   |
| `1k/ocean.webp`                     |       58 288 | Az óceán színei                                 | `image/webp`                   |
| `1k/surface.png`                    |      265 050 | Szárazföld, parttávolság, vízmélység            | `image/png`                    |
| `1k/lakes.png`                      |       12 054 | Tavak                                           | `image/png`                    |
| `2k/land.webp`                      |      218 676 | Mint az 1K, nagyobb felbontásban                | `image/webp`                   |
| `2k/ocean.webp`                     |      167 692 |                                                 | `image/webp`                   |
| `2k/surface.png`                    |      839 211 |                                                 | `image/png`                    |
| `2k/lakes.png`                      |       30 003 |                                                 | `image/png`                    |
| `4k/land.webp`                      |      752 502 | Mint az 1K, a legnagyobb felbontásban           | `image/webp`                   |
| `4k/ocean.webp`                     |      454 178 |                                                 | `image/webp`                   |
| `4k/surface.png`                    |    2 733 245 |                                                 | `image/png`                    |
| `4k/lakes.png`                      |       96 842 |                                                 | `image/png`                    |
| `terrain.bin`                       |      263 682 | Domborzat                                       | `application/octet-stream`     |
| `wave-a.png`                        |       88 752 | Hullámok                                        | `image/png`                    |
| `wave-b.png`                        |      596 234 | Hullámok                                        | `image/png`                    |
| `noise.png`                         |      174 815 | Hab                                             | `image/png`                    |
| `rivers/global.geojson`             |    1 097 917 | A világ folyói                                  | `application/geo+json`         |
| `rivers/danube.geojson`             |        9 133 | Duna-kivonat, a játék nem tölti be              | `application/geo+json`         |
| `cities/cities.json`                |       56 057 | Városlista                                      | `application/json`             |
| `night/lights.jpg`                  |      591 042 | Városi fények éjszaka                           | `image/jpeg`                   |
| `LICENSE`                           |        1 072 | Licenc                                          | `text/plain; charset=utf-8`    |
| `ATTRIBUTIONS.md`                   |       10 646 | Források és jogtulajdonosok                     | `text/markdown; charset=utf-8` |
| `manifest.json`                     |        3 360 | Az összes fájl mérete és SHA-256 értéke; utolsó | `application/json`             |

### Feltöltés paranccsal (ajánlott)

A projekt gyökérmappájából futtasd. Először ellenőrizd a helyi csomagot, és jelentkezz be:

```bash
npm run check:earth
npx wrangler@4.176.0 login
```

Ha több Cloudflare-fiókhoz is hozzáférsz, add meg a megfelelőt: `export CLOUDFLARE_ACCOUNT_ID=<a fiók azonosítója>`. Ezután:

```bash
(
  set -eu
  # A tároló neve; egyezzen a wrangler.jsonc bucket_name értékével.
  BUCKET=flying-around-the-globe-assets
  cd local-assets/earth-v1.3.0
  # Egy fájl feltöltése. Bemenet: a fájl és a típusa.
  put() {
    npx --yes wrangler@4.176.0 r2 object put \
      "$BUCKET/earth/v1.3.0/$1" \
      --file "$1" --content-type "$2" \
      --cache-control "public, max-age=31536000, immutable" --remote
  }
  for size in 1k 2k 4k; do
    put "$size/land.webp" image/webp
    put "$size/ocean.webp" image/webp
    put "$size/surface.png" image/png
    put "$size/lakes.png" image/png
  done
  put terrain.bin application/octet-stream
  put wave-a.png image/png
  put wave-b.png image/png
  put noise.png image/png
  put rivers/global.geojson application/geo+json
  put rivers/danube.geojson application/geo+json
  put cities/cities.json application/json
  put night/lights.jpg image/jpeg
  put LICENSE "text/plain; charset=utf-8"
  put ATTRIBUTIONS.md "text/markdown; charset=utf-8"
  # Utoljára, mert a megléte jelzi, hogy a feltöltés teljes.
  put manifest.json application/json
)
```

Az első hibánál megáll. Újra lehet futtatni, ugyanazokat a fájlokat írja felül.

### Feltöltés a böngészőből

A tárolóban hozd létre az `earth`, azon belül a `v1.3.0` mappát, és abba húzd be a `local-assets/earth-v1.3.0` mappa **tartalmát**. Magát a mappát ne húzd be, mert akkor rossz lesz az útvonal.

## 4. Telepíts a GitHubról

1. Válaszd le a Cloudflare saját buildjét: **Worker → Settings → Build → Disconnect**. Ez megkerüli a teszteket, és nem tudja bekapcsolni a részletes Földet. A Worker és az oldal megmarad.
2. A GitHubon indítsd újra a bukott telepítést: **Actions → CI → a legutóbbi `main` futás → Re-run failed jobs**.
3. Ha mind a 23 fájl fent van, a **Settings → Secrets and variables → Actions → Variables** oldalon állítsd az `EARTH_RELEASE_ENABLED` változót `true` értékre.
4. Futtasd újra a teljes `main` futást (**Re-run all jobs**), mert ehhez új build kell. Ettől jelenik meg a részletes Föld, a folyók, a városok és az éjszakai fények kapcsolója.

**Hiányos tárolóval ne kapcsold be a változót**, mert a játék a térképek nélkül nem indul el. Ha baj van, töröld a változót, és futtasd újra az összes feladatot: a játék visszaáll az `earth.png` képre.

## 5. Ellenőrizd

- A `Deploy to Cloudflare` lépés zöld.
- Az élő oldalon elindul a játék, és látszanak a hegyek, a folyók és a városnevek.
- A „Time of day” panelen megjelenik a „City lights at night” kapcsoló.
- A böngésző hálózati naplójában az `/earth/v1.3.0/…` kérések 200-as választ kapnak. Az útvonalat a címsorba írva 403 a helyes válasz, mert a Worker csak a játéktól fogad el kérést.

## A projekt érintett fájljai

| Fájl                                                                 | Szerepe                                                                       |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| [`wrangler.jsonc`](../../wrangler.jsonc)                             | A Worker beállításai, köztük a tároló neve                                    |
| [`worker/index.ts`](../../worker/index.ts)                           | Kiszolgálja a térképeket, és felsorolja az engedélyezett fájlneveket          |
| [`earth-assets.lock.json`](../../earth-assets.lock.json)             | A használt csomag verziója; új verziónál módosítani kell                      |
| [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)         | Ellenőriz, buildel, és az `EARTH_RELEASE_ENABLED` alapján választ adatforrást |
| [`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml) | Telepít a Cloudflare-be a két GitHub-titokkal                                 |
| [`docs/ci.md`](../ci.md)                                             | A telepítés részletes leírása angolul                                         |

A tárolót ez a rész köti a Workerhez, kézzel nem kell hozzárendelni:

```jsonc
"r2_buckets": [
  {
    "binding": "EARTH_BUCKET",
    "bucket_name": "flying-around-the-globe-assets",
  },
],
```
