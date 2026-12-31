# A Föld térképeit tároló Cloudflare R2 bucket priváttá tétele

A [KAN-58](https://karonlaszlo.atlassian.net/browse/KAN-58) éles próbája előtt zárd le a `flying-around-the-globe-assets` tároló közvetlen, nyilvános címeit. A fájlok a helyükön maradnak. Nem kell új tárolót létrehozni, fájlokat mozgatni vagy újra feltölteni.

**A művelet alatt az `EARTH_RELEASE_ENABLED` maradjon kikapcsolva.** Ha a GitHub-változó hiányzik, hagyd így. A játék addig az `earth.png` képet használja.

## 1. Készülj fel a lezárásra

1. Nyisd meg a [Cloudflare Dashboardot](https://dash.cloudflare.com/), és válaszd ki a játék Workerét futtató fiókot.
2. Az **R2 Object Storage → Overview** oldalon válaszd a **flying-around-the-globe-assets** tárolót.
3. A **Settings** lapon jegyezd fel a **Public Development URL** alatt látható `r2.dev` címet és a **Custom Domains** alatt felsorolt összes aktív domaint. A kétféle elérés egymástól független.
4. Egyeztess a fejlesztőkkel, hogy használja-e még valamelyik eszköz vagy letöltési szkript ezeket a címeket. A lezárás a tároló **minden verzióját és fájlját** érinti. A nyilvános URL-t használó folyamatokat előbb állítsátok át jogosult hozzáférésre.

## 2. Kapcsold ki a nyilvános elérést

A tároló **Settings** lapján mindkét részt nézd meg. Ha valamelyik már inaktív, hagyd úgy.

| Hol                        | Mit tegyél                                                                                                                                                             |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Public Development URL** | Kattints a **Disable** gombra. A **Disallow Public Access?** ablakba írd be, hogy `disallow`, majd válaszd a **Disallow** gombot.                                      |
| **Custom Domains**         | Minden aktív, közvetlenül a buckethez kötött domain mellett nyisd meg a **…** menüt, majd válaszd a **Disable domain** opciót. Ezzel megmarad a domain konfigurációja. |

A játék Workerének saját címét hagyd működni. A CORS-beállítások módosítása önmagában nem zárja le a nyilvános URL-eket.

**Ha volt saját domain**, a letiltása után ürítsd a Cloudflare gyorsítótárát is. A korábban eltárolt válaszok a letiltás után is elérhetők maradhatnak.

1. Nyisd meg az érintett domainhez tartozó webhelyet a Cloudflare-ben.
2. Válaszd a **Caching → Configuration → Purge Cache → Custom Purge** menüpontot.
3. A **Purge by** mezőben válaszd a **Hostname** lehetőséget. Add meg a korábbi R2-kiszolgáló nevét, például `assets.example.com`, protokoll és útvonal nélkül. Indítsd el az ürítést minden érintett névre.

## 3. Ellenőrizd a korábbi címeket

Frissítsd a **Settings** lapot. Az `r2.dev` elérés legyen letiltva, és ne maradjon aktív közvetlen R2-domain.

Minden feljegyzett címen próbálj meg bejelentkezés nélkül letölteni egy ismert fájlt. A tároló gyökércíme erre alkalmatlan, mert nyilvános tárolónál sem listázza a fájlokat. A példában cseréld ki a címet a korábban feljegyzett teljes alapcímre, záró perjel nélkül.

```bash
alapcim='https://pub-PELDA.r2.dev'
curl --silent --show-error --location --output /dev/null \
  --write-out 'HTTP %{http_code} | %{content_type} | %{url_effective}\n' \
  "$alapcim/earth/v1.3.0/manifest.json"
```

- **403 vagy 404** esetén a fájl az adott címen nem érhető el. A Dashboard beállításaival együtt értékeld az eredményt, mert hibás útvonal is adhat 404-et.
- **200 vagy más 2xx válasznál** ellenőrizd, mit szolgál ki a végső cím. Ha a fájl továbbra is letölthető, állj meg az élesítéssel. Nézd át az aktív domaineket, az átirányításokat és a gyorsítótárat.
- **Hálózati hiba vagy 5xx** esetén a próba nem igazolja a lezárást. Ellenőrizd a címet és a szolgáltatás állapotát.

## 4. Mi marad a fejlesztésre?

A lezárással megszűnik a közvetlen névtelen R2-letöltés. A meglévő API-kulcsok és más Workerek kötései továbbra is működhetnek. Ha csak a játék és a feltöltést végző folyamat férhet hozzá a tárolóhoz, tekintsd át ezeket a jogosultságokat is. A játékos böngészőjébe már letöltött fájlok másolását a privát tároló sem akadályozza meg.

| Jegy                                                      | Következő lépés                                                                                                                                                                                                                                           |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [KAN-58](https://karonlaszlo.atlassian.net/browse/KAN-58) | Az éles Worker a tervezett `EARTH_BUCKET` kötésen keresztül olvassa a tárolót. A játék a saját `/earth/*` útvonalát használja. Az előnézet és a tesztek nem kapnak éles kötést.                                                                           |
| [KAN-59](https://karonlaszlo.atlassian.net/browse/KAN-59) | Kikapcsolt kapcsoló mellett a játék oldaláról indított kérésre 200, friss munkamenetben közvetlenül megnyitva ugyanarra a Worker-címre 403 érkezzen. A verzió és a SHA-256 egyezzen az [earth-assets.lock.json](../../earth-assets.lock.json) értékeivel. |
| [KAN-60](https://karonlaszlo.atlassian.net/browse/KAN-60) | Csak sikeres próba után állítsd be az `EARTH_RELEASE_ENABLED=true` GitHub Actions-változót a következő `main` buildhez.                                                                                                                                   |

Ha a Worker próbája sikertelen, tartsd privátan a tárolót, és hagyd kikapcsolva a kiadási kapcsolót.

## Kapcsolódó leírások

- [A Föld betöltése, 15. fejezet](06-fold-betoltes.md#kiadas)
- [Cloudflare – a nyilvános R2-címek kezelése](https://developers.cloudflare.com/r2/buckets/public-buckets/)
- [Cloudflare – gyorsítótár ürítése kiszolgálónév alapján](https://developers.cloudflare.com/cache/how-to/purge-cache/purge-by-hostname/)
