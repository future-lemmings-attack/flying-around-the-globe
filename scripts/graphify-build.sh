#!/usr/bin/env bash
# Rebuild the graphify knowledge graph (graphify-out/graph.json, graph.html, GRAPH_REPORT.md).
#
# Usage: scripts/graphify-build.sh [--full]
#   (default)  AST-only incremental update of code files. Free, no LLM, ~seconds.
#              Existing semantic nodes (docs/images) are kept.
#   --full     Also prints how to re-extract docs/images (needs an LLM, see below).
#
# Docs (.md), specs and images are extracted semantically by an LLM, which a plain
# shell script cannot do. When docs change a lot, run `/graphify . --update` inside
# Claude Code, then this script's HTML export step still works.
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v graphify >/dev/null 2>&1; then
  echo "graphify not found. Install: uv tool install graphifyy" >&2
  exit 1
fi

# The uv tool venv breaks when the system Python is upgraded; detect and repair.
if ! graphify --help >/dev/null 2>&1; then
  echo "graphify is broken (stale Python venv) - reinstalling..."
  uv tool install --reinstall graphifyy
fi

if [ ! -f graphify-out/graph.json ]; then
  echo "No graphify-out/graph.json yet. Run '/graphify .' in Claude Code once for the initial build." >&2
  exit 1
fi

echo "==> graphify update . (AST, no LLM)"
graphify update .

echo "==> graphify export html"
graphify export html

if [ "${1:-}" = "--full" ]; then
  echo "==> For docs/specs/images re-extraction run in Claude Code:  /graphify . --update"
fi

echo "Done: graphify-out/graph.json, graph.html, GRAPH_REPORT.md"
