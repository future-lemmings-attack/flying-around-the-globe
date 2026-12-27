# KAN-001: Beolvasztott lokális git ágak törlése

## Cél

A fejlesztő egyetlen paranccsal (`npm run branch:clean`) törölhesse azokat a
lokális ágakat, amelyek már benne vannak a `develop` ágban.

## Kizárások

- A távoli (GitHubon lévő) ágak törlése.
- A GitHub „Automatically delete head branches” beállítása.
- A be nem olvasztott ágak törlése, akkor is, ha a távoli párjuk megszűnt.
- Interaktív választás, megerősítő kérdés, `--force` kapcsoló.
- Squash vagy rebase merge-dzsel beolvasztott ágak felismerése. A projektben a
  PR-ek merge commit-tal kerülnek be.

## Döntések

- **Azonnali törlés:** a script nem kérdez vissza. A `--dry-run` kapcsoló csak
  megmutatja, mit törölne. Elvetve: `y/N` megerősítés, illetve alapból listázás
  `--apply` kapcsolóval.
- **Összehasonlítás az `origin/develop` ággal:** a script előbb lefuttatja a
  `git fetch origin develop` parancsot, így az elavult lokális `develop` nem számít.
- **Törlés `git branch -D` paranccsal:** a `-d` az aktuális `HEAD`, illetve az
  upstream alapján dönt, nem az `origin/develop` alapján. A beolvasztottságot ezért
  a script maga ellenőrzi (`--merged refs/remotes/origin/develop`), és csak az így
  kiválasztott ágakat törli.

## Érintett komponensek

- `scripts/clean-branches.sh`: új, futtatható bash script.
- `package.json`, `scripts` blokk: új `"branch:clean": "bash scripts/clean-branches.sh"`
  bejegyzés.
- `tests/clean-branches.test.ts`: új teszt, ideiglenes git repóval, a
  `tests/branch-hooks.test.ts` `withRepository()` mintájára.
- `docs/development.md`: rövid fejlesztői leírás a parancsról.

## Interfészek és adatok

```
npm run branch:clean                # törli a beolvasztott ágakat
npm run branch:clean -- --dry-run   # csak listáz, nem töröl
```

Adatszerkezet nem változik. A script üzenetei magyarul jelennek meg, mint a
`start.sh` üzenetei.

**Törölhető** az a lokális ág, amelyre mind igaz:

1. a csúcsa elérhető az `origin/develop` ágból,
2. neve nem `main` és nem `develop`,
3. nincs kicsekkolva egyik worktree-ben sem (az aktuálisban sem).

Kimenet: minden törölt ágnál egy sor az ág nevével és rövid commit hashével
(visszaállítás: `git branch <név> <hash>`). `--dry-run` esetén ugyanez a lista,
jelezve, hogy semmi nem törlődött.

Kilépési kód: `0` siker (akkor is, ha nincs mit törölni), `1` futási hiba, `2`
hibás argumentum.

## Határesetek és hibakezelés

- Nincs törölhető ág: ezt kiírja, kilépési kód `0`.
- A `git fetch` sikertelen (nincs hálózat, nincs `origin` vagy `develop`): hibaüzenet
  a `stderr`-re, semmit nem töröl, kilépési kód `1`.
- Nem git repóban fut: hibaüzenet, kilépési kód `1`.
- Ismeretlen argumentum: használati útmutató a `stderr`-re, kilépési kód `2`, semmit
  nem töröl.
- Másik worktree-ben kicsekkolt beolvasztott ág: kihagyja és jelzi.
- Egy ág törlése sikertelen: a többit törli, a végén kilépési kód `1`.
- Frissen létrehozott, saját commit nélküli ág is beolvasztottnak számít, ezért
  törlődik (kivéve, ha kicsekkolva van). Commit nem vész el.
- Leválasztott `HEAD`: a script ugyanúgy működik.

## Elfogadási kritériumok

- **AC1:** Egy `origin/develop`-ba beolvasztott `feature/a` ágnál a script futtatása
  után az ág nem létezik, a kimenet tartalmazza a nevét és a rövid hashét, a
  kilépési kód `0`.
- **AC2:** Egy be nem olvasztott `feature/b` ág futtatás után is megvan, akkor is,
  ha a távoli párját törölték.
- **AC3:** A `main` és a `develop` futtatás után is megvan, akkor is, ha mindkettő
  elérhető az `origin/develop`-ból, és egy harmadik ág van kicsekkolva.
- **AC4:** A kicsekkolt, beolvasztott ág futtatás után is megvan, a kilépési kód `0`.
- **AC5:** Egy másik worktree-ben kicsekkolt, beolvasztott ág megmarad, a kimenet
  jelzi a kihagyást, a kilépési kód `0`.
- **AC6:** `--dry-run` esetén a kimenet felsorolja a törölhető ágakat, de egyik sem
  törlődik, a kilépési kód `0`.
- **AC7:** Ha a lokális `develop` le van maradva, de az ág az `origin` `develop`
  ágába már be van olvasztva, a script törli az ágat.
- **AC8:** Ha nincs törölhető ág, a kimenet ezt közli, a kilépési kód `0`.
- **AC9:** Ha a `git fetch origin develop` sikertelen, egy ág sem törlődik, a
  `stderr`-en hibaüzenet van, a kilépési kód `1`.
- **AC10:** Ismeretlen argumentumra (pl. `--force`) a kilépési kód `2`, a `stderr`
  tartalmazza a használatot, egy ág sem törlődik.
- **AC11:** A script futása után a távoli repó ágai változatlanok.
- **AC12:** A `package.json` `scripts["branch:clean"]` értéke
  `bash scripts/clean-branches.sh`, és a `scripts/clean-branches.sh` futtatható.
- **AC13:** A `docs/development.md` tartalmazza az `npm run branch:clean` és a
  `--dry-run` használatát.

## Graphify queries

- `graphify query "package.json scripts"`
- `graphify explain "graphify-build.sh"`
- `graphify query "branch-hooks test withRepository"`
- `graphify explain "branch-hooks.test.ts"`
