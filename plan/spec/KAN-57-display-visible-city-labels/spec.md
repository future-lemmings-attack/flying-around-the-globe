# KAN-57: a látható városok feliratai

## Cél

A kiválasztott cél neve olvasható a gombostűje mellett, amíg a gömb látható oldalán van, akkor is, ha
több város közel esik egymáshoz. Bekapcsolható, hogy a többi látható város neve is megjelenjen.

## Nem cél

Éjszakai fények, országhatárok, éjszakai mód, a kapcsoló mentése, a városok népesség szerinti rangsora
(a csomagban nincs ilyen adat). A világítás és a letöltés szabályai nem változnak.

## Döntések

- **Kapcsoló:** „Show city names” jelölőnégyzet a Destination panelen, alapból kikapcsolva. A panel első
  megnyitása eddig is letölti a listát, ezért nincs új letöltés, és a KAN-56 szabálya (indításkor nincs
  kérés a listára) megmarad. A kis kijelzőkre nem kerül új gomb.
- **A cél neve a kapcsolótól függetlenül látszik.** A kapcsoló a többi város nevét rejti el.
- **Megjelenítés:** HTML feliratok a kép és a műszerek között. Elvetve: a jelenetbe rajzolt sprite-ok (a
  térkép közelében homályosak, és a mélység miatt a felhők takarnák), valamint a képre rajzolt második
  canvas (nincs előnye néhány tucat feliratnál).
- **Átfedés:** sorrend: a cél, az előző képkockán látott feliratok, majd a lista sorrendje. Egy felirat
  csak akkor jelenik meg, ha a már elfogadottakat nem fedi. Az előző képkocka elsőbbsége miatt nem villognak.

## Érintett komponensek

- új `src/earth/cityNames.ts`: vetítés, horizont, elrendezés (számítás, DOM nélkül)
- új `src/cityNameLayer.ts`: a feliratok és a kapcsoló
- `src/earth/destination.ts` (`createDestination()`): a városok listája és a gombostű fejének mérete
- `src/main.ts` (`start()`, `drawFrame()`), `index.html`, `src/style.css`
- `docs/destination.md` és a kapcsolódó dokumentumok (angolul)

## Interfészek és adatok

- Új smoke mezők: `names` (a látható feliratok: `id` és a pontjuk képpontban), `lights` (a jelenet fényei).
- Az adatok nem változnak; a letöltött lista ugyanaz.

## Szélső esetek

- **A kép széle:** jobbra nincs hely → a felirat a pont bal oldalára kerül. A cél felirata a képen belül
  marad, a többi felirat ilyenkor elmaradhat. Képen kívüli ponthoz nincs felirat.
- **Azonos hely vagy azonos név:** csak az első fér el; azonos nevek esetén az `id` különbözteti meg őket.
- **A gép:** a többi város neve nem kerül a gépre, a kép közepén ezért kimarad egy kis terület.
- **Műszerek:** a feliratok a gombok és a műszerek alatt vannak. A cél neve ilyenkor a nyíl alatt is olvasható.
- **Sikertelen letöltés:** a bekapcsolt kapcsoló mellett a feliratok a sikeres újrapróbálás után jelennek meg.
- **Megérkezés vagy törlés:** a cél felirata azonnal eltűnik.

## Elfogadási feltételek

- **AC1** – Repülés, fordulás és átméretezés közben a cél neve a gombostű feje mellett marad, legfeljebb 12
  képpontnyi hézaggal.
- **AC2** – A horizonton túli város neve rejtett; amikor a város visszafordulás után újra látható, a neve is
  megjelenik.
- **AC3** – Ha két város ugyanott van, csak az egyik neve látszik; ha az egyik a cél, az ő neve látszik.
- **AC4** – A feliratok be- és kikapcsolása nem változtatja meg a jelenet fényeit, nem kér éjszakai adatot,
  és a városlistán kívül semmit sem tölt le.
- **AC5** – Alapból csak a cél neve látszik. A „Show city names” bekapcsolása megjeleníti a képen lévő
  városokat, a kikapcsolása ismét csak a cél nevét hagyja meg.
- **AC6** – A látható feliratok nem fedik egymást és nem lógnak ki a képből 320×568, 568×320 és 1280×720 méretben.
- **AC7** – Egy már látható felirat nem tűnik el azért, mert egy új felirat kerülne a helyére (nincs
  villogás). Kivétel a cél neve, az mindig elsőbbséget kap.
- **AC8** – A feliratok nem fogják el az egeret és az érintést; a kapcsoló érinthető sora legalább 40 képpont magas.
- **AC9** – Csomag nélküli buildben nincs felirat és nincs kapcsoló.
- **AC10** – Az angol fejlesztői dokumentáció leírja a feliratokat, a horizontot és az átfedés sorrendjét.

## Graphify queries

- `graphify explain "createDestination()"`
- `graphify query "drawFrame destination guide hud"`
- `graphify explain "createDestinationPanel()"`
- `graphify explain "cameraPlace()"`
