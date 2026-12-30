# Tavak és folyók animációja repülés közben

A Balaton fölött fordulva a vízen itt-ott feltámadna a szél, a Duna fölé érve pedig hosszúkás fényfoltok követnék a kanyarokat. **A tavakon a szél, a folyókon a sodrás adná a mozgás karakterét.** Mindkettő maradjon felismerhető akkor is, amikor a napfény éppen máshol csillan meg.

## Mi látszik most?

- **Tavak.** Minden tó alapszíne ugyanaz a kék (`#2f7fb5`). A hullámtextúrák betöltése után a tavak is kapnak egy lágy, mozgó csillanást. A hullámok világos és sötét oldalát viszont csak az óceánon látjuk. Emiatt sok nézőpontból a tó egyszínűnek tűnik. Lásd az [óceán leírását](../ocean.md) és az [addWaves függvényt](../../src/earth/shaders/ocean.glsl).
- **Folyók.** A [folyók](../rivers.md) a terepre simuló szalagok. A [folyó színét](../../src/earth/shaders/river.frag.glsl) a napfény módosítja, a horizont felé a szalag elhalványul. A felszínen jelenleg nincs mozgó minta.

## 01. Apró fodrok a tavakon

A gép egyik szárnya alatt világosabb, a másik alatt sötétebb fodrok futnának át a vízen. Forduláskor a napcsillanás végigsöpörhet a tavon, de utána is látszana a víz mozgása.

Az első próbához az óceánnál már kiszámolt hullámárnyalás negyedét keverném a tó alapszínébe. Ehhez nem kell új textúra. A csillanás erősségét egyelőre meghagynám, így külön látszik, mennyit adnak a képhez a fodrok. Ha a kisebb tavak egészben villognak, a mintát a képernyőn látható méretével együtt halványítanám.

## 02. Szélfoltok a nagy tavakon

A Balaton közepén lassan megjelenne egy sötétebb, borzolt sáv. Ahogy átvonul a vízen, mögötte újra kisimulna a felszín. Egy szélvédettnek tűnő öböl és a nyílt víz így egyszerre mutathatna eltérő képet.

A fodrok erősségét egy lassan sodródó, lágy szélű mintával változtatnám. A minta a földgömbhöz igazodjon, így a gép fordulásakor is ugyanazon a partszakaszon halad tovább. A hatás nagy tavakon érvényesül a legjobban. Túl erős sötétítéssel könnyen felhőárnyéknak látszana.

## 03. Meg-megcsillanó víz a folyók kanyarulataiban

A Duna egy kanyarulatában néhány hosszúkás, ezüstkék folt tűnne fel. Mire az egyik elhalványul, kicsit odébb már látszana a következő. A szélesebb részeken a meder közepe mélyebb kék maradna, a két széle világosabb lenne.

A [folyószalag építésekor](../../src/earth/riverMesh.ts) minden ponthoz eltárolhatnánk a vonal mentén megtett távolságot és azt, hogy melyik parton van. Ezek alapján a fényfoltok követhetik a kanyarokat. Az egyes foltok helyben, eltérő ütemben erősödnének fel és tűnnének el, így ismeretlen folyásiránynál is működnének. A keskeny folyókon elég az alapszín, egy-két képponton a részletek vibrálnának.

## 04. Sodrás a meder közepén

Alacsonyan repülve rövid, világos szálak úsznának lefelé a folyón. A meder közepén gyorsabban haladnának, a part közelében lelassulnának és elhalványulnának. A szálak hossza és a köztük lévő távolság változzon, különben a folyó szaggatott vonalnak tűnhet.

Itt már számít a folyásirány. A Duna például 14 külön részből áll az adatokban. A pontok sorrendjét szakaszonként ellenőrizni kellene, az illesztéseknél pedig összehangolni a mozgást, hogy a fénycsík ne ugorjon vissza. Ahol az irány bizonytalan, ott maradhatna a 03. ötlet helyben változó fénye.

## Mit próbálnék ki először?

**A tavakon az apró fodrokat, a folyókon a kanyarulatokban felvillanó fényfoltokat.** Ez a páros új térképi adatok nélkül is kipróbálható. A szélfoltokat akkor venném elő, ha a nagy tavak még túl egyformának hatnak. A valódi sodrást először a Duna egy ellenőrzött szakaszán nézném meg.

| Próbarepülés                              | Mire figyeljünk?                                                               |
| ----------------------------------------- | ------------------------------------------------------------------------------ |
| Forduló a Balaton felett, a Napnak háttal | A csillanáson kívül is látszanak a fodrok? A partvonal a helyén marad?         |
| Repülés a Duna mentén Budapesten          | A fényfoltok követik a kanyarokat? Folytonos marad a folyó a szakaszhatárokon? |
| Emelkedés és távolodás                    | A finom részletek még azelőtt eltűnnek, hogy vibrálni kezdenének?              |
| Átrepülés az éjszakai oldalra             | A csillanások kialszanak, a víz a környezetével együtt sötétedik?              |
