# Ellenőrzési útmutató

Előfeltétel: Git, Bash, Node.js 24, telepített projektfüggőségek és a PATH-ban elérhető Graphify. Az `npm install` aktiválja a hookokat.

1. Futtasd az új hook integrációs tesztjét: `npm test -- tests/post-checkout.test.ts`.
2. Futtasd a meglévő commitvalidációkat: `npm test -- tests/commit-message.test.ts`.
3. Futtasd a típusellenőrzést: `npm run typecheck`.
4. Eldobható Git-repóban, meglévő gráffal válts eltérő forrásokat tartalmazó ágak között mindkét irányban. Ellenőrizd az indítási és sikerüzeneteket, valamint hogy a gráfban megjelennek az új, és eltűnnek a törölt források.
5. Állíts vissza egyetlen fájlt: nem jelenhet meg frissítési üzenet. Hiányzó vagy hibás Graphify esetén az ágváltás után hibaüzenetnek kell megjelennie.

Az interfész részletei: [checkout szerződés](./contracts/checkout.md).

## Végrehajtott ellenőrzés

2026-12-13: izolált Git-repóban valós Graphify kódgráffal az eltérő forrásokat tartalmazó ágak közötti mindkét irányú váltás után a célág fájlja szerepelt, a másik ágon lévő törölt fájl pedig nem szerepelt a gráfban.

Az új checkout- és a meglévő commitüzenet-tesztek mind a 7 esete, a típusellenőrzés és a lint sikeres volt. A lassabb környezet miatt a tesztfuttatás `--testTimeout=20000` beállítást használt.
