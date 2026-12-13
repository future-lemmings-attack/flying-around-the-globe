# Checkout hook szerződés

- Bemenet: a Git post-checkout hook három argumentuma; a harmadik `1` ágváltáskor, `0` fájlszintű checkoutnál.
- `0` esetén nincs frissítés és a hook sikeres.
- `1` esetén pontosan egy `graphify update . --force` fut a repository gyökerében.
- Indításkor tájékoztatás; siker esetén sikerüzenet és nulla kilépési kód.
- Hiányzó parancs vagy sikertelen frissítés esetén hibaüzenet és nem nulla kilépési kód; sikerüzenet nem jelenhet meg.
- A Git által már végrehajtott átváltás nem kerül visszavonásra.
