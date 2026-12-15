---
name: gf-plan
description: Use after a spec is approved and before touching code. Produces an ordered implementation plan with exact files, impact checked against the graphify knowledge graph, and a test for every acceptance criterion.
---

# gf-plan: plan with impact check and test mapping

Graphify is REQUIRED in this phase. No code is written in this phase.

If a `writing-plans` skill (superpowers) is available in your harness, follow it as well; this skill adds the graphify and test-mapping rules on top.

## Steps

1. **Read the approved spec** (including its Graphify queries section) from `plan/spec/<spec-name>/spec.md`. If several specs exist, ask the user which one. Every acceptance criterion (AC1, AC2, ...) must end up in the plan.
2. **Check impact with the graph.** For each component to change, run `graphify query` and `graphify path "<changed>" "<dependent>"` to find callers, dependents and god nodes. Add affected files to the plan and mark tasks touching god nodes or crossing communities as high-risk.
3. **Ask for the name (mandatory).** Before creating anything, ask the user what to name the plan folder. It is usually a Jira ticket (e.g. `KAN-14`) but any text is accepted; offer the spec's folder name as a suggestion only. Do not guess or invent a name, and do not continue until the user answers. Turn the answer into a safe folder name (letters, digits, `-`, `_`; no slashes or `..`); if it changes, show the user the final folder name.
4. **Write the plan** to `plan/plans/<name>/plan.md` (the `plan/` folder is in the repository root; create folders as needed). Every plan lives in its own subfolder; never put a plan file directly into `plan/plans/`. If `plan/plans/<name>/` already exists, ask before overwriting. The first line of the plan is `Spec: plan/spec/<spec-name>/spec.md`, because the plan and spec folder names can differ. Small, ordered tasks; each task has:
   - exact file paths to create or change
   - what changes
   - the acceptance criteria it satisfies (AC IDs)
   - **the test(s)** that prove it: test file, test name, and the expected red (before) and green (after) behaviour
   - the verification command (tests, lint, format check; see `.github/workflows/`)
5. **Task 1 is always the AC tests, with real test code.** The first task writes one behaviour-level test per acceptance criterion (the AC tests: user-visible input/state and expected result, named with the AC ID, e.g. `AC2: ...`). They are expected to be red after this task and to turn green by the end of the plan.
   - Before writing them, inspect the project's test setup: the `tests/` folder, the test command and framework in `package.json`, and `.github/workflows/`. Use the framework, file naming and imports the project already uses; do not introduce new test tooling without asking.
   - The plan MUST contain the AC test code itself (complete, or a filled-in skeleton with arrange / act / assert), so the user can check in the approval step that each test really proves its criterion.
   - Later tasks add small unit tests for the code they change. For these, the plan gives only the test name, the input and the expected result in one or two lines. No test code.
   - The plan never contains production code, not even as an example; describe the change in words and name the files.
6. **Add a coverage table** at the end: every AC mapped to at least one task and one test. If an AC has no test, the plan is incomplete.
   Then add a final section **Graphify queries** (always the last section of the plan): per task, one or two ready-to-run search lines (`graphify query "<terms>"`, `explain`, `path`) the implementer should start from. Queries only, no node tables or line numbers, so the section does not go stale. Use only terms the graph actually returned.
7. **Ask for the execution method (mandatory).** Ask the user how the plan should be executed and do not choose for them:
   - **Inline:** you implement every task yourself in the current session (cheapest, one review at the end).
   - **Subagents:** a fresh subagent per task, optionally with a reviewer subagent per task (most thorough, costs a fresh context per task).
   - Optionally, which tasks may run in parallel subagents (only independent ones).
     You may give a one-sentence recommendation, but the user decides. Record the answer as the second line of the plan: `Execution: inline` or `Execution: subagents (<details>)`.
8. **Get approval.** Continue only when the user approves, then hand over to `gf-implement`.
