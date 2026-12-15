Spec: plan/spec/KAN-16/spec.md
Execution: inline

# KAN-16 megvalósítás

## 1. Elfogadási tesztek — kész

- Fájl: `tests/dependabot.test.ts`.
- Vitest és a már telepített Prettier YAML-parser használata. Kezdetben a
  hiányzó konfiguráció miatt piros; a konfiguráció és dokumentáció után zöld.
- Tesztváz: minden teszt először beolvassa a tényleges fájlt; a YAML-t a
  Prettier ellenőrzi, a konkrét értékeket a megfelelő ecosystem szövegblokkján
  vizsgáljuk.

```ts
test("AC1: valid Dependabot configuration", async () => {
  expect(await validYaml(configuration())).toBe(true);
});
test("AC2: both ecosystems target develop", () => {
  expect(ecosystem("npm")).toMatch(/target-branch: develop/);
  expect(ecosystem("github-actions")).toMatch(/target-branch: develop/);
});
test("AC3: weekly direct npm updates", () => {
  expect(ecosystem("npm")).toMatch(/interval: weekly/);
  expect(ecosystem("npm")).toMatch(/dependency-type: direct/);
});
test("AC4: three and vite have separate groups", () => {
  expect(group("three")).toMatch(/- three/);
  expect(group("vite")).toMatch(/- vite/);
});
test("AC5: conventional prefixes", () => {
  expect(prefix("npm")).toBe("chore");
  expect(prefix("github-actions")).toBe("chore");
});
test("AC6: no Dependabot bypass", () => {
  expect(ecosystem("npm")).not.toMatch(/auto-merge|bypass/);
  expect(ci()).not.toMatch(/github\.actor.*dependabot/);
});
test("AC7: security updates are not disabled", () => {
  expect(configuration()).not.toMatch(/ignore:/);
});
test("AC8: developer documentation", () => {
  expect(documentation()).toContain("security updates");
  expect(documentation()).toContain("develop");
});
```

Az AC6–AC7 éles GitHub-beállításait és tényleges PR-futását ezek a helyi
tesztek nem igazolják; azokat külön kell ellenőrizni.

## 2. Konfiguráció és dokumentáció — kész

- Fájlok: `.github/dependabot.yml`, `docs/ci.md`.
- npm és GitHub Actions: heti, `develop` célág, `chore` prefix; npm esetén
  közvetlen függőségek és külön `three`, `vite` csoport.
- Dokumentáljuk a security updates alapértelmezett ágas működését és a meglévő
  `Protect main` ellenőrzéssel való kapcsolatot, kivételek bevezetése nélkül.
- AC1–AC8. A fenti tesztek először pirosak, majd zöldek.
- Ellenőrzés: `npm test -- tests/dependabot.test.ts`, `npm run lint`,
  `npx prettier --check .github/dependabot.yml docs/ci.md tests/dependabot.test.ts`.

## 3. Záróellenőrzés — részben kész

- Graphify frissítése és az érintett tesztek, lint, formázás ellenőrzése.
- A GitHub oldali ruleset, security updates és tényleges PR-futás külön
  igazolandó, ha elérhető hozzáférés.

## Lefedettség

| Követelmény | Feladat | Teszt                                    |
| ----------- | ------- | ---------------------------------------- |
| AC1         | 1, 2    | AC1: valid Dependabot configuration      |
| AC2         | 1, 2    | AC2: both ecosystems target develop      |
| AC3         | 1, 2    | AC3: weekly direct npm updates           |
| AC4         | 1, 2    | AC4: three and vite have separate groups |
| AC5         | 1, 2    | AC5: conventional prefixes               |
| AC6         | 1, 2    | AC6: no Dependabot bypass                |
| AC7         | 1, 2    | AC7: security updates are not disabled   |
| AC8         | 1, 2    | AC8: developer documentation             |

## Graphify queries

```text
graphify query "vitest npm project dependencies github workflow CI documentation"
graphify query "Dependabot npm github-actions CI pull request develop"
```
