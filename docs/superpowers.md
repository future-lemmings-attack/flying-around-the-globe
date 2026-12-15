# Superpowers Installation

This document describes how to install [Superpowers](https://github.com/obra/superpowers) for the coding agents we use: **Claude Code**, **Codex** (app and CLI) and **GitHub Copilot CLI**.

> **Source of truth:** the installation commands below are copied from the official README at <https://github.com/obra/superpowers#installation>. Commands may change between releases. If something here does not work, check the upstream README first and update this document.

## What is Superpowers

Superpowers is a software development methodology for coding agents, delivered as a set of composable skills. Once installed, the agent triggers the skills automatically; nothing special has to be typed.

Basic workflow (all steps activate automatically):

1. **brainstorming**: draws out the intent and produces a design/spec before any code is written.
2. **writing-plans**: breaks the approved design into small tasks with exact file paths and verification steps.
3. **using-git-worktrees**: creates an isolated workspace on a new branch and verifies a clean test baseline.
4. **subagent-driven-development** or **executing-plans**: executes the plan (a subagent per task with review, or inline with one final review).
5. **test-driven-development**: enforces RED-GREEN-REFACTOR.
6. **requesting-code-review**: reviews the work against the plan.
7. **finishing-a-development-branch**: verifies tests and offers merge / PR / keep.

## Important: install per agent

Installation differs by harness. If more than one agent is used, Superpowers must be installed **separately for each one**.

## Claude Code

Two options.

**Official marketplace:**

```bash
/plugin install superpowers@claude-plugins-official
```

**Superpowers marketplace:**

```bash
/plugin marketplace add obra/superpowers-marketplace
/plugin install superpowers@superpowers-marketplace
```

## Codex

Superpowers is available through the [official Codex plugin marketplace](https://github.com/openai/plugins).

### Codex App

1. Click **Plugins** in the sidebar.
2. Find `Superpowers` in the **Coding** section.
3. Click the `+` next to it and follow the prompts.

### Codex CLI

1. Open the plugin search interface:

   ```bash
   /plugins
   ```

2. Search for `superpowers`.
3. Select **Install Plugin**.

## GitHub Copilot CLI

```bash
copilot plugin marketplace add obra/superpowers-marketplace
copilot plugin install superpowers@superpowers-marketplace
```

## GitHub Copilot in VS Code

The README only lists the Copilot **CLI**. In VS Code, Copilot supports _agent plugins_ (preview), so Superpowers can be installed from the UI without the terminal. Steps follow the [VS Code agent plugins docs](https://code.visualstudio.com/docs/agent-customization/agent-plugins).

Prerequisite: the setting `chat.plugins.enabled` must be on.

**Option A: from the marketplace (UI)**

1. Open the Command Palette (`Ctrl+Shift+P`) and run **Chat: Open Customizations**.
2. Select **Browse**, open the source menu, choose **Configure Marketplaces** and **Add Marketplace**, then enter `obra/superpowers-marketplace`. Confirm the trust prompt.
3. Back in **Browse**, pick that marketplace, find **superpowers** and click **Install**.

**Option B: directly from the repository**

1. Run **Chat: Install Plugin from Source** in the Command Palette (or **Plugins** → `+` in the Customizations editor, next to **User** or **Workspace**).
2. Enter `https://github.com/obra/superpowers`.

**Option C: install with the Copilot CLI**

VS Code automatically discovers plugins installed by the Copilot CLI (stored under `~/.copilot/installed-plugins/`). Install it once with the CLI commands above and it shows up on the **Plugins** page in VS Code.

Choose **User** to have it in all projects, or **Workspace** for this project only.

**Check:** in the Customizations editor open **Plugins** and confirm that `superpowers` is listed and enabled. Then start a fresh Copilot Chat session in agent mode and send `Let's make a react todo list`; `brainstorming` should start before any code.

Notes:

- Agent plugins are a preview feature, so menu names can differ between VS Code versions. If a name does not match, search the Command Palette for `plugin`.
- Plugins can run hooks and code on your machine. Review the source and publisher before confirming the trust prompt.
- The upstream README does not describe the VS Code route; Options A and B follow the VS Code docs and have not been verified with Superpowers itself (Option C is the most reliable). Community reports mention that the SessionStart hook can fail on Windows in VS Code; if skills do not trigger, check the [upstream issues](https://github.com/obra/superpowers/issues).

## Verifying the install

Start a **fresh session** and send a build request, for example `Let's make a react todo list`. A working install triggers the `brainstorming` skill before any code is written.

## Updating

Updates depend on the agent and are often automatic. For manual updates use the agent's own plugin commands, or reinstall with the commands above.

## Troubleshooting

If a skill fires when it should not, stays silent, or the agent ignores its plan, ask the agent to _"figure out what went wrong with superpowers in this session"_. This invokes the **diagnosing-superpowers** skill, which reads the session transcript and reports what happened.

## Telemetry

The optional brainstorming visual companion loads a logo from the Superpowers website, including the Superpowers version (no project, prompt or agent details). To disable it, set the environment variable:

```bash
export SUPERPOWERS_DISABLE_TELEMETRY=1
```

Claude Code's `DISABLE_TELEMETRY` and `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` opt-outs are also honored.

## Using Superpowers together with graphify

This project has a graphify knowledge graph (see `CLAUDE.md`). Superpowers does not know about it, so the rule lives in `CLAUDE.md`: run `graphify query` before the first grep or source read, and `graphify update .` after code changes.

## References

- Upstream repository and README: <https://github.com/obra/superpowers>
- Superpowers marketplace: <https://github.com/obra/superpowers-marketplace>
- VS Code agent plugins: <https://code.visualstudio.com/docs/agent-customization/agent-plugins>
- Official Codex plugins: <https://github.com/openai/plugins>
- Issues: <https://github.com/obra/superpowers/issues>
