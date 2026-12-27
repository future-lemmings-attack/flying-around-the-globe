#!/usr/bin/env bash
#
# Törli azokat a lokális ágakat, amelyek már benne vannak az origin/develop ágban.
# A main, a develop és a bármelyik worktree-ben kicsekkolt ág megmarad, a távoli
# ágakhoz nem nyúl.
#
# Használat:     npm run branch:clean [-- --dry-run]
# Argumentum:    --dry-run  csak kilistázza, mit törölne
# Kilépési kód:  0 siker, 1 futási hiba, 2 hibás argumentum

# Kiírja a használati útmutatót.
usage() {
  echo "Használat: npm run branch:clean [-- --dry-run]"
}

# Hibaüzenetet ($1) ír a stderr-re, és 1-es kóddal kilép.
fail() {
  echo "Hiba: $1" >&2
  exit 1
}

dry_run=false
if [ "$#" -eq 1 ] && [ "$1" = "--dry-run" ]; then
  dry_run=true
elif [ "$#" -ne 0 ]; then
  usage >&2
  exit 2
fi

git rev-parse --git-dir >/dev/null 2>&1 || fail "ez nem git repó."

# Friss origin/develop nélkül nem törlünk semmit.
git fetch --quiet origin develop || fail "az origin/develop nem tölthető le, semmi nem törlődött."

# Soronként: ágnév, rövid hash, worktree útvonala (üres, ha nincs kicsekkolva).
merged="$(git for-each-ref --merged=refs/remotes/origin/develop \
  --format='%(refname:lstrip=2)%09%(objectname:short)%09%(worktreepath)' refs/heads/)" ||
  fail "a beolvasztott ágak nem listázhatók."

found=0
status=0
while IFS=$'\t' read -r branch hash worktree; do
  case "$branch" in
    "" | main | develop) continue ;;
  esac
  if [ -n "$worktree" ]; then
    echo "Kihagyva (ki van csekkolva): $branch"
    continue
  fi
  found=$((found + 1))
  if [ "$dry_run" = true ]; then
    echo "Törölhető: $branch ($hash)"
  # -D kell: a -d a HEAD alapján döntene, a beolvasztottságot fent már ellenőriztük.
  elif git branch --quiet -D -- "$branch"; then
    echo "Törölve: $branch ($hash)"
  else
    echo "Hiba: nem törölhető: $branch" >&2
    status=1
  fi
done <<<"$merged"

if [ "$found" -eq 0 ]; then
  echo "Nincs törölhető ág."
elif [ "$dry_run" = true ]; then
  echo "Semmi nem törlődött."
fi
exit "$status"
