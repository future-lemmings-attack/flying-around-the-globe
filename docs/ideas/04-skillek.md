# Skillek felépítése és használata

Állapot: ötlet / irányelv-tervezet.

## Jelenlegi helyzet

- `.claude/skills/graphify`: a graphify skill (tudásgráf a kódbázisról)
- `.github/skills/speckit-*`: a spec-kit skill készlet (`speckit-specify`, `-clarify`, `-plan`, `-tasks`, `-analyze`, `-checklist`, `-implement`, `-constitution`, `-converge`, `-taskstoissues`)
- `.specify/`: sablonok, constitution, workflow definíciók, PowerShell scriptek
- `specs/`: a meglévő feature specifikációk (`001-globe-flight`, `002-continuous-flight`)

## Érdemes-e a meglévő skill készletet használni?

Igen, mint **alap**. A spec-kit már lefedi a specifikálás, tervezés és implementálás fázisait, és a `.specify/` sablonokra, constitution-re épít. Újraírni nem érdemes. Két dolog hiányzik belőle, amit a mi szabályunk kér:

1. nincs graphify-függőség (nem ellenőrzi, hogy a gráf létezik-e)
2. a fázisok hatásköre nincs élesen szétválasztva (például az implementáló skill is tervezhet)

Javaslat: a spec-kit skilleket megtartjuk, és a fenti elvek szerint egy vékony burkoló réteget (vagy a meglévők kiegészítését) készítjük el.

## Alapelv: három külön skill, graphify nélkül nem indulhatnak

A segédskillek három, külön skillből állnak. Mindegyik önálló, saját `SKILL.md`-vel:

| Skill                        | Feladat                                                                      | Kimenet                   | Nem csinálhat                 |
| ---------------------------- | ---------------------------------------------------------------------------- | ------------------------- | ----------------------------- |
| **spec** (specifikáció)      | mit és miért: követelmények, felhasználói történetek, elfogadási kritériumok | `specs/<feature>/spec.md` | technológiai döntés, kódolás  |
| **plan** (tervező)           | hogyan: architektúra, érintett modulok, adatmodell, feladatlista             | `plan.md`, `tasks.md`     | kód módosítása                |
| **implement** (implementáló) | a terv végrehajtása feladatonként, tesztekkel                                | kódmódosítás, tesztek     | a spec vagy a terv módosítása |

Megfeleltetés a spec-kit skilleknek:

- spec: `speckit-specify`, `speckit-clarify`
- plan: `speckit-plan`, `speckit-tasks`, `speckit-analyze`
- implement: `speckit-implement`

A fázisok sorrendben épülnek egymásra: az implement a plan kimenetét, a plan a spec kimenetét olvassa. Ha a bemenet hiányzik, a skill megáll és megmondja, melyik előző skillt kell lefuttatni.

## Kemény szabály: graphify gate

Egyik skill sem indulhat el, ha a graphify nincs bevezetve. Ez az első lépés mindhárom skillben, még a felhasználói bemenet feldolgozása előtt.

Ellenőrzés (preflight):

1. létezik-e a `graphify-out/graph.json`
2. a `graphify` parancs futtatható-e (a mostani környezetben `ModuleNotFoundError` jött, tehát ez valós hibaeset)
3. a gráf nem elavult-e (a `manifest.json` időbélyege vs. a forrásfájlok); ha elavult: `graphify update .`

Ha bármelyik hibás: **a skill azonnal leáll**, nem próbálkozik fallbackkel (nem greppel, nem olvas forrásfájlokat helyette), és egyértelmű üzenetet ad:

> A graphify nincs implementálva vagy nem elérhető. Futtasd előbb a `/graphify` skillt, utána indítsd újra ezt a skillt.

Miért: a CLAUDE.md szerint minden kódbázis-kérdésnél először a gráfot kell lekérdezni. A gate ezt kikényszeríti, így a spec, a terv és a kód ugyanarra a közös, naprakész térképre épül.

### Hogyan valósítható meg

- **Preflight szakasz a SKILL.md elején** (a legegyszerűbb): a skill első utasítása a fenti három ellenőrzés, megállási feltétellel. Ez megosztott szövegrészlet, amit mindhárom skill ugyanúgy tartalmaz.
- **Közös preflight script:** `.claude/skills/_shared/graphify-preflight.sh` (kilépési kód 0 vagy nem 0). A skillek ezt hívják az első lépésben; így egy helyen javítható.
- **Hook:** a `.claude/settings.json`-ban `PreToolUse` vagy `UserPromptSubmit` hook, ami a skill indításakor lefuttatja a preflightot. Ez nem az LLM jóindulatán múlik, ezért a legerősebb. A hook beállítását az `update-config` skill végzi.
- Javaslat: közös script + SKILL.md preflight utasítás, később hook a kikényszerítéshez.

## Egy skill belső felépítése

Minden skill mappa:

```
.claude/skills/<név>/
  SKILL.md          # frontmatter + utasítások
  references/       # hosszabb háttéranyag, csak szükség esetén betöltve
  scripts/          # futtatható segédek (preflight, ellenőrzők)
```

`SKILL.md` szerkezete:

