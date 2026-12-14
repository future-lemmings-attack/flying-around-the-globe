# Skills

Short overview of the skills used in this project and what they are for. For installing Superpowers see [superpowers.md](superpowers.md).

## Project skills (`gf-*`)

Our own spec → plan → implement flow. The source is in `.agents/skills/` (read by Codex and Copilot); `.claude/skills/` holds symlinks for Claude Code.

| Skill          | Purpose                                                                                                                                                                                                                                                           | Output                         |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `gf-spec`      | Turns a request into a spec with testable acceptance criteria (AC1, AC2, ...). Asks for a folder name first (Jira ticket or any text).                                                                                                                            | `plan/spec/<name>/spec.md`     |
| `gf-plan`      | Turns an approved spec into an ordered plan: impact check, AC tests as task 1 (with test code), unit-test descriptions for later tasks, execution method chosen by the developer (inline or subagents). Asks for a folder name first.                             | `plan/plans/<name>/plan.md`    |
| `gf-implement` | Executes the plan test-first: AC tests red, then the code (new files and logic are commented: purpose, inputs, return value), then scoped verification. Creates or updates the developer documentation in `docs/`. Ends with a requirement → test → result table. | code, tests, `docs/<topic>.md` |

Rules shared by all three:

- Graphify is used for searching while specifying, planning and coding (`graphify query` / `explain` / `path`, and `graphify update .` after code changes). It is not needed while testing.
- Specs and plans end with a short **Graphify queries** section (ready-to-run searches, no node tables).
- Tests cover only what the change touched; CI runs the full suite.
- Subagents are never started by the agent on its own; the developer decides.

## Graphify (`graphify`)

Builds and queries the project knowledge graph (`graphify-out/`). Used to find code cheaply before reading files.

## Superpowers

Plugin with general development skills. They trigger automatically; the main ones:

| Skill                                              | Purpose                                                 |
| -------------------------------------------------- | ------------------------------------------------------- |
| `brainstorming`                                    | Clarifies intent and produces a design before any code. |
| `writing-plans`                                    | Breaks an approved design into small tasks.             |
| `using-git-worktrees`                              | Isolated workspace and branch for the work.             |
| `executing-plans` / `subagent-driven-development`  | Executes a plan inline, or with a subagent per task.    |
| `test-driven-development`                          | Red, green, refactor.                                   |
| `systematic-debugging`                             | Root-cause process for bugs and failing tests.          |
| `requesting-code-review` / `receiving-code-review` | Review of the work and handling of feedback.            |
| `verification-before-completion`                   | No "done" claim without a passing run.                  |
| `finishing-a-development-branch`                   | Merge / PR / keep decision.                             |
| `diagnosing-superpowers`                           | Finds out what went wrong in a session.                 |

Superpowers has its own spec and plan skills (`brainstorming`, `writing-plans`). In this project the `gf-spec` and `gf-plan` skills define where the files go (`plan/`) and how graphify is used; the Superpowers skills add their working method on top.
