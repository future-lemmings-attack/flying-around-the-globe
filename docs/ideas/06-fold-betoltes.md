# Az animált Föld fejlesztési terve és feladatbontása

A játék a kész `earth-v1.3.0` adatcsomagból építi fel a Three.js-földgömböt. A [v1.3.0 kiadás fájljai](#r2-utvonalak) felkerültek az R2-tárolóba. A játékbeli eléréshez még szükséges a [15. feladatban](#kiadas) leírt Worker-kapcsolat. A kiadás időpontjától függetlenül a helyi fejlesztés során **egyetlen kérés sem indulhat az éles Worker vagy az R2 felé**.

| Mérföldkő                  | Feladatok | Elvárt eredmény                                                                                      |
| -------------------------- | --------- | ---------------------------------------------------------------------------------------------------- |
| [MVP](#mvp)                | 01–07     | Induló minőségválasztás, helyi betöltés, betöltőképernyő, térbeli nappali Föld, animált víz és tavak |
| [V2](#v2)                  | 08–09     | Globális folyók a Dunával együtt, minőségváltás repülés közben                                       |
| [V3](#v3)                  | 10–13     | Napszakváltás, városi fények, városnevek és célpontok                                                |
| [Folyamatos mérés](#meres) | 14        | Összehasonlítható mérések már az MVP-től                                                             |
| [Éles kiadás](#kiadas)     | 15        | A játék Workerének összekötése a privát R2-tárolóval az első élesítés előtt                          |

A sorszámok önállóan kiírható feladatokat jelölnek. A függőségek a szükséges előzményeket adják meg. A fájlnevek javaslatok, a jelölőnégyzetek az átvételi próbákat jelölik. Az MVP, V2 és V3 a játék mérföldkövei, mindhárom ugyanazt a `v1.3.0` adatcsomagot használhatja.

<a id="r2-utvonalak"></a>

## Hol találhatók a v1.3.0 kiadás fájljai?

A `flying-around-the-globe-assets` repó `docs/r2-paths.md` fájlja alapján a játék ugyanazokat a relatív fájlneveket használhatja helyben és élesben. A tárolóban az objektumkulcs elején nincs perjel, a böngészőben a játék gyökeréhez viszonyított útvonal perjellel kezdődik.

| Hely                                        | Érték vagy példa                                                                    |
| ------------------------------------------- | ----------------------------------------------------------------------------------- |
| R2-tároló                                   | `flying-around-the-globe-assets`                                                    |
| Feltöltött kiadás előtagja                  | `earth/v1.3.0/`                                                                     |
| Objektumkulcs a tárolóban                   | `earth/v1.3.0/4k/land.webp`                                                         |
| A játék által kért útvonal                  | `/earth/v1.3.0/4k/land.webp`                                                        |
| Tervezett teljes cím a Worker bekötése után | `https://flying-around-the-globe.<subdomain>.workers.dev/earth/v1.3.0/4k/land.webp` |

A `<subdomain>` helyén a telepített játék aldomainje áll. A kliens az azonos eredetű `/earth` alapútvonalat használja. Ha a tároló nyilvános `r2.dev` címe még aktív, az objektumok a Worker megkerülésével is elérhetők. A játék ezt a címet tartalék adatforrásként sem használhatja.

### Fájljegyzék és tartalomtípusok

A táblázat útvonalai az `earth/v1.3.0/` előtag után következnek. A `<res>` értéke `1k`, `2k` vagy `4k`. Az alapcsomagban a négy felszíni térkép 2K változata szerepel. A feltöltött kiadás mindhárom felbontást és az összes opcionális réteget tartalmazza.

| Relatív útvonal         | Tartalom és felhasználás                                                                                                                 | `Content-Type`                 | Alapcsomag |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ---------- |
| `manifest.json`         | Verzió, a többi fájl mérete és SHA-256 értéke. Utolsóként kerül fel, jelenléte a feltöltés befejezését jelzi.                            | `application/json`             | Igen       |
| `<res>/land.webp`       | A szárazföld nappali színei                                                                                                              | `image/webp`                   | Csak 2K    |
| `<res>/ocean.webp`      | Az óceán nappali színei                                                                                                                  | `image/webp`                   | Csak 2K    |
| `<res>/surface.png`     | R – szárazföldi fedettség, G – parttávolság, B – relatív vízmélység                                                                      | `image/png`                    | Csak 2K    |
| `<res>/lakes.png`       | Tófedettség szürkeárnyalatokkal, 0-tól (nincs tó) 255-ig (teljes fedettség)                                                              | `image/png`                    | Csak 2K    |
| `terrain.bin`           | 513 × 257 előjel nélküli, 16 bites little-endian magasságérték. A sorok északról délre, a minták soron belül nyugatról keletre haladnak. | `application/octet-stream`     | Igen       |
| `wave-a.png`            | Első hullámtextúra                                                                                                                       | `image/png`                    | Igen       |
| `wave-b.png`            | Második hullámtextúra                                                                                                                    | `image/png`                    | Igen       |
| `noise.png`             | A víz és a hab zajtextúrája                                                                                                              | `image/png`                    | Igen       |
| `rivers/global.geojson` | A világ főbb folyói, köztük a Duna                                                                                                       | `application/geo+json`         | Nem        |
| `rivers/danube.geojson` | Külön Duna-kivonat teszteléshez                                                                                                          | `application/geo+json`         | Nem        |
| `cities/cities.json`    | Nagyvárosok és fővárosok az `id`, `name`, `country`, `lat`, `lon` mezőkkel                                                               | `application/json`             | Nem        |
| `night/lights.jpg`      | Éjszakai fényerősség, 4096 × 2048 képpontos szürkeárnyalatos térkép                                                                      | `image/jpeg`                   | Nem        |
| `LICENSE`               | A forrásanyagok licence                                                                                                                  | `text/plain; charset=utf-8`    | Igen       |
| `ATTRIBUTIONS.md`       | Adatforrások, jogtulajdonosok és licencek                                                                                                | `text/markdown; charset=utf-8` | Igen       |

**Az MVP-ben már a letöltés előtt választható a felbontás.** A betöltőképernyő a kiválasztott négy térkép és a közös `terrain.bin` elkészültét várja meg. A hullámok és a zaj az alapcsomag részei, de később töltődnek be. A kiadás ellenőrzéséhez használt manifest és a licencfájlok nem késleltetik az indulást.

A kiadás minden objektumának fejléce `Cache-Control: public, max-age=31536000, immutable`. Tartalomváltozáskor új verziózott útvonal kell. A tároló gyökeréhez viszonyított `connection-test/hello.txt` csak kézi kapcsolatpróbára szolgál, a játék és a kiadás ellenőrzése sem függhet tőle.

## Milyen fájlokat kell létrehoznunk?

Az alábbi fájlfa az új fájlokat mutatja. A szögletes zárójelben az első olyan feladat sorszáma szerepel, amelyhez az adott fájl szükséges.

```text
flying-around-the-globe/
├── .env.development.local        [01] Helyi fejlesztői beállítások, opcionális
├── vite.config.ts                [01] Helyi fájlkiszolgálás
├── earth-assets.lock.json        [01] Verzió és ellenőrzőösszeg
├── scripts/
│   └── check-earth.mjs           [01] Adatcsomag ellenőrzése
├── src/
│   ├── loadingScreen.ts          [03] Állapotjelzés és újrapróbálás
│   └── earth/
│       ├── assets.ts             [02] Egységes adatbetöltő modul
│       ├── createEarth.ts        [04] A földgömb létrehozása
│       ├── material.ts           [04] Textúrák és shaderek összekapcsolása
│       ├── terrain.ts            [05] Magasságrács és terepmintavétel
│       ├── rivers.ts             [08] Globális folyók, köztük a Duna
│       ├── quality.ts            [03] Teljesítményfelmérés, minőségválasztás és mentés
│       ├── dayNight.ts           [10] Napirány és napszakváltás
│       ├── cities.ts             [13] Városnevek és célpontok
│       └── shaders/
│           ├── earth.vert.glsl   [04] Csúcspontok feldolgozása
│           ├── earth.frag.glsl   [04] Felszíni rétegek keverése
│           ├── ocean.glsl        [06] Hullámzás és fénycsillanás
│           ├── foam.glsl         [07] Part menti hab
│           └── night.glsl        [12] Éjszakai fények
├── worker/
│   └── index.ts                  [15] A játék Workerének belépési pontja
├── tests/
│   ├── earth-worker.test.ts      [15] Útvonalak, hozzáférés és válaszok
│   ├── earth-assets.test.ts      [01] Forrásválasztás és betöltés
│   ├── terrain.test.ts           [05] Magasságok, varrat és pólusok
│   ├── rivers.test.ts            [08] Folyógeometria
│   ├── dayNight.test.ts          [11] Napszakváltás vezérlése
│   └── cities.test.ts            [13] Városok és feliratok
└── e2e/
    ├── loading.e2e.ts            [03] Indítás, hibák és újrapróbálás
    └── earth.e2e.ts              [04] A Föld böngészős ellenőrzése
```

### Mely meglévő fájlokat kell módosítanunk?

| Fájlok                                     | Feladat   | Változás                                                                            |
| ------------------------------------------ | --------- | ----------------------------------------------------------------------------------- |
| `package.json`, `.github/workflows/ci.yml` | 01, 15    | Ellenőrző parancsok és az éles build adatforrása                                    |
| `index.html`, `src/style.css`              | 03        | Azonnal látható betöltőképernyő, animáció és hibaállapot                            |
| `src/main.ts`                              | 03–05, 10 | Indítás, a Föld bekötése, repülési magasság és világítás                            |
| `src/trail.ts`                             | 05        | A nyomvonal terep felett tartása                                                    |
| `src/clouds.ts`, `src/input.ts`            | 10–11     | Felhők megvilágítása és a napi ciklus vezérlése                                     |
| `playwright.config.ts`                     | 14        | A böngészős mérések beállításai                                                     |
| `wrangler.jsonc`                           | 15        | Worker-belépési pont, statikus fájlok, privát R2-kapcsolat és előnézeti beállítások |
| `docs/ci.md`, `README.md`                  | 15        | Kiadási lépések, adatforrások és licencek                                           |

<a id="mvp"></a>

## MVP – Helyben játszható nappali Föld

### 01. Környezetválasztás és konfigurációs fájlok

**Előfeltétel** – A kicsomagolt helyi adatcsomag.

| Fájl vagy beállítás                       | Feladat                                                                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `.env.development.local`                  | Helyi adatforrás, könyvtár, felbontás és naplózás. A Git figyelmen kívül hagyja.                                          |
| `vite.config.ts`                          | A helyi fejlesztői és előnézeti szerver útvonalának beállítása. A helyi előnézet is ugyanazt az adatkönyvtárat használja. |
| `earth-assets.lock.json`                  | A csomagverzió és a hozzá tartozó manifest ellenőrzőösszegének rögzítése a repóban.                                       |
| `scripts/check-earth.mjs`, `package.json` | A helyi csomag és a lockfájl külön ellenőrzése.                                                                           |
| `.github/workflows/ci.yml`                | Csak az új Föld élesítésekor, a `main` kiadási buildjében adja át az alábbi éles beállításokat.                           |
| `tests/earth-assets.test.ts`              | A forrásválasztás, az útvonalak és a hibás verzió tesztelése.                                                             |

#### Környezetek

| Futtatás                                                                         | A Föld adatainak forrása                                                                                             |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Helyi fejlesztés a `develop` ágon vagy bármely más ágon, helyi build és előnézet | Helyi fájlok a Vite szerveren keresztül                                                                              |
| CI-teszt és PR-előnézet, a `main` ágra nyitott PR esetén is                      | A tesztekhez kis helyi mintacsomag, a teljes előnézethez külön biztosított helyi csomag vagy a jelenlegi `earth.png` |
| `main` éles kiadása a Worker útvonalának ellenőrzéséig                           | Marad a jelenlegi `earth.png`                                                                                        |
| `main` éles kiadása az átállás után                                              | A játék saját `/earth/<verzió>/` útvonala a Worker közvetítésével                                                    |

A [jelenlegi CI](../../.github/workflows/ci.yml) a [telepítési munkafolyamatnak](../../.github/workflows/deploy.yml) adja át az elkészült buildet. A kiadási folyamat már a build előtt válassza ki az adatforrást. Az `npm run build`, a Vite production mód vagy a `main` ágra nyitott PR önmagában nem kapcsolhatja be az éles forrást. A nyilvános PR-előnézetek alapértelmezés szerint nem férhetnek hozzá az éles R2-tárolóhoz.

#### Konfigurációs példák

A `src/earth/assets.ts` modul a kiválasztott alapcímhez fűzze hozzá a rögzített verziót és a relatív fájlnevet. A Three.js ugyanazt a betöltőt használja minden környezetben.

##### Helyi fejlesztés

A projekt gyökerében lévő `.env.development.local` fájl javasolt tartalma

```dotenv
VITE_EARTH_ASSET_SOURCE=local
EARTH_LOCAL_DIR=docs/stories/game-note/03-fold-animalas/data/earth-v1.3.0
VITE_EARTH_RESOLUTION=4k
VITE_EARTH_DEBUG=true
```

##### Éles kiadás

A sikeres [Worker-próba](#kiadas) után a CI kizárólag a `main` éles buildjének adja át az alábbi értékeket.

```dotenv
VITE_EARTH_ASSET_SOURCE=remote
VITE_EARTH_ASSET_BASE_URL=/earth
VITE_EARTH_RESOLUTION=4k
VITE_EARTH_DEBUG=false
```

##### A változók értelmezése

| Változó                     | Érték és szerep                                                                                                                            |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `VITE_EARTH_ASSET_SOURCE`   | Alapértéke `local`. A `remote` kizárólag az engedélyezett éles kiadásban használható.                                                      |
| `EARTH_LOCAL_DIR`           | A kicsomagolt csomag helye. Csak a helyi szerver olvassa, az útvonal nem kerül a böngészőbe.                                               |
| `VITE_EARTH_ASSET_BASE_URL` | Éles módban kötelező, értéke `/earth`. A verziót a betöltő fűzi hozzá.                                                                     |
| `VITE_EARTH_RESOLUTION`     | Az automatikus ajánlás felső határa (`1k`, `2k` vagy `4k`), alapértéke `4k`. A játékos kézzel bármely támogatott szintet kiválaszthat.     |
| `VITE_EARTH_DEBUG`          | Csak a `true` érték kapcsolja be a betöltési és teljesítményadatok naplózását. Alapértelmezésben és élesben kikapcsolt állapotú (`false`). |

A `VITE_` előtagú értékek a böngészőben olvashatók. A fenti konfigurációkba ne kerüljön Cloudflare API-token, R2-hozzáférési kulcs vagy más titok.

#### 01.1. `vite.config.ts` – helyi fájlkiszolgálás

**Új fájl a projekt gyökerében.** A Vite fejlesztői szervere és a helyi build előnézete ugyanazokat az URL-eket szolgálja ki, amelyeket később a Worker kezel. A böngésző csak a verziózott útvonalat ismeri. A fájlrendszerbeli elérési út a szerveren marad.

1. Fejlesztéskor a `configureServer`, helyi előnézetben a `configurePreviewServer` kapcsolja be ugyanazt a kiszolgálót. Az előnézethez is olvassuk be külön a fejlesztői `EARTH_LOCAL_DIR` értéket. A többi fejlesztői változót ne másoljuk át az előnézeti buildbe.
2. A helyi könyvtár kiválasztásakor az indító környezetben megadott `EARTH_LOCAL_DIR` élvezzen elsőbbséget, majd a `.env.development.local` értéke következzen. Alapértékként a fenti példában szereplő projektgyökérhez viszonyított útvonalat használjuk. A könyvtár közvetlenül a `manifest.json` fájlt tartalmazza.
3. Az alkalmazás alapútvonala alatt csak az `earth/<rögzített verzió>/` előtagú kéréseket kezeljük. A verziót egyszer vegyük le az URL-ről. A fájlt a kiválasztott könyvtárhoz képest keressük meg.
4. Csak a manifest és a benne felsorolt fájlok érhetők el ezen az útvonalon. A feloldott fájlútvonal maradjon a csomag könyvtárán belül. A többi alkalmazásútvonalat a Vite kezelje.
5. A `smoke` mód a Playwright helyi tesztadatait használja saját tesztmanifesttel. A normál build ne próbálja megnyitni a fejlesztő könyvtárát, és ne másoljon térképeket a `public/` vagy a `dist/` mappába.

| Próba                            | Elvárt eredmény                                                                           |
| -------------------------------- | ----------------------------------------------------------------------------------------- |
| `GET /earth/v1.3.0/4k/land.webp` | Az `EARTH_LOCAL_DIR` alatti `4k/land.webp` tartalma, `image/webp` típussal                |
| `HEAD /earth/v1.3.0/terrain.bin` | `200`, `application/octet-stream`, választest nélkül                                      |
| Hiányzó fájl vagy eltérő verzió  | `404` a helyi szervertől, HTML-oldal és külső kérés nélkül                                |
| Hiányzó helyi adatkönyvtár       | A fejlesztői hibaüzenet megnevezi az `EARTH_LOCAL_DIR` beállítást és a hiányzó manifestet |
| Helyi indítás `remote` értékkel  | A konfiguráció hibát jelez az első hálózati kérés előtt                                   |

**Átvétel.** Az `npm run dev` és az `npm run build` után indított `npm run preview` is működik a teljes helyi csomaggal, blokkolt külső hálózaton. Az opcionális rétegek és az újrapróbálás is helyben maradnak.

- [ ] Tesztekben és PR-előnézetben a téves `remote` értéket is az első hálózati kérés előtt utasítsuk el.

#### 01.2. `earth-assets.lock.json` – a játékhoz tartozó kiadás

**Új, Gitben követett fájl a projekt gyökerében.** A helyi kiszolgáló, a betöltő és a kiadási ellenőrzés innen olvassa a csomag verzióját. Az alábbi értékek a helyi `v1.3.0` kiadáshoz tartoznak.

```json
{
  "version": "v1.3.0",
  "manifestSha256": "2b6659ea05d1fa3b5fac49e705900de44579ba6c73a1707adc55b5e411750935"
}
```

| Mező             | Jelentés és ellenőrzés                                                                                                                          |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`        | Az útvonalban használt teljes verzió, a kezdő `v` betűvel. Egyezzen a manifest `version` mezőjével.                                             |
| `manifestSha256` | A `manifest.json` eredeti bájtjain számított SHA-256, 64 kisbetűs hexadecimális karakterrel. A JSON újraformázása is megváltoztatja az értéket. |

A lockfájl a manifestet azonosítja. Az egyes térképek és adatfájlok mérete és ellenőrzőösszege a manifestben marad. A helyi útvonal, a Worker címe és a grafikai minőség környezetfüggő beállítás.

**Verzióváltáskor** az ellenőrzött új kiadás alapján együtt frissítsük a két mezőt és a helyi csomag útvonalát. Futtassuk a teljes helyi ellenőrzést, majd az élesítés előtt a 15. feladat próbáját. Visszaállításkor a korábbi lockfájllal és a hozzá tartozó csomaggal készítsünk új buildet.

**Átvétel.** A hiányzó, hibás formátumú vagy eltérő verziójú lockfájl érthető hibát ad. Az ellenőrzés soha nem írja felül automatikusan a várt értékeket.

#### 01.3. `scripts/check-earth.mjs` – a csomag ellenőrzése

**Új Node.js-parancs.** A meglévő Node.js 24 környezetben a `node:fs/promises`, `node:path` és `node:crypto` modulokkal végezhető el a fájlok ellenőrzése. A parancs csak helyi adatot olvas.

| Kapcsoló      | Mit vizsgál?                                                                                                 | Hol fut?                                           |
| ------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| `--lock-only` | A lockfájl elérhetőségét, kötelező mezőit és formátumát. A tényleges csomag egyezését ez a mód nem igazolja. | Minden CI-futtatásban, a build előtt               |
| `--local`     | A lockfájlt, a teljes helyi manifestet és az összes felsorolt fájlt                                          | Fejlesztői gépen, csomagcsere után és kiadás előtt |

##### A teljes ellenőrzés lépései

1. A Vite-tal azonos szabályok szerint oldja fel az `EARTH_LOCAL_DIR` értékét. A projekt gyökeréből olvassa ki a lockfájlt.
2. Számítsa ki a manifest SHA-256 értékét az eredeti bájtokból. Egyezés után értelmezze a JSON-t, ellenőrizze a verziót, a támogatott `schemaVersion: 1` értéket és a `files` tömböt.
3. A fájlbejegyzésekben legyen egyedi, csomagon belüli relatív `path`, egész számú `bytes` és érvényes `sha256`. Ellenőrizze, hogy az öt induló fájl és a választott funkciókhoz szükséges rétegek szerepelnek a listán.
4. Minden felsorolt fájlnál hasonlítsa össze a tényleges méretet és az SHA-256 értéket a manifesttel. A `terrain.bin` elvárt mérete 263 682 bájt. Felbontásonként írja ki a négy térkép és a közös domborzati fájl összméretét.
5. Siker esetén a kilépési kód `0`. Hibánál a parancs nem nulla kóddal álljon le, és írja ki az érintett fájlt, az eltérés okát, valamint az elvárt és a kapott értéket, ha mindkettő ismert.

**Átvétel.** A jelenlegi csomagban 22 bejegyzést ellenőrzünk a manifesten felül. A teszt ideiglenes mintákon próbálja ki a hiányzó fájlt, a hibás méretet és az azonos méretű, de módosult tartalmat. Az éles manifest ellenőrzése a játék oldaláról indított böngészőpróba marad, mivel a Worker azonos eredetű kérést vár.

#### 01.4. `package.json` – fejlesztői parancsok

A meglévő [package.json](../../package.json) `scripts` objektumához az alábbi három bejegyzést adjuk hozzá. A többi parancs és függőség maradjon meg.

```json
{
  "check:earth": "node scripts/check-earth.mjs --local",
  "check:earth:lock": "node scripts/check-earth.mjs --lock-only",
  "preview": "vite preview"
}
```

| Parancs                          | Mikor használjuk?                                                       |
| -------------------------------- | ----------------------------------------------------------------------- |
| `npm run check:earth`            | Új helyi csomag átvételekor vagy betöltési hiba vizsgálatakor           |
| `npm run dev`                    | Fejlesztéskor, a meglévő `./start.sh` indítón keresztül                 |
| `npm run check:earth:lock`       | Helyi csomag nélkül is futtatható gyors ellenőrzés                      |
| `npm run build`                  | A meglévő `npm run typecheck && vite build` paranccsal készül a `dist/` |
| `npm run preview`                | Sikeres helyi build után az elkészült játék kipróbálására               |
| `npm test`, `npm run test:smoke` | Egységtesztek és helyi böngészős próbák                                 |

**Átvétel.** A teljes csomagellenőrzés külön indítható. A build tiszta klónban, térképek és Python nélkül is lefut. A [build környezeti tesztje](../../tests/build-env.test.ts) továbbra is átadhatja a `--mode` és `--outDir` argumentumokat, és az eredményben nincs helyi fájlútvonal vagy titok.

#### 01.5. `.github/workflows/ci.yml` – ellenőrzés és éles build

A [CI](../../.github/workflows/ci.yml) a `checks` feladatban készíti el a `dist` csomagot. A [deploy.yml](../../.github/workflows/deploy.yml) ezt telepíti. A kliensbe kerülő változókat ezért az `npm run build` lépésnek kell átadni. A következő táblázatban az `EARTH_RELEASE_ENABLED` egy javasolt GitHub Actions repóváltozó, amelyet az első sikeres Worker-próbáig kikapcsolva hagyunk.

| Esemény                                                | Build és ellenőrzés                                                                  | Telepítés                                               |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| Push a `develop` ágra                                  | Lockfájl-ellenőrzés, tesztek és build éles hozzáférés nélkül                         | Nincs éles telepítés                                    |
| PR a `develop` vagy `main` ágra                        | Ugyanezek az ellenőrzések és a meglévő Playwright-próba helyi mintával               | Jogosult belső PR esetén előnézet, éles R2-kötés nélkül |
| Push a `main` ágra, kapcsoló kikapcsolva vagy hiányzik | Marad a jelenlegi `earth.png` megjelenítés, így a Worker útvonala külön kipróbálható | A meglévő éles telepítés                                |
| Push a `main` ágra, kapcsoló bekapcsolva               | Az éles konfiguráció mind a négy változója csak a build lépésben érvényes            | Az ellenőrzött `dist` telepítése a Workerre             |

##### Az éles adatforrás kiválasztásának javasolt GitHub Actions feltétele

```yaml
if: github.event_name == 'push' && github.ref == 'refs/heads/main' && vars.EARTH_RELEASE_ENABLED == 'true'
```

1. Az `npm ci` után fusson az `npm run check:earth:lock`. A teljes csomagot a CI ne töltse le. A fájlszintű hibákat az egységtesztek helyi mintákkal fedjék le.
2. A feltétel kizárólag az éles konfiguráció kiválasztását vezérelje. Minden futásban pontosan egy build készüljön. A lint, formázás, tesztek, lefedettség és a PR-ok böngészős próbái maradjanak meg.
3. A `dist` feltöltése előtt ellenőrizzük, hogy nem tartalmazza a generált csomagot vagy a fejlesztői konfigurációt. A telepítés a már ellenőrzött csomagot használja újraépítés nélkül.
4. A Cloudflare telepítési hitelesítő adatok a meglévő telepítési folyamatban maradjanak. A build és a tesztek nem kapnak R2-kulcsot.

**Átvétel.** A [telepítési tesztek](../../tests/deployment-workflow.test.ts) fedjék le a négy esetet. Bekapcsolt repóváltozó mellett sem válhat éles builddé egy PR vagy `develop` futás. Hibás lockfájl esetén a build és a telepítés is álljon meg.

### 02. Egységes adatbetöltő modul

**Előfeltétel** – 01. **Érintett fájlok** – `src/earth/assets.ts`, `tests/earth-assets.test.ts`.

Az adatbetöltő a [kiadás fájljegyzékében](#r2-utvonalak) szereplő relatív útvonalakat használja. A böngésző a játék saját címéről kérje a kötelező és az opcionális fájlokat is. A helyi Vite szerver ugyanilyen útvonalat szolgálhat ki lemezről. Hibánál és újrapróbáláskor is maradjon meg az eredetileg kiválasztott forrás.

A betöltő feladata az útvonalak feloldása, a párhuzamos betöltés, az állapotjelzések átadása a képernyőnek és a félbeszakadt kérések leállítása.

A betöltő a 03. feladatban kiválasztott felbontást kapja meg. Az alábbi példa a 4K indulást mutatja.

| Induló fájl      | Szerep                                      | Méret bájtban |
| ---------------- | ------------------------------------------- | ------------: |
| `4k/land.webp`   | Szárazföld színei                           |       752 502 |
| `4k/ocean.webp`  | Óceán színei                                |       454 178 |
| `4k/surface.png` | Szárazföld, parttávolság és relatív mélység |     2 733 245 |
| `4k/lakes.png`   | Tófedettség                                 |        96 842 |
| `terrain.bin`    | Magasságrács                                |       263 682 |
| **Összesen**     | **4,10 MiB**                                | **4 300 449** |

- [ ] Az öt kötelező fájl párhuzamosan töltődik. A két WebP színtere sRGB, a maszkok, hullámnormálok és a zaj beállítása `NoColorSpace`.
- [ ] Minden sikeresen előkészített fájl egyszer növeli a számlálót. Hiba esetén a betöltő megnevezi a fájlt és felszabadítja a félkész erőforrásokat.
- [ ] A vízeffektek az első irányítható képkocka után indulnak. A kikapcsolt funkciókhoz nem indul kérés.

### 03. Betöltőképernyő – Loading Screen

**Előfeltétel** – 02. **Érintett fájlok** – `index.html`, `src/style.css`, `src/loadingScreen.ts`, `src/earth/quality.ts`, `src/main.ts`, `e2e/loading.e2e.ts`.

<a id="iranyitas"></a>

#### Automatikus eszközfelismerés és irányítás

A [mobilos irányítás terve](07-mobil-iranyitas.md) alapján a kezdőképernyő csak a felismert vezérlést jelezze. Telefonon és tableten virtuális joystickot használunk. **Érintőkijelzős laptopon is kizárólag a billentyűzetes irányítás jelenjen meg**, mobilos gombok és joystick nélkül. A felismerés mentett grafikai beállítás mellett is fusson le. A repülés vezérlői a betöltés befejezésekor válnak aktívvá.

#### 03.1. Grafikai minőség a letöltés előtt

Első indításkor a játék felméri az eszközt, majd a kezdőképernyőn megmutatja az ajánlott felbontást és a hozzá tartozó adatméretet. Az **Automatikus** opció legyen előre kijelölve. A játékos elfogadhatja az ajánlást vagy választhat kézzel. A „Repülés indítása” gomb megnyomásáig a játék egyetlen Föld-adatfájlt sem kér le.

```text
          FLYING AROUND THE GLOBE

             Grafikai minőség

     ◉ Automatikus – ajánlott 4K
     ○ Alacsony    1K      0,63 MiB
     ○ Közepes     2K      1,45 MiB
     ○ Magas       4K      4,10 MiB

     □ Beállítások megjegyzése

           [ Repülés indítása ]
```

A képernyővázlat egy 4K-ra alkalmas eszközt mutat. A felirat és az adatméret kövesse az aktuális ajánlást, illetve a kézi választást. A vezérlők billentyűzettel és érintéssel is működjenek.

| Minőség  | Térképenkénti felbontás | Öt induló fájl mérete | Betöltési útvonal |
| -------- | ----------------------- | --------------------: | ----------------- |
| Alacsony | 1024 × 512              |          662 042 bájt | `1k/`             |
| Közepes  | 2048 × 1024             |        1 519 264 bájt | `2k/`             |
| Magas    | 4096 × 2048             |        4 300 449 bájt | `4k/`             |

A méretek a `v1.3.0` manifestjéből származnak. Mindegyik tartalmazza a közös domborzatot. A gyorsítótár miatt a tényleges hálózati forgalom kisebb is lehet.

#### 03.2. Automatikus teljesítményfelmérés

Az első indításkor és minden mentett `auto` indításnál a `src/earth/quality.ts` még a térképek letöltése előtt javasoljon 1K, 2K vagy 4K felbontást. A mérés közben a képernyőn „A grafikai teljesítmény felmérése…” felirat jelenjen meg. Mentett kézi választásnál elegendő a technikai támogatás ellenőrzése.

##### Milyen adatokat használunk?

| Jelzés                                                    | Hogyan befolyásolja az ajánlást?                                                                    |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| WebGL `MAX_TEXTURE_SIZE`                                  | Kizárja a túl nagy textúrákat. Például 2048-as határnál a 4K kézzel sem választható.                |
| Rövid WebGL-próba                                         | Helyben előállított tesztjelenettel becsüli a grafikus teljesítményt, térképek letöltése nélkül.    |
| `navigator.hardwareConcurrency`, `navigator.deviceMemory` | A logikai processzorok száma és a becsült rendszermemória kiegészítő jelzés.                        |
| Képernyőméret, rajzfelület és `window.devicePixelRatio`   | Segít felmérni, hogy a nagyobb részletesség látható előnyt ad-e.                                    |
| `navigator.connection`                                    | Ha elérhető, a becsült kapcsolati sebesség és az adattakarékos mód alacsonyabb ajánlást indokolhat. |

##### A mérés menete

1. A játék WebGL-környezetében olvassuk ki a legnagyobb támogatott textúraméretet. A technikailag kizárt opciókat rövid indoklással tiltsuk le a választóban.
2. A játék tervezett rajzfelületén, helyben generált mintákkal rajzoljunk ki egy egyszerű gömböt. A próba ne indítson hálózati sebességtesztet vagy Föld-adatkérést.
3. Néhány bemelegítő képkocka után mérjük az egymást követő képkockák közötti időt. A medián és a lassabb képkockákat jelző 95. percentilis alapján értékeljük a folyamatosságot. A háttérbe került lap mintáit hagyjuk ki.
4. A próba legyen időben korlátozott. Befejezés vagy megszakítás után szabadítsuk fel a tesztjelenet erőforrásait. A kézi választást egy későn érkező mérési eredmény sem írhatja felül.

##### Hogyan születik az ajánlás?

| Eredmény                                                               | Javasolt felbontás |
| ---------------------------------------------------------------------- | ------------------ |
| A próba egyenletes, és a nagyobb részletesség a kijelzőn is hasznos    | 4K                 |
| A próba közepes teljesítményt jelez, vagy nincs elég értékelhető minta | 2K                 |
| A próba tartósan akadozik, vagy csak az 1K támogatott                  | 1K                 |

Az automatikus ajánlás legfeljebb a `VITE_EARTH_RESOLUTION` értéke és a hardver által engedett szint lehet. Ha az 1K sem támogatott, jelenjen meg érthető hibaüzenet. A hiányzó memória- és hálózati adatokat hagyjuk figyelmen kívül. A rövid próba becslést ad a várható teljesítményről. A konkrét időkeretet és a képkockaidő küszöbeit a 14. feladatban, több eszközön végzett mérések alapján határozzuk meg.

##### Elfogadási próbák

- [ ] 2048-as textúraméret-korláttal a gyors próba is legfeljebb 2K-t ajánl, és a 4K opció le van tiltva.
- [ ] Időtúllépéskor a választó használható marad, az ajánlás legfeljebb 2K.
- [ ] A felmérés alatt nincs térképkérés. Kézi 1K választás után egy későn befejeződő próba sem indít 2K vagy 4K letöltést.

#### 03.3. A választás megjegyzése

- A „Beállítások megjegyzése” jelöléssel a `localStorage` a választott módot tárolja (`auto`, `1k`, `2k` vagy `4k`). Automatikus módban minden indításkor új ajánlás készül.
- Érvényes mentett választással a játék a kezdőképernyő kihagyásával folytatja a betöltést. A kézi választásnál előbb ellenőrizze a textúraméret támogatását. A „Minőség módosítása” gombbal újra megnyitható a választó.
- Hiányzó, hibás vagy már nem támogatott értéknél jelenjen meg a választó. Ha a tárolás le van tiltva, a játék az aktuális választással mentés nélkül is elindul. A jelölés törlésekor a korábbi mentést is töröljük.

#### 03.4. A kiválasztott fájlok betöltése

1. A választó és a betöltőképernyő alatt az iránytű és a sebességmérő maradjon rejtve, a repülés vezérlése legyen inaktív, a játékidő álljon.
2. A kiválasztott könyvtárból párhuzamosan kérjük a `land.webp`, `ocean.webp`, `surface.png` és `lakes.png` fájlokat, a verzió gyökeréből pedig a `terrain.bin` fájlt. A folyamatjelző mutassa a felbontást és az előkészített fájlok számát, például „2K · 3 / 5 fájl kész”. A státuszt képernyőolvasó is jelezze.
3. „A felszín előkészítése…” alatt épüljön fel a domborzat és készüljön el az első képkocka. Csak ezután tűnjön el a képernyő és induljon el a repülés.
4. Hiba vagy időtúllépés esetén jelenjen meg az érintett fájl neve és az „Újrapróbálás” gomb. A korábbi kéréseket és erőforrásokat takarítsuk el. Ne induljon második játékhurok.
5. A hullámok és a hab az első irányítható képkocka után érkezhetnek. Hiba esetén maradjon statikus víz. A folyók, városok és éjszakai fények csak a funkció bekapcsolásakor töltődjenek be. A Dunát a `rivers/global.geojson` tartalmazza.

#### Elfogadási feltételek

- [ ] Mentés nélküli első indításkor a választás jóváhagyásáig nincs térképkérés. Mindhárom szintnél csak a választott négy térkép és a közös domborzat töltődik be az első képkockához.
- [ ] Az ajánlás felülbírálható. A hiányzó memória- és hálózati adatok, illetve a letiltott mentés mellett is elindul a játék.
- [ ] Újratöltéskor a mentett kézi mód megmarad, az automatikus mód újramér. Egy korábban mentett, már nem támogatott 4K mód visszavisz a választóhoz.
- [ ] Lassított hálózaton és meleg gyorsítótárral is ellenőrizzük az indulást. Visszatartott domborzat mellett a gép nem mozdulhat el.
- [ ] A hiányzó tómaszk megállítja az indulást, pótlás után az újrapróbálás sikeres.
- [ ] A hiányzó hullámtextúra mellett is lehet repülni.
- [ ] Kötelező fájl esetén a `403` és a `404` újrapróbálható hibát jelez. A `429` válasznál a képernyő várakozást kér, és nem indít automatikus kérésáradatot.

#### Megjelenés és állapotok

A javasolt képernyő közepén a játék címe és egy földgömb körül repülő gép látható. Alattuk kap helyet az aktuális művelet, a folyamatjelző és a fájlszámláló. Az illusztráció a játék része legyen, hogy a térképek nélkül is azonnal megjelenjen. Mobilon is férjen el az újrapróbálás gomb. Csökkentett mozgás beállításakor használjunk álló illusztrációt és azonnali képernyőváltást.

| Felirat                     | Mikor látható?                                              |
| --------------------------- | ----------------------------------------------------------- |
| A játék előkészítése…       | A betöltő és a grafikus környezet indításakor               |
| A Föld betöltése…           | Az öt kötelező fájl betöltésekor, a számlálóval együtt      |
| A felszín előkészítése…     | A textúrák és maszkok feldolgozásakor                       |
| A domborzat kialakítása…    | A gömbháló és a normálvektorok elkészítésekor               |
| Felkészülés a felszállásra… | Az első képkocka elkészültéig, majd rövid áttűnés a játékra |
| A betöltés sikertelen       | Hiba esetén az újrapróbálásig                               |

Az állapotváltásokat a tényleges műveletek vezéreljék. Gyors betöltéskor a feliratok kedvéért ne várakoztassuk a játékost.

### 04. A Three.js-felszín létrehozása

**Előfeltétel** – 02 és 03. **Érintett fájlok** – `src/main.ts`, `src/earth/createEarth.ts`, `src/earth/material.ts`, `src/earth/shaders/earth.vert.glsl`, `src/earth/shaders/earth.frag.glsl`, `e2e/earth.e2e.ts`.

- [ ] Az új modul a két színtérképet a felszínmaszk vörös csatornája szerint keveri. A tómaszkot folyamatos fedettségként használja, így a balatoni mintapont (17,72° K, 46,84° É) 4K-ban mért 116/255-ös fedettségét is megőrzi.
- [ ] A Balaton, a Viktória-tó és a Felső-tó felismerhető. Budapest és a dél-afrikai kezdőpont szárazföldön van. A dátumválasztónál nincs látható rés.

### 05. Domborzat és biztonságos repülési magasság

**Előfeltétel** – 04. **Érintett fájlok** – `src/earth/terrain.ts`, `src/earth/createEarth.ts`, `src/main.ts`, `src/trail.ts`, `tests/terrain.test.ts`.

- [ ] A 513 × 257 darab előjel nélküli, 16 bites little-endian mintából 512 × 256 szegmensű gömb épül. A normálvektorok frissülnek, a pólusok és a varrat zártak.
- [ ] A Himalája kiemelkedik, a gép és a nyomvonala a terep felett marad. A nyílt óceán magassága állandó.

### 06. Animált óceán

**Előfeltétel** – 04. **Érintett fájlok** – `src/earth/material.ts`, `src/earth/shaders/ocean.glsl`.

- [ ] A wave-a.png és wave-b.png eltérő sebességgel mozgó hullámokat ad. Álló kameránál is látszik a vízmozgás, a szárazföld mozdulatlan.
- [ ] A fénycsillanás nézőszögfüggő. Hiányzó hullámtextúrával is játszható a játék.

### 07. Part menti hab és tavak

**Előfeltétel** – 06. **Érintett fájlok** – `src/earth/shaders/foam.glsl`, `src/earth/shaders/earth.frag.glsl`, `e2e/earth.e2e.ts`.

- [ ] A felszínmaszk zöld csatornája és a noise.png alapján a hab az óceán felőli partsávban jelenik meg, a nyílt vízen elhalványul.
- [ ] A tavak felszíne enyhén csillan. A Balaton partján nincs óceáni hab.

<a id="v2"></a>

## V2 – Folyók és grafikai minőség

### 08. Globális folyóhálózat a Dunával együtt

**Előfeltétel** – 05. **Érintett fájlok** – `src/earth/rivers.ts`, `tests/rivers.test.ts`, `e2e/earth.e2e.ts`.

- [ ] A folyók bekapcsolásakor csak a rivers/global.geojson töltődik le. A Duna ugyanazzal a feldolgozással készül, külön danube.geojson kérés nélkül.
- [ ] Budapestnél a Duna követi a terepet, közelről folytonos, távolságváltáskor nem villog. A vonalszélesség a folyó adataihoz és a nézethez igazodik.

### 09. Grafikai minőség módosítása repülés közben

**Előfeltétel** – 04 és 05. **Érintett fájlok** – `src/earth/quality.ts`, `src/earth/assets.ts`, `src/earth/material.ts`.

A V2 a 03. feladat választóját a játék beállításaiból is elérhetővé teszi. Automatikus módban a játék a képkockaidőket is figyeli. Kiinduló mérési javaslatként tartósan 25 FPS alatt egy szinttel lejjebb válthat, stabil 60 FPS mellett felajánlhatja a magasabb szintet. A küszöböket és a váltások közötti várakozást a 14. feladat méréseivel pontosítsuk. A textúrafelbontás mellett a vízeffektek terhelését is vizsgáljuk.

- [ ] Kézi módban nincs automatikus váltás. Automatikus módban egyetlen lassú képkocka vagy háttérben töltött idő nem indít letöltést.
- [ ] A négy felszíni réteg együtt vált, a domborzat és a hullámok újra felhasználhatók.
- [ ] Sikeres váltáskor a korábbi textúrák felszabadulnak. Sikertelen betöltéskor az előző minőség marad látható.

<a id="v3"></a>

## V3 – Napszakok, városi fények és navigáció

### 10. Napkelte és naplemente

**Előfeltétel** – 05 és 07. **Érintett fájlok** – `src/earth/dayNight.ts`, `src/earth/material.ts`, `src/clouds.ts`, `src/main.ts`.

- [ ] A Nap iránya változik, a földrajzi koordináták helyben maradnak. A felszín, a víz, az égbolt, a gép és a felhők megvilágítása együtt változik.
- [ ] A szürkületi átmenet folytonos, éjszaka is látható a gép és a nyomvonal.

### 11. Napszakváltás vezérlése

**Előfeltétel** – 10. **Érintett fájlok** – `src/earth/dayNight.ts`, `src/input.ts`, `tests/dayNight.test.ts`.

- [ ] A játékos választhat állandó nappalt vagy állítható sebességű ciklust.
- [ ] Szünetben az idő áll. Visszatéréskor és a ciklus végén nincs ugrás.

### 12. Éjszakai városi fények

**Előfeltétel** – 10 és 11. **Érintett fájlok** – `src/earth/assets.ts`, `src/earth/shaders/night.glsl`, `e2e/earth.e2e.ts`.

- [ ] A night/lights.jpg csak a funkció bekapcsolásakor töltődik be. Budapest fényei alkonyatkor megjelennek, hajnalban elhalványulnak.
- [ ] A nyílt vízen nincs városi derengés. A fények városlista nélkül is működnek, hiányzó fénytérképpel is lehet repülni.

### 13. Városnevek és célpontok

**Előfeltétel** – 04 és 05, a 10–12. feladatoktól függetlenül. **Érintett fájlok** – `src/earth/cities.ts`, `tests/cities.test.ts`.

- [ ] A cities/cities.json koordinátái alapján a kijelölt célpont neve a megfelelő helyen látszik. A túloldali és egymást takaró feliratok rejtve maradnak.
- [ ] A feliratok kapcsolása nem módosítja a megvilágítást és nem kér le fénytérképet.

<a id="meres"></a>

## Folyamatos feladat minden mérföldkőben

### 14. Teljesítménymérés és optimalizálás

**Előfeltétel** – Az indulási méréshez a 02. és 03. feladat, a teljes jelenet összehasonlításához a 05. és 07. feladat is szükséges.

A diagnosztika eredménye a fejlesztői szervert vagy a teljesítménytesztet futtató **terminálban** jelenjen meg. A játékban ne készüljön külön mérőfelület vagy debug overlay. A játékosnak szóló betöltési állapotjelzés változatlan marad.

#### Környezet és kapcsoló

| Futtatás                                    | Diagnosztika és kimenet                                                                                                                         |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Helyi fejlesztés bármely Git-ágon           | A `VITE_EARTH_DEBUG=true` engedélyezi a naplózást az `npm run dev` termináljában. Hiányzó vagy más értéknél kikapcsolva marad.                  |
| Külön teljesítményteszt helyben vagy CI-ban | A tesztfuttató helyi mintákból mér, az összesítést a saját termináljába írja. A normál CI-futás nem kapcsolja be automatikusan a diagnosztikát. |
| PR-előnézet és éles kiadás                  | Nincs diagnosztikai adatküldés. Az éles klienscsomagból a diagnosztikai kód hibásan megadott `true` esetén is kimarad.                          |

A beállítás a futtatási környezettől függ. A `main` ágra történő összeolvasztáskor a mérőkód a forrásban marad. A 03.2. feladat grafikai felmérése és a 09. feladat adaptív minőségválasztása a naplózástól függetlenül élesben is működik. Kikapcsolt diagnosztikánál nincs külön mintagyűjtés, időzítő vagy diagnosztikai hálózati kérés.

#### 14.1. Indulási riport – KAN-47

- [ ] Sikeres indulásonként egy összesítés jelenik meg az első irányítható képkocka után. A kiírás nem késlelteti a repülést. Az újrapróbálással megszakított kísérlet nem eredményez második sikeres riportot.
- [ ] A riport tartalmazza a csomagverziót, a felbontást, az eszközt, a nézetet, a kérési időpontokat és a gyorsítótár állapotát, ha ismert. Külön szerepel a grafikai próba ideje és a betöltés indításától az első irányítható képkockáig eltelt idő milliszekundumban. A játékos döntési ideje kimarad. Kihagyott próba esetén a riport ezt jelzi.
- [ ] A Playwright-próba mindhárom felbontást üres és meleg gyorsítótárral is lefedi. A ténylegesen átvitt adatmennyiség elkülönül az öt fájl összméretétől. A v1.3.0 kiadásban ez 1K-nál 662 042, 2K-nál 1 519 264, 4K-nál 4 300 449 bájt (4,10 MiB). A 2 MiB-os cél csak a 2K változatra vonatkozik.

#### 14.2. Repülés közbeni összesítés – KAN-48

- [ ] Aktív repülés közben 5 másodpercenként egy összesített terminálbejegyzés készül. A mintagyűjtés memóriaigénye korlátozott. Képkockánként nincs naplózás vagy adattovábbítás.
- [ ] Az összesítésben szerepel az FPS, az átlagos és a 95. percentilis szerinti képkockaidő (ms), a draw callok, háromszögek, textúrák és geometriák száma. A memóriahasználatot a mérési módszerrel és mértékegységgel együtt adjuk meg. Ha nem mérhető, ezt jelezzük. Az erőforrások darabszáma önmagában nem adja meg a foglalt bájtokat.
- [ ] Minden mérföldkőnél azonos eszközön és kameraállásból hasonlítsuk össze a felbontásokat mobil- és asztali nézetben, vízeffektekkel és nélkülük. Újrapróbálás és az elérhető minőségváltások után ellenőrizzük a felszabadított erőforrásokat.
- [ ] Azonos tesztútvonalon külső tesztméréssel hasonlítsuk össze a bekapcsolt és kikapcsolt diagnosztika indulási idejét és képkockaidejét. A különbséget dokumentáljuk. A grafikai küszöböket és az IP-nkénti kéréskorlátot a játék forgalma alapján határozzuk meg, a diagnosztikai üzeneteket hagyjuk ki.

**Megvalósítási javaslat** – Helyben egy fejlesztői Vite plugin továbbíthatja a böngésző összesített adatait a terminálba. A teljesítménytesztben a Playwright futtató írhatja ki az eredményeket. A riportok ne kerüljenek az éles Workerhez vagy R2-be. A fejlesztői útmutatóban szerepeljen a kapcsoló, a futtatás módja és a mért mezők jelentése.

<a id="kiadas"></a>

## Éles kiadás

### 15. A privát R2 elérése a játék Workerén keresztül

**Előfeltétel** – A kiválasztott mérföldkő helyben működik, és az ellenőrzött kiadás már elérhető a privát tárolóban az `earth/v1.3.0/` előtag alatt.

A terv a `flying-around-the-globe-assets` repó `docs/r2-access-protection.md` és `docs/r2-bucket-settings.md` javaslatának játékoldali részét követi. A tároló beállítása és a fájlok feltöltése az assets projekt feladata. A játékban nincs feltöltési útvonal vagy feltöltési kulcs.

#### 15.1. A meglévő Worker bővítése

**Érintett fájlok** – `wrangler.jsonc`, `worker/index.ts`.

- A `main` mező mutasson a Worker belépési pontjára. A `dist/` kiszolgálásához rendeljünk statikus fájlkötést (például `ASSETS`), és az `assets.run_worker_first` beállítással a `/earth/*` kéréseket először a Worker kezelje. A többi útvonalon maradjon elérhető a játék.
- Az éles Worker R2-kötésen keresztül olvassa a `flying-around-the-globe-assets` tárolót (javasolt név: `EARTH_BUCKET`). A `previews` beállításai között ne legyen éles R2-kötés. A tesztek helyi mintákkal és helyettesített R2-kötéssel fussanak.
- A játék és a fájlok azonos eredetről érkeznek. Ehhez külön Worker, nyilvános R2-cím, külön aldomain, CORS-beállítás és külön CDN-gyorsítótárazási szabály sem szükséges.

#### 15.2. Kérések és válaszok a `/earth/*` útvonalon

| Feltétel                                                                      | A Worker válasza                                                      |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| A metódus eltér a `GET` és `HEAD` metódusoktól                                | `405 Method Not Allowed`                                              |
| A `Sec-Fetch-Site` fejléc hiányzik vagy értéke eltér a `same-origin` értéktől | `403 Forbidden`                                                       |
| A kliens túllépi az IP-címenkénti kéréskorlátot                               | `429 Too Many Requests`                                               |
| Az adott verzióhoz tartozó objektum hiányzik                                  | `404 Not Found`                                                       |
| Engedélyezett kérés és létező objektum                                        | `200 OK`, `GET` esetén a fájl tartalmával, `HEAD` esetén törzs nélkül |

A Worker a [fájljegyzék](#r2-utvonalak) alapján az ellenőrzések után képezze le például a `/earth/v1.3.0/4k/land.webp` útvonalat az `earth/v1.3.0/4k/land.webp` objektumkulcsra. Sikeres válasznál őrizze meg a tárolt `Content-Type` értéket, és küldje a `Cache-Control: public, max-age=31536000, immutable` fejlécet. Módosított tartalomhoz új verzió és frissített `earth-assets.lock.json` szükséges.

A böngésző azonos eredetű `GET` kérésnél elhagyhatja az `Origin` fejlécet, ezért a Worker ne követelje meg. A `Sec-Fetch-Site` vizsgálata korlátozza az idegen weboldalakról indított böngészős kéréseket és a közvetlen linkmegnyitást. Ez a fejléc böngészőn kívül hamisítható, és a játékos a már letöltött fájlokat elmentheti.

**Nyitott döntés** – A 14. feladat mérései alapján válasszunk IP-címenkénti kéréskorlátot és időablakot. Férjen bele az öt párhuzamos induló kérés, az opcionális rétegek betöltése és az újrapróbálás.

#### 15.3. Tesztelés és az éles adatforrás bekapcsolása

**Érintett fájlok** – `tests/earth-worker.test.ts`, `.github/workflows/ci.yml`, `earth-assets.lock.json`, `docs/ci.md`, `README.md`.

- [ ] Helyi teszt fedi a táblázat összes válaszát, a két sikeres metódust, a válaszfejléceket és a statikus játékoldal elérését. Az elutasított kérések nem olvasnak objektumot.
- [ ] Először a Worker útvonalát telepítjük a jelenlegi játék megtartásával. Friss böngészőmunkamenetben az éles játék oldaláról indított kérés `200` választ kap. Közvetlenül megnyitva ugyanaz az URL üres gyorsítótárral `403` választ ad.
- [ ] A játék oldaláról lekért `/earth/v1.3.0/manifest.json` verziója és a válasz bájtjainak SHA-256 értéke egyezik a lockfájllal. A próba az átállás része, helyi és PR-tesztek alatt nem fut.
- [ ] Sikeres ellenőrzés után az `EARTH_RELEASE_ENABLED=true` repóváltozóval a következő `main` éles buildjében a 01. feladat éles beállításaival aktiváljuk a `remote` forrást a `/earth` útvonalon. A böngészőben ellenőrizzük az öt induló fájl címét, a késleltetett rétegeket és a betöltőképernyőt. A térképcsomag nincs a `dist/` könyvtárban.
- [ ] A kiadási dokumentáció rögzíti az átállás sorrendjét és a korábbi ellenőrzött verzióra való visszaállást. A helyi fejlesztés, a CI-tesztek és a PR-előnézetek továbbra sem használják az éles tárolót.
