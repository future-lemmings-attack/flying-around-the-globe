---
name: gf-implement
description: Use to execute an approved plan from plan/plans/<name>/plan.md. Builds every requirement from the spec and plan test-first, comments new code, keeps the developer documentation in docs/ up to date, uses graphify while coding, tests only what the change touched, and ends with a requirement-by-requirement verification report.
---

# gf-implement: build and prove every requirement

Graphify is REQUIRED while coding. It is not needed while testing: tests are written from the spec and plan, not from the graph.

If the superpowers skills `test-driven-development` and `verification-before-completion` (and `executing-plans` for inline, `subagent-driven-development` for subagent execution, matching the plan's `Execution:` line) are available in your harness, follow them as well; this skill adds the graphify usage and the traceability report.

Read the plan from `plan/plans/<name>/plan.md` and its spec from the `Spec:` path on the first line of the plan. If several plans exist, ask the user which one to implement. Do not create new spec or plan files in this phase.

## Execution method: decided by the user, never by you

Read the `Execution:` line of the plan (second line). It is the user's decision.

- `Execution: inline`, or no such line and the user has not said otherwise: do all the work yourself in this session. Do NOT start any subagent, reviewer agent or parallel agent. If no method is recorded, ask the user once before starting.
- `Execution: subagents (...)`: use subagents exactly as the plan describes (per task, reviewers, parallel tasks) and nothing more.
- Never start subagents on your own initiative, even if another skill (e.g. superpowers `subagent-driven-development`, `dispatching-parallel-agents`) suggests it. If you think subagents would help, say so and let the user decide.
- Whoever runs a task (you or a subagent) follows this skill, including the graphify rules and the scoped testing.

## Order of work

1. **Task 1 (AC tests).** Write all AC tests from the plan first, before any production code. Run them and confirm each one fails for the expected reason (red). Do not change them later just to make them pass; change one only if the spec changes, and tell the user.
2. **Remaining tasks, in plan order.** Each task adds small unit tests for the code it changes, then the code (below). The work is finished when every AC test is green.

## Per task, in plan order

1. **Locate (graphify ON).** Start with the task's queries from the plan's **Graphify queries** section (and the spec's), and read raw files only for the lines they located. Run extra queries only when these are not enough; do not broaden to GRAPH_REPORT.md or raw grep first. If a query returns nothing (a term was renamed or removed), say so and re-query instead of guessing.
2. **Red.** Write the task's unit tests first (for task 1: the AC tests; task 1 ends here, with the tests red and no production code). Run them and confirm they fail for the expected reason.
3. **Green.** Write the smallest change that makes it pass. After modifying code run `graphify update .` (AST-only, no API cost).
   **Comment new code.** Every new file and every new function, class or piece of logic gets a short comment (in the language's doc-comment style, e.g. JSDoc/TSDoc for TypeScript) saying: what it is for, what it receives (parameters, their meaning and units) and what it returns. Existing code you did not write or change is not touched.
4. **Verify, scoped to the change.** Test only what this task changed. Run the new tests, the AC tests this task should move toward green, and, if present, the existing tests of the files you touched, plus lint and format check on the changed files. Do not write or run tests for unrelated parts of the project; the full suite is the job of CI. Tests come from the spec and plan; graphify is not needed here.
5. Tick the task in the plan. Commit only if the user asked (conventional commits: `feat:`, `fix:`, `chore:`, `docs:`).

If the plan turns out to be wrong, stop and go back to `gf-plan` instead of improvising.

## Developer documentation (automatic)

After the code is done and verified, write or update the developer documentation for what changed. This is documentation for developers only (how the code works, where things are, interfaces, data flow, decisions and gotchas), never end-user documentation, and it lives in `docs/` (existing examples: `docs/ci.md`).

1. Look in `docs/` for a document that already covers the changed area (list the folder; use `graphify query` only if the topic is unclear).
2. **If one exists, update it:** rewrite the parts that the change made outdated and add the new parts, so the document describes the code as it is now. Keep unrelated sections as they are.
3. **If none exists, create one:** `docs/<topic>.md` (lowercase, hyphenated, named after the feature or module, e.g. `docs/flight.md`).
4. Contents, kept short: purpose, the files involved, public functions/types with inputs and outputs, how the parts fit together, and anything a developer must know before changing it. Do not copy the spec or the plan, and do not document code you did not change.
5. Do not create spec or plan files here; those belong to `gf-spec` and `gf-plan`.

## Finish

Re-run the tests added or touched by this work (plus lint and format check) and report the real output. Include the documentation files you created or updated in the report. Then print a traceability table:

| Requirement (AC / task) | Test              | Result                  |
| ----------------------- | ----------------- | ----------------------- |
| AC1 ...                 | file :: test name | verified / NOT verified |

A requirement without a passing test is NOT done. Never claim success without a passing run. If code changed during fixes, run `graphify update .` again.
