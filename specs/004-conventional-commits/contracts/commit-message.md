# Contract: commitüzenet-ellenőrzés

- A bemenetet a Git által a `commit-msg` hooknak átadott üzenetfájl adja.
- A hook sikeres kilépéssel engedi tovább a conventional szabályoknak megfelelő üzenetet.
- Hibás üzenetnél nem nulla kilépési kódot ad és a hiba okát megjeleníti; a Git nem hoz létre commitot.
- A `feat(auth): implement login functionality`, `fix(api): handle invalid response`, `chore: configure husky and commitlint`, `feat(api)!: update response structure` elfogadott.
- A `bugfix`, `updated code`, `feature: add login`, `fix:` elutasított.
- Az üzenetellenőrzés nem módosítja a meglévő commit és push előtti hookokat.
