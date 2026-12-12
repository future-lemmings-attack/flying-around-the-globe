# Quickstart: Commitüzenetek ellenőrzése

## Előfeltételek

Git, Node.js 24 és npm. A projekt gyökerében futtasd az `npm install` parancsot; ez aktiválja a hookokat.

## Ellenőrzés

1. Futtasd: `npm test -- tests/commit-message.test.ts`. Az izolált próbák valós commitokkal igazolják az elfogadást és az elutasítást.
2. Futtasd: `npm run typecheck` és `npm run lint`.
3. A [commitüzenet-szerződés](contracts/commit-message.md) példái közvetlenül is ellenőrizhetők: `printf '%s\n' 'feat(api)!: update response structure' | npx commitlint` sikeres; `printf '%s\n' 'feature: add login' | npx commitlint` hibát ad.
4. A fejlesztői szabályokat a gyökérben lévő README ismerteti.
