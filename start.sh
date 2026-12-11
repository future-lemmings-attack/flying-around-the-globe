#!/usr/bin/env bash

REQUIRED_NODE_MAJOR=24
RED='\033[0;31m'
NC='\033[0m'

cd "$(dirname "$0")" || exit 1

if ! command -v graphify >/dev/null 2>&1; then
  printf '%b\n' "${RED}A Graphify nem érhető el. Telepítsd: pipx install graphifyy, majd ellenőrizd, hogy a graphify parancs elérhető a PATH-ban.${NC}" >&2
  exit 1
fi

# nvm egy shell függvény, ezért be kell tölteni a scriptjét
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
if [ -s "$NVM_DIR/nvm.sh" ]; then
  # shellcheck disable=SC1091
  . "$NVM_DIR/nvm.sh"
fi

if ! command -v nvm >/dev/null 2>&1; then
  echo -e "${RED}Az nvm nincs telepítve! Kérlek telepítsd: https://github.com/nvm-sh/nvm#installing-and-updating${NC}"
  exit 1
fi

current_major="$(node -v 2>/dev/null | sed -E 's/^v([0-9]+).*/\1/')"

if [ "$current_major" != "$REQUIRED_NODE_MAJOR" ]; then
  if ! nvm ls "$REQUIRED_NODE_MAJOR" >/dev/null 2>&1; then
    echo "A Node $REQUIRED_NODE_MAJOR nincs telepítve, telepítés..."
    nvm install "$REQUIRED_NODE_MAJOR" || exit 1
  fi
  nvm use "$REQUIRED_NODE_MAJOR" || exit 1
fi

echo "Node verzió: $(node -v)"

exec npx vite "$@"
