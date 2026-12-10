# Graph Report - flying-around-the-globe  (2026-12-10)

## Corpus Check
- 58 files · ~35,295 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 2, .css 1)

## Summary
- 392 nodes · 424 edges · 32 communities (25 shown, 7 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 16 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Tasks: [FEATURE NAME]
- speckit-analyze/SKILL.md
- common.ps1
- tasks.md
- main.js
- workflow
- Execution Steps
- package.json
- Feature Specification: [FEATURE NAME]
- Feature Specification: Repülés a Föld körül
- speckit-plan/SKILL.md
- speckit-specify/SKILL.md
- speckit-tasks/SKILL.md
- Core Principles
- Core Principles
- Fájlok részletes leírása
- Tasks: Folyamatos, látványos repülés
- Implementation Plan: [FEATURE]
- speckit-checklist/SKILL.md
- speckit-clarify/SKILL.md
- speckit-implement/SKILL.md
- speckit-constitution/SKILL.md
- speckit-taskstoissues/SKILL.md
- [CHECKLIST TYPE] Checklist: [FEATURE NAME]
- CLAUDE.md
- .claude/CLAUDE.md
- quickstart.md
- Repülés a Föld körül
- Feature Specification: Folyamatos, látványos repülés
- 002-continuous-flight/data-model.md
- 002-continuous-flight/quickstart.md

## God Nodes (most connected - your core abstractions)
1. `Tasks: [FEATURE NAME]` - 13 edges
2. `Tasks: Repülés a Föld körül` - 10 edges
3. `Tasks: Folyamatos, látványos repülés` - 10 edges
4. `Resolve-TemplateContent()` - 9 edges
5. `steps` - 9 edges
6. `start()` - 9 edges
7. `Get-FeaturePathsEnv()` - 7 edges
8. `three` - 7 edges
9. `Execution Steps` - 7 edges
10. `4. Detection Passes (Token-Efficient Analysis)` - 7 edges

## Surprising Connections (you probably didn't know these)
- `start()` --calls--> `createFlight()`  [EXTRACTED]
  src/main.js → src/flight.js
- `start()` --calls--> `updateBank()`  [EXTRACTED]
  src/main.js → src/flight.js
- `start()` --calls--> `advanceFlight()`  [EXTRACTED]
  src/main.js → src/flight.js
- `start()` --calls--> `dissipateClouds()`  [EXTRACTED]
  src/main.js → src/flight.js
- `start()` --calls--> `createTrail()`  [EXTRACTED]
  src/main.js → src/trail.js

## Import Cycles
- None detected.

## Communities (32 total, 7 thin omitted)

### Community 0 - "Tasks: [FEATURE NAME]"
Cohesion: 0.07
Nodes (26): Dependencies & Execution Order, Format: `[ID] [P?] [Story] Description`, Implementation for User Story 1, Implementation for User Story 2, Implementation for User Story 3, Implementation Strategy, Incremental Delivery, MVP First (User Story 1 Only) (+18 more)

### Community 1 - "speckit-analyze/SKILL.md"
Cohesion: 0.08
Nodes (25): 1. Initialize Analysis Context, 2. Load Artifacts (Progressive Disclosure), 3. Build Semantic Models, 4. Detection Passes (Token-Efficient Analysis), 5. Severity Assignment, 6. Produce Compact Analysis Report, 7. Provide Next Actions, 8. Offer Remediation (+17 more)

### Community 2 - "common.ps1"
Cohesion: 0.17
Nodes (17): Find-SpecifyRoot(), Format-SpecKitCommand(), Get-CurrentBranch(), Get-FeaturePathsEnv(), Get-InvokeSeparator(), Get-NormalizedPriority(), Get-Python3Command(), Get-RepoRoot() (+9 more)

### Community 3 - "tasks.md"
Cohesion: 0.06
Nodes (28): Content Quality, Feature Readiness, Notes, Requirement Completeness, Specification Quality Checklist: Repülés a Föld körül, Interaction Contract, Data Model, Constitution Check (+20 more)

### Community 4 - "main.js"
Cohesion: 0.16
Nodes (16): three, advanceFlight(), createFlight(), dissipateClouds(), turnRate(), updateBank(), app, controls (+8 more)

### Community 5 - "workflow"
Cohesion: 0.06
Nodes (30): args, inputs, integration, spec, default, prompt, type, any (+22 more)

### Community 6 - "Execution Steps"
Cohesion: 0.12
Nodes (15): 1. Initialize Convergence Context, 2. Load Artifacts (Progressive Disclosure), 3. Build the Intent Inventory, 4. Assess the Codebase and Classify Findings, 5. Assign Severity, 6. Present the In-Session Findings Summary, 7. Append Convergence Tasks (or report converged), 8. Provide Next Actions (Handoff) (+7 more)

### Community 7 - "package.json"
Cohesion: 0.15
Nodes (13): dependencies, three@^0.187.0, devDependencies, vite@^8.4.2, name, private, scripts, build (+5 more)

### Community 8 - "Feature Specification: [FEATURE NAME]"
Cohesion: 0.15
Nodes (12): Assumptions, Edge Cases, Feature Specification: [FEATURE NAME], Functional Requirements, Key Entities *(include if feature involves data)*, Measurable Outcomes, Requirements *(mandatory)*, Success Criteria *(mandatory)* (+4 more)

### Community 9 - "Feature Specification: Repülés a Föld körül"
Cohesion: 0.17
Nodes (12): Assumptions, Edge Cases, Feature Specification: Repülés a Föld körül, Functional Requirements, Key Entities, Measurable Outcomes, Requirements *(mandatory)*, Success Criteria *(mandatory)* (+4 more)

### Community 10 - "speckit-plan/SKILL.md"
Cohesion: 0.18
Nodes (10): Completion Report, Done When, Key rules, Mandatory Post-Execution Hooks, Outline, Phase 0: Outline & Research, Phase 1: Design & Contracts, Phases (+2 more)

### Community 11 - "speckit-specify/SKILL.md"
Cohesion: 0.18
Nodes (10): Completion Report, Done When, For AI Generation, Mandatory Post-Execution Hooks, Outline, Pre-Execution Checks, Quick Guidelines, Section Requirements (+2 more)

### Community 12 - "speckit-tasks/SKILL.md"
Cohesion: 0.18
Nodes (10): Checklist Format (REQUIRED), Completion Report, Done When, Mandatory Post-Execution Hooks, Outline, Phase Structure, Pre-Execution Checks, Task Generation Rules (+2 more)

### Community 13 - "Core Principles"
Cohesion: 0.18
Nodes (10): Core Principles, Governance, [PRINCIPLE_1_NAME], [PRINCIPLE_2_NAME], [PRINCIPLE_3_NAME], [PRINCIPLE_4_NAME], [PRINCIPLE_5_NAME], [PROJECT_NAME] Constitution (+2 more)

### Community 14 - "Core Principles"
Cohesion: 0.18
Nodes (10): Core Principles, Governance, [PRINCIPLE_1_NAME], [PRINCIPLE_2_NAME], [PRINCIPLE_3_NAME], [PRINCIPLE_4_NAME], [PRINCIPLE_5_NAME], [PROJECT_NAME] Constitution (+2 more)

### Community 15 - "Fájlok részletes leírása"
Cohesion: 0.50
Nodes (3): Alkalmazás, Ellenőrzés és tervezés, Fájlok részletes leírása

### Community 16 - "Tasks: Folyamatos, látványos repülés"
Cohesion: 0.06
Nodes (27): Content Quality, Feature Readiness, Notes, Requirement Completeness, Specification Quality Checklist: Folyamatos, látványos repülés, Interaction Contract, Constitution Check, Documentation (+19 more)

### Community 17 - "Implementation Plan: [FEATURE]"
Cohesion: 0.22
Nodes (8): Complexity Tracking, Constitution Check, Documentation (this feature), Implementation Plan: [FEATURE], Project Structure, Source Code (repository root), Summary, Technical Context

### Community 18 - "speckit-checklist/SKILL.md"
Cohesion: 0.25
Nodes (7): Anti-Examples: What NOT To Do, Checklist Purpose: "Unit Tests for English", Example Checklist Types & Sample Items, Execution Steps, Post-Execution Checks, Pre-Execution Checks, User Input

### Community 19 - "speckit-clarify/SKILL.md"
Cohesion: 0.29
Nodes (6): Completion Report, Done When, Mandatory Post-Execution Hooks, Outline, Pre-Execution Checks, User Input

### Community 20 - "speckit-implement/SKILL.md"
Cohesion: 0.29
Nodes (6): Completion Report, Done When, Mandatory Post-Execution Hooks, Outline, Pre-Execution Checks, User Input

### Community 21 - "speckit-constitution/SKILL.md"
Cohesion: 0.33
Nodes (5): Outline, Post-Execution Checks, Pre-Execution Checks, Scope Guard, User Input

### Community 22 - "speckit-taskstoissues/SKILL.md"
Cohesion: 0.40
Nodes (4): Outline, Post-Execution Checks, Pre-Execution Checks, User Input

### Community 23 - "[CHECKLIST TYPE] Checklist: [FEATURE NAME]"
Cohesion: 0.40
Nodes (4): [Category 1], [Category 2], [CHECKLIST TYPE] Checklist: [FEATURE NAME], Notes

### Community 29 - "Feature Specification: Folyamatos, látványos repülés"
Cohesion: 0.17
Nodes (12): Assumptions, Edge Cases, Feature Specification: Folyamatos, látványos repülés, Functional Requirements, Key Entities, Measurable Outcomes, Requirements *(mandatory)*, Success Criteria *(mandatory)* (+4 more)

## Knowledge Gaps
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Feature Specification: Repülés a Föld körül` connect `Feature Specification: Repülés a Föld körül` to `tasks.md`?**
  _High betweenness centrality (0.006) - this node is a cross-community bridge._
- **Are the 5 inferred relationships involving `Resolve-TemplateContent()` (e.g. with `check-prerequisites.ps1` and `create-new-feature.ps1`) actually correct?**
  _`Resolve-TemplateContent()` has 5 INFERRED edges - model-reasoned connections that need verification._
- **Should `Tasks: [FEATURE NAME]` be split into smaller, more focused modules?**
  _Cohesion score 0.07407407407407407 - nodes in this community are weakly interconnected._
- **Why does `Feature Specification: Folyamatos, látványos repülés` connect `Feature Specification: Folyamatos, látványos repülés` to `Tasks: Folyamatos, látványos repülés`?**
  _High betweenness centrality (0.005) - this node is a cross-community bridge._
- **Should `speckit-analyze/SKILL.md` be split into smaller, more focused modules?**
  _Cohesion score 0.07692307692307693 - nodes in this community are weakly interconnected._
- **Why does `three` connect `main.js` to `package.json`?**
  _High betweenness centrality (0.005) - this node is a cross-community bridge._
- **Should `tasks.md` be split into smaller, more focused modules?**
  _Cohesion score 0.058823529411764705 - nodes in this community are weakly interconnected._