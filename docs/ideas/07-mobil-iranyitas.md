# Mobilos irányítás virtuális joystickkal

A játék indításkor automatikusan választ vezérlést. Telefonon és táblagépen virtuális joystick jelenik meg. **Laptopon, érintőkijelzős laptopon és asztali számítógépen kizárólag billentyűzetes irányítást mutatunk.** A kezdőképernyőn nincs külön vezérlésválasztó.

## 01. Automatikus eszközfelismerés

**Javasolt fájlok** – `src/controls/deviceDetection.ts`, `tests/deviceDetection.test.ts`.

A [kezdőképernyő](06-fold-betoltes.md#iranyitas) megnyitásakor válasszunk vezérlést. Ez mentett grafikai beállítás esetén is fusson le. A grafikai minőség és az irányítás egymástól független.

| Eszköz                              | Indítási tájékoztató | Repülés közben                                       |
| ----------------------------------- | -------------------- | ---------------------------------------------------- |
| Telefon vagy táblagép               | Virtuális joystick   | Bal oldalon joystick, jobb oldalon három funkciógomb |
| Érintőkijelzős laptop               | Billentyűzet         | Csak billentyűzet, mobilos vezérlők nélkül           |
| Hagyományos laptop vagy asztali gép | Billentyűzet         | Csak billentyűzet                                    |

### Javasolt döntési sorrend

1. A laptopra vagy asztali környezetre utaló jelek élvezzenek elsőbbséget. A finom elsődleges mutató és a rámutatás támogatása (`pointer: fine`, `hover: hover`) ilyen jel. Az érintőképernyő jelenléte ezt önmagában nem írhatja felül.
2. Telefonra vagy tabletre utaló platformjelzés és érintéses bevitel esetén használjuk a joystickot. Az érintési pontok száma (`navigator.maxTouchPoints`), a `pointer: coarse` és a `hover: none` segíti a döntést. Önmagában a keskeny ablak vagy egy érintés nem elég.
3. Ha a böngésző ellentmondásos jeleket ad, a laptopokra vonatkozó kikötés miatt a billentyűzet legyen az alapértelmezés. A böngészőből egyes átalakítható laptopok és tabletek nem különböztethetők meg biztosan. A döntést valódi eszközökön is ellenőrizzük.

A választott vezérlés az adott játékmenetben maradjon stabil. Ablakméret-változás vagy kijelzőérintés ne kapcsolja át a laptopot joystickra. A kezdőképernyő gombjai érintőkijelzős laptopon is megérinthetők.

## 02. Virtuális joystick és funkciógombok

**Előfeltétel** – 01. **Érintett fájlok** – `src/controls/virtualJoystick.ts`, `src/input.ts`, `src/main.ts`, `src/style.css`, `index.html`.

| Bal hüvelykujj            | Meglévő billentyű              | Hatás                                            |
| ------------------------- | ------------------------------ | ------------------------------------------------ |
| Balra vagy jobbra húzás   | A vagy D                       | Fordulás                                         |
| Felfelé vagy lefelé húzás | W vagy S                       | Gyorsítás vagy lassítás                          |
| Átlós húzás               | Például W és A                 | Sebességváltoztatás és fordulás egyszerre        |
| Elengedés vagy középállás | A mozgásbillentyűk felengedése | Egyenes repülés, visszatérés az utazósebességhez |

A jobb oldali gombok ugyanazokat a műveleteket hívják, mint az F (háton repülés), E (műrepülés) és G (füst). Minden érintés egyszer indítja a műveletet. A joystick közepén legyen holtjáték, hogy az apró ujjmozgás ne fordítsa el a gépet.

- Az MVP a meglévő `Controls` állapotmezőit használja. A mutató azonosítójával külön kövessük a joystickot és a funkciógombokat, így a játékos fordulás közben is bekapcsolhatja a füstöt.
- Elengedéskor, megszakításkor, a mutatórögzítés elvesztésekor és a lap háttérbe kerülésekor oldjuk fel a megfelelő vezérlőket. A játék ne maradjon fordulásban.
- A vezérlők csak az első játszható képkockától legyenek aktívak. Mobilon a jelenleg jobb alsó iránytű kerüljön a funkciógombok fölé. Álló és fekvő nézetben is maradjon látható a sebességmérő és a gép.

## 03. Elfogadási próbák

**Javasolt fájl** – `e2e/mobile-controls.e2e.ts`.

- [ ] Telefonon és tableten a joystick és a három gomb használható álló és fekvő tájolásban.
- [ ] Érintőkijelzős laptopon indításkor, a képernyő megérintése és ablakátméretezés után is kizárólag a billentyűzetes útmutató látható. A joystick és a mobilos funkciógombok nem jelennek meg.
- [ ] A billentyűzetes A, D, W, S, F, E és G műveletek változatlanul működnek.
- [ ] A második ujj felengedése nem szakítja meg a joystickkal végzett fordulást. A joystick elengedése és az alkalmazásváltás megszünteti a fordulást.
- [ ] A mentett 1K, 2K, 4K vagy automatikus grafikai beállítás nem befolyásolja a vezérlés kiválasztását.
