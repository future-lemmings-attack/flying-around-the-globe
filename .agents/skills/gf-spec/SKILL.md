---
name: gf-spec
description: Use before designing or coding any feature, behaviour change or non-trivial fix. Turns the request into a written, user-approved spec with testable acceptance criteria, grounded in the codebase through the graphify knowledge graph.
---

# gf-spec: spec first, grounded in graphify

Graphify is REQUIRED in this phase. No code is written in this phase.

If a `brainstorming` skill (superpowers) is available in your harness, follow it as well; this skill adds the graphify and acceptance-criteria rules on top.

## Steps

1. **Ground in the graph.** If `graphify-out/graph.json` exists, run `graphify query "<feature or area in plain words>"` before any grep or source read. Use `graphify explain "<concept>"` for a single concept and `graphify path "<A>" "<B>"` for relationships. Read raw files only for lines the graph already located. If the graph is missing, tell the user and suggest running `/graphify .`; do not build it silently.
2. **Clarify.** Ask the user one question at a time, only about decisions you cannot derive from the request or the graph.
3. **Propose.** Give 2-3 approaches with trade-offs and a recommendation.
4. **Ask for the name (mandatory).** Before creating anything, ask the user what to name the spec folder. It is usually a Jira ticket (e.g. `KAN-14`) but any text is accepted. Do not guess or invent a name, and do not continue until the user answers. Turn the answer into a safe folder name (letters, digits, `-`, `_`; no slashes or `..`); if it changes, show the user the final folder name.
5. **Write the spec** to `plan/spec/<name>/spec.md` (the `plan/` folder is in the repository root; create folders as needed). Every spec lives in its own subfolder; never put a spec file directly into `plan/spec/`. If `plan/spec/<name>/` already exists, ask before overwriting. The spec contains:
   - Goal and non-goals
   - Affected components (use the names the graph returned)
   - Interfaces and data changes
   - Edge cases and error handling
   - **Acceptance criteria**: a numbered list (AC1, AC2, ...). Each one must be testable: a concrete input/state and the expected observable result. These IDs are what the plan and the tests will reference.
   - **Graphify queries** (always the last section): 3-5 short, ready-to-run search lines the later phases can start from, e.g. `graphify query "<terms>"`, `graphify explain "<concept>"`, `graphify path "<A>" "<B>"`. List only the queries, with no node tables or line numbers, so the section does not go stale; the queries return the exact nodes from the current graph. Use only terms the graph actually returned while writing the spec.
6. **Get approval.** Show the spec in short chunks. Continue only when the user approves, then hand over to `gf-plan`.
