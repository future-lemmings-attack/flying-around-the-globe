# Implementation Plan: Folyamatos, látványos repülés

**Branch**: nincs Git-ág | **Date**: 2026-12-10 | **Spec**: [spec.md](spec.md)

## Summary

Az eddigi gömbi repülés automatikusan folytatódik, vezérlés nélkül zárt körrel; a fordulóhoz simított modellbedőlés és korlátos, halványuló pályacsík társul. A felhőkezelés csak bizonyított gyorsulás esetén változhat.

## Technical Context

**Language/Version**: JavaScript ES modules, Node.js 20.19+.

**Primary Dependencies**: meglévő Three.js és Vite.

**Storage**: munkamenetbeli repülési és nyomállapot; perzisztencia nincs.

**Testing**: Node tesztek, Vite build, böngészős megjelenítés és teljesítménymérés.

**Target Platform**: modern billentyűzetes asztali böngésző, WebGL.

**Project Type**: kliensoldali webalkalmazás.

**Performance Goals**: legalább 30 fps 1280×720 felbontáson; felhőoptimalizálás csak legalább 5% mért javulással.

**Constraints**: korlátos csíktörténet és meglévő helyi felhőfeloszlás; nincs új vezérlő vagy egyéb játékmenet.

**Scale/Scope**: egy repülő, egy csík, meglévő 450 felhőrész.

## Constitution Check

A constitution kitöltetlen sablon; ellenőrizhető szabályt nem tartalmaz. Tervezés előtt és után nincs ismert ütközés.

## Project Structure

### Documentation

```text
specs/002-continuous-flight/
  spec.md, plan.md, research.md, data-model.md, quickstart.md
  contracts/interaction.md, tasks.md, checklists/requirements.md
```

### Source Code

```text
src/flight.js       # mozgás és fordulás
src/main.js         # modellbedőlés és jelenet
src/trail.js        # korlátozott, halványuló kondenzcsík
tests/flight.test.js
tests/trail.test.js
README.md
description.md
```

**Structure Decision**: A meglévő alkalmazást bővítjük; a csík önálló, tesztelhető és korlátos állapotot kap.
