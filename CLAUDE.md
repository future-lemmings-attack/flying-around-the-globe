## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.

## Development workflow (superpowers + graphify)

Use the superpowers skills (brainstorming -> writing-plans -> implementation -> verification). Graphify usage differs by phase:

- **Spec / plan / implementation:** graphify is required. Run `graphify query` / `explain` / `path` before reading source, and `graphify update .` after code changes.
- **Testing and verification:** graphify is not needed. Tests are written from the spec and the plan, and only for what the change touched; do not test unrelated parts (CI runs the full suite).

Spec and plan files live in the repository root under `plan/`: specs in `plan/spec/<name>/spec.md`, plans in `plan/plans/<name>/plan.md`. The skills `gf-spec` and `gf-plan` must ask the user for `<name>` (usually a Jira ticket such as `KAN-14`, but any text) before creating anything, and every spec/plan gets its own subfolder.

Subagents are the developer's choice, not the agent's: `gf-plan` asks how to execute (inline or subagents) and records it in the plan; never start subagents (implementers, reviewers, parallel agents) unless the developer chose that.

New files and logic are commented (purpose, inputs, return value), and the developer documentation in `docs/` is updated if a document for the area exists, or created if not (developer docs only).

Implementation must cover everything the spec and plan require, and prove it:
- Every acceptance criterion in the spec and every task in the plan needs at least one test. Write the test first (red), then the code (green), per test-driven-development.
- Before declaring a task done, run the new/affected tests plus lint and format check on the changed files and report the real output (verification-before-completion).
- At the end, list each spec/plan requirement with its test and result (verified / not verified). A requirement with no passing test counts as not done.
