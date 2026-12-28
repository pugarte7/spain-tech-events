#!/usr/bin/env bash
# The reading of daily.yml: every source, the checks and one commit with the data on main.
#
# main may move while it reads, which takes a quarter of an hour. The commit is then made
# again on the new main, with its code and its data, from the answers already in
# CRAWL_ANSWERS: no site is asked twice (lib/answers.mjs). ACCEPT_DROP=1 publishes an index
# that has lost many events, once someone has seen that it is right.
set -uo pipefail

# The reason goes to the owner (scripts/alert.mjs).
fail() { echo "::error::$1"; [ -z "${GITHUB_OUTPUT:-}" ] || echo "why=$1" >> "$GITHUB_OUTPUT"; exit 1; }

# A file that ran out of time comes with its whole path.
failing() { sed -n '/failing tests/,$p' "$1" | sed -n 's/^✖ \(.*\) ([0-9.]*ms)$/\1/p' | sed 's|^/.*/||' | paste -sd ';' - | cut -c1-300; }

read_and_commit() {
  cp data/events.json "$work/before.json"
  node scripts/events.mjs --out data/events.json || fail "la lectura no ha dado un índice que se pueda publicar"
  local drop
  drop="$(node scripts/health.mjs "$work/before.json" data/events.json)" || [ "${ACCEPT_DROP:-}" = 1 ] || fail "${drop:-no se ha podido comparar con el índice anterior}"
  node scripts/site.mjs --record || fail "la web no se construye con los datos nuevos"
  # The whole suite: an index that fails any of it would leave main failing. Without the
  # variables of the reading, whose browser and kept answers the tests would take for theirs,
  # and with an end for a test that hangs or leaves something open, which is then named.
  env -i PATH="$PATH" HOME="$HOME" npm test -- --test-timeout=120000 --test-force-exit --test-reporter=spec > "$work/tests.log" 2>&1 || { cat "$work/tests.log"; fail "con los datos nuevos fallan estas pruebas: $(failing "$work/tests.log")"; }
  git add data/events.json data/search-pages.json
  git diff --cached --quiet || git -c user.name="github-actions[bot]" \
    -c user.email="41898283+github-actions[bot]@users.noreply.github.com" commit -q -m "Events $(date -u +%F)"
}

main() {
  work="$(mktemp -d)"
  trap 'rm -rf "$work"' EXIT
  export CRAWL_ANSWERS="${CRAWL_ANSWERS:-$work/answers}"
  local branch pass base
  branch="$(git rev-parse --abbrev-ref HEAD)"
  for pass in 1 2 3; do
    base="$(git rev-parse HEAD)"
    read_and_commit
    git push -q origin "HEAD:$branch" && return
    git fetch -q origin "$branch" || fail "GitHub no contesta al ir a guardar"
    [ "$(git rev-parse FETCH_HEAD)" != "$base" ] || fail "GitHub no deja guardar en $branch"
    echo "$branch has moved: again on $(git log -1 --format='%h %s' FETCH_HEAD)"
    git checkout -q -f -B "$branch" FETCH_HEAD && npm ci --silent || fail "no se ha podido coger lo último de $branch"
  done
  fail "$branch ha cambiado tres veces mientras se leía"
}

main; exit
