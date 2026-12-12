# Data Model: Commitüzenet

## Commitüzenet

- **Fejléc**: típus, opcionális scope, opcionális `!`, kettőspont és nem üres leírás.
- **Típus**: `feat`, `fix`, `refactor`, `docs`, `style`, `test`, `chore`, `perf`, `ci`, `build`, `revert`.
- **Törzs és lábléc**: opcionális; a `BREAKING CHANGE:` lábléc a szabványnak megfelelően használható.
- **Állapot**: ellenőrizetlen → elfogadott vagy elutasított; csak elfogadott üzenet mellett folytatódhat a commit.

Az üzenetek tárolását változatlanul a Git végzi; új tartós adattár nincs.