1. **Frontmatter:** `name`, `description` (pontosan mondja meg, mikor induljon és mikor ne; ez dönti el a kiválasztást)
2. **Preflight:** graphify gate (kötelező, első)
3. **Bemenet:** mit vár (például a spec fájl útvonala), mi hiányában áll meg
4. **Lépések:** számozott, ellenőrizhető
5. **Hatáskör:** mit szabad és mit tilos (lásd a fenti táblázat)
6. **Kimenet:** hova ír, milyen formátumban
7. **Befejezés:** a következő skill megnevezése (spec → plan → implement), és `graphify update .`, ha kód változott

Jó gyakorlatok:

- a `description` legyen konkrét, a három skill leírása ne fedje át egymást, különben rossz skill indul
- a SKILL.md legyen rövid, a részletek menjenek a `references/` alá
- minden skill egy dolgot csináljon; a kapcsolat a fájlok (spec.md, plan.md), nem a skillek közti hívás
- a skill ne írjon felül emberi szerkesztést jóváhagyás nélkül

## Alternatíva: superpowers + graphify (spec-kit helyett)

Állapot: alternatív irány, még nem döntött. A három fázis és a graphify gate ugyanaz, csak a skillkészlet más: a spec-kit helyett a superpowers plugin skilljei.

### Megfeleltetés

| Fázis     | Superpowers skill                                                                                                                                 |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| spec      | `brainstorming` (kérdez, változatokat vet össze, design dokumentumot ír, kódolni nem enged)                                                       |
| plan      | `writing-plans` (apró, ellenőrizhető feladatokra bontott terv)                                                                                    |
| implement | `executing-plans` vagy `subagent-driven-development`, mellé `test-driven-development`, `verification-before-completion`, `requesting-code-review` |

A skillnevek a superpowers dokumentációja alapján szerepelnek; bevezetés előtt a telepített verziónál ellenőrizni kell.

### Előnyök

- A skilleket nem kell módosítani. A graphify gate hookként készül (`UserPromptSubmit` vagy `PreToolUse` a `Skill` eszközre, ami a preflight scriptet futtatja), így a plugin frissítése nem törli. Ez megoldja az első nyitott kérdést.
- Erősebb a fegyelem: TDD, bizonyítás lezárás előtt, review, hibakeresés. A spec-kitben ez nincs.
- A skillek a `description` alapján maguktól indulnak.
- A három saját burkoló skill elmarad, a `graphify-preflight.sh` és a hook marad.

### Hátrányok

- Nincs `.specify/` sablon, constitution és `specs/NNN-feature/` konvenció, és nincs `analyze` vagy `checklist` megfelelő. A meglévő `001` és `002` spec formátuma árván marad (archívumként megtartható).
- A hatáskör-szétválasztás gyengébb: a brainstorming és az implementálás között van határ, de a "plan nem módosíthat kódot" és az "implement nem módosíthatja a tervet" nincs kikényszerítve. Ezt CLAUDE.md-szabállyal vagy hookkal kell pótolni.
- A superpowers skillek nem tudnak a graphifyról: a "gráf először" szabály csak a gate-en és a CLAUDE.md-n keresztül érvényesül, a skillek lépései között nem.

### Összehasonlítás

| Szempont                   | spec-kit + burkoló                           | superpowers + hook             |
| -------------------------- | -------------------------------------------- | ------------------------------ |
| Dokumentumstruktúra        | rögzített (`specs/`, sablonok, constitution) | laza (design doc, terv)        |
| Fegyelem (TDD, review)     | nincs                                        | beépített                      |
| Hatáskör-szétválasztás     | skillenként írható                           | CLAUDE.md-ből / hookból        |
| Frissítésbiztonság         | módosítás elveszhet                          | nem módosítjuk, hook kívül van |
| Meglévő spec-ek (001, 002) | folytatható                                  | formátumváltás                 |

### Döntési szempont

Ne keveredjen a két készlet: a leírásaik átfednek (mindkettő a "tervezz, mielőtt kódolsz" helyzetre indul), és rossz skill indulhat. Ha a fegyelem (TDD, review) fontosabb, a superpowers; ha a `specs/` struktúra és a constitution számít, a spec-kit.

### Módosított bevezetési lépések (superpowers esetén)

1. graphify működésének helyreállítása
2. közös `graphify-preflight` script
3. hook a gate kikényszerítésére (ez a fő védelem)
4. hatáskör-szabályok a CLAUDE.md-be (például: plan fázisban nincs kódmódosítás)
5. spec és terv helyének eldöntése: `docs/superpowers/specs/` vagy a meglévő `specs/`
6. kipróbálás egy kis feature-rel

## Bevezetési lépések

1. graphify működésének helyreállítása (a `graphify` modul hiányzik); `graphify-out/` frissítése
2. közös `graphify-preflight` script
3. a három skill preflight szakaszának beépítése (a spec-kit skillek kiegészítése vagy burkolása)
4. hatáskör-szabályok beírása mindhárom skillbe
5. hook a gate kikényszerítésére
6. kipróbálás egy kis feature-rel (például egy új `003-...` spec)

## Nyitott kérdések

- a spec-kit skillek módosítása vagy külön burkoló skillek? (a módosítás elveszhet a spec-kit frissítésénél)
- a `speckit-analyze` és `speckit-checklist` melyik fázishoz tartozzon?
- a skillek helye: `.claude/skills` vagy `.github/skills` (a két mappa más-más eszköznek szól)
- a `graphify update .` automatikusan fusson-e minden implement után?
- spec-kit vagy superpowers az alapkészlet? (lásd az alternatíva szakaszt)
