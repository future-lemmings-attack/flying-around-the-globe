# KAN-55: városi fények éjszaka

Függ ettől: KAN-54 (kész). Nem blokkol mást. Referencia: `docs/ideas/06-fold-betoltes.md`, 12. feladat.

## Cél

A pilóta éjszaka is felismeri a lakott területeket: a városok fényei a helyi alkonyattal fokozatosan megjelennek,
hajnalban elhalványulnak.

## Nem cél

- Városfeliratok és célválasztás (KAN-56, KAN-57).
- A felhők, a gép vagy a füst megvilágítása a városok fényével; villódzás, járművek, sarki fény.
- A kapcsoló állásának mentése a következő indításra.
- Fények az `earth.png` gömbjén (Föld-csomag nélküli build): ott nincs fénytérkép.

## Kiindulási állapot

- A `night/lights.jpg` 4096 × 2048 képpontos, egycsatornás kép, 591 KB. Budapest értéke 217, a Szaharáé 0. Az óceán
  képpontjainak 1,4%-án is van fény (hajók, fúrótornyok, partközel), ezért önmagában nem elég.
- A gömb shadere ismeri a Nap irányát (`sunDirection`), a szárazföldi fedettséget és a tavakat. A domborzat árnyéka
  és a napszak fénye két külön szorzó.
- A KAN-57 AC4 tesztje szerint a játék magától nem kérhet le `night/` fájlt.

## Döntések

A felhasználó kérésére minden döntésnél az ajánlott lehetőség szerepel.

- **Megközelítés:** a fény a gömb meglévő shaderében adódik a színhez.
  - _Külön, átlátszó gömbhéj:_ független lenne, de újra kirajzolná a gömböt, és z-harcot okozna a hegyekkel.
  - _Pontfények a városlistából:_ a városlistától függene, ezt a követelmény kizárja.
- **Kapcsoló:** „City lights at night” jelölőnégyzet a „Time of day” panelen, **alapból kikapcsolva**. A panel és a
  gomb nélküle is működik. Földcsomag nélküli buildben a jelölőnégyzet nem látszik.
- **Letöltés:** az első bekapcsoláskor, egyszer. Kikapcsolás után a térkép a memóriában marad. Hiba után a kapcsoló
  visszaáll, és újra próbálható.
- **Napszak:** a fényerő csak a Nap helyi magasságától függ (a magasság a szög szinusza). 0,05 felett nulla, −0,15
  alatt teljes, közte sima átmenet. A lejtő és a domborzat árnyéka nem számít bele.
- **Hely:** a fényerőt a szárazföldi fedettség szorozza, a tavak levonásával. Így a vízen nincs derengés.
- **Szín:** meleg sárgásfehér, a térkép értékének négyzetével súlyozva, hogy a városmag kiemelkedjen a környékből. A
  fény hozzáadódik a felszínhez, nem helyettesíti.
- **Memória:** a térkép egycsatornás textúra, így negyedannyi helyet foglal, mint a színes térképek azonos méretben.
- **Költség:** kikapcsolva a shader nem olvassa a térképet.

## Érintett komponensek

- `src/earth/assets.ts`: `createEarthLoader()` új tagja.
- Új: `src/earth/shaders/night.glsl`, a `foam.glsl` mintájára; `src/earth/shaders/earth.frag.glsl` hívja.
- `src/earth/material.ts`: `createEarthMaterial()` új uniformjai.
- Új: `src/earth/cityLights.ts` (a réteg) és `src/cityLightSwitch.ts` (a kapcsoló), a `createRiverLayer()` és a
  `createRiverSwitch()` mintájára.
- `src/main.ts` `start()`, `index.html`, `src/style.css`.
- `e2e/benchmark/`: a fények költségének összehasonlítása.
- Nem változik: `src/earth/dayNight.ts`, `setMaps()`, a minőségváltás és a városlista betöltése.

## Interfészek

- `loadLights(options)`: a `night/lights.jpg` betöltése; `{ lights, dispose }`, a textúra egycsatornás, színkezelés
  nélküli adat. Nem függ a `loadCities()` hívástól, és nem kell hozzá `markFirstFrame()`.
- `createCityLights(material, anisotropy, load)`: `visible` (bekapcsolva és betöltve), és `setEnabled(on)`, amely soha nem utasít el, és
  megadja, hogy a térkép rendelkezésre áll-e.
- `createCityLightSwitch(cityLights)`: összeköti a jelölőnégyzettel és az állapotszöveggel.
- `__flightSmoke()` új mezője: `cityLights`, igaz, ha a fények be vannak kapcsolva és a térkép megérkezett.

## Szélső esetek és hibák

- Hiányzó, sérült vagy elakadt fénytérkép: a repülés folytatódik, a panel kiírja: „The city lights could not be
  loaded.”, a kapcsoló kikapcsol.
- Kikapcsolás letöltés közben: a késve érkező térkép nem jelenik meg; a következő bekapcsolás már nem tölt le újra.
- Hiányzó városlista: a fények változatlanul működnek, és fordítva.
- Állandó nappalnál a kapcsoló használható, de a látható felszín nappali, így fény nem látszik.
- Nap nélküli gömb (nulla napirány, tesztek): állandó nappal, nincs fény.
- Minőségváltás repülés közben: a fények megmaradnak.
- 4096 képpontnál kisebb textúrahatár: a Three.js lekicsinyíti a képet.
- A dátumvonalnál nincs varrat.

## Acceptance criteria

- **AC1** – Induláskor és a panel megnyitásakor nincs `night/lights.jpg` kérés. A kapcsoló bekapcsolására pontosan egy
  indul, és ki-be kapcsoláskor sem több. Hiányzó városlistával (404) a fények megjelennek; hiányzó fénytérképpel a
  városlista betöltődik.
- **AC2** – Budapest felett álló kamerával a Napot nyugat felé mozgatva a fények járuléka nappal 0, majd alkonyatkor
  lépésről lépésre nő a teljes értékig; hajnalban ugyanígy, ugrás nélkül 0-ra csökken. A fény Budapest helyén van,
  nem mellette.
- **AC3** – Csupa fehér fénytérképnél is a nyílt vízen és a tavon éjszaka képpontra ugyanaz a kép, mint fények nélkül.
  Nappal a Naptól elforduló, árnyékos hegyoldalon szintén, éjszaka viszont ugyanez a hegyoldal világít.
- **AC4** – Hiányzó vagy sérült fénytérképnél a gép tovább repül és irányítható, nincs hibaképernyő, a panel üzenetet
  ad, a kapcsoló kikapcsol, és egy későbbi próba sikerülhet.
- **AC5** – A jelölőnégyzet egérrel, érintéssel és billentyűzettel kezelhető, és 320 × 568, 568 × 320 és 568 × 232
  képpontos kijelzőn is elérhető a panelen.
- **AC6** – A benchmark összehasonlítja a frame time értékeket fényekkel és fények nélkül, asztali és telefon méretben;
  a mért értékek a dokumentációban vannak.
- **AC7** – Az angol nyelvű dokumentáció leírja a réteget, a hangolható állandókat és a tesztelést.

## Graphify queries

- `graphify explain "createRiverLayer()"`
- `graphify explain "createRiverSwitch()"`
- `graphify explain "createEarthMaterial()"`
- `graphify explain "createDayNightPanel()"`
- `graphify query "benchmark compare rivers flights"`
