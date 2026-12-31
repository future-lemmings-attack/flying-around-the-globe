# KAN-53: napkelte és naplemente

Függ ettől: KAN-39, KAN-41. Blokkolja: KAN-54. Referencia: `docs/ideas/06-fold-betoltes.md`, 10. feladat.
A fejlesztő kérésére mindenhol az ajánlott megoldás került be. A mappa neve az ág nevéből (`KAN-53`) származik.

## Cél

A teljes jelenetet egyetlen Nap világítsa meg. A pilóta a nappali és az éjszakai oldal között folyamatos szürkületet
lát, a földrajzi helyek pedig nem mozdulnak el.

## Nem cél

A napszak vezérlése, ciklus, állandó nappal (KAN-54), városi fénytérkép, csillagok, Hold, légköri derengés, a Nap
korongja.

## Kiindulási állapot

- A felszín, a víz és az árnyékok helyi fényiránya mindenhol azonos (`SHADOW_CONFIG`), ezért mindenhol nappal van.
- A gépet a `start()` két, a világhoz rögzített lámpája világítja: a kezdőhelyen részben alulról.
- A felhők, a csíkok, a füst, a folyók, az `earth.png` gömbje és a háttér nem reagál a fényre.

## Döntések

- **Közös irány:** a `src/earth/dayNight.ts` egyetlen egységvektort tart nyilván a Föld közepétől a Nap felé. A
  shaderek ugyanezt az objektumot kapják uniformként, a lámpa ebből áll be. A Föld nem forog.
- **Szürkület:** a hely „felfelé” irányának és a napiránynak a skalárszorzata (h, a napmagasság szinusza) adja.
  Színcsatornánként külön, folytonos (`smoothstep`) átmenet: piros −0,20…0,20, zöld −0,17…0,27, kék −0,12…0,35. Így a
  naplemente meleg színű, és minden csatorna csak egy irányba változik. A sáv kb. 32°, utazósebességgel kb. 14 s.
- **Nappal a mai kép marad:** a szorzó pontosan 1. **Éjjel** halvány kék fény marad, hogy a partok kivehetők legyenek.
- **Azonos képlet:** a shader állandói a TypeScript állandóiból készülnek, a két számítás nem térhet el.
- **Gép, csíkok, füst:** a helyi fényt kapják, de éjjel is legalább 60%-ot. **Égbolt:** a háttér színe a gép helyének
  fényével változik. **Domborzat és víz:** a megvilágított oldal és a csillogás a Nap felé van; éjjel nincs csillogás.
- **Árnyékok:** a Nappal ellentétes irányba esnek, legfeljebb 60°-os zenitszöggel (ne nyúljanak végtelenbe), és
  naplementekor elhalványulnak. Enélkül az árnyék ellentmondana a fénynek.
- **Célpont jelzője és a városnevek** változatlanul világosak: navigációs jelek.
- **A Nap helye a játékban rögzített:** a 15° D, 60° K pont felett delel. A kezdőhely nappal van; észak felé kb. 35 s
  repülés után kezdődik a szürkület. A KAN-54 a `setSun()` hívásával mozgathatja.
- **Napirány nélkül** (elhagyott paraméter) a gömb, a felhők és az árnyékok az eddigi állandó nappalt adják.

## Érintett komponensek

- Új: `src/earth/dayNight.ts`, `src/earth/shaders/picture.frag.glsl`, `docs/day-night.md`.
- `createEarthMaterial()`, `createEarth()`, `earth.frag.glsl`, `ocean.glsl`; `createRiverMesh()`, `createRiverLayer()`.
- `createClouds()`, `createCloudShadows()`, `createAircraftShadow()`, `createPlane()`, `createTrails()`,
  `createSmoke()`, `start()`, `createPictureEarth()`.

## Interfészek

- `sunDirection(lat, lon)`: fokból egységvektor. `sunlight(height, target)`: a fény színe.
- `createDayNight(scene)`: `direction`, `setSun(lat, lon)`, `update(position)`, `light`, `nearLight`, `castShadow()`.
- Smoke módban: `__flightSmoke().light`, `.sunHeight`, `.sky` és `window.__setSun(lat, lon)`.

## Szélső esetek

- A pólusokon és ott, ahol a Nap a zeniten vagy a nadíron van, nincs vízszintes irány: az eltolás és a domborzat
  fénye ott folytonosan nullára csökken, nincs osztás nullával.
- Érvénytelen (nem véges) naphelyre a `setSun()` hibát dob, a korábbi irány marad.
- Minőségváltás, elveszett hullám- vagy habtextúra nem érinti a fényt.
- Új, kikapcsolt és később betöltött réteg (folyók, új felhőcsoport) is a közös irányt használja.

## Acceptance criteria

- **AC1** – Eltérő napirányoknál a gömb ugyanott rajzol szárazföldet és vizet, a célpont jelzője és a gép képernyőhelye
  nem ugrik el a Nap átállításakor, a gömb nem fordul el.
- **AC2** – Rögzített Napnál a határon átrepülve a fény minden csatornája monoton csökken a teljesről az éjszakaira;
  utazósebességgel egy képkocka alatt legfeljebb 1%-ot változik. A kirajzolt gömbön a sávban nincs ugrás.
- **AC3** – Ugyanarra a napirányra a felszín, a víz, az égbolt, a gép és a felhők, valamint a folyók, a csíkok, a füst
  és az `earth.png` gömbje együtt sötétedik és világosodik. A shader fénye egyezik a TypeScript számításával.
- **AC4** – Éjjel, a legvilágosabb (hófehér) felszín felett is legalább 3:1 a gép és a nyomvonal kontrasztja.
- **AC5** – Az árnyékok a Nappal ellentétes irányba esnek, és naplemente után nem látszanak; a domborzat Nap felőli
  oldala a világosabb.
- **AC6** – Nappal a sík felszín színe a térképé, a háttér `0x071e31`, a játék nappal indul.
- **AC7** – Az angol fejlesztői dokumentáció leírja a modellt, a hangolást és az új réteg bekötését.

## Graphify queries

- `graphify query "sun direction light day night"`
- `graphify explain "createEarthMaterial"`
- `graphify explain "calculateShadowOffsetInto"`
- `graphify query "DirectionalLight material uniform clouds shadow lighting"`
- `graphify path "createClouds()" "createCloudShadows()"`
