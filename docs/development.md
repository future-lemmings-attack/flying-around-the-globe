# Development scripts

This document describes the two shell scripts of the repository. For the first setup see
the [README](../README.md#getting-started), and for the Git hooks see
[Git hooks and Husky](HUSKY.md).

## `start.sh`

`npm run dev` runs this script. It checks the environment and then starts the Vite dev
server:

1. `graphify` must be on the `PATH`. The game does not need it, but the Git hooks and the
   development workflow do.
2. It loads nvm from `NVM_DIR`, or from `~/.nvm`.
3. If the active version is not Node.js 24, it switches to it, and installs it first if
   needed.
4. It replaces itself with `npx vite`, so Ctrl+C stops the server.

Arguments after `--` go to Vite:

```bash
npm run dev -- --port 3000 --host
```

The messages are Hungarian. The script stops with exit code 1 in these cases:

| Problem                                    | What to do                                                           |
| ------------------------------------------ | -------------------------------------------------------------------- |
| Graphify is not available                  | `pipx install graphifyy`, then open a new terminal                   |
| nvm is not installed                       | Install [nvm](https://github.com/nvm-sh/nvm#installing-and-updating) |
| Node.js 24 cannot be installed or selected | Read the nvm message above it; run `nvm install 24` by hand          |

The switch affects only this script. Run `nvm use` in your own terminal before other npm
commands. The required version is set in `REQUIRED_NODE_MAJOR` in the script and in
`.nvmrc`; change both together.

## `scripts/graphify-build.sh`

Updates the knowledge graph in `graphify-out/`: `graph.json`, `graph.html` and
`GRAPH_REPORT.md`.

```bash
scripts/graphify-build.sh
scripts/graphify-build.sh --full
```

- It processes the code only, in a few seconds and without a language model. The existing
  nodes of documents and images are kept.
- `--full` does the same and then prints the command that processes the documents and
  images: `/graphify . --update` in Claude Code.
- It needs an existing `graphify-out/graph.json`. Create the first one with `/graphify .`
  in Claude Code.
- If the installed Graphify does not start, for example after a system Python update, the
  script reinstalls it with `uv`.

After a code change `graphify update .` is enough. The script also creates the HTML view
again. After a branch switch the
[post-checkout hook](HUSKY.md#graphify-on-checkout) updates the graph.
