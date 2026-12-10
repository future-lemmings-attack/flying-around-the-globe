# Implementation Plan: Repülés a Föld körül

**Branch**: nincs Git-ág | **Date**: 2026-12-10 | **Spec**: [spec.md](spec.md)

## Summary

Kisméretű, Three.js-alapú böngészős jelenet: gömbfelület menti repülés, felülnézeti követőkamera és lokálisan eltűnő felhőrészek.

## Technical Context

**Language/Version**: JavaScript ES modules, Node.js 20.19+.

**Primary Dependencies**: Three.js, Vite.

**Storage**: nincs; minden állapot munkameneten belüli.

**Testing**: Node beépített tesztfuttató, Vite production build, böngészős ellenőrzés.

**Target Platform**: modern asztali böngésző, WebGL és billentyűzet.

**Project Type**: kliensoldali webalkalmazás.

**Performance Goals**: a specifikáció SC-004 szerint legalább 30 átlagos fps 720p felbontáson.

**Constraints**: korlátozott objektumszám, pixelarány, folyamatos animáció és nincs extra játékmenet.

**Scale/Scope**: egyetlen repülő, egy gömb, korlátozott számú felhő.

## Constitution Check

A constitution még kitöltetlen sablon; ellenőrizhető projektszabályt nem tartalmaz. Tervezés előtt és után nincs ismert ütközés.

## Project Structure

### Documentation

```text
specs/001-globe-flight/
  spec.md, plan.md, research.md, data-model.md, quickstart.md
  contracts/interaction.md, tasks.md, checklists/requirements.md
```

### Source Code

```text
index.html
src/
  main.js
  flight.js
  style.css
public/
  earth.png
tests/
  flight.test.js
README.md
description.md
```

**Structure Decision**: Egy kliensoldali alkalmazás, külön tesztelhető gömbgeometriával és minimális fájlszámmal.
